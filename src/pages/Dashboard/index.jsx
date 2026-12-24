import {PlanCard} from "../StudyPlan/PlanStrip";
import { StudyButtons } from "../../gamification/StudyTools";
import {Bell,Settings} from "lucide-react";
import {useState} from "react";
import {accuracy} from "../../hooks/useLearning";
import {nextSession as upcoming} from "../../../shared/learningMap";
import { ArrowLeft, ArrowUpLeft, BookOpen, CalendarDays, Clock3, FileText, MessageCircle, RefreshCw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import Sidebar from "../../components/layout/Sidebar";
import Footer from "../../components/layout/Footer";
import Button from "../../components/common/Button";
import { useAuth } from "../../context/AuthContext";
import { useDashboard } from "../../hooks/useDashboard";
import { materialStatusLabel } from "../../services/materialStatus.js";
import { streamLabel } from "../../../shared/academicStreams";
import { STUDY_TIME_ZONE, chatUrl } from "./dashboardModel.js";
import "./dashboard.css";

const number = (value) => value.toLocaleString("ar-PS");
const stamp = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("ar-PS", { month: "short", day: "numeric", timeZone: STUDY_TIME_ZONE });
};
const newest = (items, field) => [...items].sort((a, b) => (Date.parse(b[field]) || 0) - (Date.parse(a[field]) || 0));

function ResourceContent({ resource, onRetry, empty, children }) {
  if (resource.loading) return <p role="status" className="dashboard-state">جارٍ تحميل بياناتك…</p>;
  if (resource.error) return <div role="alert" className="dashboard-state dashboard-error">
    <p>{resource.error.message}</p>
    <button type="button" className="dashboard-text-link" onClick={onRetry}>إعادة المحاولة</button>
  </div>;
  if (!resource.data.length) return <p className="dashboard-state">{empty}</p>;
  return children;
}

function NextAction({ resource, schedule, onRefresh, navigate }) {
  const {nextSession}=schedule;
  const plan=resource.data[0]?.summary?.plan;
  const eyebrow="خطوتك التالية";
  let title=nextSession?.label || (plan?"راجع أسبوعك":"يومك الدراسي يبدأ بخطة.");
  let detail=nextSession ? [nextSession.subject,nextSession.unit,nextSession.day,nextSession.date].join(" · ") : plan?"لا توجد جلسة قادمة في الأسبوع المعتمد.":"اختَر دروسك ووقتك، ورتّب يومًا يناسبك.";
  const action=nextSession?.path?"افتح الدرس":plan?"راجع خطتك الدراسية":"جهّز خطتك الدراسية";
  const path=nextSession?.path||"/study-plan";
  if (resource.loading) { title = "نحضّر مساحة دراستك."; detail = "جارٍ تحميل خططك المحفوظة."; }
  if (resource.error) { title = "خطتك لم تُحمّل بعد."; detail = "أعد المحاولة لاستعادة جدولك. ما زال بإمكانك فتح الخطط مباشرة."; }
  return <section className="dashboard-next" aria-labelledby="next-action-title">
    <div className="dashboard-next-copy">
      <span className="dashboard-eyebrow">{eyebrow}</span>
      <h2 id="next-action-title">{title}</h2>
      <p>{detail}</p>
      {resource.error ? <div className="dashboard-next-actions"><Button press onClick={onRefresh}>إعادة تحميل البيانات</Button><Link to="/study-plan">افتح الخطط</Link></div>
        : <Button press loading={resource.loading} onClick={() => navigate(path)} className="dashboard-start">{resource.loading ? "جارٍ التحميل" : action}<ArrowLeft size={18} aria-hidden="true" /></Button>}
    </div>
    <div className="dashboard-next-note" aria-label="موعد الجلسة">
      <CalendarDays size={25} strokeWidth={1.6} aria-hidden="true" />
      {nextSession && !resource.loading && !resource.error ? <><strong dir="ltr">{nextSession.start}</strong><span>حتى <bdi>{nextSession.end}</bdi></span><small>موعد مخطط · بتوقيت فلسطين</small></>
        : <><strong className="dashboard-note-label">على مهل، وبوضوح.</strong><span>خطوة واحدة تقرّبك من الفهم.</span></>}
    </div>
  </section>;
}

export function DashboardScreen({ showPlan, user, resources, now, onRefresh }) {
  const navigate = useNavigate();
  const { plans, materials, chats } = resources;
  const [open,setOpen]=useState(false);
  const summary=plans.data[0]?.summary;
  const schedule={nextSession:summary&&upcoming(summary.plan,summary.done,now)};
  const recentMaterials = newest(materials.data, "uploadedAt").slice(0, 3);
  const recentChats = newest(chats.data, "updatedAt").slice(0, 3);

  const dateLabel = now.toLocaleDateString("ar-PS", { weekday: "long", day: "numeric", month: "long", timeZone: STUDY_TIME_ZONE });
  const busy = Object.values(resources).some((resource) => resource.loading);

  return <div className="app-screen dashboard-screen bg-surface text-ink" dir="rtl">
    <div className="mx-auto flex h-full max-w-[1600px]">
      <Sidebar activeItem="dashboard" />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="dashboard-topbar">
          <span className="dashboard-topbar-label">مساحتك الدراسية <span>/ الصفحة الرئيسية</span></span>
          <div className="dashboard-actions relative flex items-center gap-4">
            <button aria-label="الإشعارات" aria-expanded={open} onClick={()=>setOpen(!open)}><Bell/></button>
            <Link aria-label="الإعدادات" to="/settings"><Settings/></Link>
            <StudyButtons onOpen={()=>setOpen(false)}/>
            {open&&<section className="absolute left-0 top-full z-30 mt-3 w-60 rounded-2xl bg-white p-4 shadow-xl">
              {plans.error?"تعذر جلب الإشعارات":!summary?"تحميل…":!summary.reviews.length&&!schedule.nextSession?"لا إشعارات حاليًا":<>
              {schedule.nextSession&&<Link to="/study-plan">جلسة {schedule.nextSession.label} · {schedule.nextSession.day} {schedule.nextSession.start}</Link>}
              {summary.reviews.map(l=><p key={l.id}>راجع {l.label}</p>)}</>}
            </section>}
          </div>
        </header>
        <main className="dashboard-scroll" id="dashboard-main">
          <div className="dashboard-content">
            <div className="dashboard-greeting">
              <div><p className="dashboard-date">{dateLabel}</p><h1>أهلًا، {user.fullName.split(" ")[0]}.</h1><p className="dashboard-subtitle">خلّينا نبدأ بما يهمّك اليوم.</p></div>
              <Button variant="ghost" size="sm" onClick={onRefresh} disabled={busy} aria-label="تحديث بيانات الصفحة الرئيسية"><RefreshCw size={16} aria-hidden="true" />{busy ? "جارٍ التحديث" : "تحديث البيانات"}</Button>
            </div>
            {user.schoolBenefit?.discountPercent ? <p className="dashboard-benefit">خصم مدرستك: {user.schoolBenefit.discountPercent}% · {user.schoolBenefit.schoolName}</p> : null}

            {showPlan?<PlanCard user={user} legacy={summary?.plan&&<NextAction resource={plans} schedule={schedule} onRefresh={onRefresh} navigate={navigate} />}/>:<NextAction resource={plans} schedule={schedule} onRefresh={onRefresh} navigate={navigate} />}

            <div className="dashboard-columns">
              <div className="dashboard-primary-column">
                <section className="dashboard-agenda">
                  <div className="dashboard-section-heading"><h2>إنجازك حتى اليوم</h2><Link to="/progress">متابعة التقدّم ←</Link></div>
                  {summary&&<p className="mt-4">{summary.done.length} دروس مكتملة · {summary.correct} من {summary.total} إجابات صحيحة · الدقة {accuracy(summary)} · {summary.chats} محادثات بأسئلة</p>}
                </section>

                <section className="dashboard-materials" aria-labelledby="materials-title">
                  <div className="dashboard-section-heading"><div><span className="dashboard-eyebrow">ارجع إلى موادك</span><h2 id="materials-title">آخر ما حفظته</h2></div><Link to="/analysis" className="dashboard-text-link">المواد المحفوظة <ArrowUpLeft size={16} aria-hidden="true" /></Link></div>
                  <ResourceContent resource={materials} onRetry={onRefresh} empty="لا توجد مواد محفوظة بعد. ستجد ملفاتك هنا عند إضافتها إلى حسابك.">
                    <ul className="dashboard-material-list">{recentMaterials.map((material) => <li key={material._id}><span className="dashboard-file-icon"><FileText size={21} strokeWidth={1.6} aria-hidden="true" /></span><div><h3>{material.title}</h3><p>{materialStatusLabel(material.status)}</p></div>{stamp(material.uploadedAt) && <time dateTime={material.uploadedAt}>{stamp(material.uploadedAt)}</time>}</li>)}</ul>
                    <p className="dashboard-footnote">حفظ الملف لا يعني إنشاء درس أو اختبار منه. معالجة الملفات غير متاحة بعد.</p>
                  </ResourceContent>
                </section>
              </div>

              <div className="dashboard-secondary-column">
                <section className="dashboard-tutor" aria-labelledby="tutor-title">
                  <div className="dashboard-tutor-label"><MessageCircle size={18} strokeWidth={1.6} aria-hidden="true" />معلّمك الذكي</div>
                  <h2 id="tutor-title">الفكرة مش واضحة؟<br />نأخذها خطوة خطوة.</h2>
                  <p>افتح محادثة لطرح سؤالك أو ارجع إلى شرح سابق.</p>
                  <Button press onClick={() => navigate("/ai-tutor")}>افتح المعلّم الذكي <ArrowLeft size={17} aria-hidden="true" /></Button>
                  <div className="dashboard-chat-history"><h3>محادثاتك الأخيرة</h3><ResourceContent resource={chats} onRetry={onRefresh} empty="لا توجد محادثات محفوظة بعد.">
                    <ul>{recentChats.map((chat) => <li key={chat.id}><Link to={chatUrl(chat.id)}><span>{chat.title}</span><ArrowUpLeft size={15} aria-hidden="true" /></Link>{stamp(chat.updatedAt) && <time dateTime={chat.updatedAt}>{stamp(chat.updatedAt)}</time>}</li>)}</ul>
                  </ResourceContent></div>
                </section>

                <section className="dashboard-saved-plans"><h2>الفرع {streamLabel(user.stream)}</h2><Link to="/study-plan">{summary?.plan?"تعديل خطتي الأسبوعية":"جهّز خطتك الدراسية"} ←</Link></section>
              </div>
            </div>
          </div>
          <Footer />
        </main>
      </div>
    </div>
  </div>;
}

export default function Dashboard() {
  const { auth } = useAuth();
  const { resources, now, refresh } = useDashboard(auth.token);
  return <DashboardScreen showPlan user={auth.user} resources={resources} now={now} onRefresh={refresh} />;
}
