import {Resume} from "../pages/LearningPath/cursor";
import StudyTools from "../gamification/StudyTools";
import Settings from "../pages/Settings";
import { Navigate, Route, Routes } from "react-router-dom";
import { lazy, Suspense } from "react";
import Landing from "../pages/Landing";
import Login from "../pages/Login";
import Signup from "../pages/Signup";
import Analysis from "../pages/Analysis";
import Dashboard from "../pages/Dashboard";
import StudyPlan from "../pages/StudyPlan";
import Progress from "../pages/Progress";
import Quizzes from "../pages/Quizzes";
import ProtectedRoute from "./ProtectedRoute";
import { useAuth } from "../context/AuthContext";
const LearningPath = lazy(() => import("../pages/LearningPath"));

const AITutor = lazy(() => import("../pages/AITutor"));
const Lesson = lazy(() => import("../pages/Lesson"));
const SlideLesson = lazy(() => import("../pages/Lesson/SlideLesson"));

const Subscription = lazy(() => import("../pages/Subscription"));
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
      <Route path="/subscription/*" element={<ProtectedRoute allowExpired><Suspense fallback={loadingPage}><Subscription /></Suspense></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute adminOnly><Suspense fallback={loadingPage}><Admin /></Suspense></ProtectedRoute>} />
      <Route path="/admin/coupons" element={<ProtectedRoute adminOnly><Suspense fallback={loadingPage}><Coupons /></Suspense></ProtectedRoute>} />
      <Route path="/analysis" element={privatePage(<Analysis />)} />
      <Route path="/settings" element={<ProtectedRoute allowExpired><StudyTools><Settings/></StudyTools></ProtectedRoute>} />
      <Route path="/dashboard" element={privatePage(<Dashboard />)} />
      <Route path="/resume" element={privatePage(<Resume />)} />
      <Route path="/lectures" element={privatePage(<LearningPath />)} />
      <Route path="/library" element={<Navigate replace to="/lectures" />} />
      <Route path="/lectures/videos/lesson-20261117" element={<Navigate replace to="/lectures?lesson=math-u1-l1"/>} />
      <Route path="/lesson/:code" element={privatePage(<Lesson />)} />
      <Route path="/lesson" element={privatePage(<Lesson />)} />
      <Route path="/lesson-slides" element={privatePage(<SlideLesson />)} />
      <Route path="/math-unit" element={privatePage(<MathUnit />)} />
      <Route path="/math-unit/:code" element={privatePage(<MathUnit />)} />
      <Route path="/study-plan" element={privatePage(<StudyPlan />)} />
      <Route path="/progress" element={privatePage(<Progress />)} />
      <Route path="/quizzes" element={privatePage(<Quizzes />)} />
      <Route path="/ai-tutor" element={privatePage(<AITutor />)} />
      <Route path="/interactive" element={<Navigate replace to="/lectures?lesson=math-u1-l2"/>} />
      <Route path="/interactive/board/:code" element={privatePage(<BoardLesson />)} />
      <Route path="/interactive/1-1-stickman" element={<Navigate replace to="/lectures?lesson=math-u1-l1"/>}/>
      <Route path="/interactive/demo" element={<Navigate replace to="/lectures?lesson=math-u1-l2"/>} />
      <Route path="/book/physics" element={privatePage(<InteractiveBook />)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
