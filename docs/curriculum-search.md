# Local NIPRAS textbook retrieval

The [AI repository](https://github.com/Tareqbtw/Nipras_Ai_Models/tree/c2e87bb31fc1b8accd6e2c0ef30e3755a9bd3258) tracks human-reviewed pages and excludes generated vector_db files. The local build uses its lesson chunker and Arabic normalization, with normalized multilingual E5 base vectors and FAISS IndexFlatIP. It does not depend on the old Qwen SSH tunnel. No user data is indexed.

## Reproduce on Windows

Run from the web project root with GitHub access. These steps are for a fresh checkout. Keep existing working indexes in place and use a new output directory for replacements.

```powershell
git clone --filter=blob:none --no-checkout https://github.com/Tareqbtw/Nipras_Ai_Models.git .local/rag-source
git -C .local/rag-source checkout c2e87bb31fc1b8accd6e2c0ef30e3755a9bd3258 -- data/processed rag/__init__.py rag/ingest.py rag/chunker.py rag/config.py rag/normalize.py
uv venv --python 3.13 .local/rag-env
uv pip install --python .local/rag-env/Scripts/python.exe faiss-cpu==1.16.1 onnxruntime==1.32.0 tokenizers==0.23.3 numpy==2.5.5
$revision = "d128750597153bb5987e10b1c3493a34e5a4502a"
New-Item -ItemType Directory .local/e5
foreach ($file in "tokenizer.json","model.onnx") {
  curl.exe -fsSL -o ".local/e5/$file" "https://huggingface.co/intfloat/multilingual-e5-base/resolve/$revision/onnx/$file"
  if ($LASTEXITCODE) { throw "E5 download failed" }
}
Set-Content .local/e5/revision.txt $revision -Encoding ascii
.local/rag-env/Scripts/python.exe -I -B -X utf8 scripts/curriculum_search.py build --project .local/rag-source --model .local/e5 --index .local/nipras-faiss
.local/rag-env/Scripts/python.exe -X utf8 scripts/inspect-curriculum-index.py --directory .local/nipras-faiss
```

Enable the four NIPRAS_RAG variables shown in backend/.env.example in the local backend/.env and restart Express. All paths are relative to the project root. Use trusted files only. The Python process imports the configured project's rag package. The manifest checks the model revision, index and metadata pair before loading. Rebuild after changing the source, model, tokenizer or normalization. Keep all local assets out of Git.

## Scope and verification

The current build accepts reviewed math_book.pdf lesson pages in units 1–3 only, excluding opening pages, general exercises, legacy files, solutions and missing pages 96–102. The lesson numbers are from the indexed book edition. They are references only and never count as study-plan completions or mastery. The course ordering in other editions can differ.

The server uses the authenticated grade and stream. Grade 12 scientific or industrial students can ask for a worked explanation of متوسط التغير, قاعدة السلسلة or العمليات على المصفوفات. A local Python process embeds the question and returns up to two passages from one lesson. Relevant excerpts are sent to the selected Gemini or Qwen provider along with the question. The client receives lesson and PDF page references.

Direct model calls require retrieved passages. If retrieval fails or finds no match, the server returns an Arabic refusal without calling the provider. Greetings and help with the whiteboard and audio controls use local replies. Short follow-ups such as أعطني مثالاً آخر repeat retrieval for the previous answer’s cited lesson and include the last exchange. New topics use a fresh search. Students can say or type افتح السبورة to display a visual and أغلق السبورة to close it.

Use a local test profile for manual testing. Check the references in the chat and whiteboard and reopen a saved board. Compare the cited pages with the source. Retrieval is a relevance estimate and cannot verify the generated explanation by itself.
