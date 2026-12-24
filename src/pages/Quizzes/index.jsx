import { Suspense, lazy } from "react";
import { ArrowLeft, ArrowRight, CircleDot, ListChecks } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import Sidebar from "../../components/layout/Sidebar";
import Navbar from "../../components/layout/Navbar";
import Footer from "../../components/layout/Footer";
import Card from "../../components/common/Card";
import { quizzes, rateOfChangeQuiz } from "../../data/quizzes/rateOfChange";
import { ministryLessons, ministrySource, ministryUrl, questionCount } from "../../data/quizzes/ministryUnitOne";
import QuizPlayer from "./QuizPlayer";
import "./quizzes.css";

const WrittenQuestions = lazy(() => import("./WrittenQuestions"));
const number = (n) => new Intl.NumberFormat("ar").format(n);
const total = ministryLessons.reduce((n, l) => n + l.count, 0);

function Back({ to, children }) {
  return <Link to={to} className="mb-4 inline-flex items-center gap-2 text-sm font-semibold text-link hover:underline"><ArrowRight size={16} />{children}</Link>;
}

function MinistryLesson({ lesson }) {
  return <>
    <Back to="/quizzes">كل الاختبارات</Back>
    <p className="text-sm font-semibold text-accent">أسئلة وزارية سابقة · الدرس {lesson.lesson}</p>
    <h1 className="mt-1 font-display text-3xl font-semibold text-ink">{lesson.title}</h1>
    <h2 className="mb-3 mt-6 font-display text-xl font-semibold text-ink">ضع دائرة · {questionCount(lesson.count)}</h2>
    <div className="grid gap-3 sm:grid-cols-2">
      {lesson.sets.map((q) => <Link key={q.id} to={`/quizzes?quiz=${q.id}`} className="qz-set">
        <span>المجموعة {number(q.set)} <small>· {questionCount(q.questions.length)}</small></span><ArrowLeft size={18} aria-hidden="true" />
      </Link>)}
    </div>
    <Suspense fallback={<p className="mt-10 text-sm text-ink-muted">نحمّل الأسئلة المقالية…</p>}><WrittenQuestions key={lesson.lesson} lesson={lesson.lesson} /></Suspense>
    <p className="mt-6 text-xs leading-6 text-ink-muted">{ministrySource}</p>
  </>;
}

// Past Ministry questions by lesson, then one lesson or one quiz at a time.
export default function Quizzes() {
  const [params] = useSearchParams();
  const quiz = quizzes.find((q) => q.id === params.get("quiz"));
  const lesson = ministryLessons.find((l) => l.lesson === params.get("lesson"));
  return <div className="app-screen bg-surface text-ink" dir="rtl">
    <div className="mx-auto flex h-full max-w-[1600px]">
      <Sidebar activeItem="quizzes" />
      <div className="flex min-w-0 flex-1 flex-col">
        <Navbar searchPlaceholder="ابحث عن موضوع أو سؤال أو ملاحظة..." showAvatar />
        <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
          <div className="mx-auto max-w-4xl">
            {quiz ? <>
              {quiz.lesson ? <Back to={ministryUrl(quiz.lesson)}>أسئلة الدرس {quiz.lesson}</Back> : <Back to="/quizzes">كل الاختبارات</Back>}
              <QuizPlayer key={quiz.id} quiz={quiz} />
            </> : lesson ? <MinistryLesson lesson={lesson} /> : <>
              <header className="mb-8 flex items-center gap-3">
                <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary-tint text-primary"><ListChecks size={24} /></span>
                <div><h1 className="font-display text-3xl font-semibold text-ink">الاختبارات</h1>
                  <p className="mt-1 text-sm text-ink-muted">أسئلة من امتحانات سابقة، بتصحيح فوري وحل كامل لما تغلط.</p></div>
              </header>
              <h2 className="font-display text-xl font-semibold text-ink">الرياضيات · الوحدة الأولى: أسئلة وزارية سابقة</h2>
              <p className="mb-4 mt-1 text-sm text-ink-muted">{questionCount(total)} «ضع دائرة» مقسّمة على دروس الوحدة، ومع كل درس أسئلته المقالية.</p>
              <div className="grid gap-4 sm:grid-cols-2">
                {ministryLessons.map((l) => <Link key={l.lesson} to={ministryUrl(l.lesson)} className="qz-card">
                  <Card variant="interactive" padding="lg" className="flex h-full flex-col">
                    <p className="flex items-center gap-2 text-xs font-semibold text-accent"><CircleDot size={14} />الدرس {l.lesson}</p>
                    <h3 className="mb-4 mt-2 font-display text-xl font-semibold text-ink">{l.title}</h3>
                    <div className="mt-auto flex items-center justify-between text-sm">
                      <span className="text-ink-muted">{questionCount(l.count)} ضع دائرة + مقالي</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-primary">افتح الأسئلة<ArrowLeft size={16} /></span>
                    </div>
                  </Card>
                </Link>)}
              </div>
              <h2 className="mb-4 mt-10 font-display text-xl font-semibold text-ink">تدريب إضافي</h2>
              <Link to={`/quizzes?quiz=${rateOfChangeQuiz.id}`} className="qz-set">
                <span>{rateOfChangeQuiz.title} <small>· {questionCount(rateOfChangeQuiz.questions.length)} من كراسة «الكامل»</small></span><ArrowLeft size={18} aria-hidden="true" />
              </Link>
            </>}
          </div>
        </main>
        <Footer />
      </div>
    </div>
  </div>;
}
