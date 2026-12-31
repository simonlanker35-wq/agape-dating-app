import { useEffect, useState } from "react";
import { Camera, ChevronRight, Hourglass } from "lucide-react";
import { useApp } from "../context/AppContext";
import * as api from "../services/api";
import InReview from "./InReview";

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

// While a new profile is being checked the whole app works, but what the person sends is held back.
// This bar sits above the navigation, says where they stand and how many likes are waiting, and opens
// the full status (or the selfie camera when one is still needed).
export default function ReviewBar() {
  const { state, dispatch } = useApp();
  const me = state.currentUser;
  const selfie = state.myVerifications?.selfie;
  const rejected = me?.reviewStatus === "rejected" && selfie?.status !== "pending";
  const needsSelfie = !rejected && state.verificationsLoaded && !selfie;
  const [open, setOpen] = useState(false);
  const [held, setHeld] = useState(0);

  // Has the team decided yet? (realtime tells us too; this is the safety net)
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      try { dispatch({ type: "SET_VERIFICATIONS", payload: await api.getMyVerifications() }); } catch (_) {}
      try { dispatch({ type: "SET_USER", payload: await api.getMe() }); } catch (_) {}
    };
    const t = setInterval(check, 30000);
    return () => clearInterval(t);
  }, [dispatch]);

  // Everything sent so far is waiting: count the likes and waves
  useEffect(() => {
    if (!me?.id) return;
    api.countMySentLikes().then(setHeld).catch(() => {});
  }, [me?.id, state.likes.length]);

  const friends = state.mode === "friends";
  const what = held === 1 ? (friends ? "wave" : "like") : (friends ? "waves" : "likes");
  const title = needsSelfie ? "Take your selfie to go live" : rejected ? "Your selfie needs another try" : "Your profile is being checked";
  const sub = needsSelfie || rejected
    ? "Your likes are sent once you're verified"
    : held > 0 ? `${held} ${what} waiting, sent once you're verified` : "Look around and send likes in the meantime";
  const urgent = needsSelfie || rejected;

  return (
    <>
      <button onClick={() => setOpen(true)} aria-label={`${title}. ${sub}. Open details.`}
        style={{
          position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: "calc(env(safe-area-inset-bottom, 0px) + 92px)",
          width: "calc(100% - 32px)", maxWidth: 398, zIndex: 101, display: "flex", alignItems: "center", gap: 12,
          padding: "10px 12px 10px 14px", borderRadius: 16, border: "none", cursor: "pointer", textAlign: "left", fontFamily: FONT,
          background: urgent ? "#B8912A" : "#FBF5E6", color: urgent ? "#fff" : "#1A1612",
          boxShadow: "0 6px 20px rgba(26,22,18,0.18)",
        }}>
        <span style={{ width: 34, height: 34, borderRadius: 17, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: urgent ? "rgba(255,255,255,0.2)" : "#fff" }}>
          {urgent ? <Camera size={18} color="#fff" /> : <Hourglass size={17} color="#B8912A" />}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 600, lineHeight: 1.25 }}>{title}</span>
          <span style={{ display: "block", fontSize: 12, opacity: urgent ? 0.9 : 0.7, marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{sub}</span>
        </span>
        <ChevronRight size={18} style={{ flexShrink: 0, opacity: 0.7 }} />
      </button>
      {open && <InReview onClose={() => setOpen(false)} />}
    </>
  );
}
