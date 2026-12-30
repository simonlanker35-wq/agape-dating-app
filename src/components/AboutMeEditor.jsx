import { useState } from "react";
import Sheet from "./Sheet";
import { ABOUT_MAX } from "./AboutMe";
import { track } from "../services/posthog";
import {  } from "../styles/ui";

// Write or change the "About me" text from the profile. Saving an empty text removes it.
export default function AboutMeEditor({ value, onSave, onClose }) {
  const [text, setText] = useState(value || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await onSave(text.trim());
      track("about_me_saved", { length: text.trim().length });
      onClose();
    } catch (e) {
      setError(e.message || "Couldn't save. Please try again.");
      setBusy(false);
    }
  };
  return (
    <Sheet title="About me" onClose={onClose}
      footer={<button onClick={save} disabled={busy} style={{ width: "100%", padding: "17px 0", borderRadius: 14, border: "none", background: "#B8912A", color: "#fff", fontSize: 16, fontWeight: 700, fontFamily: "inherit", cursor: "pointer", opacity: busy ? 0.6 : 1 }}>{busy ? "Saving…" : "Save"}</button>}>
      <p style={{ fontSize: 14, color: "#6F6A62", margin: "0 0 12px", lineHeight: 1.5 }}>A few lines in your own words: what you enjoy, what your faith means to you, who you hope to meet.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={ABOUT_MAX} rows={7} autoFocus aria-label="About me"
        style={{ width: "100%", boxSizing: "border-box", resize: "none", padding: "12px 14px", borderRadius: 14, border: "1.5px solid #E8E4DF", background: "#FAFAF8", fontSize: 16, lineHeight: 1.5, fontFamily: "inherit", color: "#1A1612", outline: "none" }} />
      <p style={{ fontSize: 12, color: "#8C857C", textAlign: "right", margin: "4px 0 0" }}>{text.length}/{ABOUT_MAX}</p>
      {error && <p role="alert" style={{ fontSize: 13.5, color: "#DC2626", margin: "6px 0 0" }}>{error}</p>}
    </Sheet>
  );
}
