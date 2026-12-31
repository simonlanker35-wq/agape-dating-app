import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BadgeCheck, ClipboardCheck, ChevronRight, X } from "lucide-react";
import { useApp } from "../context/AppContext";
import * as api from "../services/api";
import SelfieCheck from "./SelfieCheck";
import ReviewQueue from "./ReviewQueue";
import InReview from "./InReview";
import { SHADOW } from "../styles/ui";
import { track } from "../services/posthog";

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };

// On Me: where your verification stands, a way to get the gold badge, and (for the team) the review queue.
export default function VerifyCard() {
  const { state, dispatch } = useApp();
  const me = state.currentUser;
  const selfie = state.myVerifications?.selfie;
  const [admin, setAdmin] = useState(false);
  const [waiting, setWaiting] = useState(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);

  useEffect(() => {
    let off = false;
    api.amIAdmin().then((yes) => {
      if (off || !yes) return;
      setAdmin(true);
      api.getReviewQueue().then((l) => !off && setWaiting(l.length)).catch(() => {});
    });
    return () => { off = true; };
  }, [queueOpen]);

  if (!me) return null;
  const inReview = (me.reviewStatus || "approved") !== "approved";

  const send = async (shot, pose) => {
    const v = await api.submitSelfie(shot, pose);
    dispatch({ type: "SET_VERIFICATIONS", payload: { ...(state.myVerifications || {}), selfie: v } });
    setSheet(false);
  };

  const card = { borderRadius: 16, padding: 16, background: C.card, boxShadow: SHADOW, fontFamily: FONT };
  const row = { display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", cursor: "pointer", border: "none", fontFamily: FONT };

  let status = null;
  if (inReview) {
    status = (
      <button onClick={() => setStatusOpen(true)} style={{ ...card, ...row }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: C.text }}>{me.reviewStatus === "rejected" ? "Your selfie needs another try" : "Your profile is being checked"}</span>
          <span style={{ display: "block", fontSize: 13, color: C.sub, marginTop: 2, lineHeight: 1.45 }}>
            {me.reviewStatus === "rejected"
              ? "Tap to take a new selfie. Your profile goes live once it's verified."
              : "Others see you, and the likes you send, as soon as you're verified."}
          </span>
        </span>
        <ChevronRight size={18} color={C.sub} style={{ flexShrink: 0 }} />
      </button>
    );
  } else if (!me.isVerified) {
    const pending = selfie?.status === "pending";
    const rejected = selfie?.status === "rejected";
    status = (
      <button onClick={() => { if (!pending) { track("verify_card_opened"); setSheet(true); } }} style={{ ...card, ...row, cursor: pending ? "default" : "pointer" }}>
        <BadgeCheck size={30} color={C.primary} strokeWidth={1.6} style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: C.text }}>
            {pending ? "Selfie sent" : rejected ? "Your selfie wasn't verified" : "Get your gold badge"}
          </span>
          <span style={{ display: "block", fontSize: 13, color: C.sub, marginTop: 2, lineHeight: 1.45 }}>
            {pending ? "We'll check it soon. The badge appears next to your name once it's verified."
              : rejected ? (selfie.note || "Please take a new one.")
              : "Take a quick selfie. Once our team has checked it, everyone sees you're real."}
          </span>
        </span>
        {!pending && <ChevronRight size={18} color={C.sub} style={{ flexShrink: 0 }} />}
      </button>
    );
  }

  return (
    <>
      {admin && (
        <button onClick={() => setQueueOpen(true)} style={{ ...card, ...row }}>
          <ClipboardCheck size={26} color={C.primary} strokeWidth={1.7} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>
            <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: C.text }}>Review profiles</span>
            <span style={{ display: "block", fontSize: 13, color: C.sub, marginTop: 2 }}>
              {waiting == null ? "Only you see this" : waiting === 0 ? "Nobody is waiting" : `${waiting} waiting for a check`}
            </span>
          </span>
          {waiting > 0 && <span style={{ minWidth: 24, height: 24, padding: "0 7px", borderRadius: 12, background: C.primary, color: "#fff", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>{waiting}</span>}
          <ChevronRight size={18} color={C.sub} />
        </button>
      )}
      {status}

      {statusOpen && <InReview onClose={() => setStatusOpen(false)} />}
      {queueOpen && createPortal(<ReviewQueue onClose={() => setQueueOpen(false)} />, document.body)}

      {sheet && createPortal(
        <div data-dismiss onClick={() => setSheet(false)} style={{ position: "fixed", inset: 0, zIndex: 10040, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div role="dialog" aria-label="Get verified" onClick={(e) => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 480, maxHeight: "92vh", overflowY: "auto", background: C.bg, borderRadius: "24px 24px 0 0", padding: "20px 20px max(24px, env(safe-area-inset-bottom, 24px))", fontFamily: FONT, animation: "sheetSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)" }}>
            <div style={{ display: "flex", alignItems: "flex-start", gap: 10, marginBottom: 6 }}>
              <h2 style={{ flex: 1, fontSize: 22, fontWeight: 700, color: C.text, margin: 0 }}>Get verified</h2>
              <button onClick={() => setSheet(false)} aria-label="Close" style={{ background: "none", border: "none", padding: 4, cursor: "pointer", color: C.sub }}><X size={22} /></button>
            </div>
            <p style={{ fontSize: 14, color: C.sub, lineHeight: 1.5, margin: "0 0 16px" }}>
              Take a selfie doing the pose below. A person on our team compares it with your photos, then the gold badge shows next to your name.
            </p>
            <SelfieCheck onSubmit={send} compact />
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
