import { useState, useEffect, useRef } from "react";
import DenominationIcon from "../components/DenominationIcon";
import { FAITH_CONSENT_INTRO, FAITH_CONSENT_USE, FAITH_CONSENT_WITHDRAW, FAITH_CONSENT_CHECKBOX } from "../data/consent";
import { useApp } from "../context/AppContext";
import { PROMPT_CATEGORIES, TRAITS_POOL, LOOKING_FOR_POOL, DENOMINATIONS } from "../data/profiles";
import { ChevronRight, ChevronLeft, Sparkles, Church, X, Check, Plus, Camera, ZoomIn, ZoomOut } from "lucide-react";
import AgapeCross from "../components/AgapeCross";
import LocationPicker from "../components/LocationPicker";
import PasswordInput from "../components/PasswordInput";
import { passwordProblem, isLeakedPassword, PASSWORD_HINT, LEAKED_MESSAGE } from "../utils/password";
import NumberField from "../components/NumberField";
import { ABOUT_MAX } from "../components/AboutMe";
import { downscaleDataUrl, savePhotoOriginals, submitSelfie } from "../services/api";
import SelfieCheck from "../components/SelfieCheck";
import { track } from "../services/posthog";
import { nativePlatform } from "../utils/native";
import { readFileAsDataUrl, coverCrop } from "../utils/photoCrop";
import { SHADOW_BTN } from "../styles/ui";

const STEPS = [
  "welcome",
  "phone",
  "verify",
  "password",
  "consent",
  "name",
  "birthday",
  "gender",
  "intent",
  "denomination",
  "email",
  "location",
  "distance",
  "whoAreYou",
  "traits",
  "photos",
  "selfie",
  "prompt_faith",
  "prompt_future",
  "prompt_aboutme",
  "about",
  "lifestyle",
];

const PROMPT_STEP_MAP = {
  prompt_faith: { category: "Faith", label: "Faith" },
  prompt_future: { category: "Future", label: "Future" },
  prompt_aboutme: { category: "About Me", label: "About Me" },
};

const COUNTRY_CODES = [
  { code: "+48", flag: "🇵🇱", name: "Poland" },
  { code: "+41", flag: "🇨🇭", name: "Switzerland" },
  { code: "+49", flag: "🇩🇪", name: "Germany" },
  { code: "+43", flag: "🇦🇹", name: "Austria" },
  { code: "+44", flag: "🇬🇧", name: "UK" },
  { code: "+33", flag: "🇫🇷", name: "France" },
  { code: "+39", flag: "🇮🇹", name: "Italy" },
  { code: "+34", flag: "🇪🇸", name: "Spain" },
  { code: "+1", flag: "🇺🇸", name: "USA" },
  { code: "+31", flag: "🇳🇱", name: "Netherlands" },
  { code: "+46", flag: "🇸🇪", name: "Sweden" },
  { code: "+47", flag: "🇳🇴", name: "Norway" },
  { code: "+45", flag: "🇩🇰", name: "Denmark" },
  { code: "+351", flag: "🇵🇹", name: "Portugal" },
  { code: "+420", flag: "🇨🇿", name: "Czechia" },
  { code: "+36", flag: "🇭🇺", name: "Hungary" },
  { code: "+40", flag: "🇷🇴", name: "Romania" },
  { code: "+359", flag: "🇧🇬", name: "Bulgaria" },
  { code: "+385", flag: "🇭🇷", name: "Croatia" },
  { code: "+421", flag: "🇸🇰", name: "Slovakia" },
  { code: "+386", flag: "🇸🇮", name: "Slovenia" },
  { code: "+370", flag: "🇱🇹", name: "Lithuania" },
  { code: "+371", flag: "🇱🇻", name: "Latvia" },
  { code: "+372", flag: "🇪🇪", name: "Estonia" },
];

const LIFESTYLE_CATEGORIES = [
  {
    label: "Exercise",
    options: ["Daily", "Almost daily", "Sometimes", "Never"],
  },
  {
    label: "Drinking",
    options: ["Not for me", "Sober curious", "On special occasions", "Socially", "Most nights"],
  },
  {
    label: "Smoking",
    options: ["Non-smoker", "Social smoker", "Smoker when drinking", "Smoker"],
  },
  {
    label: "Pets",
    options: ["Dog", "Cat", "Fish", "Bird", "Hamster", "Reptile", "No pets, but I love them", "Allergic", "Other", "Pet-free"],
  },
];

const DEV_TEST = false;
// Apple sign-in needs the Apple provider set up in Supabase (Authentication > Providers > Apple)
const APPLE_SIGN_IN_ENABLED = true;

// Country code to start phone fields with, from the device's time zone (Swiss phones get +41, Polish +48 ...)
const TZ_DIAL = {
  "Europe/Warsaw": "+48", "Europe/Zurich": "+41", "Europe/Berlin": "+49", "Europe/Vienna": "+43",
  "Europe/London": "+44", "Europe/Paris": "+33", "Europe/Rome": "+39", "Europe/Madrid": "+34",
  "Europe/Amsterdam": "+31", "Europe/Stockholm": "+46", "Europe/Oslo": "+47", "Europe/Copenhagen": "+45",
  "Europe/Lisbon": "+351", "Europe/Prague": "+420", "Europe/Budapest": "+36", "Europe/Bucharest": "+40",
  "Europe/Sofia": "+359",
};
const DEFAULT_DIAL = (() => {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    return TZ_DIAL[tz] || (tz.startsWith("America/") ? "+1" : "+48");
  } catch { return "+48"; }
})();
const LOGIN_METHOD_KEY = "agape_login_method";
const savedLoginMethod = () => { try { return localStorage.getItem(LOGIN_METHOD_KEY) === "phone" ? "phone" : "email"; } catch { return "email"; } };
const CROP_ASPECT = 3 / 4;

// "+46 070-123 45 67" -> "+46701234567": strip formatting and the trunk 0 many Europeans type after the country code
const normalizePhone = (raw) => {
  let s = String(raw || "").replace(/[^\d+]/g, "");
  if (!s.startsWith("+")) s = "+" + s;
  const cc = COUNTRY_CODES.map((c) => c.code).sort((a, b) => b.length - a.length).find((c) => s.startsWith(c));
  if (cc) s = cc + s.slice(cc.length).replace(/^0+/, "");
  return s;
};

const S = {
  bg: "#1A1612",
  card: "#252118",
  surface: "#2E281F",
  primary: "#B8912A",
  primarySoft: "rgba(184,145,42,0.15)",
  text: "#F5F0E8",
  sub: "#A39888",
  border: "#3D362B",
  white: "#FFFFFF",
};

const Wrap = ({ children, showBack = true, showProgress = true, step, goBack, progress }) => (
  <div style={{ minHeight: "100vh", background: S.bg, display: "flex", flexDirection: "column", maxWidth: 430, margin: "0 auto" }}>
    <div style={{ padding: "max(12px, env(safe-area-inset-top, 12px)) 20px 0", display: "flex", alignItems: "center", gap: 12 }}>
      {showBack && step > 0 ? (
        <button aria-label="Back" onClick={goBack} style={{ background: "none", border: "none", color: S.sub, padding: 4, cursor: "pointer" }}>
          <ChevronLeft size={24} />
        </button>
      ) : <div style={{ width: 32 }} />}
      {showProgress && (
        <div style={{ flex: 1, height: 3, background: S.border, borderRadius: 2 }}>
          <div style={{ height: "100%", width: `${progress}%`, background: S.primary, borderRadius: 2, transition: "width 0.4s ease" }} />
        </div>
      )}
      <div style={{ width: 32 }} />
    </div>
    <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "24px 24px 32px" }}>
      {children}
    </div>
  </div>
);

const BigBtn = ({ onClick, disabled, children, style }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    style={{
      width: "100%", padding: "18px", background: S.primary, color: "#000", borderRadius: 999,
      fontSize: 16, fontWeight: 700, border: "none", cursor: disabled ? "not-allowed" : "pointer",
      opacity: disabled ? 0.4 : 1, marginTop: "auto", letterSpacing: 0.2,
      fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", ...style,
    }}
  >
    {children}
  </button>
);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function ProviderButtons({ onGoogle, onApple, dark }) {
  const base = { width: "100%", padding: 14, borderRadius: 999, fontSize: 15, fontWeight: 700, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, width: "100%" }}>
      <button onClick={onGoogle} style={{ ...base, background: "#fff", color: "#1A1612", border: `1.5px solid ${dark ? "#3D362B" : "#D4C9B8"}` }}>
        <svg width={18} height={18} viewBox="0 0 24 24"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.2v3.1C3.2 21.3 7.3 24 12 24z"/><path fill="#FBBC05" d="M5.3 14.3c-.5-1.5-.5-3.1 0-4.6V6.6H1.2c-1.6 3.3-1.6 7.2 0 10.5l4.1-2.8z"/><path fill="#EA4335" d="M12 4.7c1.7 0 3.3.6 4.5 1.8l3.4-3.4C17.9 1.2 15.1 0 12 0 7.3 0 3.2 2.7 1.2 6.6l4.1 3.1c.9-2.9 3.6-5 6.7-5z"/></svg>
        Continue with Google
      </button>
      {APPLE_SIGN_IN_ENABLED && (
      <button onClick={onApple} style={{ ...base, background: "#000", color: "#fff", border: "1.5px solid #000" }}>
        <svg width={18} height={18} viewBox="0 0 24 24" fill="#fff"><path d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9-1.7 0-3.3 1-4.2 2.6-1.8 3.1-.5 7.8 1.3 10.3.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.4-.8 1.6 0 2 .8 3.4.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.8-1.1-2.8-4.2zM13.9 4.9c.7-.9 1.2-2.1 1.1-3.3-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.1.1 2.3-.6 3-1.5z"/></svg>
        Continue with Apple
      </button>
      )}
    </div>
  );
}

export default function Onboarding() {
  const { state, actions } = useApp();
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState("signup");
  const [countryCode, setCountryCode] = useState(DEFAULT_DIAL);
  const [phoneNum, setPhoneNum] = useState("");
  const [showCountryPicker, setShowCountryPicker] = useState(false);
  const [otpDigits, setOtpDigits] = useState(["", "", "", "", "", ""]);
  const [otpError, setOtpError] = useState("");
  const [signupError, setSignupError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [loginMethod, setLoginMethod] = useState(savedLoginMethod);
  const [loginPhone, setLoginPhone] = useState(() => (savedLoginMethod() === "phone" ? DEFAULT_DIAL : ""));
  // Switch the sign-in field between email and phone; a value of the wrong kind is cleared
  const chooseLoginMethod = (m) => {
    setLoginMethod(m);
    setLoginError("");
    setLoginPhone((v) => (m === "email" ? (v.includes("@") ? v : "") : (v.includes("@") || !v.trim() ? DEFAULT_DIAL : v)));
  };
  // Fill the sign-in field from another screen (after sign-up or a reset) and pick the matching tab
  const fillLogin = (v) => { setLoginMethod(v.includes("@") ? "email" : "phone"); setLoginPhone(v); };
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [faithConsent, setFaithConsent] = useState(false);
  const [customDenom, setCustomDenom] = useState("");
  const [showNameConfirm, setShowNameConfirm] = useState(false);
  const [promptSelections, setPromptSelections] = useState({
    Faith: { prompt: "", answer: "" },
    Future: { prompt: "", answer: "" },
    "About Me": { prompt: "", answer: "" },
  });
  const [editingAnswer, setEditingAnswer] = useState(false);
  const [form, setForm] = useState({
    selfie: null,
    selfiePose: "",
    name: "",
    birthDay: "",
    birthMonth: "",
    birthYear: "",
    gender: "",
    intent: "",
    denomination: "",
    email: "",
    job: "",
    school: "",
    location: "",
    locationLat: null,
    locationLng: null,
    traits: [],
    whoAreYou: [],
    maxDistance: 30,
    photos: [null, null, null, null, null, null],
    photoOriginals: [null, null, null, null, null, null],
    about: "",
    lifestyle: {},
  });

  const inputRef = useRef(null);
  const answerRef = useRef(null);
  const otpRefs = useRef([]);
  const photoInputRef = useRef(null);
  const [photoSlotIndex, setPhotoSlotIndex] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState("");
  const [cropImage, setCropImage] = useState(null);
  const [cropNatural, setCropNatural] = useState({ w: 1, h: 1 });
  const [cropScale, setCropScale] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const cropBoxRef = useRef(null);
  const [resetStep, setResetStep] = useState("phone");
  const [resetPhone, setResetPhone] = useState("");
  const [resetError, setResetError] = useState("");
  const [resendWait, setResendWait] = useState(0); // seconds until another reset email can be requested
  useEffect(() => {
    if (resendWait <= 0) return;
    const t = setTimeout(() => setResendWait((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendWait]);
  const [emailSignup, setEmailSignup] = useState({ email: "", password: "", confirm: "", error: "", checkInbox: false });

  // Signed in via Google/Apple/email but no profile yet: continue from the consent step
  useEffect(() => {
    if (!state.needsProfile) return;
    actions.getSessionUser().then((u) => {
      if (u?.email) setForm((f) => ({ ...f, email: f.email || u.email }));
      setMode("signup");
      setStep(STEPS.indexOf("consent"));
    });
  }, [state.needsProfile]);

  const startProvider = async (provider) => {
    setLoginError("");
    try { await actions.signInWithProvider(provider); }
    catch (err) { setLoginError(err.message); }
  };

  const handleEmailSignup = async () => {
    const { email, password, confirm } = emailSignup;
    if (!EMAIL_RE.test(email)) { setEmailSignup((s) => ({ ...s, error: "Enter a valid email address" })); return; }
    const pwProblem = passwordProblem(password);
    if (pwProblem) { setEmailSignup((s) => ({ ...s, error: pwProblem })); return; }
    if (password !== confirm) { setEmailSignup((s) => ({ ...s, error: "Passwords don't match" })); return; }
    setSubmitting(true);
    if (await isLeakedPassword(password)) { setEmailSignup((s) => ({ ...s, error: LEAKED_MESSAGE })); setSubmitting(false); return; }
    try {
      const res = await actions.signUpWithEmail(email.trim(), password);
      if (res.confirmed) {
        setForm((f) => ({ ...f, email: email.trim() }));
        setMode("signup");
        setStep(STEPS.indexOf("consent"));
      } else {
        setEmailSignup((s) => ({ ...s, checkInbox: true, error: "" }));
      }
    } catch (err) {
      setEmailSignup((s) => ({ ...s, error: err.message }));
    }
    setSubmitting(false);
  };

  const currentStep = STEPS[step];
  const phone = normalizePhone(countryCode + phoneNum);

  const calcAge = () => {
    const { birthDay, birthMonth, birthYear } = form;
    if (!birthDay || !birthMonth || !birthYear || birthYear.length < 4) return null;
    const d = parseInt(birthDay), m = parseInt(birthMonth), y = parseInt(birthYear);
    // the day, month and year must form a real calendar date (no 44.11.2000, no 31 February)
    if (!(d >= 1 && d <= 31 && m >= 1 && m <= 12 && y >= 1900)) return null;
    const probe = new Date(y, m - 1, d);
    if (probe.getFullYear() !== y || probe.getMonth() !== m - 1 || probe.getDate() !== d) return null;
    const today = new Date();
    if (probe > today) return null;
    let age = today.getFullYear() - y;
    if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age--;
    return age;
  };

  useEffect(() => {
    setTimeout(() => {
      if (inputRef.current) { inputRef.current.focus(); return; }
      document.getElementById("ob-pw1")?.focus();
    }, 150);
  }, [step]);

  const stepDir = useRef(1);
  const goNext = () => {
    if (step < STEPS.length - 1) {
      track("onboarding_step_completed", { step: STEPS[step], stepNumber: step });
      stepDir.current = 1;
      let next = step + 1;
      // Email already known (email or Google/Apple sign-up) — don't ask again
      if (STEPS[next] === "email" && EMAIL_RE.test(form.email)) next += 1;
      setStep(next);
      setEditingAnswer(false);
    } else {
      finishOnboarding();
    }
  };

  const goBack = () => {
    if (step > 0) { stepDir.current = -1; setStep(step - 1); }
  };

  // Only phone sign-ups are asked for an email. Email, Google and Apple accounts already have one,
  // so the step is passed over in whichever direction you were going. The account is checked, not
  // just the form, because the form can lose the email (e.g. after opening the confirmation link).
  const [emailStepReady, setEmailStepReady] = useState(false);
  useEffect(() => {
    if (STEPS[step] !== "email") { setEmailStepReady(false); return; }
    let live = true;
    actions.getSessionUser().then((u) => {
      if (!live) return;
      if (u?.email) {
        setForm((f) => ({ ...f, email: f.email || u.email }));
        setStep((s) => (STEPS[s] === "email" ? s + stepDir.current : s));
      } else {
        setEmailStepReady(true);
      }
    }).catch(() => { if (live) setEmailStepReady(true); });
    return () => { live = false; };
  }, [step]);

  const handleSendOtp = async () => {
    setSubmitting(true);
    setOtpError("");
    try {
      await actions.sendOtp(phone);
      goNext();
    } catch (err) {
      setOtpError(err.message);
    }
    setSubmitting(false);
  };

  const handleVerifyOtp = async (code) => {
    const codeToVerify = code || otpDigits.join("");
    if (codeToVerify.length !== 6) return;
    setSubmitting(true);
    setOtpError("");
    try {
      const { isNewUser } = await actions.verifyOtp(phone, codeToVerify);
      if (!isNewUser) return;
      goNext();
    } catch (err) {
      setOtpError(err.message);
    }
    setSubmitting(false);
  };

  const handleOtpDigitChange = (index, value, onComplete = handleVerifyOtp) => {
    if (value.length > 1) value = value.slice(-1);
    if (value && !/\d/.test(value)) return;
    const next = [...otpDigits];
    next[index] = value;
    setOtpDigits(next);
    if (value && index < 5) {
      setTimeout(() => otpRefs.current[index + 1]?.focus(), 0);
    }
    if (next.every(d => d !== "")) onComplete(next.join(""));
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const handleSetPassword = async () => {
    const pwProblem = passwordProblem(password);
    if (pwProblem) { setPasswordError(pwProblem); return; }
    if (password !== passwordConfirm) { setPasswordError("Passwords don't match"); return; }
    setSubmitting(true);
    setPasswordError("");
    if (await isLeakedPassword(password)) { setPasswordError(LEAKED_MESSAGE); setSubmitting(false); return; }
    try {
      await actions.setPassword(password);
      track("password_set");
      goNext();
    } catch (err) {
      track("password_set_failed", { error: err.message });
      setPasswordError(err.message);
    }
    setSubmitting(false);
  };

  useEffect(() => {
    if (currentStep !== "verify" || !("OTPCredential" in window)) return;
    const ac = new AbortController();
    navigator.credentials.get({ otp: { transport: ["sms"] }, signal: ac.signal })
      .then((otp) => {
        if (otp?.code) {
          const digits = otp.code.split("");
          setOtpDigits(digits);
          handleVerifyOtp(otp.code);
        }
      })
      .catch(() => {});
    return () => ac.abort();
  }, [currentStep]);

  const startCrop = (src) => {
    const img = new Image();
    img.onload = () => {
      setCropNatural({ w: img.naturalWidth, h: img.naturalHeight });
      setCropScale(1);
      setCropOffset({ x: 0, y: 0 });
      setCropImage(src);
    };
    img.src = src;
  };

  const handlePhotoUpload = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = "";
    if (!files.length || photoSlotIndex === null) return;
    if (files.length === 1) {
      startCrop(await readFileAsDataUrl(files[0]));
      return;
    }
    // Several photos at once: fill the tapped slot, then the next empty ones, centred.
    // Each can still be tapped afterwards to crop & scale it.
    const slots = [photoSlotIndex, ...form.photos.map((p, i) => (p ? null : i)).filter((i) => i !== null && i !== photoSlotIndex)];
    const picked = files.slice(0, slots.length);
    const added = await Promise.all(picked.map(async (file) => {
      try {
        const original = await readFileAsDataUrl(file);
        return { original, cropped: await coverCrop(original, S.bg) };
      } catch { return null; }
    }));
    setForm((f) => {
      const photos = [...f.photos];
      const photoOriginals = [...f.photoOriginals];
      added.forEach((a, k) => {
        if (!a) return;
        photos[slots[k]] = a.cropped;
        photoOriginals[slots[k]] = a.original;
      });
      return { ...f, photos, photoOriginals };
    });
    track("photos_added_multiple", { count: added.filter(Boolean).length, skipped: files.length - picked.length });
  };

  const openCropForExisting = (index) => {
    setPhotoSlotIndex(index);
    startCrop(form.photoOriginals[index] || form.photos[index]);
  };

  // zoom 1 = image covers the 3:4 box; minZoom = whole image visible
  const cropGeom = (zoom) => {
    const aspect = cropNatural.w / cropNatural.h;
    const wide = aspect > CROP_ASPECT;
    return {
      wPct: (wide ? aspect / CROP_ASPECT : 1) * 100 * zoom,
      hPct: (wide ? 1 : CROP_ASPECT / aspect) * 100 * zoom,
      minZoom: wide ? CROP_ASPECT / aspect : aspect / CROP_ASPECT,
    };
  };

  const clampOffset = (off, zoom) => {
    const box = cropBoxRef.current;
    if (!box) return off;
    const { wPct, hPct } = cropGeom(zoom);
    const maxX = Math.max(0, (box.clientWidth * wPct / 100 - box.clientWidth) / 2);
    const maxY = Math.max(0, (box.clientHeight * hPct / 100 - box.clientHeight) / 2);
    return { x: Math.min(maxX, Math.max(-maxX, off.x)), y: Math.min(maxY, Math.max(-maxY, off.y)) };
  };

  const setZoom = (z) => {
    const { minZoom } = cropGeom(1);
    const zoom = Math.min(3, Math.max(minZoom, z));
    setCropScale(zoom);
    setCropOffset((o) => clampOffset(o, zoom));
  };

  const confirmCrop = () => {
    const box = cropBoxRef.current;
    const outW = 900, outH = 1200;
    const k = outW / box.clientWidth;
    const { wPct, hPct } = cropGeom(cropScale);
    const iw = box.clientWidth * wPct / 100 * k;
    const ih = box.clientHeight * hPct / 100 * k;
    const dx = (outW - iw) / 2 + cropOffset.x * k;
    const dy = (outH - ih) / 2 + cropOffset.y * k;
    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    const img = new Image();
    img.onload = () => {
      ctx.fillStyle = S.bg;
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, dx, dy, iw, ih);
      const next = [...form.photos];
      next[photoSlotIndex] = canvas.toDataURL("image/jpeg", 0.85);
      const nextOriginals = [...form.photoOriginals];
      nextOriginals[photoSlotIndex] = cropImage;
      setForm({ ...form, photos: next, photoOriginals: nextOriginals });
      setCropImage(null);
    };
    img.src = cropImage;
  };

  const handleResetSendOtp = async () => {
    setSubmitting(true);
    setResetError("");
    try {
      if (resetPhone.includes("@")) {
        await actions.sendPasswordResetEmail(resetPhone.trim());
        setResendWait(60);
        setResetStep("emailSent");
        setSubmitting(false);
        return;
      }
      await actions.sendOtp(normalizePhone(resetPhone));
      setOtpDigits(["", "", "", "", "", ""]);
      setResetStep("code");
    } catch (err) {
      setResetError(err.message);
    }
    setSubmitting(false);
  };

  const handleResetVerify = async (code) => {
    const codeToVerify = code || otpDigits.join("");
    if (codeToVerify.length !== 6) return;
    setSubmitting(true);
    setResetError("");
    try {
      await actions.verifyOtpForReset(normalizePhone(resetPhone), codeToVerify);
      setPassword("");
      setPasswordConfirm("");
      setResetStep("password");
    } catch (err) {
      setResetError(err.message);
    }
    setSubmitting(false);
  };

  const handleResetPassword = async () => {
    const pwProblem = passwordProblem(password);
    if (pwProblem) { setResetError(pwProblem); return; }
    if (password !== passwordConfirm) { setResetError("Passwords don't match"); return; }
    setSubmitting(true);
    setResetError("");
    if (await isLeakedPassword(password)) { setResetError(LEAKED_MESSAGE); setSubmitting(false); return; }
    try {
      await actions.completePasswordReset(password);
      track("password_reset_success");
    } catch (err) {
      setResetError(err.message);
      setSubmitting(false);
    }
  };

  const finishOnboarding = async () => {
    setSubmitting(true);
    setSignupError("");
    if (DEV_TEST) { console.log("DEV_TEST: would register", form); setSubmitting(false); alert("Onboarding complete! (dev test mode — no API call)"); return; }
    try {
      const prompts = Object.values(promptSelections).filter(p => p.prompt && p.answer);
      const age = calcAge() || 25;

      await actions.register({
        phone,
        name: form.name,
        age,
        gender: form.gender,
        intent: form.intent || "date",
        denomination: form.denomination,
        email: form.email || null,
      });

      await actions.updateProfile({
        job: form.job || undefined,
        school: form.school || undefined,
        location: form.location || undefined,
        locationLat: form.locationLat ?? undefined,
        locationLng: form.locationLng ?? undefined,
        photos: form.photos.filter(Boolean),
        prompts,
        bio: form.about,
        interests: form.traits,
        traits: form.traits,
        whoAreYou: form.whoAreYou,
        lookingFor: form.whoAreYou,
        filters: {
          maxAge: 35,
          minAge: 18,
          maxDistance: form.maxDistance,
        },
        lifestyle: form.lifestyle,
        details: {
          ...(form.lifestyle.Exercise ? { exercise: form.lifestyle.Exercise } : {}),
          ...(form.lifestyle.Drinking ? { drinking: form.lifestyle.Drinking } : {}),
          ...(form.lifestyle.Smoking ? { smoking: form.lifestyle.Smoking } : {}),
          ...(form.lifestyle.Pets ? { pets: form.lifestyle.Pets } : {}),
        },
      });

      // The verification selfie goes to the team; if it fails, the review screen asks for it again
      if (form.selfie) { try { await submitSelfie(form.selfie, form.selfiePose); } catch (_) {} }

      // Keep the originals (aligned with the saved photos) so crops can be redone later — best effort
      try {
        const originals = [];
        for (let i = 0; i < form.photos.length; i++) {
          if (form.photos[i]) originals.push(await downscaleDataUrl(form.photoOriginals[i] || form.photos[i]));
        }
        await savePhotoOriginals(originals);
      } catch (_) {}
    } catch (err) {
      setSignupError(err.message);
      setSubmitting(false);
    }
  };

  const loginIsEmail = loginMethod === "email" || loginPhone.includes("@");

  const handleLoginSubmit = async () => {
    if (loginPhone.trim().length < 5 || loginPassword.length < 6) return;
    track("login_attempted", { method: loginIsEmail ? "email" : "phone" });
    setSubmitting(true);
    setLoginError("");
    try {
      const result = loginIsEmail
        ? await actions.loginWithEmail(loginPhone.trim(), loginPassword)
        : await actions.loginWithPhone(normalizePhone(loginPhone), loginPassword);
      try { localStorage.setItem(LOGIN_METHOD_KEY, loginIsEmail ? "email" : "phone"); } catch { /* private mode */ }
      if (result?.needsProfile) {
        setMode("signup");
        setStep(STEPS.indexOf("consent"));
        setSubmitting(false);
        return;
      }
      track("login_success", { method: "phone" });
    } catch (err) {
      track("login_failed", { error: err.message });
      setLoginError(err.message);
    }
    setSubmitting(false);
  };

  const selectGender = (g) => {
    track("onboarding_gender_selected", { gender: g });
    setForm({ ...form, gender: g });
    setTimeout(goNext, 300);
  };

  const selectDenomination = (d) => {
    if (d === "Different") return;
    track("onboarding_denomination_selected");
    setForm({ ...form, denomination: d });
    setTimeout(goNext, 300);
  };

  const toggleTrait = (trait, field) => {
    const adding = !form[field].includes(trait);
    if (adding) track("onboarding_trait_selected", { trait, field });
    setForm((prev) => ({
      ...prev,
      [field]: prev[field].includes(trait)
        ? prev[field].filter((t) => t !== trait)
        : prev[field].length < 8
        ? [...prev[field], trait]
        : prev[field],
    }));
  };

  const isPromptStep = currentStep?.startsWith("prompt_");
  const promptStepInfo = isPromptStep ? PROMPT_STEP_MAP[currentStep] : null;
  const currentPromptSelection = promptStepInfo ? promptSelections[promptStepInfo.category] : null;

  const canProceed = () => {
    switch (currentStep) {
      case "welcome": return true;
      case "consent": return faithConsent;

      case "name": return form.name.trim().length > 0;
      case "phone": return phoneNum.length >= 7;
      case "verify": return otpDigits.every(d => d !== "");
      case "password": return !passwordProblem(password) && password === passwordConfirm;
      case "birthday": {
        const age = calcAge();
        return age !== null && age >= 18 && age < 120;
      }
      case "gender": return form.gender !== "";
      case "intent": return form.intent !== "";
      case "denomination": return form.denomination !== "";
      case "email": return form.email.trim() === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email);
      case "location": return form.location.trim().length > 0;
      case "distance": return true;
      case "prompt_faith":
      case "prompt_future":
      case "prompt_aboutme": {
        const sel = promptSelections[promptStepInfo.category];
        return sel.prompt && sel.answer.trim().length > 0;
      }
      case "traits": return form.traits.length >= 3;
      case "whoAreYou": return form.whoAreYou.length >= 3;
      case "photos": return form.photos.filter(Boolean).length >= 1;
      case "selfie": return !!form.selfie;
      case "lifestyle": return LIFESTYLE_CATEGORIES.every((c) => !!form.lifestyle[c.label]);
      default: return true;
    }
  };

  const selectPromptForStep = (promptText) => {
    track("onboarding_prompt_selected", { category: promptStepInfo.category, prompt: promptText });
    const cat = promptStepInfo.category;
    setPromptSelections((prev) => ({
      ...prev,
      [cat]: { prompt: promptText, answer: prev[cat].answer },
    }));
    setEditingAnswer(true);
    setTimeout(() => answerRef.current?.focus(), 100);
  };

  const updatePromptAnswer = (value) => {
    const cat = promptStepInfo.category;
    setPromptSelections((prev) => ({
      ...prev,
      [cat]: { ...prev[cat], answer: value },
    }));
  };

  const clearPromptForStep = () => {
    const cat = promptStepInfo.category;
    setPromptSelections((prev) => ({
      ...prev,
      [cat]: { prompt: "", answer: "" },
    }));
    setEditingAnswer(false);
  };

  const progress = ((step) / (STEPS.length - 1)) * 100;

  const selectedCountry = COUNTRY_CODES.find(c => c.code === countryCode) || { code: countryCode, flag: "🌐", name: "Other" };

  const wrapProps = { step, goBack, progress };

  // ---- LOGIN ----
  if (mode === "login") {
    return (
      <div style={{ minHeight: "100vh", background: S.bg, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px 28px", maxWidth: 430, margin: "0 auto" }}>
        <img src="/logo.svg" alt="Agape" width={64} height={64} style={{ borderRadius: 16, display: "block" }} />
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginTop: 20, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Welcome back</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>Sign in with your phone number or email</p>
        <ProviderButtons onGoogle={() => startProvider("google")} onApple={() => startProvider("apple")} dark />
        <div style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", margin: "18px 0" }}>
          <div style={{ flex: 1, height: 1, background: S.border }} />
          <span style={{ fontSize: 12, color: S.sub, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>or</span>
          <div style={{ flex: 1, height: 1, background: S.border }} />
        </div>
        <div role="tablist" aria-label="Sign in with" style={{ display: "flex", width: "100%", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, padding: 4, marginBottom: 12, boxSizing: "border-box" }}>
          {[["email", "Email"], ["phone", "Phone number"]].map(([m, label]) => (
            <button
              key={m} role="tab" aria-selected={loginMethod === m}
              onClick={() => chooseLoginMethod(m)}
              style={{ flex: 1, padding: "12px 0", borderRadius: 9, border: "none", cursor: "pointer", fontSize: 16, fontWeight: 700, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", background: loginMethod === m ? S.primary : "transparent", color: loginMethod === m ? "#1A1612" : S.sub }}
            >{label}</button>
          ))}
        </div>
        <input
          key={loginMethod}
          type={loginMethod === "email" ? "email" : "tel"} inputMode={loginMethod === "email" ? "email" : "tel"}
          value={loginPhone} onChange={(e) => setLoginPhone(e.target.value)}
          placeholder={loginMethod === "email" ? "Your email" : "Phone number, e.g. +41 79 123 45 67"}
          aria-label={loginMethod === "email" ? "Email" : "Phone number"}
          style={{ width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", marginBottom: 10, boxSizing: "border-box" }}
          autoComplete={loginMethod === "email" ? "email" : "tel"} autoCapitalize="none" autoCorrect="off"
        />
        {loginMethod === "phone" && (
          <p style={{ color: S.sub, fontSize: 12.5, margin: "-4px 0 10px", alignSelf: "flex-start" }}>Signed up with email? Tap «Email» above.</p>
        )}
        <PasswordInput
          value={loginPassword} onChange={setLoginPassword}
          onKeyDown={(e) => e.key === "Enter" && handleLoginSubmit()}
          placeholder="Password"
          style={{ width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
          autoComplete="current-password"
          peek={false}
          iconColor={S.sub}
        />
        {loginError && <p style={{ color: "#e53e3e", fontSize: 14, marginTop: 8 }}>{loginError}</p>}
        <BigBtn onClick={handleLoginSubmit} disabled={submitting || loginPhone.trim().length < 5 || loginPassword.length < 6} style={{ marginTop: 24 }}>
          {submitting ? "Signing in…" : "Sign in"}
        </BigBtn>
        <button onClick={() => { track("forgot_password_tapped"); setMode("reset"); setResetStep("phone"); setResetPhone(loginPhone.trim() === DEFAULT_DIAL ? "" : loginPhone); setResetError(""); setLoginError(""); }} style={{ background: "none", border: "none", color: S.primary, fontSize: 14, fontWeight: 600, marginTop: 18, cursor: "pointer" }}>
          Forgot password?
        </button>
        <button onClick={() => { track("login_switch_to_signup"); setMode("signup"); setLoginError(""); }} style={{ background: "none", border: "none", color: S.sub, fontSize: 15, fontWeight: 600, marginTop: 8, cursor: "pointer" }}>
          Create an account instead
        </button>
      </div>
    );
  }

  // ---- EMAIL SIGN UP ----
  if (mode === "emailSignup") {
    const inputStyle = { width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxSizing: "border-box" };
    return (
      <div style={{ minHeight: "100vh", background: S.bg, display: "flex", flexDirection: "column", maxWidth: 430, margin: "0 auto" }}>
        <div style={{ padding: "max(12px, env(safe-area-inset-top, 12px)) 20px 0" }}>
          <button aria-label="Back" onClick={() => { setMode("signup"); setStep(0); }} style={{ background: "none", border: "none", color: S.sub, padding: 4, cursor: "pointer" }}>
            <ChevronLeft size={24} />
          </button>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "24px 28px 32px" }}>
          {emailSignup.checkInbox ? (
            <>
              <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Check your inbox</h2>
              <p style={{ color: S.sub, fontSize: 14, marginBottom: 28, lineHeight: 1.5 }}>We sent a confirmation link to <span style={{ color: S.text, fontWeight: 600 }}>{emailSignup.email}</span>. Open it, then come back and sign in.</p>
              <BigBtn onClick={() => { setMode("login"); fillLogin(emailSignup.email); }} style={{ marginTop: 0 }}>Go to sign in</BigBtn>
            </>
          ) : (
            <>
              <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Sign up with email</h2>
              <p style={{ color: S.sub, fontSize: 14, marginBottom: 24 }}>You'll use this to sign in</p>
              <input
                type="email" value={emailSignup.email}
                onChange={(e) => setEmailSignup((s) => ({ ...s, email: e.target.value, error: "" }))}
                placeholder="Email address" style={{ ...inputStyle, marginBottom: 10 }} autoComplete="email" autoCapitalize="none" autoFocus
              />
              <PasswordInput
                value={emailSignup.password} onChange={(v) => setEmailSignup((s) => ({ ...s, password: v, error: "" }))}
                placeholder="Password" style={{ ...inputStyle, marginBottom: 10 }} iconColor={S.sub}
              />
              <PasswordInput
                value={emailSignup.confirm} onChange={(v) => setEmailSignup((s) => ({ ...s, confirm: v, error: "" }))}
                onKeyDown={(e) => e.key === "Enter" && handleEmailSignup()}
                placeholder="Confirm password" style={inputStyle} iconColor={S.sub}
              />
              <p style={{ color: S.sub, fontSize: 13, marginTop: 8 }}>{emailSignup.password && passwordProblem(emailSignup.password) ? passwordProblem(emailSignup.password) : PASSWORD_HINT}</p>
              {emailSignup.error && <p style={{ color: "#e53e3e", fontSize: 14, marginTop: 10 }}>{emailSignup.error}</p>}
              <BigBtn onClick={handleEmailSignup} disabled={submitting || !emailSignup.email || !!passwordProblem(emailSignup.password) || emailSignup.password !== emailSignup.confirm}>
                {submitting ? "Creating account…" : "Continue"}
              </BigBtn>
            </>
          )}
        </div>
      </div>
    );
  }

  // ---- RESET PASSWORD ----
  if (mode === "reset") {
    const inputStyle = { width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" };
    return (
      <div style={{ minHeight: "100vh", background: S.bg, display: "flex", flexDirection: "column", maxWidth: 430, margin: "0 auto" }}>
        <div style={{ padding: "max(12px, env(safe-area-inset-top, 12px)) 20px 0" }}>
          <button aria-label="Back" onClick={() => { if (resetStep === "phone") { setMode("login"); } else { setResetStep(resetStep === "code" ? "phone" : "code"); } setResetError(""); }} style={{ background: "none", border: "none", color: S.sub, padding: 4, cursor: "pointer" }}>
            <ChevronLeft size={24} />
          </button>
        </div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", padding: "24px 28px 32px" }}>
          <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
            {resetStep === "phone" ? "Reset password" : resetStep === "code" ? "Enter your code" : resetStep === "emailSent" ? "Check your email" : "New password"}
          </h2>
          <p style={{ color: S.sub, fontSize: 14, marginBottom: 28, lineHeight: 1.5 }}>
            {resetStep === "phone" ? "Enter your phone number to get a code by SMS, or your email to get a reset link"
              : resetStep === "code" ? `Sent to ${resetPhone}`
              : resetStep === "emailSent" ? `If an Agape account uses ${resetPhone.trim()}, a reset link is on its way. It can take a minute, and it may land in your spam folder. Open it on this device to choose a new password.`
              : "Choose a new password for your account"}
          </p>

          {resetStep === "phone" && (
            <input
              type="text" inputMode="email" value={resetPhone} onChange={(e) => { setResetPhone(e.target.value); setResetError(""); }}
              onKeyDown={(e) => e.key === "Enter" && resetPhone.trim().length >= 5 && handleResetSendOtp()}
              placeholder="Phone number or email" style={{ ...inputStyle, boxSizing: "border-box" }} autoComplete="username" autoCapitalize="none" autoFocus
            />
          )}
          {resetStep === "emailSent" && (
            <>
              <BigBtn onClick={() => { setMode("login"); fillLogin(resetPhone.trim()); }} style={{ marginTop: 0 }}>Back to sign in</BigBtn>
              <button
                onClick={handleResetSendOtp}
                disabled={submitting || resendWait > 0}
                style={{ width: "100%", marginTop: 14, padding: "14px 0", background: "none", border: "none", color: resendWait > 0 ? S.sub : S.primary, fontSize: 15, fontWeight: 600, cursor: resendWait > 0 ? "default" : "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
              >
                {submitting ? "Sending…" : resendWait > 0 ? `Send again in ${resendWait}s` : "Nothing arrived? Send again"}
              </button>
              <button
                onClick={() => { setResetPhone(""); setResetError(""); setResetStep("phone"); }}
                style={{ width: "100%", padding: "10px 0", background: "none", border: "none", color: S.sub, fontSize: 14.5, fontWeight: 500, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
              >
                Signed up with your phone number? Get a code by SMS instead
              </button>
            </>
          )}

          {resetStep === "code" && (
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              {otpDigits.map((digit, i) => (
                <input
                  key={i}
                  ref={(el) => (otpRefs.current[i] = el)}
                  type="text" inputMode="numeric" maxLength={1} value={digit}
                  onChange={(e) => handleOtpDigitChange(i, e.target.value, handleResetVerify)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  onPaste={(e) => {
                    e.preventDefault();
                    const paste = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                    if (paste.length === 6) { setOtpDigits(paste.split("")); handleResetVerify(paste); }
                  }}
                  autoFocus={i === 0}
                  style={{
                    width: 48, height: 56, textAlign: "center", fontSize: 24, fontWeight: 700,
                    background: S.surface, border: `2px solid ${digit ? S.primary : S.border}`, borderRadius: 12,
                    color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
                  }}
                />
              ))}
            </div>
          )}

          {resetStep === "password" && (
            <>
              <PasswordInput
                value={password} onChange={(v) => { setPassword(v); setResetError(""); }}
                placeholder="New password" style={{ ...inputStyle, marginBottom: 10 }} autoFocus iconColor={S.sub}
              />
              <PasswordInput
                value={passwordConfirm} onChange={(v) => { setPasswordConfirm(v); setResetError(""); }}
                onKeyDown={(e) => e.key === "Enter" && handleResetPassword()}
                placeholder="Confirm new password" style={inputStyle} iconColor={S.sub}
              />
              <p style={{ color: S.sub, fontSize: 13, marginTop: 8 }}>{password && passwordProblem(password) ? passwordProblem(password) : PASSWORD_HINT}</p>
            </>
          )}

          {resetError && <p style={{ color: "#e53e3e", fontSize: 14, marginTop: 12, textAlign: "center" }}>{resetError}</p>}

          {resetStep === "code" && (
            <button onClick={handleResetSendOtp} style={{ background: "none", border: "none", color: S.primary, fontSize: 15, fontWeight: 600, cursor: "pointer", marginTop: 16 }}>
              Resend code
            </button>
          )}

          {resetStep === "phone" && (
            <BigBtn onClick={handleResetSendOtp} disabled={submitting || resetPhone.trim().length < 5}>
              {submitting ? "Sending…" : resetPhone.includes("@") ? "Send reset link" : "Send code"}
            </BigBtn>
          )}
          {resetStep === "code" && (
            <BigBtn onClick={() => handleResetVerify()} disabled={submitting || otpDigits.some((d) => d === "")}>
              {submitting ? "Verifying…" : "Verify"}
            </BigBtn>
          )}
          {resetStep === "password" && (
            <BigBtn onClick={handleResetPassword} disabled={submitting || !!passwordProblem(password) || password !== passwordConfirm}>
              {submitting ? "Saving…" : "Save new password"}
            </BigBtn>
          )}
        </div>
      </div>
    );
  }

  // ---- WELCOME ----
  if (currentStep === "welcome") {
    return (
      <div style={{ minHeight: "100vh", background: "#F5F0E8", display: "flex", flexDirection: "column", alignItems: "center", color: "#1A1612", maxWidth: 430, margin: "0 auto" }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding: "80px 28px 0" }}>
          <img src="/logo.svg" alt="Agape" width={96} height={96} style={{ borderRadius: 22, display: "block", boxShadow: "0 4px 24px rgba(0,0,0,0.08)" }} />
          <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.2em", textTransform: "uppercase", color: "#B8912A", marginTop: 8 }}>Faith + Love</p>
          <span style={{ fontSize: 48, fontWeight: 800, letterSpacing: -1, color: "#1A1612", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>agape</span>
          <p style={{ fontSize: 16, fontWeight: 800, letterSpacing: "0.08em", textTransform: "uppercase", color: "#B8912A", lineHeight: 1.4, textAlign: "center", marginTop: 8 }}>Created by Christians<br />for Christians</p>
        </div>
        <div style={{ padding: "0 28px 56px", width: "100%" }}>
          <div style={{ height: 1, background: "linear-gradient(to right, transparent, #B8912A, transparent)", marginBottom: 32 }} />
          <button onClick={() => { track("welcome_phone_tapped"); goNext(); }} style={{ width: "100%", padding: 16, background: "#B8912A", color: "#fff", borderRadius: 999, fontSize: 16, fontWeight: 700, border: "none", cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", marginBottom: 10 }}>
            Continue with phone
          </button>
          <ProviderButtons onGoogle={() => startProvider("google")} onApple={() => startProvider("apple")} />
          <button onClick={() => { track("welcome_email_tapped"); setEmailSignup({ email: "", password: "", confirm: "", error: "", checkInbox: false }); setMode("emailSignup"); }} style={{ width: "100%", marginTop: 10, padding: 16, background: "transparent", color: "#1A1612", border: "1.5px solid #D4C9B8", borderRadius: 999, fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
            Continue with email
          </button>
          {loginError && <p style={{ fontSize: 13, color: "#e53e3e", marginTop: 10, textAlign: "center" }}>{loginError}</p>}
          <button onClick={() => { track("welcome_sign_in_tapped"); setMode("login"); }} style={{ width: "100%", marginTop: 14, padding: 8, background: "none", color: "#8C857C", border: "none", fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
            Already have an account? <span style={{ color: "#B8912A" }}>Sign in</span>
          </button>
          <p style={{ fontSize: 11, color: "#8C857C", marginTop: 12, textAlign: "center" }}>By continuing you agree to our Terms of Service and Privacy Policy. You can read both any time under Me → Settings.</p>
        </div>
      </div>
    );
  }

  // ---- PHONE ----
  if (currentStep === "phone") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>My number is</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 24, lineHeight: 1.5 }}>
          We'll text you a verification code. Message and data rates may apply.
        </p>

        <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "0 6px 0 12px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, flexShrink: 0 }}>
            <span style={{ fontSize: 18 }}>{selectedCountry.flag}</span>
            <input
              type="tel"
              value={countryCode}
              onChange={(e) => setCountryCode("+" + e.target.value.replace(/\D/g, "").slice(0, 4))}
              onFocus={(e) => e.target.select()}
              aria-label="Country code"
              style={{ width: 58, padding: "14px 0", background: "transparent", border: "none", fontSize: 16, fontWeight: 600, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
            />
            <button
              onClick={() => setShowCountryPicker(!showCountryPicker)}
              aria-label="Choose country"
              style={{ background: "none", border: "none", color: S.sub, padding: 4, cursor: "pointer", display: "flex" }}
            >
              <ChevronRight size={16} style={{ transform: showCountryPicker ? "rotate(90deg)" : "none", transition: "transform 0.2s" }} />
            </button>
          </div>
          <input
            ref={inputRef}
            type="tel"
            value={phoneNum}
            onChange={(e) => setPhoneNum(e.target.value.replace(/[^\d\s]/g, ""))}
            onKeyDown={(e) => e.key === "Enter" && phoneNum.length >= 7 && handleSendOtp()}
            placeholder="Phone number"
            style={{ flex: 1, padding: "14px 16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
            autoComplete="tel"
            autoFocus
          />
        </div>

        {showCountryPicker && (
          <div style={{ background: S.surface, borderRadius: 12, border: `1px solid ${S.border}`, maxHeight: 200, overflowY: "auto", marginBottom: 16 }}>
            {COUNTRY_CODES.map((c) => (
              <button
                key={c.code}
                onClick={() => { setCountryCode(c.code); setShowCountryPicker(false); }}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", background: countryCode === c.code ? S.primarySoft : "transparent", border: "none", borderBottom: `1px solid ${S.border}`, color: S.text, fontSize: 16, cursor: "pointer", textAlign: "left", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
              >
                <span style={{ fontSize: 20 }}>{c.flag}</span>
                <span style={{ flex: 1 }}>{c.name}</span>
                <span style={{ color: S.sub }}>{c.code}</span>
              </button>
            ))}
            <p style={{ padding: "12px 16px", margin: 0, fontSize: 13, color: S.sub, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Country not listed? Just type your country code above.</p>
          </div>
        )}

        {otpError && <p style={{ color: "#e53e3e", fontSize: 14, marginTop: 8 }}>{otpError}</p>}

        <div style={{ marginTop: "auto" }}>
          <BigBtn onClick={handleSendOtp} disabled={submitting || phoneNum.replace(/\D/g, "").length < 6 || countryCode.length < 2}>
            {submitting ? "Sending…" : "Continue"}
          </BigBtn>
          {DEV_TEST && <button onClick={goNext} style={{ background: "none", border: "none", color: "#e53e3e", fontSize: 12, marginTop: 8, cursor: "pointer", textAlign: "center", width: "100%" }}>Skip (dev test)</button>}
        </div>
      </Wrap>
    );
  }

  // ---- VERIFY OTP ----
  if (currentStep === "verify") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Enter your code</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 32 }}>Sent to {phone}</p>

        <div style={{ display: "flex", gap: 10, justifyContent: "center", marginBottom: 24 }}>
          {otpDigits.map((digit, i) => (
            <input
              key={i}
              ref={(el) => (otpRefs.current[i] = el)}
              type="text"
              inputMode="numeric"
              maxLength={1}
              value={digit}
              onChange={(e) => handleOtpDigitChange(i, e.target.value)}
              onKeyDown={(e) => handleOtpKeyDown(i, e)}
              onPaste={(e) => {
                e.preventDefault();
                const paste = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
                if (paste.length === 6) {
                  const digits = paste.split("");
                  setOtpDigits(digits);
                  handleVerifyOtp(paste);
                }
              }}
              autoFocus={i === 0}
              style={{
                width: 48, height: 56, textAlign: "center", fontSize: 24, fontWeight: 700,
                background: S.surface, border: `2px solid ${digit ? S.primary : S.border}`, borderRadius: 12,
                color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
              }}
            />
          ))}
        </div>

        {otpError && <p style={{ color: "#e53e3e", fontSize: 14, textAlign: "center" }}>{otpError}</p>}

        <button onClick={() => { handleSendOtp(); }} style={{ background: "none", border: "none", color: S.primary, fontSize: 15, fontWeight: 600, cursor: "pointer", textAlign: "center", marginBottom: 8 }}>
          Resend
        </button>
        <button onClick={() => { setStep(step - 1); setOtpDigits(["", "", "", "", "", ""]); setOtpError(""); }} style={{ background: "none", border: "none", color: S.sub, fontSize: 14, cursor: "pointer", textAlign: "center" }}>
          Change number
        </button>

        <BigBtn onClick={() => handleVerifyOtp()} disabled={submitting || otpDigits.some(d => d === "")}>
          {submitting ? "Verifying…" : "Verify"}
        </BigBtn>
        {DEV_TEST && <button onClick={goNext} style={{ background: "none", border: "none", color: "#e53e3e", fontSize: 12, marginTop: 8, cursor: "pointer", textAlign: "center", width: "100%" }}>Skip (dev test)</button>}
      </Wrap>
    );
  }

  // ---- PASSWORD ----
  if (currentStep === "password") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Create a password</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 24 }}>You'll use this to sign in next time</p>
        <PasswordInput
          id="ob-pw1"
          value={password}
          onChange={(v) => { setPassword(v); setPasswordError(""); }}
          placeholder="Password"
          style={{ width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", marginBottom: 10 }}
          iconColor={S.sub}
        />
        <PasswordInput
          value={passwordConfirm}
          onChange={(v) => { setPasswordConfirm(v); setPasswordError(""); }}
          onKeyDown={(e) => e.key === "Enter" && canProceed() && handleSetPassword()}
          placeholder="Confirm password"
          style={{ width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
          iconColor={S.sub}
        />
        <p style={{ color: S.sub, fontSize: 13, marginTop: 8 }}>{password && passwordProblem(password) ? passwordProblem(password) : PASSWORD_HINT}</p>
        {passwordError && <p style={{ color: "#e53e3e", fontSize: 14, marginTop: 8 }}>{passwordError}</p>}
        <BigBtn onClick={handleSetPassword} disabled={submitting || !canProceed()}>
          {submitting ? "Setting password…" : "Continue"}
        </BigBtn>
        {DEV_TEST && <button onClick={goNext} style={{ background: "none", border: "none", color: "#e53e3e", fontSize: 12, marginTop: 8, cursor: "pointer", textAlign: "center", width: "100%" }}>Skip (dev test)</button>}
      </Wrap>
    );
  }

  // ---- FAITH CONSENT ----
  if (currentStep === "consent") {
    return (
      <Wrap {...wrapProps}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", flex: 1 }}>
          <Church size={40} style={{ color: S.primary, marginBottom: 16 }} />
          <h2 style={{ color: S.text, fontSize: 26, fontWeight: 800, marginBottom: 12, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Faith-Based Matching</h2>
          <p style={{ color: S.sub, fontSize: 14, lineHeight: 1.6, marginBottom: 12, maxWidth: 340 }}>{FAITH_CONSENT_INTRO}</p>
          <p style={{ color: S.sub, fontSize: 14, lineHeight: 1.6, marginBottom: 12, maxWidth: 340 }}>{FAITH_CONSENT_USE}</p>
          <p style={{ color: S.sub, fontSize: 13, lineHeight: 1.6, marginBottom: 24, maxWidth: 340 }}>{FAITH_CONSENT_WITHDRAW}</p>
          <button
            onClick={() => setFaithConsent(!faithConsent)}
            style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: 16, background: S.surface, borderRadius: 12, cursor: "pointer", border: `1.5px solid ${faithConsent ? S.primary : S.border}`, textAlign: "left", width: "100%", maxWidth: 360 }}
          >
            <div style={{ width: 22, height: 22, minWidth: 22, borderRadius: 6, border: `2px solid ${faithConsent ? S.primary : S.border}`, background: faithConsent ? S.primary : "transparent", display: "flex", alignItems: "center", justifyContent: "center", marginTop: 1 }}>
              {faithConsent && <Check size={14} color="#000" />}
            </div>
            <span style={{ fontSize: 14, lineHeight: 1.5, color: S.text }}>{FAITH_CONSENT_CHECKBOX}</span>
          </button>
        </div>
        <BigBtn onClick={goNext} disabled={!faithConsent}>Continue</BigBtn>
      </Wrap>
    );
  }

  // ---- NAME ----
  if (currentStep === "name") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>What's your first name?</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 24 }}>This is how it'll appear on your profile and you won't be able to change it</p>
        <input
          ref={inputRef}
          type="text" value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          onKeyDown={(e) => { if (e.key === "Enter" && form.name.trim()) setShowNameConfirm(true); }}
          placeholder="First name"
          style={{ width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 22, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
          autoFocus
        />
        <BigBtn onClick={() => setShowNameConfirm(true)} disabled={!form.name.trim()}>Continue</BigBtn>

        {showNameConfirm && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 999, padding: 16 }}>
            <div style={{ background: S.card, borderRadius: 20, padding: 24, width: "100%", maxWidth: 400 }}>
              <h3 style={{ color: S.text, fontSize: 20, fontWeight: 700, textAlign: "center", marginBottom: 8 }}>Is {form.name} your name?</h3>
              <p style={{ color: S.sub, fontSize: 14, textAlign: "center", marginBottom: 20 }}>You won't be able to change it later</p>
              <button onClick={() => { setShowNameConfirm(false); goNext(); }} style={{ width: "100%", padding: 16, background: S.primary, color: "#000", borderRadius: 999, fontSize: 16, fontWeight: 700, border: "none", cursor: "pointer", marginBottom: 10, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxShadow: SHADOW_BTN }}>
                Yes, that's my name
              </button>
              <button onClick={() => setShowNameConfirm(false)} style={{ width: "100%", padding: 16, background: "transparent", color: S.sub, borderRadius: 999, fontSize: 16, fontWeight: 600, border: `1.5px solid ${S.border}`, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
                Edit name
              </button>
            </div>
          </div>
        )}
      </Wrap>
    );
  }

  // ---- BIRTHDAY ----
  if (currentStep === "birthday") {
    const age = calcAge();
    const tooYoung = age !== null && age < 18;
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Your birthday</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 28 }}>Your profile shows your age, not your birthday</p>
        <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: S.sub, textAlign: "center", textTransform: "uppercase", letterSpacing: "0.05em" }}>Day</label>
            <input
              ref={inputRef}
              type="text" inputMode="numeric" maxLength={2} placeholder="DD" value={form.birthDay}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 2);
                setForm({ ...form, birthDay: v });
                if (v.length === 2) document.getElementById("ob-month")?.focus();
              }}
              style={{ width: "100%", padding: "14px 8px", textAlign: "center", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 24, fontWeight: 600, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxSizing: "border-box" }}
              autoFocus
            />
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: S.sub, textAlign: "center", textTransform: "uppercase", letterSpacing: "0.05em" }}>Month</label>
            <input
              id="ob-month"
              type="text" inputMode="numeric" maxLength={2} placeholder="MM" value={form.birthMonth}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 2);
                setForm({ ...form, birthMonth: v });
                if (v.length === 2) document.getElementById("ob-year")?.focus();
              }}
              style={{ width: "100%", padding: "14px 8px", textAlign: "center", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 24, fontWeight: 600, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxSizing: "border-box" }}
            />
          </div>
          <div style={{ flex: 1.3, display: "flex", flexDirection: "column", gap: 6 }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: S.sub, textAlign: "center", textTransform: "uppercase", letterSpacing: "0.05em" }}>Year</label>
            <input
              id="ob-year"
              type="text" inputMode="numeric" maxLength={4} placeholder="YYYY" value={form.birthYear}
              onChange={(e) => setForm({ ...form, birthYear: e.target.value.replace(/\D/g, "").slice(0, 4) })}
              style={{ width: "100%", padding: "14px 8px", textAlign: "center", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 24, fontWeight: 600, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxSizing: "border-box" }}
            />
          </div>
        </div>
        {age !== null && !tooYoung && <p style={{ color: S.sub, fontSize: 14, marginBottom: 8 }}>Age: {age}</p>}
        {tooYoung && <p style={{ color: "#e53e3e", fontSize: 14 }}>You must be at least 18 years old</p>}
        <BigBtn onClick={goNext} disabled={!canProceed()}>Continue</BigBtn>
      </Wrap>
    );
  }

  // ---- GENDER ----
  if (currentStep === "gender") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 24, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>I am a…</h2>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {[{ value: "male", label: "Man" }, { value: "female", label: "Woman" }].map((g) => (
            <button
              key={g.value}
              onClick={() => selectGender(g.value)}
              style={{
                padding: "20px 24px", background: form.gender === g.value ? S.primarySoft : S.surface,
                border: `2px solid ${form.gender === g.value ? S.primary : S.border}`, borderRadius: 14,
                fontSize: 18, fontWeight: 600, color: S.text, cursor: "pointer", textAlign: "left",
                display: "flex", alignItems: "center", justifyContent: "space-between",
                fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
              }}
            >
              {g.label}
              {form.gender === g.value && <Check size={20} style={{ color: S.primary }} />}
            </button>
          ))}
        </div>
      </Wrap>
    );
  }

  // ---- WHAT BRINGS YOU HERE ----
  if (currentStep === "intent") {
    const options = [
      { value: "date", label: "I want to date", hint: "Find a partner who shares your faith" },
      { value: "friends", label: "I want to meet friends", hint: "Christian friends near you, men and women" },
      { value: "both", label: "Both", hint: "Switch between the two any time" },
    ];
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>What brings you here?</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>You can change this later in your settings</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {options.map((o) => (
            <button
              key={o.value}
              onClick={() => { track("intent_selected", { intent: o.value }); setForm({ ...form, intent: o.value }); setTimeout(goNext, 250); }}
              style={{
                padding: "18px 22px", background: form.intent === o.value ? S.primarySoft : S.surface,
                border: `2px solid ${form.intent === o.value ? S.primary : S.border}`, borderRadius: 14,
                cursor: "pointer", textAlign: "left", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12,
                fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
              }}
            >
              <span>
                <span style={{ display: "block", fontSize: 18, fontWeight: 600, color: S.text }}>{o.label}</span>
                <span style={{ display: "block", fontSize: 13, color: S.sub, marginTop: 2 }}>{o.hint}</span>
              </span>
              {form.intent === o.value && <Check size={20} style={{ color: S.primary, flexShrink: 0 }} />}
            </button>
          ))}
        </div>
      </Wrap>
    );
  }

  // ---- DENOMINATION ----
  if (currentStep === "denomination") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>My denomination</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>This will show on your profile</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, overflowY: "auto" }}>
          {DENOMINATIONS.map((d) => (
            <button
              key={d}
              onClick={() => {
                if (d === "Different") return;
                selectDenomination(d);
              }}
              style={{
                padding: "18px 20px", background: form.denomination === d ? S.primarySoft : S.surface,
                border: `2px solid ${form.denomination === d ? S.primary : S.border}`, borderRadius: 12,
                fontSize: 16, fontWeight: 500, color: S.text, cursor: "pointer", textAlign: "left",
                display: "flex", alignItems: "center", gap: 12,
                fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
                borderStyle: d === "Different" && !customDenom ? "dashed" : "solid",
              }}
            >
              <DenominationIcon denomination={d} size={20} color={form.denomination === d ? S.primary : S.sub} />
              {d === "Different" ? (
                <input
                  type="text" value={customDenom}
                  onChange={(e) => { e.stopPropagation(); setCustomDenom(e.target.value); setForm({ ...form, denomination: e.target.value }); }}
                  onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && customDenom.trim()) { setForm({ ...form, denomination: customDenom.trim() }); setTimeout(goNext, 300); } }}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Other denomination…"
                  style={{ background: "transparent", border: "none", outline: "none", fontSize: 16, color: S.text, flex: 1, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
                />
              ) : (
                <span style={{ flex: 1 }}>{d}</span>
              )}
              {form.denomination === d && d !== "Different" && <Check size={18} style={{ color: S.primary }} />}
            </button>
          ))}
        </div>
        {customDenom.trim() && (
          <BigBtn onClick={() => { setForm({ ...form, denomination: customDenom.trim() }); setTimeout(goNext, 100); }}>
            Continue
          </BigBtn>
        )}
      </Wrap>
    );
  }

  // ---- EMAIL ----
  if (currentStep === "email") {
    if (!emailStepReady) return null; // checking whether the account already has an email
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Your email?</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 24 }}>Optional. Your phone number is enough to sign in; an email lets you reset your password and get receipts.</p>
        <input
          ref={inputRef}
          type="email" value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          onKeyDown={(e) => e.key === "Enter" && canProceed() && goNext()}
          placeholder="Email address"
          style={{ width: "100%", padding: "16px", background: S.surface, border: `1.5px solid ${S.border}`, borderRadius: 12, fontSize: 18, color: S.text, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
          autoComplete="email" autoFocus
        />
        <BigBtn onClick={goNext} disabled={!canProceed()}>{form.email.trim() ? "Continue" : "Skip for now"}</BigBtn>
      </Wrap>
    );
  }

  // ---- LOCATION ----
  if (currentStep === "location") {
    const requestGps = () => {
      setGpsLoading(true);
      setGpsError("");
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}&format=json`);
            const data = await res.json();
            const city = data.address?.city || data.address?.town || data.address?.village || data.address?.municipality || data.address?.county || "Near you";
            setForm({ ...form, location: city, locationLat: pos.coords.latitude, locationLng: pos.coords.longitude });
            setGpsLoading(false);
          } catch {
            setForm({ ...form, location: "Near you", locationLat: pos.coords.latitude, locationLng: pos.coords.longitude });
            setGpsLoading(false);
          }
        },
        () => {
          setGpsError("denied");
          setGpsLoading(false);
        },
        // The Android app only asks for the approximate location, which is all a town needs
        { enableHighAccuracy: nativePlatform !== "android", timeout: 10000 }
      );
    };

    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Where are you?</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 6 }}>This helps us find people near you</p>
        <p style={{ color: S.sub, fontSize: 12, marginBottom: 24, lineHeight: 1.5 }}>Your exact location is never shown — others only see it blurred to roughly 2 km.</p>

        {!gpsError && (
          <button
            onClick={requestGps}
            disabled={gpsLoading}
            style={{ width: "100%", padding: "18px", background: S.primarySoft, border: `2px solid ${S.primary}`, borderRadius: 14, fontSize: 16, fontWeight: 600, color: S.text, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", marginBottom: 16 }}
          >
            {gpsLoading ? "Getting location…" : "Use my current location"}
          </button>
        )}
        {gpsError && <p style={{ color: S.sub, fontSize: 13, marginBottom: 12 }}>Location permission denied. Search your city below.</p>}
        {form.location && (
          <p style={{ color: S.primary, fontSize: 15, fontWeight: 600, textAlign: "center", marginBottom: 12 }}>{form.location}</p>
        )}

        <p style={{ color: S.sub, fontSize: 13, textAlign: "center", marginBottom: 8 }}>or search your city</p>
        <div style={{ background: S.surface, borderRadius: 12, border: `1.5px solid ${S.border}`, padding: "4px 0", marginBottom: 16 }}>
          <LocationPicker
            value={form.location}
            onChange={(text) => setForm({ ...form, location: text, locationLat: null, locationLng: null })}
            onSelect={(item) => setForm({ ...form, location: item.city || item.display.split(",")[0], locationLat: item.lat, locationLng: item.lng })}
            placeholder="Search city…"
            className="onboarding-input"
            inputStyle={{ width: "100%", padding: "14px 16px", background: "transparent", color: S.text, border: "none", fontSize: 16, outline: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
            dropdownStyle={{ background: S.surface, border: `1px solid ${S.border}` }}
            itemStyle={{ color: S.text, borderBottomColor: S.border }}
          />
        </div>

        <BigBtn onClick={goNext} disabled={!form.location.trim()}>Continue</BigBtn>
      </Wrap>
    );
  }

  // ---- DISTANCE PREFERENCE ----
  if (currentStep === "distance") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 30, fontWeight: 800, marginBottom: 8, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Distance preference</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 40 }}>How far away are you willing to search?</p>
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
          <NumberField dark size="lg" ariaLabel="Maximum distance" unit="km" value={form.maxDistance} min={1} max={1000} onChange={(n) => setForm({ ...form, maxDistance: n })} />
        </div>
        <p style={{ color: S.sub, fontSize: 13, textAlign: "center", marginBottom: 32 }}>Type how far you would travel. You can change this any time.</p>
        <BigBtn onClick={goNext}>Continue</BigBtn>
      </Wrap>
    );
  }

  // ---- WHO ARE YOU (personality traits) ----
  if (currentStep === "whoAreYou") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>What describes you?</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>Pick 3-8 values that describe you. They show on your profile.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16, flex: 1, alignContent: "flex-start", overflowY: "auto" }}>
          {LOOKING_FOR_POOL.map((trait) => (
            <button
              key={trait}
              onClick={() => toggleTrait(trait, "whoAreYou")}
              style={{
                padding: "14px 18px", borderRadius: 999, fontSize: 16, fontWeight: 500, minHeight: 44, lineHeight: 1.2,
                border: `1.5px solid ${form.whoAreYou.includes(trait) ? S.primary : S.border}`,
                background: form.whoAreYou.includes(trait) ? S.primary : "transparent",
                color: form.whoAreYou.includes(trait) ? "#000" : S.text,
                cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
              }}
            >
              {trait}
            </button>
          ))}
        </div>
        <p style={{ color: S.sub, fontSize: 13, textAlign: "center", marginBottom: 8 }}>{form.whoAreYou.length}/8 selected</p>
        <BigBtn onClick={goNext} disabled={form.whoAreYou.length < 3}>Continue</BigBtn>
      </Wrap>
    );
  }

  // ---- INTERESTS ----
  if (currentStep === "traits") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>What are you into?</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>Pick 3-8 interests</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 16, flex: 1, alignContent: "flex-start", overflowY: "auto" }}>
          {TRAITS_POOL.map((trait) => (
            <button
              key={trait}
              onClick={() => toggleTrait(trait, "traits")}
              style={{
                padding: "14px 18px", borderRadius: 999, fontSize: 16, fontWeight: 500, minHeight: 44, lineHeight: 1.2,
                border: `1.5px solid ${form.traits.includes(trait) ? S.primary : S.border}`,
                background: form.traits.includes(trait) ? S.primary : "transparent",
                color: form.traits.includes(trait) ? "#000" : S.text,
                cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
              }}
            >
              {trait}
            </button>
          ))}
        </div>
        <p style={{ color: S.sub, fontSize: 13, textAlign: "center", marginBottom: 8 }}>{form.traits.length}/8 selected</p>
        <BigBtn onClick={goNext} disabled={form.traits.length < 3}>Continue</BigBtn>
      </Wrap>
    );
  }

  // ---- PHOTOS ----
  if (currentStep === "photos") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Add photos</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>Add at least 1 photo to continue. You can pick several at once.</p>
        <input type="file" accept="image/*" multiple ref={photoInputRef} style={{ display: "none" }} onChange={handlePhotoUpload} />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: 16 }}>
          {form.photos.map((photo, i) => (
            <div key={i} style={{ position: "relative" }}>
              <button
                onClick={() => {
                  if (photo) {
                    openCropForExisting(i);
                  } else {
                    setPhotoSlotIndex(i);
                    photoInputRef.current?.click();
                  }
                }}
                style={{
                  width: "100%", aspectRatio: "3/4", borderRadius: 12, border: `2px dashed ${photo ? "transparent" : i === 0 ? S.primary : S.border}`,
                  background: photo ? `url(${photo}) center/cover` : S.surface,
                  display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
                  gap: 4, cursor: "pointer", overflow: "hidden",
                }}
              >
                {!photo && (
                  <>
                    <Plus size={24} style={{ color: i === 0 ? S.primary : S.sub }} />
                    {i === 0 && !form.photos.some(Boolean) && <span style={{ fontSize: 10, color: S.primary, fontWeight: 600 }}>Required</span>}
                  </>
                )}
              </button>
              {photo && (
                <button aria-label="Remove photo"
                  onClick={(e) => { e.stopPropagation(); const next = [...form.photos]; next[i] = null; const nextO = [...form.photoOriginals]; nextO[i] = null; setForm({ ...form, photos: next, photoOriginals: nextO }); }}
                  style={{ position: "absolute", top: 6, right: 6, width: 26, height: 26, borderRadius: 999, background: "rgba(0,0,0,0.6)", display: "flex", alignItems: "center", justifyContent: "center", border: "none", cursor: "pointer", padding: 0 }}
                >
                  <X size={14} color="#fff" />
                </button>
              )}
            </div>
          ))}
        </div>
        <p style={{ color: S.sub, fontSize: 12, textAlign: "center", fontStyle: "italic", marginBottom: 16 }}>Tap a photo to crop & scale it</p>
        <BigBtn onClick={goNext} disabled={!form.photos.filter(Boolean).length}>Continue</BigBtn>

        {cropImage && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.92)", zIndex: 1000, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
            <p style={{ color: S.sub, fontSize: 13, marginBottom: 12 }}>Drag to reposition, use the slider to zoom</p>
            <div ref={cropBoxRef} style={{ width: "min(85vw, 380px)", aspectRatio: "3/4", borderRadius: 16, overflow: "hidden", position: "relative", touchAction: "none", background: S.bg }}
              onPointerDown={(e) => { setDragging(true); setDragStart({ x: e.clientX - cropOffset.x, y: e.clientY - cropOffset.y }); e.currentTarget.setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { if (!dragging) return; setCropOffset(clampOffset({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y }, cropScale)); }}
              onPointerUp={() => setDragging(false)}
              onPointerCancel={() => setDragging(false)}
              onWheel={(e) => setZoom(cropScale - e.deltaY * 0.002)}
            >
              <img
                src={cropImage}
                alt=""
                draggable={false}
                style={{
                  position: "absolute",
                  left: `calc(50% + ${cropOffset.x}px)`, top: `calc(50% + ${cropOffset.y}px)`,
                  width: `${cropGeom(cropScale).wPct}%`, height: `${cropGeom(cropScale).hPct}%`, maxWidth: "none",
                  transform: "translate(-50%, -50%)", userSelect: "none", pointerEvents: "none",
                }}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 20 }}>
              <button aria-label="Zoom out" onClick={() => setZoom(cropScale - 0.1)} style={{ background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 999, width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <ZoomOut size={22} color="#fff" />
              </button>
              <input
                type="range"
                min={Math.round(cropGeom(1).minZoom * 100)} max={300}
                value={Math.round(cropScale * 100)}
                onChange={(e) => setZoom(parseInt(e.target.value) / 100)}
                style={{ width: 140, accentColor: S.primary }}
              />
              <button aria-label="Zoom in" onClick={() => setZoom(cropScale + 0.1)} style={{ background: "rgba(255,255,255,0.15)", border: "none", borderRadius: 999, width: 44, height: 44, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <ZoomIn size={22} color="#fff" />
              </button>
            </div>

            <div style={{ display: "flex", gap: 16, marginTop: 24 }}>
              <button onClick={() => setCropImage(null)} style={{ padding: "16px 32px", borderRadius: 999, background: "rgba(255,255,255,0.15)", border: "none", color: "#fff", fontSize: 16, fontWeight: 600, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
                Cancel
              </button>
              <button onClick={confirmCrop} style={{ padding: "16px 32px", borderRadius: 999, background: S.primary, border: "none", color: "#000", fontSize: 16, fontWeight: 700, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxShadow: SHADOW_BTN }}>
                Save
              </button>
            </div>
          </div>
        )}
      </Wrap>
    );
  }

  // ---- SELFIE (checked by a person before the profile goes live) ----
  if (currentStep === "selfie") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4 }}>Verify it's you</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20, lineHeight: 1.5 }}>
          Take a quick selfie doing the pose below. A person on our team compares it with your photos before your profile goes live, so everyone on agape knows the people they meet are real.
        </p>
        <SelfieCheck
          theme="dark"
          submitLabel="Use this selfie"
          busyLabel="One moment…"
          onSubmit={(shot, pose) => { setForm((f) => ({ ...f, selfie: shot, selfiePose: pose })); goNext(); }}
        />
      </Wrap>
    );
  }

  // ---- PROMPTS ----
  if (isPromptStep) {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>{promptStepInfo.label}</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>Pick a prompt and write your answer</p>

        {currentPromptSelection.prompt ? (
          <div style={{ background: S.surface, borderRadius: 14, padding: 16, marginBottom: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
              <span style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3, color: S.sub }}>{currentPromptSelection.prompt}</span>
              <button aria-label="Remove answer" onClick={clearPromptForStep} style={{ background: "none", border: "none", color: S.sub, padding: 2, cursor: "pointer" }}>
                <X size={16} />
              </button>
            </div>
            <textarea
              ref={answerRef}
              value={currentPromptSelection.answer}
              onChange={(e) => updatePromptAnswer(e.target.value)}
              placeholder="Your answer…"
              maxLength={250}
              rows={3}
              style={{ width: "100%", background: "transparent", border: "none", outline: "none", fontSize: 16, lineHeight: 1.5, color: S.text, resize: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
              autoFocus={editingAnswer}
            />
          </div>
        ) : (
          <div style={{ flex: 1, overflowY: "auto", maxHeight: "55vh" }}>
            {PROMPT_CATEGORIES[promptStepInfo.category]?.map((prompt) => (
              <button
                key={prompt}
                onClick={() => selectPromptForStep(prompt)}
                style={{
                  display: "block", width: "100%", textAlign: "left", padding: "18px 0",
                  fontSize: 17, fontWeight: 500, color: S.text, borderBottom: `1px solid ${S.border}`,
                  background: "none", border: "none", borderBottom: `1px solid ${S.border}`, cursor: "pointer",
                  fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
                }}
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <div style={{ marginTop: 16, flexShrink: 0 }}>
          <BigBtn onClick={goNext} disabled={!canProceed()}>Continue</BigBtn>
        </div>
      </Wrap>
    );
  }

  // ---- ABOUT ME (optional, can be added later in the profile) ----
  if (currentStep === "about") {
    const written = form.about.trim().length > 0;
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>In your own words</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 20 }}>Write a few lines about yourself. People read it first on your profile.</p>
        <div style={{ background: S.surface, borderRadius: 14, padding: 16 }}>
          <textarea
            ref={inputRef}
            value={form.about}
            onChange={(e) => setForm({ ...form, about: e.target.value })}
            placeholder="What you enjoy, what your faith means to you, who you hope to meet…"
            aria-label="About me"
            maxLength={ABOUT_MAX}
            rows={7}
            style={{ width: "100%", background: "transparent", border: "none", outline: "none", fontSize: 16, lineHeight: 1.5, color: S.text, resize: "none", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}
          />
        </div>
        <p style={{ color: S.sub, fontSize: 12, textAlign: "right", margin: "6px 0 0" }}>{form.about.length}/{ABOUT_MAX}</p>
        <div style={{ marginTop: "auto", paddingTop: 16, flexShrink: 0 }}>
          <BigBtn onClick={goNext}>{written ? "Continue" : "Skip for now"}</BigBtn>
          {!written && <p style={{ color: S.sub, fontSize: 12, textAlign: "center", margin: "8px 0 0" }}>You can add it later in your profile</p>}
        </div>
      </Wrap>
    );
  }

  // ---- LIFESTYLE ----
  if (currentStep === "lifestyle") {
    return (
      <Wrap {...wrapProps}>
        <h2 style={{ color: S.text, fontSize: 28, fontWeight: 800, marginBottom: 4, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>Lifestyle</h2>
        <p style={{ color: S.sub, fontSize: 14, marginBottom: 24 }}>Help others get to know you better</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, flex: 1, overflowY: "auto" }}>
          {LIFESTYLE_CATEGORIES.map((cat) => (
            <div key={cat.label}>
              <p style={{ color: S.sub, fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>{cat.label}</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {cat.options.map((opt) => (
                  <button
                    key={opt}
                    onClick={() => setForm({ ...form, lifestyle: { ...form.lifestyle, [cat.label]: form.lifestyle[cat.label] === opt ? undefined : opt } })}
                    style={{
                      padding: "13px 16px", borderRadius: 999, fontSize: 15, fontWeight: 500, minHeight: 44, lineHeight: 1.2,
                      border: `1.5px solid ${form.lifestyle[cat.label] === opt ? S.primary : S.border}`,
                      background: form.lifestyle[cat.label] === opt ? S.primary : "transparent",
                      color: form.lifestyle[cat.label] === opt ? "#000" : S.text,
                      cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
                    }}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        {signupError && <p style={{ color: "#e53e3e", fontSize: 14, marginTop: 8, textAlign: "center" }}>{signupError}</p>}
        {!canProceed() && <p style={{ color: S.sub, fontSize: 12, textAlign: "center", margin: "8px 0 0" }}>Answer all four to continue</p>}
        <BigBtn onClick={finishOnboarding} disabled={submitting || !canProceed()}>
          {submitting ? "Creating your profile…" : "Start matching"}
        </BigBtn>
      </Wrap>
    );
  }

  return null;
}
