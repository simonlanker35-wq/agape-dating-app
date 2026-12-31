import { useState, useRef, useEffect } from "react";
import AboutMeEditor from "../components/AboutMeEditor";
import DenominationIcon from "../components/DenominationIcon";
import { initialsAvatar } from "../utils/avatar";
import { useApp } from "../context/AppContext";
import { pressable } from "../utils/a11y";
import { readFileAsDataUrl, coverCrop } from "../utils/photoCrop";
import { compressPhoto, sendTestPush, getPhotoOriginals, savePhotoOriginals, downscaleDataUrl, uploadMedia, deleteAccount } from "../services/api";
import { PROMPT_CATEGORIES, TRAITS_POOL, LOOKING_FOR_POOL, DETAIL_FIELDS } from "../data/profiles";
import { SHADOW, SHADOW_BTN } from "../styles/ui";

// Most profile photos a member can have (sign-up has the same six slots)
const MAX_PHOTOS = 6;

// Details editable on the profile page (lifestyle ones are answered in onboarding and required there)
const DETAIL_ROWS = [
  { label: "Children", keys: ["wantsChildren", "hasChildren"] },
  { label: "Looking for", keys: ["lookingFor"] },
  { label: "Church attendance", keys: ["churchAttendance"] },
  { label: "Prayer", keys: ["prayer"] },
  { label: "Education", keys: ["education"] },
  { label: "Open to relocating", keys: ["relocate"] },
];
const DETAIL_WEIGHTS = { wantsChildren: 4, hasChildren: 3, lookingFor: 3, churchAttendance: 3, prayer: 3, education: 2, relocate: 2 };

// Profile completeness: photos 30, prompts 30, interests 10, location 5, denomination 5, details 20 = 100
function computeCompleteness(u) {
  const photos = (u.photos || []).filter(Boolean).length;
  const prompts = (u.prompts || []).filter((p) => p.prompt && (p.answer || p.voice?.url)).length;
  const interests = (u.interests || []).length;
  const details = u.details || {};
  const missing = [];
  let pct = 0;
  if (photos >= 1) pct += 15; else missing.push({ key: "photo", label: "Add your first photo", target: "photos" });
  pct += Math.min(3, Math.max(0, photos - 1)) * 5;
  if (photos > 0 && photos < 4) missing.push({ key: "photos", label: `Add ${4 - photos} more photo${4 - photos === 1 ? "" : "s"}`, target: "photos" });
  pct += Math.min(3, prompts) * 10;
  if (prompts < 3) missing.push({ key: "prompts", label: prompts === 0 ? "Answer a prompt" : `Answer ${3 - prompts} more prompt${3 - prompts === 1 ? "" : "s"}`, target: "prompts" });
  if (interests >= 3) pct += 10; else missing.push({ key: "interests", label: "Pick at least 3 interests", target: "interests" });
  if (u.location?.city) pct += 5; else missing.push({ key: "location", label: "Set your location", target: "location" });
  if (u.denomination) pct += 5; else missing.push({ key: "denomination", label: "Add your denomination", target: "denomination" });
  for (const row of DETAIL_ROWS) {
    const unanswered = row.keys.filter((k) => !details[k]);
    for (const k of row.keys) if (details[k]) pct += DETAIL_WEIGHTS[k] || 0;
    if (unanswered.length) missing.push({ key: row.label, label: row.label, target: "detail", row });
  }
  return { pct: Math.min(100, Math.round(pct)), missing };
}
import AgapeCross from "../components/AgapeCross";
import LocationPicker from "../components/LocationPicker";
import NumberField from "../components/NumberField";
import VerifiedBadge from "../components/VerifiedBadge";
import VerifyCard from "../components/VerifyCard";
import ProfileSheet from "../components/ProfileSheet";
import FilterSheet from "../components/FilterSheet";
import AudioPlayer from "../components/AudioPlayer";
import VoiceRecorder from "../components/VoiceRecorder";
import { extForMime } from "../services/media";
import { redirectToCheckout, getSubscriptionStatus, cancelSubscription, resumeSubscription, restorePurchases } from "../services/stripe";
import { isNative, offersPlus, openWebPage, IDEAS_URL } from "../utils/native";
import { PRIVACY_POLICY, PRIVACY_UPDATED } from "../data/privacyPolicy";
import { getDovesRemaining } from "../services/limits";
import * as api from "../services/api";
import { resetTours } from "../components/TutorialOverlay";
import { track } from "../services/posthog";
import { enablePush, disablePush, isPushEnabled, isPushSupported, getPermission, needsHomeScreenInstall } from "../services/push";

const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF", sent: "#111111" };
const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "'Lora', Georgia, serif";

const si = (d, size = 18) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
const I = {
  heart:     si(<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>),
  heartFill: si(<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" fill={C.sub}/>),
  dove:      si(<><path d="M18 2c-2 0-3.5 1-4 2.5L12 10l-4-4-4 2 6 6-2 4 4-2 4.5-4.5C18 10 20 8 20 5c0-1.5-.5-3-2-3z"/><path d="M2 22l4-4"/></>),
  msg:       si(<><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></>),
  pray:      si(<><path d="M12 2v4M8 6l1.5 3M16 6l-1.5 3M9.5 9h5l1 6h-7l1-6zM10 15v5M14 15v5"/></>),
  check:     si(<><polyline points="20 6 9 17 4 12"/></>),
  mapPin:    si(<><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></>),
  eye:       si(<><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></>),
  cross:     si(<><path d="M12 2v20M7 7h10"/></>),
  globe:     si(<><circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></>),
  ban:       si(<><circle cx="12" cy="12" r="10"/><path d="M4.93 4.93l14.14 14.14"/></>),
  flag:      si(<><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></>),
  pause:     si(<><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></>),
  mail:      si(<><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22 6 12 13 2 6"/></>),
  bug:       si(<><path d="M8 2l1.88 1.88M16 2l-1.88 1.88M9 7.13v-1a3 3 0 0 1 6 0v1"/><path d="M5 10H3M21 10h-2M5 14H3M21 14h-2"/><rect x="7" y="7" width="10" height="13" rx="2"/></>),
  bulb:      si(<><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></>),
  star:      si(<><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></>),
  user:      si(<><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></>),
  phone:     si(<><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></>),
  cake:      si(<><path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3M12 8v3M17 8v3"/><path d="M7 4h.01M12 4h.01M17 4h.01"/></>),
  bell:      si(<><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></>),
  lock:      si(<><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></>),
  shield:    si(<><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></>),
  list:      si(<><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></>),
  sparkle:   si(<><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill={C.primary} stroke={C.primary}/></>),
  card:      si(<><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></>),
  file:      si(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></>),
  keyhole:   si(<><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/><circle cx="12" cy="16" r="1"/></>),
  logout:    si(<><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></>),
  trash:     si(<><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></>),
};

function BackIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

// visual=true draws the switch only, for rows where the whole row is the tap target
function Toggle({ on, onToggle, visual = false }) {
  const Tag = visual ? "span" : "button";
  return (
    <Tag
      {...(visual ? { "aria-hidden": true } : { onClick: onToggle, role: "switch", "aria-checked": !!on })}
      style={{
        display: "block",
        position: "relative",
        flexShrink: 0,
        width: 44,
        height: 26,
        borderRadius: 13,
        background: on ? C.primary : C.border,
        border: "none",
        cursor: "pointer",
        transition: "all 0.2s",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 4,
          left: on ? 23 : 3,
          width: 18,
          height: 18,
          borderRadius: "50%",
          background: "white",
          boxShadow: "0 1px 3px rgba(0,0,0,0.2)",
          transition: "all 0.2s",
        }}
      />
    </Tag>
  );
}

function SettingsRow({ icon, label, sub, onPress, danger, toggle }) {
  const inner = (
    <>
      <span style={{ fontSize: 18, width: 28, textAlign: "center", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 14, fontWeight: 500, color: danger ? "#EF4444" : C.text, margin: 0 }}>{label}</p>
        {sub && <p style={{ fontSize: 12, color: C.sub, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</p>}
      </div>
      {toggle ? (
        <Toggle on={toggle.on} visual />
      ) : (
        <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2}>
          <polyline points="9 18 15 12 9 6" />
        </svg>
      )}
    </>
  );

  // The whole row flips the switch, not just the small switch on the right
  if (toggle) {
    return (
      <button
        role="switch" aria-checked={!!toggle.on} aria-label={label}
        onClick={toggle.onToggle}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", background: "none", border: "none", borderBottom: `1px solid ${C.border}`, textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}
      >
        {inner}
      </button>
    );
  }

  return (
    <button
      onClick={onPress}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        gap: 12,
        padding: "14px 16px",
        borderBottom: `1px solid ${C.border}`,
        background: "none",
        border: "none",
        borderBottomStyle: "solid",
        borderBottomWidth: 1,
        borderBottomColor: C.border,
        cursor: "pointer",
        textAlign: "left",
      }}
    >
      {inner}
    </button>
  );
}

const PLANS = [
  { name: "1 Month", price: "CHF 14.99", period: "/month", priceId: "price_1UF5K3CBLGZ7l0PdrdfmSFjw", popular: false, billing: "monthly" },
  { name: "6 Months", price: "CHF 9.99", period: "/month", priceId: "price_1UF5LtCBLGZ7l0Pday9S7emI", popular: true, billing: "every 6 months" },
  { name: "12 Months", price: "CHF 6.99", period: "/month", priceId: "price_1UF5McCBLGZ7l0PdmGpUGONs", popular: false, billing: "annually" },
];

const fmtDate = (unix) => new Date(unix * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

// Active subscription: which plan, when it was bought, when it renews or ends, and a way to stop or keep it
// The invite link with copy and share, and how many friends came through it
// Opens the public ideas board on agapeapp.net
function IdeasCard({ source }) {
  return (
    <button onClick={() => { track("ideas_board_opened", { source }); openWebPage(IDEAS_URL); }}
      style={{ width: "100%", flexShrink: 0, borderRadius: 16, border: "1px solid #EFE3C4", background: C.primarySoft, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer", fontFamily: FONT }}>
      <span style={{ width: 38, height: 38, borderRadius: "50%", background: C.primary, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <svg width={19} height={19} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18h6M10 22h4" /><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z" /></svg>
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.text }}>What should we build next?</span>
        <span style={{ display: "block", fontSize: 12.5, color: "#6F6A62", marginTop: 2, lineHeight: 1.4 }}>Vote for an idea or add your own</span>
      </span>
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth={2.4} aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
    </button>
  );
}

function InviteSection({ user }) {
  const link = api.inviteLink(user?.referralCode);
  const [copied, setCopied] = useState(false);
  const text = `Join me on Agape, the Christian dating and friendship app. Sign up with my link and we both get 7 days of Agape+: ${link}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); track("invite_link_copied"); } catch (_) {}
  };
  const share = async () => {
    track("invite_link_shared");
    if (navigator.share) { try { await navigator.share({ title: "Agape", text, url: link }); } catch (_) {} }
    else copy();
  };
  if (!link) {
    return <p style={{ fontSize: 14, color: C.sub, padding: 4 }}>Your invite link is being prepared. Check back in a moment.</p>;
  }
  return (
    <div>
      <div style={{ borderRadius: 16, padding: 18, background: C.primary, color: "white", marginBottom: 12 }}>
        <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", opacity: 0.7, margin: "0 0 4px" }}>Bring a friend</p>
        <p style={{ fontSize: 19, fontWeight: 700, lineHeight: 1.3, margin: "0 0 6px" }}>Every friend who joins with your link gives you both 7 days of Agape+</p>
        <p style={{ fontSize: 13, opacity: 0.8, margin: 0 }}>15 likes a day, 3 Doves a week, see everyone who likes you. The days add up with every friend.</p>
      </div>
      <div style={{ borderRadius: 16, background: C.card, padding: 14, marginBottom: 12 }}>
        <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, margin: "0 0 6px" }}>Your link</p>
        <p style={{ fontSize: 14, color: C.text, wordBreak: "break-all", margin: "0 0 12px", fontFamily: "monospace" }}>{link}</p>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={copy} style={{ flex: 1, padding: "12px 0", borderRadius: 12, border: "none", background: C.bg, color: C.text, fontWeight: 700, cursor: "pointer", boxShadow: SHADOW }}>{copied ? "Copied" : "Copy link"}</button>
          <button onClick={share} style={{ flex: 1, padding: "12px 0", borderRadius: 12, border: "none", background: C.text, color: "#fff", fontWeight: 700, cursor: "pointer" }}>Share</button>
        </div>
      </div>
      <div style={{ borderRadius: 16, background: C.card, padding: 14 }}>
        <p style={{ fontSize: 15, fontWeight: 700, color: C.text, margin: "0 0 2px" }}>{user?.referralsCount || 0} {user?.referralsCount === 1 ? "friend has" : "friends have"} joined through your link</p>
        <p style={{ fontSize: 13, color: C.sub, margin: 0, lineHeight: 1.5 }}>{user?.premiumUntil && user.premiumUntil > Date.now() ? `Your Agape+ gift runs until ${new Date(user.premiumUntil).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : "The gift starts the moment a friend finishes signing up."}</p>
      </div>
    </div>
  );
}

function SubscriptionStatusCard({ subStatus, onChange }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const plan = PLANS.find((pl) => pl.priceId === subStatus.plan);
  const planName = plan ? `${plan.name} plan` : "Agape+ plan";
  const end = subStatus.currentPeriodEnd ? fmtDate(subStatus.currentPeriodEnd) : null;
  const started = subStatus.startedAt ? fmtDate(subStatus.startedAt) : null;
  const ending = !!subStatus.cancelAtPeriodEnd;

  const run = async (fn, event) => {
    setBusy(true);
    setErr("");
    try {
      const next = await fn();
      track(event, { plan: plan?.name || "unknown" });
      onChange(next);
      setConfirming(false);
    } catch (e) {
      setErr(e.message || "Something went wrong. Please try again.");
    }
    setBusy(false);
  };

  return (
    <div style={{ borderRadius: 16, padding: 16, background: ending ? "#FFF8E6" : "#E8F5E9", marginTop: 4 }}>
      <p style={{ fontSize: 15, fontWeight: 700, color: ending ? "#8A6A12" : "#2E7D32", margin: 0 }}>{ending ? "Agape+ is ending" : "Agape+ active"}</p>
      <p style={{ fontSize: 13, color: ending ? "#8A6A12" : "#3C8D40", marginTop: 6, lineHeight: 1.5 }}>
        {planName}{started ? `, purchased on ${started}` : ""}.
        {end && (ending
          ? ` You keep Agape+ until ${end}. After that you are back on the free plan and will not be charged again.`
          : ` It renews automatically on ${end}.`)}
      </p>

      {err && <p style={{ fontSize: 12.5, color: "#D32F2F", marginTop: 8 }}>{err}</p>}

      {!end ? null : ending ? (
        <button onClick={() => run(resumeSubscription, "subscription_resumed")} disabled={busy} style={{ marginTop: 12, width: "100%", padding: 14, borderRadius: 12, background: "#111111", color: "#fff", border: "none", fontSize: 15, fontWeight: 700, cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
          {busy ? "One moment…" : "Keep Agape+"}
        </button>
      ) : !confirming ? (
        <button onClick={() => { track("subscription_cancel_tapped"); setConfirming(true); }} style={{ marginTop: 12, width: "100%", padding: 14, borderRadius: 12, background: "transparent", color: "#B3261E", border: "1.5px solid #E7B4AE", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>
          Stop Agape+
        </button>
      ) : (
        <div style={{ marginTop: 12, padding: 14, borderRadius: 12, background: "#fff", border: "1px solid #E8E4DF" }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: "#1A1612", margin: "0 0 6px" }}>Stop Agape+?</p>
          <p style={{ fontSize: 13, color: "#5F5A53", lineHeight: 1.5, margin: "0 0 12px" }}>
            Your {planName}{started ? ` was purchased on ${started}` : ""} and is paid until <strong>{end}</strong>. If you stop now you keep 15 likes a day, 3 Doves a week and everything else until that date. After {end} you return to the free plan and are not charged again.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={() => setConfirming(false)} disabled={busy} style={{ flex: 1, padding: 14, borderRadius: 12, background: "#F4F2EE", color: "#1A1612", border: "none", fontSize: 15, fontWeight: 700, cursor: "pointer" }}>Keep it</button>
            <button onClick={() => run(cancelSubscription, "subscription_cancelled")} disabled={busy} style={{ flex: 1, padding: 14, borderRadius: 12, background: "#B3261E", color: "#fff", border: "none", fontSize: 15, fontWeight: 700, cursor: "pointer", opacity: busy ? 0.6 : 1 }}>
              {busy ? "Stopping…" : "Stop Agape+"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SubscriptionPlans({ initialStatus }) {
  const { state, dispatch } = useApp();
  const [loading, setLoading] = useState(null);
  const [subStatus, setSubStatus] = useState(initialStatus === "active" ? { status: "active" } : null);
  const [error, setError] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreNote, setRestoreNote] = useState("");

  const handleRestore = async () => {
    setRestoring(true);
    setError(null);
    setRestoreNote("");
    try {
      const next = await restorePurchases();
      track("subscription_restore_tapped", { restored: !!next.restored });
      if (next.restored) {
        setSubStatus(next);
        dispatch({ type: "SET_SUBSCRIPTION_STATUS", payload: "active" });
        setRestoreNote("Agape+ is back on your account.");
      } else {
        setRestoreNote("We couldn't find an Agape+ purchase for this account. If you paid with a different email, write to agape_dating@outlook.com and we'll sort it out.");
      }
    } catch (err) {
      setError(err.message);
    }
    setRestoring(false);
  };

  useEffect(() => {
    getSubscriptionStatus().then((s) => { if (s) setSubStatus(s); }).catch(() => {});
  }, []);

  const handleSubscribe = async (plan) => {
    setLoading(plan.name);
    setError(null);
    try {
      track("subscription_checkout_started", { plan: plan.name, price: plan.price });
      await redirectToCheckout(plan.priceId);
    } catch (err) {
      setError(err.message);
      setLoading(null);
    }
  };

  return (
    <>
      <div style={{ borderRadius: 16, overflow: "hidden" }}>
        <div style={{ padding: 20, background: C.primary }}>
          <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "rgba(255,255,255,0.6)", marginBottom: 4 }}>Agape+</p>
          <p style={{ color: "white", fontWeight: 700, fontSize: 20, lineHeight: 1.3, marginBottom: 4 }}>15 likes a day · 3 Doves a week · see everyone who likes you</p>
          {offersPlus && <p style={{ color: "rgba(255,255,255,0.7)", fontSize: 14 }}>From CHF 6.99/month</p>}
        </div>
      </div>
      {subStatus?.status === "active" && <SubscriptionStatusCard subStatus={subStatus} onChange={setSubStatus} />}
      {subStatus?.status !== "active" && state.currentUser?.premiumUntil > Date.now() && (
        <div style={{ borderRadius: 16, padding: 16, background: "#E8F5E9", marginTop: 4 }}>
          <p style={{ fontSize: 15, fontWeight: 700, color: "#2E7D32", margin: 0 }}>Agape+ gift active</p>
          <p style={{ fontSize: 13, color: "#3C8D40", marginTop: 6, lineHeight: 1.5 }}>From an invite. You have Agape+ until {new Date(state.currentUser.premiumUntil).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}. Invite more friends under Settings → Invite a friend to extend it{offersPlus ? ", or subscribe to keep it for good" : ""}.</p>
        </div>
      )}
      {error && (
        <div style={{ borderRadius: 12, padding: 12, background: "#FFF3F0", marginTop: 4 }}>
          <p style={{ fontSize: 13, color: "#D32F2F" }}>{error}</p>
        </div>
      )}
      {/* Store apps: Apple and Google require their own in-app purchase, which comes in a later version.
          Until then the app sells nothing and does not point to the website for buying. */}
      {isNative && subStatus?.status !== "active" && (
        <div style={{ borderRadius: 16, padding: 16, background: C.card, border: "none", marginTop: 4, boxShadow: SHADOW }}>
          <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Coming soon in the app</p>
          <p style={{ fontSize: 13, color: C.sub, marginTop: 6, lineHeight: 1.5 }}>Agape+ can't be bought in this version of the app yet. Everything else works as usual.</p>
        </div>
      )}
      {!isNative && <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 4 }}>
        {PLANS.map((plan) => (
          <button
            key={plan.name}
            onClick={() => handleSubscribe(plan)}
            disabled={loading || subStatus?.status === "active"}
            style={{
              borderRadius: 16,
              padding: 16,
              background: C.card,
              border: plan.popular ? `2px solid ${C.primary}` : `1px solid ${C.border}`,
              position: "relative",
              cursor: loading || subStatus?.status === "active" ? "default" : "pointer",
              opacity: loading && loading !== plan.name ? 0.5 : 1,
              textAlign: "left",
            }}
          >
            {false && plan.popular && (
              <span style={{ position: "absolute", top: -10, right: 16, fontSize: 10, fontWeight: 700, padding: "3px 10px", borderRadius: 9999, background: C.primary, color: "white", textTransform: "uppercase", letterSpacing: "0.05em" }}>Most popular</span>
            )}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <p style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{plan.name}</p>
                <p style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>Billed {plan.billing}</p>
              </div>
              <div style={{ textAlign: "right" }}>
                {loading === plan.name ? (
                  <span style={{ fontSize: 13, fontWeight: 600, color: C.sub }}>Loading…</span>
                ) : (
                  <>
                    <span style={{ fontSize: 20, fontWeight: 700, color: C.primary }}>{plan.price}</span>
                    <span style={{ fontSize: 12, color: C.sub }}>{plan.period}</span>
                  </>
                )}
              </div>
            </div>
          </button>
        ))}
      </div>}
      {!isNative && subStatus?.status !== "active" && (
        <button onClick={handleRestore} disabled={restoring} style={{ display: "block", margin: "0 auto", background: "none", border: "none", padding: "12px 12px", fontSize: 14, fontWeight: 700, color: C.primary, cursor: restoring ? "default" : "pointer", opacity: restoring ? 0.6 : 1 }}>
          {restoring ? "Looking for your purchase…" : "Restore purchase"}
        </button>
      )}
      {restoreNote && <p role="status" style={{ fontSize: 13, color: subStatus?.status === "active" ? "#2E7D32" : C.sub, textAlign: "center", lineHeight: 1.5, margin: "0 8px 4px" }}>{restoreNote}</p>}
      <div style={{ padding: "8px 0" }}>
        <p style={{ fontSize: 10, fontWeight: 600, color: C.sub, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 8 }}>What you get</p>
        {["15 likes per day", "3 Doves per week", "See everyone who likes you, right away"].map((feat) => (
          <div key={feat} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0" }}>
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth={2.5}><path d="M20 6L9 17l-5-5" /></svg>
            <span style={{ fontSize: 13, color: C.text }}>{feat}</span>
          </div>
        ))}
      </div>
      {/* Waitlist invite rewards are granted by matching emails; until that runs, people can ask */}
      {subStatus?.status !== "active" && !(state.currentUser?.premiumUntil > Date.now()) && (
        <button
          onClick={() => {
            track("waitlist_reward_help_tapped");
            const accountEmail = state.currentUser?.email && state.currentUser.email.includes("@") ? state.currentUser.email : "(no email on my account)";
            const body = `Hi agape team,

I invited friends to the waitlist on agapeapp.net and would like my agape+ days added.

My account email: ${accountEmail}
The email I used on the waitlist: 

Thank you!`;
            window.location.href = `mailto:agape_dating@outlook.com?subject=${encodeURIComponent("agape+ invite reward")}&body=${encodeURIComponent(body)}`;
          }}
          style={{ width: "100%", marginTop: 4, padding: "12px 14px", borderRadius: 14, border: `1px dashed ${C.border}`, background: "none", textAlign: "left", cursor: "pointer" }}
        >
          <p style={{ fontSize: 13, color: C.text, margin: 0, lineHeight: 1.5 }}>Invited friends to the waitlist? Your agape+ days are added by hand for now, so let us know which email you used on the waitlist.</p>
          <p style={{ fontSize: 13, fontWeight: 700, color: C.primary, margin: "2px 0 0" }}>Tap here to send it to us</p>
        </button>
      )}
    </>
  );
}

function BillingSection({ onViewPlans, initialStatus }) {
  const [subStatus, setSubStatus] = useState(initialStatus === "active" ? { status: "active" } : null);
  useEffect(() => { getSubscriptionStatus().then((s) => { if (s) setSubStatus(s); }).catch(() => {}); }, []);

  if (subStatus?.status === "active") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <SubscriptionStatusCard subStatus={subStatus} onChange={setSubStatus} />
        <div style={{ borderRadius: 16, padding: 16, background: C.card }}>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, marginBottom: 12 }}>Your plan includes</p>
          {["15 likes per day", "3 Doves per week", "See everyone who likes you, right away"].map((feat) => (
            <div key={feat} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
              <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth={2.5}><path d="M20 6L9 17l-5-5" /></svg>
              <span style={{ fontSize: 13, color: C.text }}>{feat}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{ textAlign: "center", padding: "40px 20px" }}>
      <svg width={48} height={48} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
      <p style={{ fontSize: 16, fontWeight: 700, color: C.text, marginTop: 16 }}>No active subscription</p>
      <p style={{ fontSize: 13, color: C.sub, marginTop: 4 }}>Your Agape+ plan and payments will appear here.</p>
      <button onClick={() => { track("upgrade_tapped", { source: "billing" }); onViewPlans(); }} style={{ marginTop: 16, padding: "14px 24px", borderRadius: 12, fontSize: 15, fontWeight: 700, background: C.primary, color: "white", border: "none", cursor: "pointer", boxShadow: SHADOW_BTN }}>View plans</button>
    </div>
  );
}

function SettingsScreen({ onBack, initialSection = null }) {
  const { state, dispatch, actions } = useApp();
  const { currentUser } = state;
  // Notification preferences live on the profile (default: everything on)
  const prefs = currentUser?.notificationPrefs || {};
  const notifOn = (key) => prefs[key] !== false;
  const [prefMsg, setPrefMsg] = useState("");
  const setPref = async (key, on) => {
    track("notification_toggled", { type: key, enabled: on });
    setPrefMsg("");
    try { await actions.updateProfile({ notificationPrefs: { ...prefs, [key]: on } }); }
    catch (err) { setPrefMsg(/notification_prefs|schema cache/i.test(err.message || "") ? "Notification settings isn't available right now. Please try again later." : err.message); }
  };
  const [pushOn, setPushOn] = useState(false);
  const [pushMsg, setPushMsg] = useState("");
  const [pushStatus, setPushStatus] = useState(() => (!isPushSupported() ? "unsupported" : needsHomeScreenInstall() ? "install" : getPermission() === "denied" ? "denied" : "ok"));
  useEffect(() => { isPushEnabled().then(setPushOn).catch(() => {}); }, []);
  const [pauseMsg, setPauseMsg] = useState("");
  const paused = !!currentUser?.paused;
  const setPaused = async (on) => {
    track("profile_paused_toggled", { paused: on });
    setPauseMsg("");
    try { await actions.updateProfile({ paused: on }); }
    catch (err) { setPauseMsg(/paused|schema cache/i.test(err.message || "") ? "Pausing isn't available right now. Please try again later." : err.message); }
  };
  // "Only my denomination" is just the saved denomination filter
  const myDenom = currentUser?.denomination || "";
  const sameFaithOnly = (state.filters?.denominations || []).length > 0 && (state.filters.denominations || []).every((d) => d === myDenom);
  const setSameFaithOnly = async (on) => {
    track("faith_pref_toggled", { type: "same_only", enabled: on });
    const denominations = on && myDenom ? [myDenom] : [];
    dispatch({ type: "UPDATE_FILTERS", payload: { denominations } });
    try { await actions.updateProfile({ filters: { ...(currentUser?.filters || {}), ...state.filters, denominations } }); } catch (_) {}
  };
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  // "who" opens Who you see straight away (from the Week tab)
  const [section, setSection] = useState(initialSection === "who" ? null : initialSection);
  const [showWho, setShowWho] = useState(initialSection === "who");
  const f = state.filters || {};
  const whoSummary = `Age ${f.minAge ?? 18}–${f.maxAge ?? 35} · within ${f.maxDistance ?? 80} km${(f.denominations || []).length ? " · " + f.denominations.join(", ") : ""}`;
  const applyWho = async (nf) => {
    track("filters_applied", { from: "settings", maxAge: nf.maxAge, maxDistance: nf.maxDistance });
    dispatch({ type: "UPDATE_FILTERS", payload: nf });
    try { await actions.updateProfile({ filters: { ...(currentUser?.filters || {}), ...nf } }); } catch (_) {}
    actions.refreshDiscover();
  };
  const [editField, setEditField] = useState(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [tipsReset, setTipsReset] = useState(false);
  const [editLocationData, setEditLocationData] = useState(null);
  const [distanceVal, setDistanceVal] = useState(currentUser?.filters?.maxDistance || 80);

  const saveField = async () => {
    if (!editField || !editValue.trim()) return;
    track("setting_saved", { field: editField });
    setSaving(true);
    setSaveError("");
    try {
      const updates = {};
      if (editField === "denomination") updates.denomination = editValue;
      await actions.updateProfile(updates);
      setEditField(null);
      setEditValue("");
    } catch (err) { setSaveError(err.message); }
    setSaving(false);
  };

  const toggle = (obj, key, setter) => setter((p) => ({ ...p, [key]: !p[key] }));

  if (section) {
    const titles = {
      notifications: "Notifications",
      faith: "Faith preferences",
      intent: "Here for",
      invite: "Invite a friend",
      location: "Location",
      privacy: "Privacy",
      safety: "Safety centre",
      subscription: "Agape+",
      account: "Personal info",
      blocked: "Blocked users",
      reports: "Reports",
      guidelines: "Community guidelines",
      billing: "Billing & payments",
      help: "Help & feedback",
      terms: "Terms of Service",
      privacypolicy: "Privacy Policy",
    };

    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.bg }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "40px 16px 16px" }}>
          <button aria-label="Back"
            onClick={() => setSection(null)}
            style={{ width: 36, height: 36, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: C.card, color: C.text, border: "none", cursor: "pointer" }}
          >
            <BackIcon />
          </button>
          <h1 style={{ fontSize: 20, fontWeight: 700, color: C.text, fontFamily: FONT, margin: 0 }}>
            {titles[section]}
          </h1>
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: "0 16px 32px", display: "flex", flexDirection: "column", gap: 20 }}>
          {section === "notifications" && (
            <>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Push notifications</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                  <SettingsRow
                    icon={I.bell}
                    label="Notifications on this device"
                    sub={pushStatus === "unsupported" ? "Not supported in this browser" : pushStatus === "install" ? "Add Agape to your Home Screen first (Share → Add to Home Screen)" : pushStatus === "denied" ? "Blocked — allow notifications in your browser settings" : pushOn ? "On — likes, matches, dates and messages" : "Off"}
                    toggle={{ on: pushOn, onToggle: async () => {
                      if (pushStatus === "unsupported" || pushStatus === "install" || pushStatus === "denied") return;
                      setPushMsg("");
                      try {
                        if (pushOn) { await disablePush(); setPushOn(false); track("push_disabled"); }
                        else { await enablePush(); setPushOn(true); track("push_enabled", { source: "settings" }); }
                      } catch (err) { setPushMsg(err.message); }
                      setPushStatus(getPermission() === "denied" ? "denied" : "ok");
                    } }}
                  />
                  {pushOn && (
                    <SettingsRow
                      icon={I.bell}
                      label="Send a test notification"
                      sub={pushMsg || "Checks that this device receives pushes"}
                      onPress={async () => {
                        setPushMsg("Sending…");
                        try {
                          const r = await sendTestPush();
                          const err = r.errors?.[0];
                          setPushMsg(
                            r.sent > 0
                              ? `Sent to ${r.sent} device${r.sent === 1 ? "" : "s"} — check your notifications`
                              : r.devices === 0
                              ? "No device registered — turn notifications off and on again"
                              : "Delivery failed. Turn notifications off and on again, then try once more."
                          );
                        } catch (err) { setPushMsg("Something went wrong. Please try again."); }
                      }}
                    />
                  )}
                  {!pushOn && pushMsg && <p style={{ fontSize: 12, color: "#EF4444", padding: "8px 16px 12px", margin: 0 }}>{pushMsg}</p>}
                </div>
              </div>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>What to notify me about</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                  <SettingsRow icon={I.heart} label="New matches" toggle={{ on: notifOn("matches"), onToggle: () => setPref("matches", !notifOn("matches")) }} />
                  <SettingsRow icon={I.heartFill} label="New likes and comments" toggle={{ on: notifOn("likes"), onToggle: () => setPref("likes", !notifOn("likes")) }} />
                  <SettingsRow icon={I.dove} label="Doves received" toggle={{ on: notifOn("doves"), onToggle: () => setPref("doves", !notifOn("doves")) }} />
                  <SettingsRow icon={I.msg} label="New messages and reactions" toggle={{ on: notifOn("messages"), onToggle: () => setPref("messages", !notifOn("messages")) }} />
                  <SettingsRow icon={I.pray} label="Dates, roses and video calls" toggle={{ on: notifOn("dates"), onToggle: () => setPref("dates", !notifOn("dates")) }} />
                </div>
                {prefMsg && <p style={{ fontSize: 12, color: "#DC2626", padding: "8px 4px 0" }}>{prefMsg}</p>}
                <p style={{ fontSize: 12, color: C.sub, padding: "8px 4px 0", lineHeight: 1.5 }}>These apply to every device where you have notifications on.</p>
              </div>
            </>
          )}
          {section === "privacy" && (
            <>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Visibility</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                  <SettingsRow icon={I.pause} label="Pause my profile" sub={paused ? "Hidden from other people's weeks and Seek. Your matches can still write to you." : "Hide me from Seek and Chosen for a while"} toggle={{ on: paused, onToggle: () => setPaused(!paused) }} />

                </div>
                {pauseMsg && <p style={{ fontSize: 12, color: "#DC2626", padding: "8px 4px 0" }}>{pauseMsg}</p>}
              </div>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>What others can see</p>
                <div style={{ borderRadius: 16, padding: 16, background: C.card }}>
                  {[
                    ["Shown", "Your first name, age, photos, what you write about yourself, prompts, interests, denomination and the details you add."],
                    ["Blurred", "Your location is shown as a city and a distance rounded to about 2 km, never your exact position."],
                    ["Never shown", "Your phone number, email and birthday."],
                  ].map(([k, v]) => (
                    <div key={k} style={{ display: "flex", gap: 12, padding: "6px 0" }}>
                      <span style={{ width: 92, flexShrink: 0, fontSize: 12, fontWeight: 700, color: C.primary, textTransform: "uppercase", letterSpacing: "0.06em", paddingTop: 2 }}>{k}</span>
                      <span style={{ fontSize: 13, color: C.text, lineHeight: 1.5 }}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
          {section === "invite" && <InviteSection user={currentUser} />}
          {section === "intent" && (
            <div>
              <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>What brings you here</p>
              <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                {[
                  { value: "date", label: "Dating", sub: "Find a partner who shares your faith" },
                  { value: "friends", label: "Meeting friends", sub: "Christian friends near you, men and women" },
                  { value: "both", label: "Both", sub: "A switch at the top lets you change sides" },
                ].map((o) => (
                  <SettingsRow key={o.value} icon={I.user} label={o.label} sub={o.sub}
                    toggle={{ on: (currentUser?.intent || "date") === o.value, onToggle: async () => {
                      if ((currentUser?.intent || "date") === o.value) return;
                      track("intent_changed", { intent: o.value });
                      try {
                        setSaveError("");
                        const updated = await actions.updateProfile({ intent: o.value, details: { ...(currentUser?.details || {}), intentChosen: true } });
                        dispatch({ type: "SET_USER", payload: updated });
                      } catch (err) {
                        track("intent_change_failed", { intent: o.value, error: err?.message });
                        setSaveError(/fetch|load failed|network|timed out/i.test(err?.message || "") ? "Couldn't save. Check your connection and try again." : "Couldn't save that. Please try again.");
                      }
                    } }} />
                ))}
              </div>
              {saveError && <p role="alert" style={{ fontSize: 13, color: "#EF4444", padding: "8px 4px 0", margin: 0 }}>{saveError}</p>}
              <p style={{ fontSize: 12, color: C.sub, padding: "8px 4px 0", lineHeight: 1.5 }}>People who are only here for friends do not appear in dating and are not shown to daters. Dating likes and friend waves are kept apart.</p>
            </div>
          )}
          {section === "faith" && (
            <div>
              <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Who you see</p>
              <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                <SettingsRow
                  icon={I.cross}
                  label={myDenom ? `Only show ${myDenom}` : "Only show my denomination"}
                  sub={!myDenom ? "Set your denomination first" : sameFaithOnly ? "Other denominations are hidden in Seek and Chosen" : "All Christian denominations are shown"}
                  toggle={myDenom ? { on: sameFaithOnly, onToggle: () => setSameFaithOnly(!sameFaithOnly) } : undefined}
                />
              </div>
              <p style={{ fontSize: 12, color: C.sub, padding: "8px 4px 0", lineHeight: 1.5 }}>This is the same as the denomination choice under Who you see, where you can pick several.</p>
            </div>
          )}
          {section === "safety" && (
            <>
              <div style={{ borderRadius: 16, padding: 16, display: "flex", gap: 12, background: "#F0FDF4" }}>
                <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#166534" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                <div>
                  <p style={{ fontSize: 14, fontWeight: 700, color: "#166534", marginBottom: 4 }}>Your safety matters</p>
                  <p style={{ fontSize: 12, lineHeight: 1.5, color: "#15803D" }}>Agape is a faith-based community built on respect and trust. Use these tools if anything ever feels unsafe.</p>
                </div>
              </div>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Tools</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                  <SettingsRow icon={I.ban} label="Blocked users" sub="Manage blocked profiles" onPress={() => setSection("blocked")} />
                  <SettingsRow icon={I.flag} label="Reports submitted" sub="View your reports" onPress={() => setSection("reports")} />
                </div>
              </div>
            </>
          )}
          {section === "blocked" && (
            state.blocked.length === 0 ? (
              <div style={{ textAlign: "center", padding: "40px 20px" }}>
                <div style={{ width: 64, height: 64, borderRadius: "50%", background: C.surface, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto" }}>
                  <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2}>
                    <circle cx="12" cy="12" r="10" />
                    <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                  </svg>
                </div>
                <p style={{ fontSize: 16, fontWeight: 700, color: C.text, marginTop: 16 }}>No blocked users</p>
                <p style={{ fontSize: 13, color: C.sub, marginTop: 4 }}>When you block someone, they'll appear here.</p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {state.blocked.map((b, i) => {
                  const item = typeof b === "string" ? { id: b } : b;
                  return (
                    <div key={item.id || i} style={{ borderRadius: 16, background: C.card, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12 }}>
                      {item.photo ? (
                        <img src={item.photo} alt="" style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", objectPosition: "50% 20%", flexShrink: 0 }} />
                      ) : (
                        <div style={{ width: 44, height: 44, borderRadius: "50%", background: C.surface, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2}>
                            <circle cx="12" cy="12" r="10" />
                            <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
                          </svg>
                        </div>
                      )}
                      <div style={{ flex: 1 }}>
                        <p style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{item.name || "Blocked user"}</p>
                        <p style={{ fontSize: 12, color: C.sub }}>You no longer see each other</p>
                      </div>
                      <button onClick={() => { track("user_unblocked"); actions.unblockProfile(item.id).catch((err) => console.error("Unblock failed:", err)); }} style={{ padding: "6px 12px", borderRadius: 9999, fontSize: 12, fontWeight: 600, background: C.surface, color: C.sub, border: "none", cursor: "pointer" }}>Unblock</button>
                    </div>
                  );
                })}
              </div>
            )
          )}
          {section === "reports" && (
            (!state.reports || state.reports.length === 0) ? (
              <div style={{ textAlign: "center", padding: "40px 20px" }}>
                <div style={{ width: 64, height: 64, borderRadius: "50%", background: C.surface, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto" }}>
                  <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2}>
                    <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                    <line x1="4" y1="22" x2="4" y2="15" />
                  </svg>
                </div>
                <p style={{ fontSize: 16, fontWeight: 700, color: C.text, marginTop: 16 }}>No reports submitted</p>
                <p style={{ fontSize: 13, color: C.sub, marginTop: 4 }}>Reports you send are listed here with their review status.</p>
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {state.reports.map((r, i) => (
                  <div key={i} style={{ borderRadius: 16, background: C.card, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12 }}>
                    {r.photo ? (
                      <img src={r.photo} alt="" style={{ width: 44, height: 44, borderRadius: "50%", objectFit: "cover", objectPosition: "50% 20%", flexShrink: 0 }} />
                    ) : (
                      <div style={{ width: 44, height: 44, borderRadius: "50%", background: "#FEF2F2", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#DC2626" strokeWidth={2}>
                          <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                          <line x1="4" y1="22" x2="4" y2="15" />
                        </svg>
                      </div>
                    )}
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{r.name || "Reported user"}</p>
                      <p style={{ fontSize: 12, color: C.sub }}>{r.reason || "Report submitted"} · {r.status === "reviewed" ? "Reviewed by the team" : r.status === "dismissed" ? "Reviewed, no action" : "Received, waiting for review"}</p>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}
          {section === "guidelines" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {[
                { icon: I.heart, title: "Be respectful", text: "Treat everyone with kindness and dignity. Harassment, hate speech, and discrimination are never tolerated." },
                { icon: I.cross, title: "Honour your faith", text: "This is a faith-based community. Be authentic about who you are and what you believe." },
                { icon: I.user, title: "Be genuine", text: "Use recent photos of yourself. No fake profiles, catfishing, or misleading information." },
                { icon: I.lock, title: "Protect your privacy", text: "Don't share personal information like your address, financial details, or passwords with anyone." },
                { icon: I.ban, title: "No inappropriate content", text: "Keep conversations respectful. Explicit, vulgar, or offensive content can lead to your account being suspended." },
                { icon: I.shield, title: "Report concerns", text: "If someone makes you feel uncomfortable or unsafe, use the report feature. Our team reviews every report." },
              ].map((item) => (
                <div key={item.title} style={{ borderRadius: 16, padding: 16, background: C.card, display: "flex", gap: 12 }}>
                  <span style={{ fontSize: 24, flexShrink: 0 }}>{item.icon}</span>
                  <div>
                    <p style={{ fontSize: 14, fontWeight: 700, color: C.text, marginBottom: 4 }}>{item.title}</p>
                    <p style={{ fontSize: 13, lineHeight: 1.5, color: C.sub }}>{item.text}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
          {section === "billing" && (
            <BillingSection onViewPlans={() => setSection("subscription")} initialStatus={currentUser?.subscriptionStatus} />
          )}
          {section === "help" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                <SettingsRow icon={I.mail} label="Email us" sub="agape_dating@outlook.com" onPress={() => { track("help_email_tapped"); window.location.href = "mailto:agape_dating@outlook.com"; }} />
              </div>
              <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                <SettingsRow icon={I.bug} label="Report a bug" sub="Help us improve the app" onPress={() => { track("help_report_bug_tapped"); window.location.href = "mailto:agape_dating@outlook.com?subject=Bug%20Report"; }} />
              </div>
              <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                <SettingsRow icon={I.bulb} label="Suggest a feature" sub="We'd love to hear your ideas" onPress={() => { track("help_suggest_feature_tapped"); openWebPage(IDEAS_URL); }} />
              </div>
              <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                <SettingsRow icon={I.star} label="Send feedback" sub="Tell us what you think — it helps us improve" onPress={() => { track("help_rate_app_tapped"); window.location.href = "mailto:agape_dating@outlook.com?subject=My%20thoughts%20on%20Agape"; }} />
              </div>
            </div>
          )}
          {section === "terms" && (
            <div style={{ borderRadius: 16, padding: 20, background: C.card }}>
              <p style={{ fontSize: 14, lineHeight: 1.7, color: C.text }}>
                Agape is a dating app for Christians looking for a serious relationship. By using it you agree to these terms and to the community guidelines.
              </p>
              <p style={{ fontSize: 14, lineHeight: 1.7, color: C.text, marginTop: 12 }}>
                You must be 18 or older and use your real name, age and recent photos of yourself. You are responsible for what you post and for keeping your login to yourself. We may suspend or remove accounts that break the guidelines or put others at risk.
              </p>
              {(offersPlus || currentUser?.subscriptionStatus === "active") && <p style={{ fontSize: 14, lineHeight: 1.7, color: C.text, marginTop: 12 }}>
                Agape+ is a subscription that renews automatically until you stop it under Settings → Agape+. Your plan stays active until the end of the period you paid for. Payments are handled by Stripe; refunds follow Stripe's rules and the law in your country.
              </p>}
              <p style={{ fontSize: 14, lineHeight: 1.7, color: C.text, marginTop: 12 }}>
                What you post stays yours. You allow Agape to show it to other members inside the app. We do not sell your data.
              </p>
              <p style={{ fontSize: 12, color: C.sub, marginTop: 16 }}>Last updated: October 2026</p>
            </div>
          )}
          {section === "privacypolicy" && (
            <div style={{ borderRadius: 16, padding: 20, background: C.card }}>
              {PRIVACY_POLICY.map((sec, i) => (
                <div key={sec.title} style={{ marginTop: i ? 18 : 0 }}>
                  <p style={{ fontSize: 15, fontWeight: 700, color: C.text, margin: "0 0 6px" }}>{sec.title}</p>
                  {sec.body.map((line, j) => line.startsWith("• ") ? (
                    <p key={j} style={{ fontSize: 14, lineHeight: 1.6, color: C.text, margin: "4px 0 0", paddingLeft: 14, textIndent: -10 }}>{"• "}{line.slice(2)}</p>
                  ) : (
                    <p key={j} style={{ fontSize: 14, lineHeight: 1.7, color: C.text, margin: j ? "8px 0 0" : 0 }}>{line}</p>
                  ))}
                </div>
              ))}
              <p style={{ fontSize: 12, color: C.sub, marginTop: 18 }}>Last updated: {PRIVACY_UPDATED}</p>
            </div>
          )}
          {section === "location" && (
            <>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Distance</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card, padding: 16 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 14, fontWeight: 500, color: C.text }}>Maximum distance</span>
                    <NumberField ariaLabel="Maximum distance" unit="km" value={distanceVal} min={1} max={1000} onChange={setDistanceVal} onCommit={(n) => actions.updateProfile({ filters: { ...currentUser?.filters, maxDistance: n } })} />
                  </div>
                </div>
              </div>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>My location</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                  <SettingsRow icon={I.mapPin} label="Current location" sub={currentUser?.location?.city || "Not set"} onPress={() => { setEditField("location"); setEditValue(currentUser?.location?.city || ""); }} />
                </div>
                <p style={{ fontSize: 12, color: C.sub, padding: "8px 4px 0", lineHeight: 1.5 }}>Your exact location is never shown. Others only see it blurred to roughly 2 km.</p>
                {editField === "location" && (
                  <div style={{ borderRadius: 16, padding: 16, background: C.card, marginTop: 8 }}>
                    <LocationPicker
                      value={editValue}
                      onChange={(text) => { setEditValue(text); setEditLocationData(null); }}
                      onSelect={(item) => { setEditValue(item.city || item.display.split(",")[0]); setEditLocationData(item); }}
                      placeholder="Search city…"
                      inputStyle={{ width: "100%", padding: "12px 14px", fontSize: 16, fontWeight: 600, fontFamily: FONT, borderRadius: 12, border: `1.5px solid ${C.border}`, background: C.surface, outline: "none", color: C.text }}
                    />
                    <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                      <button onClick={() => { track("location_edit_cancelled"); setEditField(null); setEditValue(""); setEditLocationData(null); }} style={{ flex: 1, padding: "12px 0", borderRadius: 12, fontSize: 15, fontWeight: 600, background: C.surface, color: C.sub, border: "none", cursor: "pointer" }}>Cancel</button>
                      <button onClick={async () => {
                        track("location_saved", { location: editValue });
                        setSaving(true);
                        const locUpdate = { location: editValue };
                        if (editLocationData) {
                          locUpdate.locationLat = editLocationData.lat;
                          locUpdate.locationLng = editLocationData.lng;
                          dispatch({ type: "SET_USER_LOCATION", payload: { lat: editLocationData.lat, lng: editLocationData.lng, city: editValue } });
                        }
                        try {
                          await actions.updateProfile(locUpdate);
                          actions.refreshDiscover();
                          setEditField(null); setEditValue(""); setEditLocationData(null);
                        } catch (err) { setSaveError(err.message); }
                        setSaving(false);
                      }} disabled={saving} style={{ flex: 1, padding: "12px 0", borderRadius: 12, fontSize: 15, fontWeight: 600, background: C.primary, color: "white", border: "none", cursor: "pointer", opacity: saving ? 0.5 : 1, boxShadow: SHADOW_BTN }}>{saving ? "Saving…" : "Save"}</button>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
          {section === "account" && (
            <>
              <div>
                <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Personal details</p>
                <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
                  <SettingsRow icon={I.user} label="Name" sub={currentUser?.name || "Not set"} />
                  <SettingsRow icon={I.phone} label="Phone" sub={state.currentUser?.phone || "Not set"} />
                  <SettingsRow icon={I.cake} label="Age" sub={currentUser?.age ? `${currentUser.age} years old` : "Not set"} />
                  <SettingsRow icon={I.cross} label="Denomination" sub={currentUser?.denomination || "Not set"} onPress={() => { setEditField("denomination"); setEditValue(currentUser?.denomination || ""); }} />
                </div>
                <p style={{ fontSize: 12, color: C.sub, padding: "8px 4px 0", lineHeight: 1.5 }}>Your name and age are fixed once your profile is created, so people always know who they are talking to.</p>
              </div>
              {editField && (
                <div style={{ borderRadius: 16, padding: 16, background: C.card }}>
                  <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, marginBottom: 8 }}>
                    Edit {editField}
                  </p>
                  <input
                    type="text"
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    autoFocus
                    style={{
                      width: "100%",
                      padding: "12px 14px",
                      fontSize: 16,
                      fontWeight: 600,
                      fontFamily: FONT,
                      borderRadius: 12,
                      border: `1.5px solid ${C.border}`,
                      background: C.surface,
                      outline: "none",
                      color: C.text,
                    }}
                  />
                  {saveError && <p style={{ fontSize: 12, color: "#EF4444", marginTop: 8 }}>{saveError}</p>}
                  <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                    <button
                      onClick={() => { track("account_edit_cancelled", { field: editField }); setEditField(null); setEditValue(""); setSaveError(""); }}
                      style={{ flex: 1, padding: "12px 0", borderRadius: 12, fontSize: 15, fontWeight: 600, background: C.surface, color: C.sub, border: "none", cursor: "pointer" }}
                    >
                      Cancel
                    </button>
                    <button
                      onClick={saveField}
                      disabled={saving || !editValue.trim()}
                      style={{ flex: 1, padding: "12px 0", borderRadius: 12, fontSize: 15, fontWeight: 600, background: C.primary, color: "white", border: "none", cursor: "pointer", opacity: saving ? 0.5 : 1, boxShadow: SHADOW_BTN }}
                    >
                      {saving ? "Saving…" : "Save"}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
          {section === "subscription" && (
            <SubscriptionPlans initialStatus={currentUser?.subscriptionStatus} />
          )}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.bg }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "40px 16px 16px" }}>
        <button aria-label="Back"
          onClick={onBack}
          style={{ width: 36, height: 36, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", background: C.card, color: C.text, border: "none", cursor: "pointer" }}
        >
          <BackIcon />
        </button>
        <h1 style={{ fontSize: 20, fontWeight: 700, color: C.text, fontFamily: FONT, margin: 0 }}>Settings</h1>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "0 16px 32px", display: "flex", flexDirection: "column", gap: 20 }}>
        <IdeasCard source="settings" />
        <div>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Account</p>
          <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
            <SettingsRow icon={I.user} label="Personal info" sub="Name, phone, denomination" onPress={() => setSection("account")} />
            <SettingsRow icon={I.user} label="Who you see" sub={whoSummary} onPress={() => { track("settings_who_opened"); setShowWho(true); }} />
            <SettingsRow icon={I.cross} label="Faith preferences" sub="Only show my denomination" onPress={() => setSection("faith")} />
            <SettingsRow icon={I.sparkle} label="Invite a friend" sub="7 days of Agape+ for you both" onPress={() => setSection("invite")} />
            <SettingsRow icon={I.user} label="Here for" sub={{ date: "Dating", friends: "Meeting friends", both: "Dating and friends" }[currentUser?.intent || "date"]} onPress={() => { setSaveError(""); setSection("intent"); }} />
            <SettingsRow icon={I.mapPin} label="Location" sub="Distance, visibility" onPress={() => setSection("location")} />
          </div>
        </div>
        <div>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Notifications</p>
          <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
            <SettingsRow icon={I.bell} label="Push notifications" onPress={() => setSection("notifications")} />
          </div>
        </div>
        <div>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Privacy</p>
          <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
            <SettingsRow icon={I.lock} label="Privacy" sub="Pause profile, what others can see" onPress={() => setSection("privacy")} />
          </div>
        </div>
        <div>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Safety</p>
          <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
            <SettingsRow icon={I.shield} label="Safety centre" sub="Blocked users, your reports" onPress={() => setSection("safety")} />
            <SettingsRow icon={I.list} label="Community guidelines" onPress={() => setSection("guidelines")} />
          </div>
        </div>
        <div>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Subscription</p>
          <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
            <SettingsRow icon={I.sparkle} label="Agape+" sub={state.currentUser?.subscriptionStatus === "active" ? "Active" : "Not subscribed"} onPress={() => setSection("subscription")} />
            {(offersPlus || state.currentUser?.subscriptionStatus === "active") && <SettingsRow icon={I.card} label="Billing & payments" onPress={() => setSection("billing")} />}
          </div>
        </div>
        <div>
          <p style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Support</p>
          <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
            <SettingsRow icon={I.msg} label="Help & feedback" onPress={() => setSection("help")} />
            <SettingsRow icon={I.sparkle} label="Show the tips again" sub={tipsReset ? "Done — open a tab to see them" : "Replay the short tour on each tab"} onPress={() => { track("tour_reset"); resetTours(); setTipsReset(true); }} />
            <SettingsRow icon={I.file} label="Terms of service" onPress={() => setSection("terms")} />
            <SettingsRow icon={I.keyhole} label="Privacy policy" onPress={() => setSection("privacypolicy")} />
          </div>
        </div>
        <div style={{ borderRadius: 16, overflow: "hidden", background: C.card }}>
          <SettingsRow icon={I.logout} label="Log out" danger onPress={() => { track("logout"); actions.logout(); }} />
          <SettingsRow icon={I.trash} label="Delete account" danger onPress={() => { track("delete_account_tapped"); setShowDeleteConfirm(true); }} />
        </div>
        {showWho && <FilterSheet title="Who you see" filters={state.filters || {}} onApply={applyWho} onClose={() => setShowWho(false)} />}
        {showDeleteConfirm && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
            <div style={{ background: C.bg, borderRadius: 20, padding: 24, maxWidth: 320, width: "100%", textAlign: "center" }}>
              <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="#EF4444" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
              <p style={{ fontSize: 18, fontWeight: 700, color: C.text, marginTop: 12 }}>Delete your account?</p>
              <p style={{ fontSize: 13, color: C.sub, marginTop: 8, lineHeight: 1.5 }}>This deletes your profile, photos, voice notes, matches, messages, dates and ratings right away, ends any Agape+ subscription, and removes your login. It cannot be undone.</p>
              {deleteError && <p style={{ fontSize: 13, color: "#DC2626", marginTop: 8 }}>{deleteError}</p>}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 20 }}>
                <button disabled={deleting} onClick={async () => {
                  track("delete_account_confirmed");
                  setDeleting(true);
                  setDeleteError("");
                  try {
                    await deleteAccount();
                    await actions.logout();
                  } catch (err) {
                    setDeleteError(err.message);
                    setDeleting(false);
                  }
                }} style={{ padding: "16px 20px", borderRadius: 12, fontSize: 16, fontWeight: 700, background: "#e53e3e", color: "white", border: "none", cursor: "pointer" }}>{deleting ? "Deleting…" : "Delete my account"}</button>
                <button onClick={() => { track("delete_account_cancelled"); setShowDeleteConfirm(false); }} style={{ padding: "16px 20px", borderRadius: 12, fontSize: 16, fontWeight: 600, background: C.card, color: C.text, border: "none", cursor: "pointer" }}>Cancel</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Profile() {
  const { state, dispatch, actions } = useApp();
  const { currentUser } = state;
  const [section, setSection] = useState("profile");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsSection, setSettingsSection] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [editPrompts, setEditPrompts] = useState([]);
  const [saving, setSaving] = useState(false);
  const [voiceUploading, setVoiceUploading] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const [preview, setPreview] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editPhotos, setEditPhotos] = useState(false);
  const [editingPromptIdx, setEditingPromptIdx] = useState(null);
  const [editingPromptData, setEditingPromptData] = useState(null);
  const [editingChips, setEditingChips] = useState(null);
  const [editingChipsData, setEditingChipsData] = useState([]);
  const [cropSrc, setCropSrc] = useState(null);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [cropScale, setCropScale] = useState(1);
  const [cropDragging, setCropDragging] = useState(false);
  const [cropStart, setCropStart] = useState({ x: 0, y: 0 });
  const [cropImgSize, setCropImgSize] = useState({ w: 0, h: 0 });
  const [cropIdx, setCropIdx] = useState(null);
  const fileInputRef = useRef(null);
  const photosRef = useRef(null);
  const answerRef = useRef(null);
  const cropCanvasRef = useRef(null);
  const cropBoxRef = useRef(null);
  const [originals, setOriginals] = useState([]);
  const [editingDetail, setEditingDetailRow] = useState(null);
  const [detailDraft, setDetailDraft] = useState({});
  const setEditingDetail = (row) => {
    setEditingDetailRow(row);
    if (row) setDetailDraft(Object.fromEntries(row.keys.map((k) => [k, currentUser?.details?.[k]]).filter(([, v]) => v)));
  };
  const promptsRef = useRef(null);
  const [editingAbout, setEditingAbout] = useState(false);
  // The full-size originals are large; they are fetched once, the first time the editor needs them
  const originalsLoaded = useRef(false);
  const ensureOriginals = async () => {
    if (originalsLoaded.current) return originals;
    try {
      const o = await getPhotoOriginals();
      originalsLoaded.current = true;
      setOriginals(o || []);
      return o || [];
    } catch (_) { return originals; }
  };
  useEffect(() => { originalsLoaded.current = false; setOriginals([]); }, [currentUser?.id]);
  // Asked to open the photo editor from elsewhere (e.g. the "photo reviewed" popup)
  useEffect(() => {
    if (!state.openPhotoEditor) return;
    setShowSettings(false);
    setSection("profile");
    setEditPhotos(true);
    dispatch({ type: "CLEAR_OPEN_PHOTO_EDITOR" });
    // Bring the whole photo section to the top of the screen, without animation so it cannot stop half way
    // No cleanup on purpose: clearing the flag above re-runs this effect, which would cancel the timer.
    setTimeout(() => photosRef.current?.scrollIntoView({ behavior: "auto", block: "start" }), 150);
  }, [state.openPhotoEditor]);
  const persistOriginals = (next) => {
    setOriginals(next);
    savePhotoOriginals(next).catch(() => {});
  };

  // the Week tab can ask for a settings page to open (e.g. Who you see)
  useEffect(() => {
    const want = sessionStorage.getItem("agape_open_settings");
    if (want) { sessionStorage.removeItem("agape_open_settings"); setSettingsSection(want); setShowSettings(true); }
  }, []);

  if (!currentUser) return null;

  if (showSettings) {
    return <SettingsScreen onBack={() => { setShowSettings(false); setSettingsSection(null); }} initialSection={settingsSection} />;
  }

  const prompts = (currentUser.prompts || []).filter(p => p.prompt && (p.answer || p.voice?.url));
  const interests = currentUser.interests || [];

  const startEdit = () => {
    track("profile_edit_started");
    setEditPrompts(prompts.map(p => ({ ...p })));
    setEditMode(true);
  };

  const cancelEdit = () => {
    track("profile_edit_cancelled");
    setEditMode(false);
    setEditPrompts([]);
  };

  const saveEdit = async () => {
    track("profile_edit_saved");
    setSaving(true);
    try {
      const allPrompts = (currentUser.prompts || []).map(p => {
        const edited = editPrompts.find(e => e.prompt === p.prompt);
        return edited ? { ...p, answer: edited.answer } : p;
      });
      await actions.updateProfile({ prompts: allPrompts });
      setEditMode(false);
      setEditPrompts([]);
    } catch (err) {
      console.error("Save failed:", err);
    }
    setSaving(false);
  };

  const findCategory = (promptText) => {
    for (const [cat, list] of Object.entries(PROMPT_CATEGORIES)) {
      if (list.includes(promptText)) return cat;
    }
    return null;
  };

  const openPromptEditor = (idx) => {
    track("prompt_editor_opened", { promptIndex: idx });
    const p = prompts[idx];
    const cat = findCategory(p.prompt);
    setEditingPromptIdx(idx);
    setEditingPromptData({ prompt: p.prompt, answer: p.answer || "", voice: p.voice?.url ? p.voice : null, category: cat || "Faith" });
  };

  const openNewPromptEditor = () => {
    track("prompt_add_opened");
    setEditingPromptIdx(prompts.length);
    setEditingPromptData({ prompt: "", answer: "", voice: null, category: Object.keys(PROMPT_CATEGORIES)[0] });
  };

  const selectPromptQuestion = (promptText) => {
    track("prompt_question_selected", { prompt: promptText });
    setEditingPromptData((d) => ({ ...d, prompt: promptText, answer: d.prompt === promptText ? d.answer : "", voice: d.prompt === promptText ? d.voice : null }));
    setTimeout(() => answerRef.current?.focus(), 100);
  };

  const attachVoice = async ({ blob, mime, duration }) => {
    setVoiceUploading(true);
    setVoiceError("");
    try {
      const url = await uploadMedia(blob, "prompt", extForMime(mime), mime.split(";")[0]);
      setEditingPromptData((d) => ({ ...d, voice: { url, duration } }));
      track("prompt_voice_recorded", { duration });
    } catch (err) {
      console.error("Voice upload failed:", err);
      setVoiceError(/bucket|not found|storage/i.test(err.message || "") ? "Voice answers isn't available right now. Please try again later." : "Couldn't save the recording. Try again.");
    }
    setVoiceUploading(false);
  };

  const promptCanSave = !!editingPromptData?.prompt && (!!editingPromptData.answer?.trim() || !!editingPromptData.voice?.url);

  const savePromptEdit = async () => {
    if (!promptCanSave) return;
    track("prompt_edit_saved", { prompt: editingPromptData.prompt, voice: !!editingPromptData.voice });
    setSaving(true);
    try {
      const entry = { prompt: editingPromptData.prompt, answer: (editingPromptData.answer || "").trim() };
      if (editingPromptData.voice?.url) entry.voice = editingPromptData.voice;
      const allPrompts = prompts.map((p, i) => (i === editingPromptIdx ? entry : p));
      if (editingPromptIdx >= prompts.length) allPrompts.push(entry);
      await actions.updateProfile({ prompts: allPrompts });
      setEditingPromptIdx(null);
      setEditingPromptData(null);
    } catch (err) {
      console.error("Save failed:", err);
    }
    setSaving(false);
  };

  const openSettings = (sec) => {
    track("settings_section_opened", { section: sec });
    setSettingsSection(sec);
    setShowSettings(true);
  };

  const photos = currentUser.photos || [];

  const openCropper = async (src, idx = null) => {
    // Re-cropping starts from the kept original when we have one, so you can zoom back out
    const o = idx !== null ? await ensureOriginals() : originals;
    setCropSrc(idx !== null && o[idx] ? o[idx] : src);
    setCropIdx(idx);
    setCropOffset({ x: 0, y: 0 });
    setCropScale(1);
  };

  const handleAddPhoto = async (e) => {
    const files = [...(e.target.files || [])];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!files.length) return;
    track("photo_add_started", { count: files.length });
    if (files.length === 1) {
      openCropper(await readFileAsDataUrl(files[0]), null);
      return;
    }
    // Several photos at once: add them centred, as many as there is room for.
    // Each can still be tapped afterwards to crop it.
    const regularPhotos = photos.slice(0, MAX_PHOTOS);
    const room = MAX_PHOTOS - regularPhotos.length;
    if (room <= 0) return;
    const picked = files.slice(0, room);
    setUploading(true);
    try {
      const added = (await Promise.all(picked.map(async (file) => {
        try {
          const original = await readFileAsDataUrl(file);
          return { original, cropped: await coverCrop(original) };
        } catch { return null; }
      }))).filter(Boolean);
      if (added.length) {
        await actions.updateProfile({ photos: [...regularPhotos, ...added.map((a) => a.cropped), ...photos.slice(MAX_PHOTOS)] });
        const o = await ensureOriginals();
        const next = [...o];
        next.splice(regularPhotos.length, 0, ...(await Promise.all(added.map((a) => downscaleDataUrl(a.original)))));
        persistOriginals(next);
      }
      track("photos_added_multiple", { count: added.length, skipped: files.length - picked.length });
    } catch (err) {
      console.error("Save failed:", err);
    }
    setUploading(false);
  };

  // zoom 1 = the photo covers the 3:4 frame; the export uses exactly the preview's geometry
  const cropGeom = (zoom) => {
    const aspect = (cropImgSize.w || 3) / (cropImgSize.h || 4);
    const wide = aspect > 0.75;
    return {
      wPct: (wide ? aspect / 0.75 : 1) * 100 * zoom,
      hPct: (wide ? 1 : 0.75 / aspect) * 100 * zoom,
      minZoom: wide ? 0.75 / aspect : aspect / 0.75,
    };
  };

  const saveCrop = async () => {
    track("photo_crop_saved", { isNew: cropIdx === null });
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
    img.crossOrigin = "anonymous";
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = cropSrc; });
    ctx.fillStyle = "#1A1612";
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, dx, dy, iw, ih);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    setUploading(true);
    try {
      if (cropIdx !== null) {
        const updated = [...photos];
        updated[cropIdx] = dataUrl;
        await actions.updateProfile({ photos: updated });
        const o = await ensureOriginals();
        if (!o[cropIdx]) {
          const next = [...o];
          next[cropIdx] = await downscaleDataUrl(cropSrc);
          persistOriginals(next);
        }
      } else {
        const regularPhotos = photos.slice(0, MAX_PHOTOS);
        if (regularPhotos.length >= MAX_PHOTOS) return;
        const verifiedPhotos = photos.slice(MAX_PHOTOS);
        await actions.updateProfile({ photos: [...regularPhotos, dataUrl, ...verifiedPhotos] });
        const o = await ensureOriginals();
        const next = [...o];
        next.splice(regularPhotos.length, 0, await downscaleDataUrl(cropSrc));
        persistOriginals(next);
      }
    } catch (err) {
      console.error("Save failed:", err);
    }
    setUploading(false);
    setCropSrc(null);
    setCropIdx(null);
  };

  const handleCropPointerDown = (e) => {
    setCropDragging(true);
    setCropStart({ x: e.clientX - cropOffset.x, y: e.clientY - cropOffset.y });
  };
  const handleCropPointerMove = (e) => {
    if (!cropDragging) return;
    setCropOffset({ x: e.clientX - cropStart.x, y: e.clientY - cropStart.y });
  };
  const handleCropPointerUp = () => setCropDragging(false);

  const handleRemovePhoto = async (idx) => {
    if (idx >= MAX_PHOTOS) return;
    track("photo_removed", { photoIndex: idx });
    const updated = photos.filter((_, i) => i !== idx);
    await actions.updateProfile({ photos: updated });
    const o = await ensureOriginals();
    if (o.length) persistOriginals(o.filter((_, i) => i !== idx));
  };

  const handleMovePhoto = async (idx, dir) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= Math.min(photos.length, MAX_PHOTOS)) return;
    track("photo_moved", { from: idx, to: newIdx });
    const updated = [...photos];
    [updated[idx], updated[newIdx]] = [updated[newIdx], updated[idx]];
    await actions.updateProfile({ photos: updated });
    const o = await ensureOriginals();
    if (o.length) {
      const next = [...o];
      [next[idx], next[newIdx]] = [next[newIdx], next[idx]];
      persistOriginals(next);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.surface }}>
      {/* Header — compact, centered avatar */}
      <div style={{ flexShrink: 0, padding: "44px 20px 0", background: C.surface }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-0.3px", color: C.text, fontFamily: FONT }}>My Profile</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button onClick={() => { track("profile_preview_opened"); setPreview(true); }} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 9999, border: `1px solid ${C.border}`, background: C.bg, color: C.text, fontSize: 12.5, fontWeight: 700, fontFamily: FONT, cursor: "pointer" }}>
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.text} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
            Preview
          </button>
          <button onClick={() => setShowSettings(true)} aria-label="Settings" style={{ background: "none", border: "none", cursor: "pointer", padding: 4, display: "flex" }}>
            <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14, paddingTop: 12 }}>
          {(() => { const { pct } = computeCompleteness(currentUser); const r = 31, c = 2 * Math.PI * r; return (
          <button
            onClick={() => { setEditPhotos((v) => { if (!v) setTimeout(() => photosRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); return !v; }); }}
            aria-label="Change photos"
            style={{ position: "relative", width: 70, height: 70, borderRadius: "50%", padding: 0, border: "none", background: "transparent", cursor: "pointer", flexShrink: 0 }}
          >
            <svg width={70} height={70} viewBox="0 0 70 70" style={{ position: "absolute", inset: 0, transform: "rotate(-90deg)" }}>
              <circle cx="35" cy="35" r={r} fill="none" stroke={C.border} strokeWidth={3} />
              <circle cx="35" cy="35" r={r} fill="none" stroke={pct === 100 ? "#15803D" : C.primary} strokeWidth={3} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} style={{ transition: "stroke-dashoffset 0.6s ease" }} />
            </svg>
            <img
              src={currentUser.photos?.[0]}
              alt="Me"
              style={{ position: "absolute", top: 6, left: 6, width: 58, height: 58, borderRadius: "50%", objectFit: "cover", objectPosition: "50% 20%", display: "block", background: C.card }}
              onError={(e) => { e.target.src = initialsAvatar(currentUser.name); }}
            />
            <span style={{ position: "absolute", bottom: -1, right: -1, width: 22, height: 22, borderRadius: "50%", background: C.text, border: `2px solid ${C.surface}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg width={11} height={11} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </span>
          </button>
          ); })()}

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ color: C.text, fontFamily: SERIF, fontSize: 20, fontWeight: 600, lineHeight: 1.1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{currentUser.name}</span>
              <span style={{ color: C.sub, fontFamily: FONT, fontSize: 16, fontWeight: 400 }}>{currentUser.age}</span>
              {currentUser.isVerified ? <VerifiedBadge size={20} /> : <VerifiedBadge size={20} empty />}
            </div>
            <p style={{ color: C.sub, fontSize: 12, fontFamily: FONT, margin: "3px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {currentUser.denomination && <DenominationIcon denomination={currentUser.denomination} size={13} style={{ marginRight: 4 }} />}{currentUser.denomination}{currentUser.location?.city ? ` · ${currentUser.location.city}` : ""}
            </p>
            <p style={{ color: C.primary, fontSize: 11, fontWeight: 600, fontFamily: FONT, margin: "4px 0 0" }}>{computeCompleteness(currentUser).pct}% complete</p>
          </div>

          {editMode ? (
            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
              <button onClick={cancelEdit} style={{ padding: "13px 14px", borderRadius: 9999, minHeight: 42, fontSize: 15, fontWeight: 600, background: C.bg, color: C.sub, border: `1px solid ${C.border}`, cursor: "pointer", fontFamily: FONT }}>Cancel</button>
              <button onClick={saveEdit} disabled={saving} style={{ padding: "13px 16px", borderRadius: 9999, minHeight: 42, fontSize: 15, fontWeight: 600, background: C.text, color: "white", border: "none", cursor: "pointer", opacity: saving ? 0.6 : 1, fontFamily: FONT }}>{saving ? "Saving…" : "Save"}</button>
            </div>
          ) : (
            <button onClick={startEdit} style={{ display: "flex", alignItems: "center", gap: 6, padding: "13px 16px", borderRadius: 9999, minHeight: 42, fontSize: 15, fontWeight: 600, background: C.bg, color: C.text, border: `1px solid ${C.border}`, cursor: "pointer", flexShrink: 0, fontFamily: FONT }}>
              <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={C.text} strokeWidth={2}><path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
              Edit
            </button>
          )}
        </div>
      </div>

      {/* Segment toggle */}
      <div
        style={{
          display: "flex",
          padding: "12px 16px 6px",
          gap: 8,
          background: C.surface,
          position: "relative",
          zIndex: 2,
        }}
      >
        {["profile", "settings"].map((s) => (
          <button
            key={s}
            onClick={() => s === "settings" ? setShowSettings(true) : setSection(s)}
            style={{
              flex: 1,
              padding: "12px 0",
              borderRadius: 9999,
              fontSize: 12,
              fontWeight: 700,
              background: section === s && s === "profile" ? C.text : C.card,
              color: section === s && s === "profile" ? "white" : C.sub,
              border: "none",
              cursor: "pointer",
              transition: "all 0.2s",
            }}
          >
            {s === "profile" ? "My Profile" : "Settings"}
          </button>
        ))}
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "0 16px 24px",
          background: C.surface,
          position: "relative",
          zIndex: 2,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 8 }}>
          {/* Complete your profile */}
          {(() => {
            const { pct, missing } = computeCompleteness(currentUser);
            if (pct >= 100 || missing.length === 0) return null;
            const go = (m) => {
              track("completeness_item_tapped", { key: m.key });
              if (m.target === "photos") { setEditPhotos(true); setTimeout(() => photosRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }), 50); }
              else if (m.target === "prompts") { if (prompts.length < 3) openNewPromptEditor(); else promptsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }
              else if (m.target === "interests") { setEditingChips({ label: "Interests", type: "interests", pool: TRAITS_POOL, fieldKey: "interests" }); setEditingChipsData([...(currentUser.interests || [])]); }
              else if (m.target === "location") openSettings("location");
              else if (m.target === "denomination") openSettings("account");
              else if (m.target === "detail") setEditingDetail(m.row);
            };
            return (
              <div style={{ borderRadius: 16, padding: 16, background: C.card, border: "none", boxShadow: SHADOW }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 4 }}>
                  <p style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: 0 }}>Complete your profile</p>
                  <span style={{ fontSize: 12, fontWeight: 700, color: C.primary }}>{pct}%</span>
                </div>
                <p style={{ fontSize: 12, color: C.sub, margin: "0 0 10px", lineHeight: 1.5 }}>A complete profile helps people get to know you.</p>
                <div style={{ height: 6, borderRadius: 3, background: C.border, overflow: "hidden", marginBottom: 12 }}>
                  <div style={{ width: `${pct}%`, height: "100%", background: C.primary, transition: "width 0.5s" }} />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {missing.slice(0, 3).map((m) => (
                    <button key={m.key} onClick={() => go(m)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderRadius: 12, background: C.bg, border: "none", cursor: "pointer", textAlign: "left", boxShadow: SHADOW }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: C.text, fontFamily: FONT }}>{m.label}</span>
                      <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2}><polyline points="9 18 15 12 9 6" /></svg>
                    </button>
                  ))}
                  {missing.length > 3 && <p style={{ fontSize: 11, color: C.sub, margin: "4px 0 0", textAlign: "center" }}>+ {missing.length - 3} more below</p>}
                </div>
              </div>
            );
          })()}

          <VerifyCard />

          <IdeasCard source="profile" />

          {/* Agape+ banner (not for subscribers) */}
          {offersPlus && currentUser.subscriptionStatus !== "active" && (
          <div
            style={{
              borderRadius: 16,
              padding: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: C.primary,
            }}
          >
            <div>
              <p style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.1em", color: "rgba(255,255,255,0.6)", marginBottom: 2 }}>Agape+</p>
              <p style={{ color: "white", fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>15 likes a day · 3 Doves a week · see everyone who likes you</p>
            </div>
            <button
              onClick={() => { track("upgrade_tapped", { source: "profile_banner" }); openSettings("subscription"); }}
              style={{
                padding: "10px 16px",
                borderRadius: 9999,
                fontSize: 12,
                fontWeight: 700,
                background: "white",
                color: C.primary,
                border: "none",
                cursor: "pointer",
              }}
            >
              Upgrade
            </button>
          </div>
          )}

          {/* Doves stat */}
          <div
            style={{
              borderRadius: 16,
              padding: "16px 0",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              background: C.card,
            }}
          >
            <span style={{ color: C.primary, fontFamily: SERIF, fontSize: 24, fontWeight: 700 }}>
              {getDovesRemaining(state.currentUser?.subscriptionStatus === "active")}
            </span>
            <span style={{ color: C.sub, fontSize: 11, marginTop: 2 }}>
              {getDovesRemaining(state.currentUser?.subscriptionStatus === "active") === 1 ? "Dove left this week" : "Doves left this week"}
            </span>
          </div>

          {/* Photos — only visible after clicking hero photo */}
          {editPhotos && (
          <div ref={photosRef} style={{ borderRadius: 16, padding: 16, background: C.card, border: "none", boxShadow: SHADOW }}>
            <p style={{ fontSize: 10, fontWeight: 600, color: C.primary, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 12 }}>My photos</p>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              {photos.slice(0, MAX_PHOTOS).map((url, i) => (
                <div key={i} style={{ position: "relative", aspectRatio: "3/4", borderRadius: 12, overflow: "hidden", border: i === 0 ? `2px solid ${C.primary}` : `1px solid ${C.border}` }}>
                  <img src={url} alt={`Photo ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} onError={(e) => { e.target.src = initialsAvatar(currentUser.name); }} />
                  {i === 0 && (
                    <span style={{ position: "absolute", bottom: 4, left: 4, fontSize: 9, fontWeight: 700, padding: "2px 6px", borderRadius: 6, background: C.primary, color: "white", textTransform: "uppercase" }}>Main</span>
                  )}
                  {editPhotos && (
                    <>
                      <button
                        onClick={() => openCropper(url, i)}
                        style={{ position: "absolute", bottom: 4, left: "50%", transform: "translateX(-50%)", padding: "3px 8px", borderRadius: 6, background: "rgba(0,0,0,0.6)", color: "white", border: "none", cursor: "pointer", fontSize: 9, fontWeight: 600 }}
                      >
                        Crop
                      </button>
                      <div style={{ position: "absolute", bottom: 4, left: 4, display: "flex", gap: 2 }}>
                        {i > 0 && (
                          <button aria-label="Move photo left" onClick={() => handleMovePhoto(i, -1)} style={{ width: 22, height: 22, borderRadius: "50%", background: "rgba(0,0,0,0.6)", color: "white", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3}><path d="M15 18l-6-6 6-6" /></svg>
                          </button>
                        )}
                        {i < Math.min(photos.length, MAX_PHOTOS) - 1 && (
                          <button aria-label="Move photo right" onClick={() => handleMovePhoto(i, 1)} style={{ width: 22, height: 22, borderRadius: "50%", background: "rgba(0,0,0,0.6)", color: "white", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3}><path d="M9 18l6-6-6-6" /></svg>
                          </button>
                        )}
                      </div>
                      {photos.length > 1 && (
                        <button aria-label="Remove photo"
                          onClick={() => handleRemovePhoto(i)}
                          style={{ position: "absolute", top: 4, right: 4, width: 22, height: 22, borderRadius: "50%", background: "rgba(239,68,68,0.9)", color: "white", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
                        >
                          <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3}><path d="M18 6L6 18M6 6l12 12" /></svg>
                        </button>
                      )}
                    </>
                  )}
                </div>
              ))}
              {/* Empty slots up to six, like at sign-up; each opens the picker */}
              {Array.from({ length: Math.max(0, MAX_PHOTOS - photos.slice(0, MAX_PHOTOS).length) }, (_, k) => (
                <button
                  key={`empty-${k}`}
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  aria-label="Add photo"
                  style={{
                    aspectRatio: "3/4",
                    borderRadius: 12,
                    border: `2px dashed ${k === 0 ? C.primary : C.border}`,
                    background: k === 0 ? C.primarySoft : C.surface,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                    cursor: uploading ? "wait" : "pointer",
                    opacity: uploading ? 0.5 : 1,
                  }}
                >
                  {uploading && k === 0 ? (
                    <span style={{ fontSize: 11, color: C.sub, fontWeight: 600 }}>Uploading…</span>
                  ) : (
                    <>
                      <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={k === 0 ? C.primary : C.sub} strokeWidth={2}><path d="M12 5v14M5 12h14" /></svg>
                      {k === 0 && <span style={{ fontSize: 11, color: C.primary, fontWeight: 700 }}>Add photo</span>}
                    </>
                  )}
                </button>
              ))}

            </div>
            <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleAddPhoto} style={{ display: "none" }} />
            <button
              onClick={() => setEditPhotos(false)}
              style={{ width: "100%", marginTop: 12, padding: "16px 0", borderRadius: 12, background: C.primary, color: "white", border: "none", cursor: "pointer", fontSize: 16, fontWeight: 700, letterSpacing: "0.02em", boxShadow: SHADOW_BTN }}
            >
              Done
            </button>
          </div>
          )}

          {/* About me */}
          {currentUser.bio ? (
            <div style={{ borderRadius: 16, padding: 14, background: C.card, border: "none", boxShadow: SHADOW }}>
              <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 6px", lineHeight: 1.4 }}>About me</p>
              <p style={{ fontSize: 15.5, color: C.text, margin: 0, lineHeight: 1.55, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{currentUser.bio}</p>
              <button onClick={() => { track("about_me_opened"); setEditingAbout(true); }} style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 600, padding: "11px 18px", borderRadius: 9999, background: C.surface, color: C.sub, border: "none", cursor: "pointer" }}>
                <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}><path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" /></svg>
                Edit
              </button>
            </div>
          ) : (
            <button onClick={() => { track("about_me_opened"); setEditingAbout(true); }}
              style={{ width: "100%", borderRadius: 16, border: `1.5px dashed ${C.primary}`, background: C.primarySoft, padding: "16px 14px", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 12 }}>
              <span style={{ width: 38, height: 38, borderRadius: "50%", background: C.primary, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 600, lineHeight: 1, flexShrink: 0 }}>+</span>
              <span>
                <span style={{ display: "block", fontSize: 16.5, fontWeight: 700, color: C.text, fontFamily: FONT }}>About me</span>
                <span style={{ display: "block", fontSize: 14, color: C.sub, fontFamily: FONT, marginTop: 2 }}>Write a few lines in your own words</span>
              </span>
            </button>
          )}

          {/* Prompts */}
          <div ref={promptsRef} style={{ height: 0 }} />
          {(editMode ? editPrompts : prompts).map((p, i) => (
            <div
              key={i}
              style={{
                borderRadius: 16,
                overflow: "hidden",
                background: C.card,
                border: editMode ? `1.5px solid ${C.border}` : `1px solid ${C.border}`,
              }}
            >
              <div style={{ padding: "14px 14px 12px" }}>
                  <p
                    style={{
                      fontSize: 16,
                      fontWeight: 700,
                      color: C.text,
                      lineHeight: 1.4,
                      marginBottom: 6,
                    }}
                  >
                    {p.prompt}
                  </p>
                  {editMode ? (
                    <textarea
                      value={editPrompts[i]?.answer || ""}
                      onChange={(e) => {
                        const updated = [...editPrompts];
                        updated[i] = { ...updated[i], answer: e.target.value };
                        setEditPrompts(updated);
                      }}
                      style={{
                        width: "100%",
                        minHeight: 60,
                        fontSize: 16,
                        fontWeight: 600,
                        lineHeight: 1.3,
                        color: C.text,
                        fontFamily: FONT,
                        background: "white",
                        border: `1.5px solid ${C.border}`,
                        borderRadius: 12,
                        padding: "10px 12px",
                        resize: "vertical",
                        outline: "none",
                      }}
                    />
                  ) : (
                    <>
                      {p.answer && (
                        <p style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.3, color: C.text, fontFamily: FONT, marginBottom: p.voice?.url ? 10 : 0 }}>
                          {p.answer}
                        </p>
                      )}
                      {p.voice?.url && <AudioPlayer src={p.voice.url} duration={p.voice.duration} compact />}
                      <button
                        onClick={() => openPromptEditor(i)}
                        style={{
                          marginTop: 12,
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 15,
                          fontWeight: 600,
                          padding: "11px 18px",
                          borderRadius: 9999,
                          background: C.surface,
                          color: C.sub,
                          border: "none",
                          cursor: "pointer",
                        }}
                      >
                        <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                          <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                        Edit answer
                      </button>
                    </>
                  )}
              </div>
            </div>
          ))}
          {!editMode && prompts.length < 3 && (
            <button
              onClick={openNewPromptEditor}
              style={{ width: "100%", borderRadius: 16, border: `1.5px dashed ${C.primary}`, background: C.primarySoft, padding: "16px 14px", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 12 }}
            >
              <span style={{ width: 38, height: 38, borderRadius: "50%", background: C.primary, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 600, lineHeight: 1, flexShrink: 0 }}>+</span>
              <span>
                <span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.text, fontFamily: FONT }}>Add a prompt</span>
                <span style={{ display: "block", fontSize: 12, color: C.sub, fontFamily: FONT, marginTop: 2 }}>{3 - prompts.length} more to complete your profile</span>
              </span>
            </button>
          )}

          {/* Interests */}
          {(() => {
            const chipSection = (label, items, type, pool, fieldKey) => (
              <div
                style={{
                  borderRadius: 16,
                  padding: 16,
                  background: C.card,
                  border: "none", boxShadow: SHADOW }}
              >
                <p
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: C.primary,
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    marginBottom: 12,
                  }}
                >
                  {label}
                </p>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {items.map((v) => (
                    <span
                      key={v}
                      style={{
                        padding: "9px 15px",
                        borderRadius: 9999,
                        fontSize: 14.5,
                        fontWeight: 600,
                        background: C.primarySoft,
                        color: C.primary,
                      }}
                    >
                      {v}
                    </span>
                  ))}
                  <button
                    onClick={() => {
                      track(`${type}_edit_opened`);
                      setEditingChips({ label, type, pool, fieldKey });
                      setEditingChipsData([...items]);
                    }}
                    style={{
                      padding: "10px 20px",
                      borderRadius: 9999,
                      fontSize: 15,
                      fontWeight: 600,
                      background: C.surface,
                      color: C.sub,
                      border: `1.5px dashed ${C.border}`,
                      cursor: "pointer",
                    }}
                  >
                    + Edit
                  </button>
                </div>
              </div>
            );
            return (
              <>
                {chipSection("Interests", interests, "interests", TRAITS_POOL, "interests")}
                {chipSection("Values", currentUser.lookingFor || [], "values", LOOKING_FOR_POOL, "lookingFor")}
              </>
            );
          })()}

          {/* Details */}
          <div style={{ borderRadius: 16, padding: 16, background: C.card, boxShadow: SHADOW }}>
            <p style={{ fontSize: 12, fontWeight: 600, color: C.primary, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>Details</p>
            <p style={{ fontSize: 13.5, color: C.sub, marginBottom: 12, lineHeight: 1.5 }}>Shown on your profile and used by others' filters.</p>
            <div style={{ display: "flex", flexDirection: "column" }}>
              {DETAIL_ROWS.map((row, i) => {
                const values = row.keys.map((k) => currentUser.details?.[k]).filter(Boolean);
                const summary = row.keys.length > 1
                  ? (values.length === 0 ? "" : row.keys.map((k) => { const v = currentUser.details?.[k]; if (!v) return null; return k === "hasChildren" ? (v === "Yes" ? "Has children" : "No children") : `Wants: ${v}`; }).filter(Boolean).join(" · "))
                  : values[0] || "";
                return (
                  <button
                    key={row.label}
                    onClick={() => { track("detail_edit_opened", { row: row.label }); setEditingDetail(row); }}
                    style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "17px 0", background: "none", border: "none", borderBottom: i < DETAIL_ROWS.length - 1 ? `1px solid ${C.border}` : "none", cursor: "pointer", textAlign: "left" }}
                  >
                    <span style={{ fontSize: 16, color: C.text, fontFamily: FONT, flexShrink: 0 }}>{row.label}</span>
                    <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 15, fontWeight: summary ? 600 : 500, color: summary ? C.text : C.primary, fontFamily: FONT, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {summary || "Add"}
                      <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2} style={{ flexShrink: 0 }}><polyline points="9 18 15 12 9 6" /></svg>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Account settings rows */}
          <div style={{ marginTop: 4 }}>
            <p style={{ fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Account</p>
            {[
              { icon: I.bell, label: "Notifications", section: "notifications" },
              { icon: I.cross, label: "Faith preferences", section: "faith" },
              { icon: I.mapPin, label: "Location", section: "location" },
              { icon: I.card, label: "Subscription", section: "subscription" },
            ].map((item) => (
              <div
                key={item.label}
                {...pressable(() => openSettings(item.section))}
                style={{
                  borderRadius: 16,
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: C.card,
                  marginBottom: 8,
                  cursor: "pointer",
                }}
              >
                <div style={{ width: 4, alignSelf: "stretch", background: C.primary, flexShrink: 0 }} />
                <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, padding: "16px 16px" }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 16,
                      background: C.primarySoft,
                    }}
                  >
                    {item.icon}
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 500, color: C.text }}>{item.label}</span>
                </div>
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2} style={{ marginRight: 16, flexShrink: 0 }}>
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </div>
            ))}
          </div>

          <div>
            <p style={{ fontSize: 10, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.1em", color: C.sub, padding: "0 4px", marginBottom: 8 }}>Safety & Privacy</p>
            {[
              { icon: I.shield, label: "Safety centre", section: "safety" },
              { icon: I.lock, label: "Privacy", section: "privacy" },
              { icon: I.ban, label: "Blocked users", section: "blocked" },
            ].map((item) => (
              <div
                key={item.label}
                {...pressable(() => openSettings(item.section))}
                style={{
                  borderRadius: 16,
                  overflow: "hidden",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  background: C.card,
                  marginBottom: 8,
                  cursor: "pointer",
                }}
              >
                <div style={{ width: 4, alignSelf: "stretch", background: C.primary, flexShrink: 0 }} />
                <div style={{ display: "flex", alignItems: "center", gap: 12, flex: 1, padding: "16px 16px" }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 12,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 16,
                      background: C.surface,
                    }}
                  >
                    {item.icon}
                  </div>
                  <span style={{ fontSize: 14, fontWeight: 500, color: C.text }}>{item.label}</span>
                </div>
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={C.sub} strokeWidth={2} style={{ marginRight: 16, flexShrink: 0 }}>
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </div>
            ))}
          </div>

          <button
            onClick={() => { track("sign_out_tapped", { source: "profile" }); actions.logout(); }}
            style={{
              width: "100%",
              padding: "18px 0",
              borderRadius: 16,
              fontSize: 15,
              fontWeight: 600,
              background: C.card,
              color: "#EF4444",
              border: "none",
              cursor: "pointer",
              marginTop: 4,
            }}
          >
           Log out          </button>
        </div>
      </div>

      {/* Photo crop modal */}
      {editingDetail && (() => {
        const row = editingDetail;
        const fields = row.keys.map((k) => DETAIL_FIELDS.find((f) => f.key === k));
        const draft = detailDraft;
        const setValue = (key, value) => setDetailDraft((d) => { const n = { ...d }; if (n[key] === value) delete n[key]; else n[key] = value; return n; });
        const save = async () => {
          const details = { ...(currentUser.details || {}) };
          for (const f of fields) { if (draft[f.key]) details[f.key] = draft[f.key]; else delete details[f.key]; }
          setEditingDetail(null);
          track("detail_saved", { row: row.label });
          try { await actions.updateProfile({ details }); } catch (err) { console.error("Detail save failed:", err); }
        };
        return (
          <div data-dismiss onClick={() => setEditingDetail(null)} style={{ position: "fixed", inset: 0, maxWidth: 430, margin: "0 auto", zIndex: 9000, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "flex-end" }}>
            <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", borderRadius: "22px 22px 0 0", background: C.bg, padding: "14px 16px calc(20px + env(safe-area-inset-bottom, 0px))", maxHeight: "85vh", overflowY: "auto", display: "flex", flexDirection: "column" }}>
              <div style={{ width: 36, height: 4, borderRadius: 2, background: C.border, margin: "0 auto 14px" }} />
              <p style={{ fontSize: 17, fontWeight: 700, color: C.text, fontFamily: FONT, margin: "0 0 14px", letterSpacing: "-0.2px" }}>{row.label}</p>
              {fields.map((f, fi) => (
                <div key={f.key} style={{ marginBottom: fi < fields.length - 1 ? 18 : 6 }}>
                  {fields.length > 1 && <p style={{ fontSize: 12, fontWeight: 600, color: C.sub, textTransform: "uppercase", letterSpacing: "0.08em", fontFamily: FONT, margin: "0 0 8px" }}>{f.label}</p>}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {f.options.map((opt) => {
                      const on = draft[f.key] === opt;
                      return (
                        <button key={opt} onClick={() => setValue(f.key, opt)} style={{ padding: "12px 14px", borderRadius: 9999, background: on ? C.text : C.bg, color: on ? "#fff" : C.text, border: `1px solid ${on ? C.text : C.border}`, cursor: "pointer", fontSize: 15, fontWeight: 600, fontFamily: FONT }}>
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button onClick={save} style={{ width: "100%", marginTop: 14, padding: "15px 0", borderRadius: 12, fontSize: 15.5, fontWeight: 600, background: C.text, color: "#fff", border: "none", cursor: "pointer", fontFamily: FONT }}>Done</button>
            </div>
          </div>
        );
      })()}

      {cropSrc && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.9)", zIndex: 9999, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 16px", paddingTop: "max(16px, env(safe-area-inset-top, 48px))" }}>
            <button onClick={() => { track("photo_crop_cancelled"); setCropSrc(null); setCropIdx(null); }} style={{ fontSize: 16, fontWeight: 600, color: "white", background: "none", border: "none", cursor: "pointer", padding: "10px 4px" }}>Cancel</button>
            <p style={{ fontSize: 16, fontWeight: 700, color: "white" }}>Crop photo</p>
            <button onClick={saveCrop} disabled={uploading} style={{ fontSize: 16, fontWeight: 700, color: uploading ? "#666" : "#4ADE80", background: "none", border: "none", cursor: "pointer", padding: "10px 4px" }}>{uploading ? "Saving…" : "Save"}</button>
          </div>
          <div
            style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", touchAction: "none" }}
            onPointerDown={handleCropPointerDown}
            onPointerMove={handleCropPointerMove}
            onPointerUp={handleCropPointerUp}
            onPointerLeave={handleCropPointerUp}
          >
            <div ref={cropBoxRef} style={{ position: "relative", width: "80vw", maxWidth: 350, aspectRatio: "3/4", overflow: "hidden", borderRadius: 16, border: "2px solid rgba(255,255,255,0.3)", background: "#1A1612" }}>
              <img
                src={cropSrc}
                alt="Crop"
                draggable={false}
                onLoad={(e) => setCropImgSize({ w: e.target.naturalWidth, h: e.target.naturalHeight })}
                style={{
                  position: "absolute",
                  left: `calc(50% + ${cropOffset.x}px)`,
                  top: `calc(50% + ${cropOffset.y}px)`,
                  width: `${cropGeom(cropScale).wPct}%`,
                  height: `${cropGeom(cropScale).hPct}%`,
                  maxWidth: "none",
                  maxHeight: "none",
                  transform: "translate(-50%, -50%)",
                  pointerEvents: "none",
                  userSelect: "none",
                }}
              />
            </div>
          </div>
          <div style={{ padding: "12px 32px 24px", display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>−</span>
            <input
              type="range"
              min={Math.round(cropGeom(1).minZoom * 100) / 100}
              max={3}
              step={0.05}
              value={cropScale}
              onChange={(e) => setCropScale(parseFloat(e.target.value))}
              style={{ flex: 1 }}
            />
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.6)" }}>+</span>
          </div>
          <p style={{ textAlign: "center", fontSize: 12, color: "rgba(255,255,255,0.5)", paddingBottom: 16 }}>Drag to move · Slide to zoom</p>
        </div>
      )}

      {editingAbout && <AboutMeEditor value={currentUser.bio} onSave={(bio) => actions.updateProfile({ bio })} onClose={() => setEditingAbout(false)} />}
      {preview && (
        <ProfileSheet
          profile={{
            id: currentUser.id, name: currentUser.name, age: currentUser.age, photos: (currentUser.photos || []).slice(0, 6), prompts: currentUser.prompts || [], bio: currentUser.bio || "",
            interests: currentUser.interests || [], location: currentUser.location?.city || "", denomination: currentUser.denomination || "", job: currentUser.job || "",
            isVerified: !!currentUser.isVerified, points: currentUser.points || 0,
          }}
          onClose={() => setPreview(false)}
          actions={[{ label: "This is how others see you", primary: true, disabled: true }]}
        />
      )}
      {/* Prompt editor bottom sheet */}
      {editingPromptIdx !== null && editingPromptData && (
        <div data-dismiss
          style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}
          onClick={() => { setEditingPromptIdx(null); setEditingPromptData(null); }}
        >
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)" }} />
          <div
            style={{
              position: "relative",
              background: C.bg,
              borderRadius: "24px 24px 0 0",
              maxHeight: "85vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 20px 12px" }}>
              <button
                onClick={() => { setEditingPromptIdx(null); setEditingPromptData(null); }}
                style={{ background: "none", border: "none", cursor: "pointer", color: C.sub, fontSize: 14, fontWeight: 600 }}
              >
                Cancel
              </button>
              <span style={{ fontSize: 16, fontWeight: 700, fontFamily: FONT, color: C.text }}>
                {editingPromptIdx >= prompts.length ? "New prompt" : "Edit prompt"}
              </span>
              <button
                onClick={savePromptEdit}
                disabled={saving || !promptCanSave}
                style={{
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                  color: promptCanSave ? C.primary : C.sub,
                  fontSize: 14,
                  fontWeight: 700,
                  opacity: saving ? 0.5 : 1,
                }}
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
            <div style={{ width: 36, height: 4, borderRadius: 2, background: C.border, margin: "0 auto 16px" }} />

            <div style={{ overflowY: "auto", padding: "0 20px 20px", flex: 1 }}>
              {editingPromptData.prompt && (
                <div style={{ marginBottom: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                    <p style={{ fontSize: 10, fontWeight: 600, color: C.primary, textTransform: "uppercase", letterSpacing: "0.1em" }}>
                      {editingPromptData.prompt}
                    </p>
                    <button
                      onClick={() => { track("prompt_question_cleared"); setEditingPromptData((d) => ({ ...d, prompt: "", answer: "" })); }}
                      style={{ background: "none", border: "none", cursor: "pointer", color: C.sub, fontSize: 18, lineHeight: 1 }}
                    >
                      ×
                    </button>
                  </div>
                  <textarea
                    ref={answerRef}
                    value={editingPromptData.answer}
                    onChange={(e) => setEditingPromptData((d) => ({ ...d, answer: e.target.value }))}
                    placeholder="Your answer…"
                    maxLength={250}
                    rows={3}
                    style={{
                      width: "100%",
                      fontSize: 16,
                      fontWeight: 600,
                      lineHeight: 1.4,
                      color: C.text,
                      fontFamily: FONT,
                      background: C.surface,
                      border: `1.5px solid ${C.border}`,
                      borderRadius: 12,
                      padding: "12px 14px",
                      resize: "vertical",
                      outline: "none",
                    }}
                    autoFocus
                  />
                  <p style={{ fontSize: 11, color: C.sub, textAlign: "right", marginTop: 4 }}>
                    {editingPromptData.answer.length}/250
                  </p>

                  <p style={{ fontSize: 10, fontWeight: 600, color: C.sub, textTransform: "uppercase", letterSpacing: "0.1em", margin: "10px 0 8px" }}>
                    {editingPromptData.voice?.url ? "Voice answer" : "Or say it out loud"}
                  </p>
                  {editingPromptData.voice?.url ? (
                    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", borderRadius: 14, background: C.surface }}>
                      <div style={{ flex: 1, minWidth: 0 }}><AudioPlayer src={editingPromptData.voice.url} duration={editingPromptData.voice.duration} compact /></div>
                      <button onClick={() => setEditingPromptData((d) => ({ ...d, voice: null }))} style={{ background: "none", border: "none", color: C.sub, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: FONT }}>Remove</button>
                    </div>
                  ) : (
                    <VoiceRecorder maxSeconds={30} confirmLabel="Use" busy={voiceUploading} onDone={attachVoice} />
                  )}
                  {voiceError && <p style={{ fontSize: 12, color: "#EF4444", marginTop: 6 }}>{voiceError}</p>}
                </div>
              )}

              <p style={{ fontSize: 10, fontWeight: 600, color: C.sub, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 10 }}>
                {editingPromptData.prompt ? "Or pick a different question" : "Pick a question"}
              </p>
              <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 10, marginBottom: 6, scrollbarWidth: "none" }}>
                {Object.keys(PROMPT_CATEGORIES).map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setEditingPromptData((d) => ({ ...d, category: cat }))}
                    style={{ flexShrink: 0, padding: "13px 16px", borderRadius: 999, minHeight: 42, fontSize: 15, fontWeight: 600, fontFamily: FONT, cursor: "pointer", border: `1.5px solid ${cat === editingPromptData.category ? C.primary : C.border}`, background: cat === editingPromptData.category ? C.primary : C.card, color: cat === editingPromptData.category ? "#fff" : C.text }}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {(PROMPT_CATEGORIES[editingPromptData.category] || []).map((q) => (
                  <button
                    key={q}
                    onClick={() => selectPromptQuestion(q)}
                    style={{
                      padding: "14px 14px",
                      borderRadius: 12,
                      fontSize: 15,
                      fontWeight: 600,
                      fontFamily: FONT,
                      textAlign: "left",
                      cursor: "pointer",
                      border: q === editingPromptData.prompt ? `2px solid ${C.primary}` : `1px solid ${C.border}`,
                      background: q === editingPromptData.prompt ? C.primarySoft : C.card,
                      color: q === editingPromptData.prompt ? C.primary : C.text,
                    }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Chip editor overlay */}
      {editingChips && (
        <div data-dismiss
          style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}
          onClick={() => setEditingChips(null)}
        >
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.4)" }} />
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "relative",
              background: C.bg,
              borderRadius: "20px 20px 0 0",
              padding: "20px 16px 32px",
              maxHeight: "70vh",
              overflowY: "auto",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <button
                onClick={() => setEditingChips(null)}
                style={{ fontSize: 14, fontWeight: 600, color: C.sub, background: "none", border: "none", cursor: "pointer" }}
              >
                Cancel
              </button>
              <p style={{ fontSize: 16, fontWeight: 700, color: C.text }}>{editingChips.label}</p>
              <button
                onClick={async () => {
                  track(`${editingChips.type}_edit_saved`, { count: editingChipsData.length });
                  setSaving(true);
                  try {
                    await actions.updateProfile({ [editingChips.fieldKey]: editingChipsData });
                  } catch (err) {
                    console.error("Save failed:", err);
                  }
                  setSaving(false);
                  setEditingChips(null);
                }}
                disabled={saving || editingChipsData.length < 3}
                style={{ fontSize: 14, fontWeight: 700, color: saving || editingChipsData.length < 3 ? C.sub : C.primary, background: "none", border: "none", cursor: "pointer" }}
              >
                {saving ? "Saving…" : "Save"}
              </button>
            </div>
            <p style={{ fontSize: 12, color: C.sub, marginBottom: 12 }}>Pick 3-8</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {editingChips.pool.map((item) => {
                const selected = editingChipsData.includes(item);
                return (
                  <button
                    key={item}
                    onClick={() => {
                      if (selected) {
                        setEditingChipsData(editingChipsData.filter((v) => v !== item));
                      } else if (editingChipsData.length < 8) {
                        setEditingChipsData([...editingChipsData, item]);
                      }
                    }}
                    style={{
                      padding: "8px 14px",
                      borderRadius: 9999,
                      fontSize: 13,
                      fontWeight: 600,
                      fontFamily: FONT,
                      background: selected ? C.primarySoft : C.surface,
                      color: selected ? C.primary : C.sub,
                      border: selected ? `2px solid ${C.primary}` : `1.5px solid ${C.border}`,
                      cursor: "pointer",
                      transition: "all 0.15s",
                    }}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
            <p style={{ fontSize: 12, color: C.sub, textAlign: "center", marginTop: 12 }}>{editingChipsData.length}/8 selected</p>
          </div>
        </div>
      )}
    </div>
  );
}
