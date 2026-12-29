import {Score} from "../StudyPlan/Performance";
import {Link} from "react-router-dom";
import {useSelectedStudy} from "../../hooks/useSelectedStudy";
import {SelectedPlans} from "../StudyPlan/SelectedStudy";
import {complete} from "../../../shared/focusedPlan";
import {lesson11Leaves} from "../../../shared/lessonFlipbook";

function score(row){
  return row.count ? "أول نتيجة "+row.first+"٪ · الأخيرة "+row.last+"٪ · الأفضل "+row.best+"٪"+(row.reviews.length?" · المراجعة "+row.reviews.join("، "):"") : "لا محاولات";
}

export default function SelectedReport(){
  const {data,error,reload}=useSelectedStudy();
  if(error)return <button onClick={reload}>{error} · إعادة المحاولة</button>;
  if(!data)return <p>نستعيد نتائجك…</p>;
  const {rate,marks,books}=data;
  const lesson=marks.find(l=>l.id==="math-u1-l1");
  if(!lesson)return null;
  const book=books.find(b=>b.lessonId==="1-1");
  const leaf=lesson11Leaves.findIndex(l=>l.id===book?.bookLeaf);
  return <section className="pick-record">
    <h2>تقدّم المواد وخطط الدروس</h2>
    {["math","physics"].map(subject=>{
      const rows=marks.filter(l=>l.id.startsWith(subject+"-"));
      return <details key={subject}><summary>{subject==="math"?"الرياضيات":"الفيزياء"} · {rows.filter(l=>complete(l.state)).length} من {rows.length} دروس المسار</summary>
        {rows.map(l=><p key={l.id}>{l.unit} · {l.label} {data.bank[l.id]?.length>0&&<span> · وزاري {data.reports[l.id].answered} من {data.bank[l.id].length} · صحيحة {data.reports[l.id].correct} · خاطئة {data.reports[l.id].wrong} · دون تصحيح {data.reports[l.id].ungraded} · </span>} {l.state==="mastered"?"✓ مكتمل ومتقن":complete(l.state)?"✓ مكتمل":l.state==="revision"?"مراجعة":data.states[l.id]==="in_progress"?"قيد التقدّم":"لم يكتمل"}{l.readingReviews>0&&" · مراجعات القراءة "+l.readingReviews}</p>)}
      </details>
    })}
    <div className="bank-list">{Object.entries(data.subjects||{}).map(([title,s])=><div className="bank-tile" key={title}><strong>{title}</strong>{s.total?<><progress value={s.accuracy} max="100"/>{s.correct} من {s.total} صحيحة · {s.accuracy}٪</>:"لا توجد إجابات مصحّحة بعد"}</div>)}</div>
    <Link to="/quizzes?tab=results">سجل المحاولات</Link> · <Link to="/quizzes?tab=errors">مراجعة أخطائي</Link>
    {marks.filter(l=>data.performance?.[l.id]?.total).map(l=><details key={l.id}><summary>{l.subject} · {l.label} · {data.performance[l.id].accuracy}٪</summary><Score score={data.performance[l.id]}/></details>)}
    <h3>متوسط التغير</h3>
    <p>شرح السبورة {lesson.board?.completed?"✓ مكتمل":lesson.board?.parts.map(p=>p.cursor+" من "+p.total+" خطوة").join("، ")||"غير متاح"} · الكتاب {book?.finishedAt?"✓ مكتمل":leaf>=0?"آخر صفحة "+(leaf+1):"لم تُحفظ صفحة"} · الملخص {rate.summary?"✓ مكتمل":"لم يكتمل"}</p>
    <p>التدريب · {score(lesson.training)}</p><p>الاختبار · {score(lesson.quiz)}</p>
    <details><summary>الأسئلة الوزارية · {rate.answered} من {data.bank[lesson.id]?.length||0} · {rate.attempts} محاولة</summary>
      <p>آخر إجابة لكل سؤال · {rate.correct} صحيحة · {rate.wrong} خاطئة · {rate.ungraded} غير مصحّحة آليًا</p>
      <p>محاولات المراجعة {rate.reviews.length} · الصحيحة {rate.reviews.filter(r=>r.correct===true).length}</p>
      {Object.entries(rate.history).map(([n,r])=><details key={n}><summary>سؤال {n} · {r.count} محاولة · {r.best===null?"تصحيح ذاتي":r.best?"أفضل نتيجة صحيحة":"لم يُحل بعد"}</summary>
      <p>الأولى · {r.first.answer}</p><p>الأخيرة · {r.last.answer}</p></details>)}
    </details>
    <SelectedPlans data={data}/>
  </section>;
}
