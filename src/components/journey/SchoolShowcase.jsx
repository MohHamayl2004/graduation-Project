import { Link } from "react-router-dom";
import useReducedMotion from "./useReducedMotion";
import "./journey.css";

export default function SchoolShowcase() {
  const reduced = useReducedMotion();
  const base = import.meta.env.BASE_URL + "videos/school.";
  return (
    <section id="nipras-school" className="school-showcase" aria-labelledby="school-heading">
      <img className="intro-poster" src={base + "jpg"} alt="" />
      {!reduced && (
        <video
          aria-hidden="true"
          className="intro-video"
          muted
          loop
          autoPlay
          playsInline
          src={base + "webm"}
          onPlaying={(e) => e.currentTarget.classList.add("is-ready")}
          onError={(e) => e.currentTarget.classList.remove("is-ready")}
        />
      )}
      <div className="school-showcase-shade" />
      <div className="school-showcase-heading">
        <span className="journey-eyebrow">من أول خطوة، معك</span>
        <h2 id="school-heading">أهلًا في عالم نبراس.</h2>
        <p>مكان بيفتحلك أبواب المعرفة.</p>
        <div className="mt-5 flex gap-4">
          <Link className="rounded-full bg-white px-5 py-3 font-bold text-primary" to="/signup">
            ابدأ مجانًا
          </Link>
          <Link className="rounded-full border px-5 py-3" to="/login">
            تسجيل الدخول
          </Link>
        </div>
      </div>
    </section>
  );
}
