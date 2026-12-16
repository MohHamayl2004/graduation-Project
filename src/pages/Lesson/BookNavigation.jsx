import { ArrowRight, ChevronLeft } from "lucide-react";
import { subjectsFor } from "../../../shared/learningMap";
import { ReturnLink, lessonUrl, subjectUrl } from "../LearningPath/PathLinks";
import "./book-navigation.css";

// The interactive textbooks belong to the scientific mathematics curriculum.
const math = subjectsFor("scientific").find(subject => subject.id === "math");

export default function BookNavigation({ code }) {
  const lesson = math.lessons.find(item => item.path === "/lesson/" + code || item.path === "/math-unit/" + code);
  if (!lesson) return <ReturnLink to={subjectUrl(math.id)}>العودة إلى مسار الرياضيات</ReturnLink>;
  const to = lessonUrl(lesson.id);
  return (
    <nav className="book-route" aria-label="مسار الدرس">
      <ReturnLink className="book-return" to={to}><ArrowRight size={17} />العودة إلى الدرس</ReturnLink>
      <div className="book-trail">
        <ReturnLink to={subjectUrl(math.id)} focus={lesson.id}>{math.title.split(" · ")[0]}</ReturnLink>
        <ChevronLeft size={14} aria-hidden="true" />
        <ReturnLink to={to}>{lesson.label}</ReturnLink>
        <ChevronLeft size={14} aria-hidden="true" />
        <span aria-current="page">الكتاب التفاعلي</span>
      </div>
    </nav>
  );
}
