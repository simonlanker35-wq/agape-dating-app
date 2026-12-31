import { useRef, useState } from "react";
import { Camera, RefreshCw, ShieldCheck } from "lucide-react";
import { compressPhoto } from "../services/api";
import { track } from "../services/posthog";

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

// A random pose makes sure the selfie is taken now, by the person, and not copied from somewhere.
export const POSES = [
  { id: "peace", emoji: "✌️", text: "Hold up two fingers" },
  { id: "thumb", emoji: "👍", text: "Give a thumbs up" },
  { id: "wave", emoji: "👋", text: "Wave at the camera" },
  { id: "point", emoji: "☝️", text: "Point one finger up" },
  { id: "chin", emoji: "🤔", text: "Touch your chin with one hand" },
];
export const randomPose = () => POSES[Math.floor(Math.random() * POSES.length)];

const THEMES = {
  dark: { text: "#F5F0E8", sub: "#A39888", surface: "#2E281F", border: "#3D362B", primary: "#B8912A", onPrimary: "#000" },
  light: { text: "#1A1612", sub: "#8C857C", surface: "#F4F2EE", border: "#E8E4DF", primary: "#B8912A", onPrimary: "#fff" },
};

// Take a selfie with the pose shown, look at it, then send it.
// onSubmit(dataUrl, poseText) may be async; while it runs the button shows `busyLabel`.
export default function SelfieCheck({ theme = "light", onSubmit, submitLabel = "Send selfie", busyLabel = "Sending…", initialPose, compact = false }) {
  const T = THEMES[theme] || THEMES.light;
  const [pose, setPose] = useState(() => initialPose || randomPose());
  const [shot, setShot] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef(null);

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    try {
      setShot(await compressPhoto(file, 900, 0.82));
      track("selfie_taken", { pose: pose.id });
    } catch (_) {
      setError("That photo could not be opened. Please try again.");
    }
  };

  const send = async () => {
    if (!shot || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit?.(shot, `${pose.emoji} ${pose.text}`);
      track("selfie_sent", { pose: pose.id });
    } catch (err) {
      setError(err?.message || "Could not send your selfie. Please try again.");
    }
    setBusy(false);
  };

  const newPose = () => { setPose((p) => { let n = randomPose(); while (n.id === p.id) n = randomPose(); return n; }); setShot(null); };

  const btn = { width: "100%", padding: 17, borderRadius: 999, fontSize: 16, fontWeight: 700, border: "none", cursor: "pointer", fontFamily: FONT, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, fontFamily: FONT }}>
      {/* capture="user" opens the front camera on phones; on a computer it falls back to choosing a file */}
      <input ref={input} type="file" accept="image/*" capture="user" style={{ display: "none" }} onChange={onFile} />

      <div style={{ display: "flex", gap: 14, alignItems: "center", padding: compact ? "12px 14px" : "16px 18px", borderRadius: 18, background: T.surface }}>
        <span aria-hidden="true" style={{ fontSize: compact ? 30 : 38, lineHeight: 1 }}>{pose.emoji}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 12, color: T.sub }}>Your pose</p>
          <p style={{ margin: "2px 0 0", fontSize: compact ? 16 : 18, fontWeight: 600, color: T.text, lineHeight: 1.3 }}>{pose.text}</p>
        </div>
        <button onClick={newPose} aria-label="Give me a different pose" style={{ background: "none", border: "none", padding: 8, cursor: "pointer", color: T.sub }}>
          <RefreshCw size={18} />
        </button>
      </div>

      {shot ? (
        <img src={shot} alt="Your selfie" style={{ width: compact ? "50%" : "58%", alignSelf: "center", aspectRatio: "3/4", objectFit: "cover", borderRadius: 18, display: "block" }} />
      ) : (
        <button onClick={() => input.current?.click()} style={{ width: compact ? "50%" : "58%", alignSelf: "center", aspectRatio: "3/4", borderRadius: 18, border: `2px dashed ${T.primary}`, background: "transparent", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, cursor: "pointer", color: T.primary, fontFamily: FONT }}>
          <Camera size={34} />
          <span style={{ fontSize: 15, fontWeight: 600 }}>Take selfie</span>
        </button>
      )}

      <p style={{ margin: 0, fontSize: 13, color: T.sub, lineHeight: 1.5, display: "flex", gap: 8, alignItems: "flex-start" }}>
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
        <span>Only the agape team sees this selfie. It is never shown on your profile.</span>
      </p>

      {error && <p role="alert" style={{ margin: 0, color: "#e53e3e", fontSize: 14, textAlign: "center" }}>{error}</p>}

      {shot ? (
        <>
          <button onClick={send} disabled={busy} style={{ ...btn, background: T.primary, color: T.onPrimary, opacity: busy ? 0.6 : 1 }}>{busy ? busyLabel : submitLabel}</button>
          <button onClick={() => input.current?.click()} disabled={busy} style={{ ...btn, background: "transparent", color: T.sub, padding: 10 }}>Take it again</button>
        </>
      ) : (
        <button onClick={() => input.current?.click()} style={{ ...btn, background: T.primary, color: T.onPrimary }}><Camera size={18} /> Open camera</button>
      )}
    </div>
  );
}
