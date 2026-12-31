import { createPortal } from "react-dom";
import { Check, Hourglass, ShieldCheck, ShieldAlert, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import * as api from "../services/api";
import SelfieCheck from "./SelfieCheck";
import { SHADOW } from "../styles/ui";

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const DISPLAY = "'Outfit', system-ui, sans-serif";
const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };

// Where a new profile stands while a person on the team checks it (review_status in
// supabase/profile_review.sql). Opened from the bar above the navigation; the app stays usable.
export default function InReview({ onClose }) {
  const { state, dispatch } = useApp();
  const me = state.currentUser;
  const selfie = state.myVerifications?.selfie;
  const rejected = me?.reviewStatus === "rejected" && selfie?.status !== "pending";
  const needsSelfie = !rejected && !selfie;

  const sendSelfie = async (shot, pose) => {
    const v = await api.submitSelfie(shot, pose);
    dispatch({ type: "SET_VERIFICATIONS", payload: { ...(state.myVerifications || {}), selfie: v } });
    try { dispatch({ type: "SET_USER", payload: await api.getMe() }); } catch (_) {}
  };

  const first = (me?.name || "").split(" ")[0];
  const steps = [
    { label: "Profile created", done: true },
    { label: "Selfie sent", done: !!selfie },
    { label: "Checked by a person on our team", done: false },
    { label: "Your profile goes live", done: false },
  ];

  const icon = (Icon, color, bg) => (
    <div style={{ width: 64, height: 64, borderRadius: 32, background: bg, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 18px" }}>
      <Icon size={30} color={color} strokeWidth={1.8} />
    </div>
  );

  return createPortal(
    <div role="dialog" aria-label="Your verification" style={{ position: "fixed", inset: 0, zIndex: 10040, background: C.bg, overflowY: "auto" }}>
    <button onClick={onClose} aria-label="Close" style={{ position: "fixed", top: "max(14px, env(safe-area-inset-top, 14px))", right: 14, zIndex: 1, width: 40, height: 40, borderRadius: 20, background: C.surface, border: "none", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: C.text }}><X size={20} /></button>
    <div style={{ minHeight: "100%", background: C.bg, padding: "max(40px, env(safe-area-inset-top, 40px)) 22px 48px", fontFamily: FONT, maxWidth: 520, margin: "0 auto" }}>
      {rejected ? (
        <>
          {icon(ShieldAlert, "#B45309", "#FEF3C7")}
          <h1 style={{ fontFamily: DISPLAY, fontSize: 26, fontWeight: 700, color: C.text, textAlign: "center", margin: "0 0 10px", letterSpacing: "-0.4px" }}>We couldn't verify you yet</h1>
          <p style={{ fontSize: 15, color: C.sub, textAlign: "center", lineHeight: 1.55, margin: "0 0 16px" }}>
            Your profile isn't live yet. Please take a new selfie so we can finish checking it. It only takes a moment.
          </p>
          {me?.reviewNote && (
            <p style={{ fontSize: 14, color: C.text, lineHeight: 1.5, margin: "0 0 18px", padding: "12px 14px", borderRadius: 14, background: C.surface }}>
              <span style={{ fontWeight: 600 }}>From our team:</span> {me.reviewNote}
            </p>
          )}
          <SelfieCheck onSubmit={sendSelfie} submitLabel="Send new selfie" />
          <p style={{ fontSize: 13, color: C.sub, textAlign: "center", lineHeight: 1.5, margin: "18px 0 0" }}>
            Do your photos show someone else, or nobody clearly? Change them under Me first, then send your selfie.
          </p>
        </>
      ) : needsSelfie ? (
        <>
          {icon(ShieldCheck, C.primary, C.primarySoft)}
          <h1 style={{ fontFamily: DISPLAY, fontSize: 26, fontWeight: 700, color: C.text, textAlign: "center", margin: "0 0 10px", letterSpacing: "-0.4px" }}>One last step{first ? `, ${first}` : ""}</h1>
          <p style={{ fontSize: 15, color: C.sub, textAlign: "center", lineHeight: 1.55, margin: "0 0 20px" }}>
            Take a quick selfie doing the pose below. A person on our team compares it with your photos, then your profile goes live.
          </p>
          <SelfieCheck onSubmit={sendSelfie} />
        </>
      ) : (
        <>
          {icon(Hourglass, C.primary, C.primarySoft)}
          <h1 style={{ fontFamily: DISPLAY, fontSize: 26, fontWeight: 700, color: C.text, textAlign: "center", margin: "0 0 10px", letterSpacing: "-0.4px" }}>We're checking your profile</h1>
          <p style={{ fontSize: 15, color: C.sub, textAlign: "center", lineHeight: 1.55, margin: "0 0 22px" }}>
            Thanks{first ? `, ${first}` : ""}! A person on the agape team is comparing your selfie with your photos. This usually takes less than a day.
          </p>

          <div style={{ background: C.card, borderRadius: 20, padding: "6px 18px", boxShadow: SHADOW, marginBottom: 18 }}>
            {steps.map((s, i) => (
              <div key={s.label} aria-label={`${s.label}: ${s.done ? "done" : "not yet"}`} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 0", borderTop: i ? `1px solid ${C.border}` : "none" }}>
                <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 12, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: s.done ? C.primary : "transparent", border: s.done ? "none" : `1.5px solid ${C.border}` }}>
                  {s.done && <Check size={14} color="#fff" strokeWidth={3} />}
                </span>
                <span style={{ fontSize: 15, color: s.done ? C.text : C.sub, fontWeight: s.done ? 500 : 400 }}>{s.label}</span>
              </div>
            ))}
          </div>

          <div style={{ background: C.primarySoft, borderRadius: 20, padding: "16px 18px", marginBottom: 18 }}>
            <p style={{ fontSize: 15, fontWeight: 600, color: C.text, margin: "0 0 4px" }}>Look around while you wait</p>
            <p style={{ fontSize: 14, color: C.sub, lineHeight: 1.5, margin: "0 0 14px" }}>
              You can already meet your week, read profiles and send likes. They're kept safe and delivered the moment you're verified, so nobody misses them.
            </p>
            <button onClick={onClose}
              style={{ width: "100%", padding: 15, borderRadius: 999, background: C.text, color: "#fff", border: "none", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
              Back to the app
            </button>
            <button onClick={() => { dispatch({ type: "SET_TAB", payload: "profile" }); onClose?.(); }}
              style={{ width: "100%", padding: 12, marginTop: 6, borderRadius: 999, background: "none", color: C.text, border: "none", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>
              Finish my profile
            </button>
          </div>

          <p style={{ fontSize: 13, color: C.sub, textAlign: "center", lineHeight: 1.55, margin: 0 }}>
            Why we do this: every profile on agape is checked by a person, so there are no bots and no fake photos.
          </p>
        </>
      )}
    </div>
    </div>,
    document.body
  );
}
