"""Build or query the NIPRAS grade 12 calculus FAISS index. JSON lines over stdio only."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys

import faiss
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

parser = argparse.ArgumentParser()
parser.add_argument("mode", choices=["build", "serve"])
parser.add_argument("--project", type=Path, required=True)
parser.add_argument("--model", type=Path, required=True)
parser.add_argument("--index", type=Path, required=True)
args = parser.parse_args()
sys.path.insert(0, str(args.project.resolve()))
from rag.normalize import normalize

revision = (args.model / "revision.txt").read_text().strip()
tokenizer = Tokenizer.from_file(str(args.model / "tokenizer.json"))
tokenizer.enable_truncation(max_length=512)
tokenizer.enable_padding(pad_id=tokenizer.token_to_id("<pad>"), pad_token="<pad>")
options = ort.SessionOptions()
options.intra_op_num_threads = 4
model = ort.InferenceSession(str(args.model / "model.onnx"), options, providers=["CPUExecutionProvider"])
index_path = args.index / "nipras.index"
meta_path = args.index / "metadata.json"
manifest_path = args.index / "manifest.json"


def encode(texts, prefix):
    batch = tokenizer.encode_batch([prefix + normalize(s) for s in texts])
    ids = np.asarray([item.ids for item in batch], dtype=np.int64)
    mask = np.asarray([item.attention_mask for item in batch], dtype=np.int64)
    feed = {"input_ids": ids, "attention_mask": mask, "token_type_ids": np.zeros_like(ids)}
    hidden = model.run(None, {i.name: feed[i.name] for i in model.get_inputs()})[0]
    vectors = (hidden * mask[:, :, None].astype("float32")).sum(axis=1) / mask.sum(axis=1, keepdims=True)
    vectors = np.ascontiguousarray(vectors, dtype="float32")
    faiss.normalize_L2(vectors)
    return vectors


def manifest():
    return {"revision": revision, "model": "intfloat/multilingual-e5-base",
            "index": hashlib.sha256(index_path.read_bytes()).hexdigest(),
            "metadata": hashlib.sha256(meta_path.read_bytes()).hexdigest()}


def build():
    from rag.ingest import build_chunks, load_pages
    if any(p.exists() for p in (index_path, meta_path, manifest_path)):
        raise ValueError("Use a new output directory to preserve existing indexes")
    directory = args.project / "data" / "processed"
    pages = load_pages(directory, "math_page*.json")
    reviewed = []
    for page in pages:
        raw = json.loads(Path(page["path"]).read_text(encoding="utf-8-sig"))
        if (raw.get("reviewed_at") and raw.get("reviewed_by") and page["document"] == "math"
                and page["source"] == "math_book.pdf" and re.fullmatch(r"[123]-[1-7]", page["lesson_code"] or "")
                and 8 <= page["page_number"] <= 129):
            # Subsections and exercise headings must not replace the lesson title.
            page["lesson_title"] = raw["lesson"]["titles"][1]
            reviewed.append(page)
    chunks = build_chunks(reviewed, "math")
    if not chunks:
        raise ValueError("Missing reviewed math pages")
    index = faiss.IndexFlatIP(768)
    for offset in range(0, len(chunks), 4):
        batch = chunks[offset:offset + 4]
        index.add(encode([c["lesson_title"] + "\n" + c["text"] for c in batch], "passage: "))
    args.index.mkdir(parents=True, exist_ok=True)
    faiss.write_index(index, str(index_path))
    meta_path.write_text(json.dumps(chunks, ensure_ascii=False), encoding="utf-8")
    manifest_path.write_text(json.dumps(manifest()), encoding="utf-8")
    print(f"Indexed {index.ntotal} vectors from {len(reviewed)} pages")


# Scope candidates to this edition before ranking. Nearest-neighbour search alone
# can return a matrix exercise for a derivative request just because both use x.
TOPICS = [
    ("1-1", r"متوسط (?:ال)?تغي+ر|معدل التغير|rate of change"),
    ("1-6", r"قاعده (?:ال)?سلسله|اشتقاق .*مركب|chain rule"),
    ("1-7", r"اشتقاق .*ضمني|ضمنيا|implicit differentiation"),
    ("1-3", r"مشتق.*(?:مثلث|جيب|جا\b|ظا\b|جتا)|اشتق.*(?:جا\b|ظا\b|مثلث)|trigonometric derivative"),
    ("1-4", r"لوبيتال|لوغاريتم|مشتق.*الاسي|hopital"),
    ("1-5", r"ميل المماس|معادله المماس|تطبيقات هندسيه|السرعه اللحظيه"),
    ("2-1", r"نظريه? رول|القيمه المتوسطه|mean value theorem"),
    ("2-2", r"تزايد|تناقص|متزايد|متناقص"),
    ("2-5", r"تطبيقات .*القيم القصوي"),
    ("2-3", r"قيم القصوي|قيمه (?:ال)?(?:عظمي|صغري)|extrem[au]"),
    ("2-4", r"تقعر|انعطاف|inflection"),
    ("3-3", r"محددات|محدد (?:ال)?مصفوف|determinant"),
    ("3-4", r"نظير الضرب|معكوس .*مصفوف|inverse matrix"),
    ("3-5", r"معادلات الخطي|انظمه المعادلات|linear system"),
    ("3-2", r"مصفوف|matri[xc]"),
    ("1-2", r"اشتق(?:اق)?\b|مشتق(?:ه|ات)?\b|تفاضل|derivative|differentiat"),
]


def search(question):
    query = normalize(question, add_latin_math=False)
    # Everyday uses of words shared with calculus are not textbook requests.
    if re.search(r"مشتقات (?:ال)?(?:نفط|حليب|بترول|البان)|(?:تزايد|تناقص) (?:عدد )?(?:ال)?سكان|محددات (?:ال)?صح", query):
        return []
    explicit = re.search(r"(?:الدرس|درس)\s*([123])\s*[-–]\s*([1-7])\b", query)
    target = (explicit[1] + "-" + explicit[2]) if explicit else next(
        (code for code, pattern in TOPICS if re.search(pattern, query, re.I)), None)
    if target not in titles:
        return []
    # Rank the student's own words. Prepending the title to every query makes
    # unrelated uses of a keyword appear artificially close to the textbook.
    prompt = titles[target] + " " + question if explicit else question
    scores, ids = index.search(encode([prompt], "query: "), index.ntotal)
    ranked = []
    for score, i in zip(scores[0], ids[0]):
        c = chunks[i]
        if c["lesson"] != target:
            continue
        if score < .75 and not explicit:
            continue
        body = normalize(c["text"], add_latin_math=False)
        definition = "تعريف" in body or normalize(titles[target], add_latin_math=False) in body
        bonus = .04 if definition and re.search(r"اشرح|تعريف|ما هي|ما هو|فهم", query) else 0
        ranked.append((float(score) + bonus, c))
    ranked.sort(key=lambda pair: -pair[0])
    if not ranked:
        return []
    lesson = ranked[0][1]["lesson"]
    return [{"lesson": lesson, "lessonTitle": c["lesson_title"], "pages": c["pages"],
             "document": "math", "text": c["text"][:1800]}
            for _, c in ranked if c["lesson"] == lesson][:2]


if args.mode == "build":
    build()
else:
    if json.loads(manifest_path.read_text()) != manifest():
        raise ValueError("FAISS / metadata / embedding revision mismatch")
    index = faiss.read_index(str(index_path))
    chunks = json.loads(meta_path.read_text(encoding="utf-8"))
    titles = {c["lesson"]: c["lesson_title"] for c in chunks}
    if index.d != 768 or not chunks or index.ntotal != len(chunks) or index.metric_type != faiss.METRIC_INNER_PRODUCT:
        raise ValueError("Invalid FAISS index")
    for line in sys.stdin:
        request = json.loads(line)
        print(json.dumps({"id": request["id"], "items": search(request["question"])}), flush=True)
