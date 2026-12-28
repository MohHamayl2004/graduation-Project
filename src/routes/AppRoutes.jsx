import StudyTools from "../gamification/StudyTools";
import Settings from "../pages/Settings";
import { Navigate, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import Landing from "../pages/Landing";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import Analysis from "../pages/Analysis";
import Dashboard from "../pages/Dashboard";
import Lectures from "../pages/Lectures";
import StudyPlan from "../pages/StudyPlan";
import Progress from "../pages/Progress";
import Quizzes from "../pages/Quizzes";
import ProtectedRoute from "./ProtectedRoute";
import { useAuth } from "../context/AuthContext";
const LearningPath = lazy(() => import("../pages/LearningPath"));
const LessonVideoPage = lazy(() => import("../pages/Lectures/AssessmentPlayer"));
const AITutor = lazy(() => import("../pages/AITutor"));
const Lesson = lazy(() => import("../pages/Lesson"));
const SlideLesson = lazy(() => import("../pages/Lesson/SlideLesson"));
const InteractiveLesson = lazy(() => import("../pages/InteractiveLesson"));
function Exit(){const {signOut}=useAuth();return <button onClick={signOut}>تسجيل الخروج</button>}
const MathUnit = lazy(() => import('../pages/MathUnit'));
const Admin = lazy(() => import("../pages/Admin"));
const Coupons = lazy(() => import("../pages/Admin/Coupons"));
const InteractiveBook = lazy(() => import("../pages/InteractiveBook"));
const BoardLesson = lazy(() => import("../pages/BoardLesson"));
const loadingPage = <p role="status" className="p-8 text-center text-ink-muted">جاري تحميل الصفحة…</p>;

const privatePage = (page) => (
  <ProtectedRoute><StudyTools><Suspense fallback={loadingPage}>{page}</Suspense></StudyTools></ProtectedRoute>
);

function PublicHome() {
  const { auth } = useAuth();
  if (auth.loading) return <p role="status" className="p-8 text-center text-ink-muted">جارٍ استعادة جلستك…</p>;
  if (auth.user) return <Navigate to={auth.user.role === "admin" ? "/admin" : "/dashboard"} replace />;
  return <Landing />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<PublicHome />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/subscription/*" element={<ProtectedRoute allowExpired><main className="p-10 text-center"><h1>اشتراكي · قريبًا</h1><a href={import.meta.env.BASE_URL}>الرئيسية</a> · <Exit /></main></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute adminOnly><Suspense fallback={loadingPage}><Admin /></Suspense></ProtectedRoute>} />
      <Route path="/admin/coupons" element={<ProtectedRoute adminOnly><Suspense fallback={loadingPage}><Coupons /></Suspense></ProtectedRoute>} />
      <Route path="/analysis" element={privatePage(<Analysis />)} />
      <Route path="/settings" element={privatePage(<Settings/>)} />
      <Route path="/dashboard" element={privatePage(<Dashboard />)} />
      <Route path="/lectures" element={privatePage(<LearningPath />)} />
      <Route path="/library" element={privatePage(<Lectures />)} />
      <Route path="/lectures/videos/:id" element={privatePage(<LessonVideoPage />)} />
      <Route path="/lesson/:code" element={privatePage(<Lesson />)} />
      <Route path="/lesson" element={privatePage(<Lesson />)} />
      <Route path="/lesson-slides" element={privatePage(<SlideLesson />)} />
      <Route path="/math-unit" element={privatePage(<MathUnit />)} />
      <Route path="/math-unit/:code" element={privatePage(<MathUnit />)} />
      <Route path="/study-plan" element={privatePage(<StudyPlan />)} />
      <Route path="/progress" element={privatePage(<Progress />)} />
      <Route path="/quizzes" element={privatePage(<Quizzes />)} />
      <Route path="/ai-tutor" element={privatePage(<AITutor />)} />
      <Route path="/interactive" element={privatePage(<InteractiveLesson />)} />
      {/* No sign-in on the dev server, so the lesson opens without the API. */}
      <Route path="/interactive/board/:code" element={import.meta.env.DEV ? <Suspense fallback={loadingPage}><BoardLesson /></Suspense> : privatePage(<BoardLesson />)} />
      <Route path="/interactive/:id" element={privatePage(<InteractiveLesson />)} />
      <Route path="/book/physics" element={privatePage(<InteractiveBook />)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
