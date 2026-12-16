import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, ChevronDown, Eye, EyeOff } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import Logo from "../../components/common/Logo";
import Button from "../../components/common/Button";
import GoogleAccess from "../GoogleAccess";
import { apiRequest } from "../../services/api";
import { signup } from "../../services/authService";
import { academicStreams } from "../../../shared/academicStreams";
import { useAuth } from "../../context/AuthContext";
import { palestinianCities } from "../../../shared/subscriptions";
import { signupFieldErrors } from "../../../shared/signupFields";
import "../public-theme.css";

const STRENGTH_TONE = {
  weak: "bg-error",
  medium: "bg-warning",
  strong: "bg-accent",
};

export default function Signup() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();
  const { t } = useTranslation(["auth", "common"]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [schoolCode, setSchoolCode] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [stream, setStream] = useState("");
  const [city, setCity] = useState("");
  const [credential, setCredential] = useState("");
  const [sent, setSent] = useState(false);
  const [local, setLocal] = useState(false);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const controller = new AbortController();
    apiRequest("/auth/signup-mode", { signal: controller.signal })
      .then(result => setLocal(result.local === true))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [serverFieldErrors, setServerFieldErrors] = useState({});
  const errorId = useId();
  const values = { fullName, email, password, confirmPassword, birthDate, stream, schoolCode, city, agreed };
  const validationErrors = signupFieldErrors(values);
  if (credential) {
    delete validationErrors.password;
    delete validationErrors.confirmPassword;
  }
  const fieldErrors = { ...(hasSubmitted ? validationErrors : {}), ...serverFieldErrors };
  const fieldIds = {
    fullName: "fullName",
    email: "signupEmail",
    password: "signupPassword",
    confirmPassword: "confirmPassword",
    birthDate: "birthDate",
    stream: "stream",
    schoolCode: "schoolCode",
    city: "signupCity",
    agreed: "signupAgreed",
  };
  const fieldProps = (name) => ({
    "aria-invalid": Boolean(fieldErrors[name]),
    "aria-describedby": fieldErrors[name] ? `${errorId}-${name}` : undefined,
  });
  const fieldError = (name) =>
    fieldErrors[name] && (
      <div className="mb-2">
        <p
          id={`${errorId}-${name}`}
          className="text-sm font-medium leading-5 text-error"
          aria-hidden={!fieldErrors[name]}
        >
          {fieldErrors[name] || "\u00a0"}
        </p>
      </div>
    );
  const changePassword = (event, name, setter) => {
    const raw = event.target.value;
    const filtered = raw.replace(/[^\x21-\x7E]/g, "");
    setter(filtered);
    if (raw !== filtered)
      setServerFieldErrors((previous) => ({
        ...previous,
        [name]: "استخدم أحرفًا إنجليزية وأرقامًا ورموزًا فقط، بدون مسافات أو حروف عربية",
      }));
  };
  const focusField = (name) =>
    requestAnimationFrame(() => {
      const element = document.getElementById(fieldIds[name]);
      element?.focus({ preventScroll: true });
      element
        ?.closest("[data-signup-field]")
        ?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
          block: "center",
        });
    });

  const strength = useMemo(() => {
    if (password.length < 6) return "weak";
    if (password.length < 10) return "medium";
    return "strong";
  }, [password]);

  const startSession = (result) => {
    signIn(result);
    navigate("/dashboard", { replace: true });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    setHasSubmitted(true);
    setError("");
    setServerFieldErrors({});
    const firstError = Object.keys(validationErrors)[0];
    if (firstError) {
      focusField(firstError);
      return;
    }

    setError("");
    setSubmitting(true);
    try {
      const profile = { fullName, email, password, birthDate, stream, city, schoolCode };
      if (credential) {
        const result = await apiRequest("/auth/google", {
          method: "POST",
          body: JSON.stringify({ profile, credential }),
        });
        startSession(result);
      } else if (sent) {
        const result = await apiRequest("/auth/verify", { method: "POST", body: JSON.stringify({ ...profile, code }) });
        startSession(result);
      } else {
        const result = await signup(profile);
        if (result.registered) startSession(result);
        else setSent(true);
      }
    } catch (requestError) {
      const fieldName =
        requestError.code === "EMAIL_ALREADY_EXISTS"
          ? "email"
          : requestError.code === "INVALID_SCHOOL_CODE"
            ? "schoolCode"
            : requestError.code === "INVALID_PASSWORD_FORMAT"
              ? "password"
              : null;
      if (fieldName) {
        setSent(false);
        setServerFieldErrors({ [fieldName]: requestError.message });
        focusField(fieldName);
      } else setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  const fieldClass =
    "h-12 w-full rounded-2xl border border-border-strong bg-surface-raised px-4 text-base outline-none transition-colors duration-base focus:border-primary focus:ring-2 focus:ring-primary/15 aria-[invalid=true]:border-error aria-[invalid=true]:bg-error-tint/30 aria-[invalid=true]:focus:border-error aria-[invalid=true]:focus:ring-error/15";

  return (
    <div className="public-theme app-min-screen bg-surface text-ink">
      <main className="mx-auto max-w-xl px-3 py-8">
        <section className="rounded-3xl bg-white p-6 shadow-lg sm:p-10">
          <div>
            <Logo height={34} />
            <h1 className="mt-6 font-display text-4xl font-semibold tracking-tight">{t("signup.title")}</h1>
            <p className="mt-2 text-base text-ink-muted">
              {t("signup.alreadyHaveAccount")}{" "}
              <button
                type="button"
                onClick={() => navigate("/login")}
                className="font-semibold text-primary hover:underline"
              >
                {t("signup.logIn")}
              </button>
            </p>

            {location.state?.google && !credential && (
              <p>اضغط Google لتأكيد الحساب، ثم أكمل بياناتك الدراسية.</p>
            )}
            {!credential && !sent && (
              <GoogleAccess
                onProfile={(data) => {
                  setCredential(data.credential);
                  setFullName(data.fullName || "");
                  setEmail(data.email);
                  setError("");
                }}
              />
            )}
            <form
              className="mt-7 space-y-4"
              onSubmit={handleSubmit}
              onChangeCapture={(event) => {
                const name = Object.keys(fieldIds).find((key) => fieldIds[key] === event.target.id);
                if (name)
                  setServerFieldErrors((previous) => {
                    const next = { ...previous };
                    delete next[name];
                    return next;
                  });
              }}
              noValidate
            >
              <fieldset hidden={sent} disabled={submitting || sent} className="space-y-5">
                <div data-signup-field>
                  {fieldError("fullName")}

                  <label htmlFor="fullName" className="mb-2 block text-sm font-medium text-ink">
                    {t("signup.fullNameLabel")}
                  </label>
                  <input
                    id="fullName"
                    {...fieldProps("fullName")}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t("signup.fullNamePlaceholder")}
                    className={fieldClass}
                  />
                </div>

                <div data-signup-field>
                  {fieldError("email")}

                  <label htmlFor="signupEmail" className="mb-2 block text-sm font-medium text-ink">
                    {t("signup.emailLabel")}
                  </label>
                  <input
                    readOnly={!!credential}
                    id="signupEmail"
                    {...fieldProps("email")}
                    autoComplete="email"
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={t("signup.emailPlaceholder")}
                    className={fieldClass}
                  />
                </div>

                <div hidden={!!credential} className={credential ? "hidden" : "grid gap-3 sm:grid-cols-2"}>
                  <div data-signup-field>
                    {fieldError("password")}

                    <label htmlFor="signupPassword" className="mb-2 block text-sm font-medium text-ink">
                      {t("signup.passwordLabel")}
                    </label>
                    <div className="relative">
                      <input
                        id="signupPassword"
                        {...fieldProps("password")}
                        autoComplete="new-password"
                        minLength={8}
                        type={showPassword ? "text" : "password"}
                        dir="ltr"
                        value={password}
                        onChange={(e) => changePassword(e, "password", setPassword)}
                        placeholder={t("signup.passwordPlaceholder")}
                        className={`${fieldClass} ps-14`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute end-1 top-0.5 grid h-11 w-11 place-items-center rounded-md text-ink-muted hover:bg-surface-alt"
                        aria-label={
                          showPassword
                            ? t("login.hidePassword", { ns: "auth" })
                            : t("login.showPassword", { ns: "auth" })
                        }
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-ink-muted">
                      8 أحرف على الأقل، بالإنجليزي مع أرقام ورموز، بدون مسافات.
                    </p>
                    <div className="mt-2 h-12">
                      {password ? (
                        <>
                          <div className="flex gap-1.5" aria-hidden="true">
                            <span className={`h-1.5 flex-1 rounded ${STRENGTH_TONE[strength]}`} />
                            <span
                              className={`h-1.5 flex-1 rounded ${
                                strength === "strong" || strength === "medium"
                                  ? STRENGTH_TONE[strength]
                                  : "bg-border-strong"
                              }`}
                            />
                            <span
                              className={`h-1.5 flex-1 rounded ${strength === "strong" ? STRENGTH_TONE.strong : "bg-border-strong"}`}
                            />
                          </div>
                          <p className="mt-1 text-xs text-ink-muted">
                            {t("signup.passwordStrength", {
                              strength: t(
                                `signup.strength${strength.charAt(0).toUpperCase()}${strength.slice(1)}`,
                              ),
                            })}
                          </p>
                        </>
                      ) : null}
                    </div>
                  </div>

                  <div data-signup-field>
                    {fieldError("confirmPassword")}

                    <label htmlFor="confirmPassword" className="mb-2 block text-sm font-medium text-ink">
                      {t("signup.confirmPasswordLabel")}
                    </label>
                    <input
                      id="confirmPassword"
                      {...fieldProps("confirmPassword")}
                      autoComplete="new-password"
                      type={showPassword ? "text" : "password"}
                      dir="ltr"
                      value={confirmPassword}
                      onChange={(e) => changePassword(e, "confirmPassword", setConfirmPassword)}
                      placeholder={t("signup.confirmPasswordPlaceholder")}
                      className={fieldClass}
                    />
                  </div>
                </div>

                <div data-signup-field>
                  {fieldError("birthDate")}

                  <label htmlFor="birthDate" className="mb-2 block text-sm font-medium text-ink">
                    تاريخ الميلاد
                  </label>
                  <input
                    id="birthDate"
                    {...fieldProps("birthDate")}
                    type="date"
                    dir="ltr"
                    value={birthDate}
                    onChange={(event) => setBirthDate(event.target.value)}
                    min="1900-01-01"
                    max={new Date().toISOString().slice(0, 10)}
                    className={fieldClass}
                    autoComplete="bday"
                    required
                  />
                </div>

                <div data-signup-field>
                  {fieldError("stream")}

                  <label htmlFor="stream" className="mb-2 block text-sm font-medium text-ink">
                    المسار الدراسي
                  </label>
                  <div className="relative">
                    <select
                      id="stream"
                      {...fieldProps("stream")}
                      value={stream}
                      onChange={(event) => setStream(event.target.value)}
                      className={`${fieldClass} appearance-none`}
                      required
                    >
                      <option value="">اختر مسارك الدراسي</option>
                      {academicStreams.slice(0, 4).map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      size={18}
                      className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-ink-muted"
                    />
                  </div>
                </div>

                <div data-signup-field>
                  {fieldError("schoolCode")}

                  <label htmlFor="schoolCode" className="mb-2 block text-sm font-medium text-ink">
                    {t("signup.schoolCodeLabel")}
                  </label>
                  <input
                    id="schoolCode"
                    {...fieldProps("schoolCode")}
                    value={schoolCode}
                    onChange={(e) => setSchoolCode(e.target.value)}
                    placeholder="ENS-123"
                    className={fieldClass}
                    dir="ltr"
                  />
                  <p className="mt-1 text-xs leading-5 text-ink-muted">
                    رمز خصم اختياري للمدارس المتعاقدة مع نبراس.
                  </p>
                </div>

                <div data-signup-field>
                  {fieldError("city")}

                  <label htmlFor="signupCity" className="mb-2 block text-sm font-medium">
                    المدينة
                  </label>
                  <select
                    id="signupCity"
                    {...fieldProps("city")}
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className={fieldClass}
                    required
                  >
                    <option value="">اختر مدينتك</option>
                    {palestinianCities.map((city) => (
                      <option key={city}>{city}</option>
                    ))}
                  </select>
                </div>

                <div data-signup-field>
                  {fieldError("agreed")}
                  <label className="flex items-start gap-3 text-sm text-ink-muted">
                    <input
                      id="signupAgreed"
                      {...fieldProps("agreed")}
                      type="checkbox"
                      checked={agreed}
                      onChange={(e) => setAgreed(e.target.checked)}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-border-strong aria-[invalid=true]:outline aria-[invalid=true]:outline-error text-primary focus:ring-primary/30"
                    />
                    <span>
                      {t("signup.agreePrefix")}{" "}
                      <button type="button" className="text-primary hover:underline">
                        {t("common:footer.termsOfService")}
                      </button>{" "}
                      {t("signup.agreeAnd")}{" "}
                      <button type="button" className="text-primary hover:underline">
                        {t("common:footer.privacyPolicy")}
                      </button>
                      {t("signup.agreeSuffix")}
                    </span>
                  </label>
                </div>
              </fieldset>
                {local && !sent && !credential && <p className="text-sm text-ink-muted">نسخة محلية للتجربة · ستدخل تلقائيًا بعد إنشاء حسابك دون رمز تحقق.</p>}
                {sent && (
                <div className="space-y-4">
                  <label>
                    أرسلنا رمزًا إلى {email} صالحًا لعشر دقائق
                    <input
                      className={fieldClass}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      aria-label="رمز التحقق"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={async () => {
                      setSubmitting(true);
                      setError("");
                      setNotice("");
                      try {
                        const result = await signup(values);
                        if (result.registered) return startSession(result);
                        setCode("");
                        setNotice("أرسلنا رمزًا جديدًا");
                      } catch (e) {
                        setError(e.message);
                      } finally {
                        setSubmitting(false);
                      }
                    }}
                  >
                    إعادة الإرسال بعد دقيقة
                  </button>
                  <button
                    className="ms-4"
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setSent(false);
                      setCode("");
                    }}
                  >
                    تعديل البيانات
                  </button>
                  <p role="status">{notice}</p>
                </div>
              )}
              {error ? (
                <p id={errorId} role="alert" className="text-sm text-error">
                  {error}
                </p>
              ) : null}

              <Button type="submit" fullWidth size="lg" disabled={submitting}>
                {submitting
                  ? t("signup.registrationInProgress")
                  : sent
                    ? "تأكيد وإنشاء حساب مجاني"
                    : credential
                      ? "إتمام التسجيل"
                      : local ? "إنشاء حساب مجاني" : "أرسل رمز التحقق"}{" "}
                <ArrowRight size={18} className="rtl:-scale-x-100" />
              </Button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
