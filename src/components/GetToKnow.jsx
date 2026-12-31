import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X, Heart, Lock } from "lucide-react";
import { rateItems, ratingValue, LOVED_AT } from "../utils/taste";
import AudioPlayer from "./AudioPlayer";
import PhotoCarousel from "./PhotoCarousel";

const C = { bg: "#FFFFFF", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };
const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const SERIF = "'Lora', Georgia, serif";

// What the slider says at each position (value -1 … 1)
const verdict = (v) => (v <= -0.6 ? "Not for me" : v < -0.15 ? "Not really" : v <= 0.15 ? "Neutral" : v < LOVED_AT ? "I like it" : "Love it");

// Drag from "Not for me" (left) to "Love it" (right). Arrow keys work too.
function RateSlider({ value, onChange }) {
  const track = useRef(null);
  const H = 34; // handle size
  const set = (clientX) => {
    const r = track.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (clientX - r.left - H / 2) / (r.width - H))); // the handle's centre stays inside the ends
    onChange(Math.round((x * 2 - 1) * 100) / 100);
  };
  const x = value == null ? 0.5 : (value + 1) / 2;
  const love = value != null && value >= LOVED_AT;
  return (
    <div>
      <div ref={track} role="slider" tabIndex={0} aria-label="How much do you like this?" aria-valuemin={-100} aria-valuemax={100}
        aria-valuenow={Math.round((value ?? 0) * 100)} aria-valuetext={value == null ? "Not rated yet" : verdict(value)}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); }}
        onPointerMove={(e) => { if (e.buttons || e.pointerType === "touch") { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e.clientX); } }}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 0.1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -0.1 : 0;
          if (step) { e.preventDefault(); onChange(Math.round(Math.min(1, Math.max(-1, (value ?? 0) + step)) * 100) / 100); }
        }}
        style={{ position: "relative", height: 48, touchAction: "none", cursor: "pointer", outline: "none" }}>
        {/* plain track; the part on the handle's side of the middle fills in */}
        <div style={{ position: "absolute", left: H / 2, right: H / 2, top: 22, height: 4, borderRadius: 2, background: "#ECE8E2" }} />
        {value != null && (
          <div style={{ position: "absolute", top: 22, height: 4, borderRadius: 2, background: value >= 0 ? C.primary : "#B5AEA4",
            left: `calc(${H / 2}px + (100% - ${H}px) * ${Math.min(x, 0.5)})`, width: `calc((100% - ${H}px) * ${Math.abs(x - 0.5)})` }} />
        )}
        <div style={{ position: "absolute", left: "50%", top: 18, width: 2, height: 12, marginLeft: -1, borderRadius: 1, background: "#D9D4CC" }} />
        <div style={{ position: "absolute", top: 7, left: `calc((100% - ${H}px) * ${x})`, width: H, height: H, borderRadius: H / 2,
          background: love ? C.primary : "#fff", border: `1.5px solid ${value == null ? "#CFC9C0" : C.primary}`, boxShadow: "0 1px 4px rgba(26,22,18,0.15)",
          display: "flex", alignItems: "center", justifyContent: "center", transition: "background 0.15s" }}>
          {love && <Heart size={14} color="#fff" fill="#fff" />}
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, color: C.sub, margin: "0 2px" }}>
        <span>Not for me</span>
        <span>Love it</span>
      </div>
    </div>
  );
}

// How one item reads on screen: a small line saying what it is, then the answer itself
function heading(item) {
  const k = item.key.slice(0, item.key.indexOf(":"));
  const v = item.key.slice(item.key.indexOf(":") + 1);
  if (k === "Denomination") return ["Faith", v];
  if (k === "churchAttendance") return ["At church", v];
  if (k === "lookingFor") return ["Looking for", v];
  if (k === "wantsChildren") return ["Wants children", v];
  if (k === "hasChildren") return ["Children of their own", v === "Yes" ? "Yes" : "Not yet"];
  return [item.group, item.label];
}

// Personality before photos: rate someone's prompts and the essentials (denomination, church,
// what they're looking for, children) one by one. Their photos unlock when everything is rated.
// onRated(ratings) is called once at the end; afterwards the reveal screen offers the next steps.
export default function GetToKnow({ profile, initialRatings = null, onRated, onClose, onReachOut, onPass, onSeeProfile }) {
  const items = rateItems(profile);
  const [ratings, setRatings] = useState(() => initialRatings || {});
  const [i, setI] = useState(() => (initialRatings ? items.length : 0));
  const done = i >= items.length;
  const item = items[i];

  // the slider's position for this item: what was rated before (when going back), else not moved yet
  const [draft, setDraft] = useState({});
  const value = done ? null : (draft[item.key] ?? ratingValue(ratings[item.key]));
  const setValue = (v) => setDraft((d) => ({ ...d, [item.key]: v }));

  const next = () => {
    if (value == null) return;
    const all = { ...ratings, [item.key]: value };
    setRatings(all);
    if (i + 1 >= items.length) onRated?.(all);
    setI(i + 1);
  };

  const loved = items.filter((it) => (ratingValue(ratings[it.key]) ?? -1) >= LOVED_AT);

  return createPortal(
    <div style={{ position: "fixed", inset: 0, maxWidth: 430, margin: "0 auto", zIndex: 800, background: C.bg, display: "flex", flexDirection: "column", fontFamily: FONT }}>
      {!done ? (
        <>
          <div style={{ padding: "max(36px, calc(env(safe-area-inset-top, 0px) + 20px)) 20px 0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <button onClick={() => (i > 0 ? setI(i - 1) : onClose())} aria-label={i > 0 ? "Previous" : "Close"}
                style={{ width: 40, height: 40, marginLeft: -8, borderRadius: 20, border: "none", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0, color: C.text }}>
                {i > 0 ? <ChevronLeft size={24} /> : <X size={22} />}
              </button>
              <p style={{ flex: 1, fontSize: 15, fontWeight: 500, color: C.text, margin: 0 }}>{profile.name}</p>
              <span style={{ fontSize: 14, color: C.sub }}>{i + 1} of {items.length}</span>
            </div>
            {/* one short bar per item */}
            <div style={{ display: "flex", gap: 4, marginTop: 10 }}>
              {items.map((it, n) => <span key={it.key} style={{ flex: 1, height: 3, borderRadius: 2, background: n < i ? C.primary : n === i ? C.text : "#ECE8E2" }} />)}
            </div>
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", justifyContent: "center", padding: "20px 24px" }}>
            {(() => {
              const [small, big] = heading(item);
              return (
                <div key={item.key} style={{ animation: "fadeIn 0.25s ease" }}>
                  {item.group === "Prompt" ? (
                    <>
                      <p style={{ fontSize: 15, color: C.sub, margin: "0 0 12px", lineHeight: 1.4 }}>{item.label}</p>
                      {item.answer && <p style={{ fontFamily: SERIF, fontSize: 27, fontWeight: 500, color: C.text, margin: 0, lineHeight: 1.35, overflowWrap: "anywhere" }}>{item.answer}</p>}
                      {item.voice?.url && <div style={{ marginTop: 16 }}><AudioPlayer src={item.voice.url} duration={item.voice.duration} /></div>}
                    </>
                  ) : (
                    <>
                      <p style={{ fontSize: 15, color: C.sub, margin: "0 0 8px" }}>{small}</p>
                      <p style={{ fontFamily: SERIF, fontSize: 34, fontWeight: 500, color: C.text, margin: 0, lineHeight: 1.2 }}>{big}</p>
                    </>
                  )}
                </div>
              );
            })()}
          </div>

          <div style={{ padding: "8px 20px max(20px, env(safe-area-inset-bottom, 20px))" }}>
            <p style={{ textAlign: "center", fontSize: 16, fontWeight: 500, color: value == null ? C.sub : C.text, margin: "0 0 2px", minHeight: 22 }}>
              {value == null ? "Slide to say how you feel" : verdict(value)}
            </p>
            <RateSlider value={value} onChange={setValue} />
            <button onClick={next} disabled={value == null}
              style={{ width: "100%", marginTop: 16, padding: "16px 0", borderRadius: 12, fontSize: 16, fontWeight: 600, fontFamily: FONT,
                cursor: value == null ? "default" : "pointer", border: value == null ? `1px solid ${C.border}` : `1px solid ${C.primary}`,
                background: value == null ? "#fff" : C.primary, color: value == null ? "#B5AEA4" : "#fff", transition: "background 0.15s" }}>
              {i + 1 >= items.length ? "Show photos" : "Next"}
            </button>
            <p style={{ fontSize: 13, color: C.sub, textAlign: "center", margin: "12px 0 0", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>
              <Lock size={12} /> Photos show after the last one
            </p>
          </div>
        </>
      ) : (
        <>
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingBottom: 24 }}>
            <PhotoCarousel photos={profile.photos} name={profile.name} maxHeight="52vh">
              <button onClick={onClose} aria-label="Back" style={{ zIndex: 3, position: "absolute", top: "max(40px, calc(env(safe-area-inset-top, 0px) + 28px))", left: 14, width: 40, height: 40, borderRadius: 20, border: "none", background: "rgba(0,0,0,0.4)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <ChevronLeft size={22} strokeWidth={2.2} />
              </button>
            </PhotoCarousel>
            <div style={{ padding: "20px 20px 0" }}>
              <h2 style={{ fontFamily: SERIF, fontSize: 30, fontWeight: 600, color: C.text, margin: 0 }}>{profile.name}{profile.age ? <span style={{ fontWeight: 400, color: C.sub }}> {profile.age}</span> : null}</h2>
              {loved.length > 0 ? (
                <>
                  <p style={{ fontSize: 15, color: C.sub, margin: "14px 0 4px" }}>What you liked most</p>
                  <div>
                    {loved.map((it, n) => (
                      <p key={it.key} style={{ display: "flex", gap: 10, alignItems: "baseline", fontSize: 15.5, color: C.text, margin: 0, padding: "11px 0", borderTop: n ? `1px solid ${C.border}` : "none", lineHeight: 1.4 }}>
                        <Heart size={13} color={C.primary} fill={C.primary} style={{ flexShrink: 0, position: "relative", top: 1 }} />
                        <span>{it.group === "Prompt" ? it.label : heading(it).join(": ")}</span>
                      </p>
                    ))}
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 15, color: C.sub, margin: "10px 0 0", lineHeight: 1.5 }}>Nothing got a "love it" this time. That's fine, some people take a second look.</p>
              )}
              <button onClick={onSeeProfile} style={{ marginTop: 16, padding: 0, border: "none", background: "none", color: C.primary, fontSize: 15, fontWeight: 600, fontFamily: FONT, cursor: "pointer", textDecoration: "underline", textUnderlineOffset: 3 }}>See the full profile</button>
              <p style={{ fontSize: 13.5, color: C.sub, margin: "18px 0 0", lineHeight: 1.5 }}>What you rated helps us pick your next weeks.</p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, padding: "12px 16px max(20px, env(safe-area-inset-bottom, 20px))", borderTop: `1px solid ${C.border}` }}>
            <button onClick={onPass} style={{ flex: 1, padding: "16px 0", borderRadius: 12, border: `1px solid ${C.border}`, background: "#fff", color: C.text, fontSize: 16, fontWeight: 500, fontFamily: FONT, cursor: "pointer" }}>Not for me</button>
            <button onClick={() => onReachOut(loved.filter((it) => it.chip).map((it) => it.chip))}
              style={{ flex: 2, padding: "16px 0", borderRadius: 12, border: "none", background: C.primary, color: "#fff", fontSize: 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer" }}>Reach out</button>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
