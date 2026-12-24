import { useState } from "react";
import { Link } from "react-router-dom";
import { MessageCircle } from "lucide-react";
import Button from "../../components/common/Button";
import { writtenLessons } from "../../data/quizzes/ministryUnitOneWritten";
import { questionCount } from "../../data/quizzes/ministryUnitOne";
import MathText from "./MathText";

const STEP = 10;
const number = (n) => new Intl.NumberFormat("ar").format(n);

function Written({ question, index, lesson, title }) {
  const [open, setOpen] = useState(false);
  return <li className="qz-written">
    <p className="mb-1 text-xs font-semibold text-ink-muted">سؤال {number(index + 1)} · {question.tag}</p>
    <p className="qz-written-stem"><MathText>{question.stem}</MathText></p>
    {question.figure && <img className="qz-figure" src={`${import.meta.env.BASE_URL}${question.figure}`} alt={question.figureText} loading="lazy" />}
    <div className="mt-3 flex flex-wrap items-center gap-4 text-sm">
      {question.answer
        ? <button type="button" className="font-bold text-link underline" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "أخفِ الجواب" : "اعرض الجواب النهائي"}</button>
        : <span className="text-ink-muted">سؤال برهان: ما إله جواب نهائي بمفتاح الوزارة.</span>}
      <Link to="/ai-tutor" state={{ lessonQuestion: `عندي سؤال وزاري من الدرس ${lesson} (${title})، ساعدني أحله خطوة خطوة: ` }} className="inline-flex items-center gap-1 font-semibold text-link hover:underline"><MessageCircle size={15} />اسأل المعلّم عنه</Link>
    </div>
    {open && <div className="qz-answer"><strong>الجواب: </strong><MathText>{question.answer}</MathText>
      {question.note && <p className="qz-note">ملاحظة نبراس على مفتاح الوزارة: <MathText>{question.note}</MathText></p>}</div>}
  </li>;
}

export default function WrittenQuestions({ lesson }) {
  const [shown, setShown] = useState(STEP);
  const { title, questions } = writtenLessons.find((l) => l.lesson === lesson);
  return <section aria-labelledby="written-title" className="mt-10">
    <h2 id="written-title" className="font-display text-xl font-semibold text-ink">أسئلة مقالية · {questionCount(questions.length)}</h2>
    <p className="mb-4 mt-1 text-sm text-ink-muted">حلّها على ورقة، وبعدين قارن جوابك بالجواب النهائي. هاي الأسئلة ما بتنحسب بالعلامة.</p>
    <ol className="grid gap-3">{questions.slice(0, shown).map((q, i) => <Written key={q.id} question={q} index={i} lesson={lesson} title={title} />)}</ol>
    {shown < questions.length && <Button className="mt-4" onClick={() => setShown(shown + STEP)}>اعرض أسئلة أكثر</Button>}
  </section>;
}
