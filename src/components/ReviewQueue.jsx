import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, X, RefreshCw } from "lucide-react";
import * as api from "../services/api";

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const DISPLAY = "'Outfit', system-ui, sans-serif";
const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF", red: "#DC2626", green: "#15803D" };

// Reasons the person sees when their selfie is not accepted
const REASONS = [
  "Your face isn't clearly visible in the selfie. Please take it in good light, facing the camera.",
  "We couldn't match the selfie to your profile photos. Please make sure your photos show you.",
  "The pose in your selfie doesn't match the one we asked for.",
  "Your profile photos need to show your face clearly.",
];

const ago = (iso) => {
  if (!iso) return "";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 60) return `${Math.max(1, m)} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};

// For the agape team only (table app_admins): look at each new profile's selfie next to its photos,
// then approve (the profile goes live with the gold badge) or reject with a reason.
export default function ReviewQueue({ onClose }) {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setError("");
    try { setList(await api.getReviewQueue()); }
    catch (err) { setError(err.message); setList([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const decide = async (p, approve, note) => {
    setBusy(p.id);
    setError("");
    try {
      await api.reviewProfile(p.id, approve, note);
      setList((l) => l.filter((x) => x.id !== p.id));
      setRejecting(null);
      setReason("");
    } catch (err) { setError(err.message); }
    setBusy("");
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 10040, background: C.bg, overflowY: "auto", fontFamily: FONT }}>
      <div style={{ position: "sticky", top: 0, zIndex: 2, background: C.bg, display: "flex", alignItems: "center", gap: 8, padding: "max(12px, env(safe-area-inset-top, 12px)) 12px 10px", borderBottom: `1px solid ${C.border}` }}>
        <button onClick={onClose} aria-label="Back" style={{ background: "none", border: "none", padding: 8, cursor: "pointer", color: C.text }}><ArrowLeft size={22} /></button>
        <h1 style={{ flex: 1, fontFamily: DISPLAY, fontSize: 20, fontWeight: 700, color: C.text, margin: 0 }}>Review profiles{list ? ` (${list.length})` : ""}</h1>
        <button onClick={load} aria-label="Refresh" style={{ background: "none", border: "none", padding: 8, cursor: "pointer", color: C.sub }}><RefreshCw size={19} /></button>
      </div>

      <div style={{ padding: "16px 16px 60px", maxWidth: 560, margin: "0 auto" }}>
        {error && <p role="alert" style={{ color: C.red, fontSize: 14, margin: "0 0 12px" }}>{error}</p>}
        {list === null && <p style={{ color: C.sub, fontSize: 15, textAlign: "center", marginTop: 40 }}>Loading…</p>}
        {list && list.length === 0 && !error && (
          <div style={{ textAlign: "center", marginTop: 60 }}>
            <Check size={36} color={C.green} />
            <p style={{ fontSize: 17, fontWeight: 600, color: C.text, margin: "10px 0 4px" }}>All done</p>
            <p style={{ fontSize: 14, color: C.sub, margin: 0 }}>Nobody is waiting for a check.</p>
          </div>
        )}

        {(list || []).map((p) => (
          <div key={p.id} style={{ background: C.card, borderRadius: 20, padding: 16, marginBottom: 16, boxShadow: "0 2px 12px rgba(26,22,18,0.08)" }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 18, fontWeight: 700, color: C.text }}>{p.name}, {p.age}</span>
              <span style={{ fontSize: 13, color: C.sub }}>{[p.gender, p.denomination, p.city].filter(Boolean).join(" · ")}</span>
            </div>
            <p style={{ fontSize: 12, color: C.sub, margin: "4px 0 12px" }}>
              {p.reviewStatus === "approved" ? "Live member, asks for the badge" : p.reviewStatus === "rejected" ? "New profile, sent a new selfie" : "New profile, not live yet"}
              {p.sentAt ? ` · selfie ${ago(p.sentAt)}` : " · no selfie yet"}
            </p>

            {p.pose && (
              <p style={{ fontSize: 14, color: C.text, margin: "0 0 10px", padding: "8px 12px", borderRadius: 12, background: C.primarySoft }}>
                Asked for: <b>{p.pose}</b>
              </p>
            )}

            <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
              <figure style={{ margin: 0, flexShrink: 0 }}>
                {p.selfie
                  ? <img src={p.selfie} alt={`Selfie of ${p.name}`} style={{ width: 150, aspectRatio: "3/4", objectFit: "cover", borderRadius: 14, display: "block", outline: `3px solid ${C.primary}` }} />
                  : <div style={{ width: 150, aspectRatio: "3/4", borderRadius: 14, background: C.surface, display: "flex", alignItems: "center", justifyContent: "center", color: C.sub, fontSize: 13, textAlign: "center", padding: 10 }}>No selfie yet</div>}
                <figcaption style={{ fontSize: 11, color: C.primary, fontWeight: 600, marginTop: 4 }}>Selfie</figcaption>
              </figure>
              {p.photos.map((src, i) => (
                <figure key={i} style={{ margin: 0, flexShrink: 0 }}>
                  <img src={src} alt={`Photo ${i + 1} of ${p.name}`} style={{ width: 112, aspectRatio: "3/4", objectFit: "cover", borderRadius: 14, display: "block" }} />
                  <figcaption style={{ fontSize: 11, color: C.sub, marginTop: 4 }}>Photo {i + 1}</figcaption>
                </figure>
              ))}
            </div>

            {p.bio && <p style={{ fontSize: 14, color: C.text, lineHeight: 1.5, margin: "10px 0 0", whiteSpace: "pre-wrap" }}>{p.bio}</p>}

            {rejecting === p.id ? (
              <div style={{ marginTop: 14 }}>
                <p style={{ fontSize: 14, fontWeight: 600, color: C.text, margin: "0 0 8px" }}>What should they fix?</p>
                {REASONS.map((r) => (
                  <button key={r} onClick={() => setReason(r)}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "11px 12px", marginBottom: 6, borderRadius: 12, fontSize: 14, lineHeight: 1.4, cursor: "pointer", fontFamily: FONT, color: C.text, background: reason === r ? C.primarySoft : C.bg, border: `1.5px solid ${reason === r ? C.primary : C.border}` }}>
                    {r}
                  </button>
                ))}
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} maxLength={300} placeholder="Or write your own reason"
                  style={{ width: "100%", boxSizing: "border-box", padding: 12, borderRadius: 12, border: `1.5px solid ${C.border}`, fontSize: 14, fontFamily: FONT, resize: "vertical" }} />
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button onClick={() => { setRejecting(null); setReason(""); }} style={{ flex: 1, padding: 14, borderRadius: 999, background: C.surface, color: C.text, border: "none", fontSize: 15, fontWeight: 600, cursor: "pointer" }}>Cancel</button>
                  <button onClick={() => decide(p, false, reason.trim())} disabled={!reason.trim() || busy === p.id}
                    style={{ flex: 1, padding: 14, borderRadius: 999, background: C.red, color: "#fff", border: "none", fontSize: 15, fontWeight: 600, cursor: "pointer", opacity: !reason.trim() || busy === p.id ? 0.5 : 1 }}>
                    Send back
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
                <button onClick={() => { setRejecting(p.id); setReason(""); }} disabled={busy === p.id}
                  style={{ flex: 1, padding: 14, borderRadius: 999, background: C.bg, color: C.red, border: `1.5px solid ${C.border}`, fontSize: 15, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                  <X size={17} /> Not verified
                </button>
                <button onClick={() => decide(p, true)} disabled={busy === p.id || !p.selfie}
                  style={{ flex: 1, padding: 14, borderRadius: 999, background: C.green, color: "#fff", border: "none", fontSize: 15, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, opacity: busy === p.id || !p.selfie ? 0.5 : 1 }}>
                  <Check size={17} /> {busy === p.id ? "Saving…" : "Verified"}
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
