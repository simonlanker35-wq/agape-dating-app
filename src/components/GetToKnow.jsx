import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X, Heart, Lock } from "lucide-react";
import { rateItems, ratingValue, LOVED_AT } from "../utils/taste";
import AudioPlayer from "./AudioPlayer";
import PhotoCarousel from "./PhotoCarousel";
import { SHADOW, SHADOW_BTN } from "../styles/ui";

const C = { bg: "#FFFFFF", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };
const FONT = "'Outfit', system-ui, sans-serif";
const SERIF = "'Lora', Georgia, serif";

// What the slider says at each position (value -1 … 1)
const verdict = (v) => (v <= -0.6 ? "Not for me" : v < -0.15 ? "Not really" : v <= 0.15 ? "Neutral" : v < LOVED_AT ? "I like it" : "Love it");

// Drag from "Not for me" (left) to "Love it" (right). Arrow keys work too.
function RateSlider({ value, onChange }) {
  const track = useRef(null);
  const set = (clientX) => {
    const r = track.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (clientX - r.left - 22) / (r.width - 44))); // the handle's centre runs 22px inside each end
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
        style={{ position: "relative", height: 56, touchAction: "none", cursor: "pointer", outline: "none" }}>
        <div style={{ position: "absolute", left: 22, right: 22, top: 22, height: 12, borderRadius: 6, background: "linear-gradient(90deg, #D9D4CC 0%, #EFE6CF 50%, #B8912A 100%)" }} />
        <div style={{ position: "absolute", top: 6, left: `calc((100% - 44px) * ${x})`, width: 44, height: 44, borderRadius: 22, background: value == null ? "#fff" : love ? C.primary : "#fff",
          border: value == null ? `2px dashed ${C.primary}` : `2px solid ${C.primary}`, boxShadow: love ? SHADOW_BTN : SHADOW,
          display: "flex", alignItems: "center", justifyContent: "center", transition: "background 0.15s" }}>
          <Heart size={18} color={love ? "#fff" : C.primary} fill={love ? "#fff" : value != null && value > 0.15 ? C.primary : "none"} />
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, fontWeight: 700, margin: "2px 0 0" }}>
        <span style={{ color: C.sub }}>Not for me</span>
        <span style={{ color: C.primary }}>Love it</span>
      </div>
    </div>
  );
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
    <div style={{ position: "fixed", inset: 0, maxWidth: 430, margin: "0 auto", zIndex: 800, background: done ? C.bg : C.primarySoft, display: "flex", flexDirection: "column", fontFamily: FONT }}>
      {!done ? (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "max(40px, calc(env(safe-area-inset-top, 0px) + 24px)) 16px 8px" }}>
            <button onClick={() => (i > 0 ? setI(i - 1) : onClose())} aria-label={i > 0 ? "Previous" : "Close"}
              style={{ width: 44, height: 44, borderRadius: 22, border: "none", background: "#fff", boxShadow: SHADOW, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
              {i > 0 ? <ChevronLeft size={22} /> : <X size={20} />}
            </button>
            <div style={{ flex: 1 }}>
              <p style={{ fontSize: 13, fontWeight: 700, color: C.sub, margin: "0 0 6px", textAlign: "center" }}>Getting to know {profile.name} · {i + 1} of {items.length}</p>
              <div style={{ height: 6, borderRadius: 3, background: "#fff", overflow: "hidden" }}>
                <div style={{ height: "100%", width: `${(i / items.length) * 100}%`, background: C.primary, transition: "width 0.25s" }} />
              </div>
            </div>
            <span style={{ width: 44 }} />
          </div>

          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", justifyContent: "center", padding: "12px 20px" }}>
            <div key={item.key} style={{ background: "#fff", borderRadius: 22, boxShadow: SHADOW, padding: "26px 22px", animation: "fadeIn 0.25s ease" }}>
              <p style={{ fontSize: 12, fontWeight: 800, color: C.primary, letterSpacing: "0.1em", textTransform: "uppercase", margin: "0 0 10px" }}>{item.group}</p>
              {item.group === "Prompt" ? (
                <>
                  <p style={{ fontSize: 16, fontWeight: 600, color: C.sub, margin: "0 0 10px", lineHeight: 1.4 }}>{item.label}</p>
                  {item.answer && <p style={{ fontFamily: SERIF, fontSize: 25, fontWeight: 600, color: C.text, margin: 0, lineHeight: 1.35, overflowWrap: "anywhere" }}>{item.answer}</p>}
                  {item.voice?.url && <div style={{ marginTop: 14 }}><AudioPlayer src={item.voice.url} duration={item.voice.duration} /></div>}
                </>
              ) : (
                <p style={{ fontFamily: SERIF, fontSize: 26, fontWeight: 600, color: C.text, margin: 0, lineHeight: 1.3 }}>{item.label}</p>
              )}
            </div>
            <p style={{ fontSize: 13.5, color: C.sub, textAlign: "center", margin: "16px 10px 0", lineHeight: 1.45, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
              <Lock size={14} /> Photos unlock when you've rated everything
            </p>
          </div>

          <div style={{ padding: "8px 16px max(20px, env(safe-area-inset-bottom, 20px))" }}>
            <p style={{ textAlign: "center", fontSize: 17, fontWeight: 700, color: value == null ? C.sub : C.text, margin: "0 0 4px", minHeight: 24 }}>
              {value == null ? "Drag to rate" : verdict(value)}
            </p>
            <RateSlider value={value} onChange={setValue} />
            <button onClick={next} disabled={value == null}
              style={{ width: "100%", marginTop: 14, padding: "18px 0", borderRadius: 16, border: "none", fontSize: 17, fontWeight: 700, fontFamily: FONT,
                cursor: value == null ? "default" : "pointer", background: value == null ? C.border : C.primary, color: value == null ? C.sub : "#fff",
                boxShadow: value == null ? "none" : SHADOW_BTN, transition: "background 0.15s" }}>
              {i + 1 >= items.length ? "Unlock photos" : "Next"}
            </button>
          </div>
        </>
      ) : (
        <>
          <div style={{ flex: 1, minHeight: 0, overflowY: "auto", paddingBottom: 24 }}>
            <PhotoCarousel photos={profile.photos} name={profile.name} maxHeight="52vh">
              <button onClick={onClose} aria-label="Back" style={{ zIndex: 3, position: "absolute", top: "max(40px, calc(env(safe-area-inset-top, 0px) + 28px))", left: 14, width: 44, height: 44, borderRadius: 22, border: "none", background: "rgba(0,0,0,0.45)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                <ChevronLeft size={22} strokeWidth={2.2} />
              </button>
            </PhotoCarousel>
            <div style={{ padding: "18px 20px 0" }}>
              <p style={{ fontSize: 12, fontWeight: 800, color: C.primary, letterSpacing: "0.1em", margin: 0 }}>✦ PHOTOS UNLOCKED</p>
              <h2 style={{ fontFamily: SERIF, fontSize: 27, fontWeight: 600, color: C.text, margin: "6px 0 8px" }}>{profile.name}{profile.age ? <span style={{ fontFamily: FONT, fontWeight: 400 }}>, {profile.age}</span> : null}</h2>
              {loved.length > 0 ? (
                <>
                  <p style={{ fontSize: 15, color: C.sub, margin: "0 0 10px" }}>What you loved:</p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                    {loved.map((it) => (
                      <span key={it.key} style={{ padding: "9px 14px", borderRadius: 999, background: C.primarySoft, color: C.primary, fontSize: 14.5, fontWeight: 600 }}>
                        {it.label}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p style={{ fontSize: 15, color: C.sub, margin: 0 }}>Nothing stood out as a "love it" this time — that's fine.</p>
              )}
              <p style={{ fontSize: 13.5, color: C.sub, margin: "16px 0 0", lineHeight: 1.5 }}>Your ratings help choose the people in your next weeks.</p>
              <button onClick={onSeeProfile} style={{ marginTop: 14, padding: "12px 18px", borderRadius: 999, border: "none", background: C.surface, color: C.text, fontSize: 15, fontWeight: 600, fontFamily: FONT, cursor: "pointer" }}>See full profile</button>
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, padding: "12px 16px max(20px, env(safe-area-inset-bottom, 20px))", borderTop: `1px solid ${C.border}` }}>
            <button onClick={onPass} style={{ flex: 1, padding: "17px 0", borderRadius: 14, border: "none", background: "#fff", boxShadow: SHADOW, color: C.text, fontSize: 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer" }}>Not for me</button>
            <button onClick={() => onReachOut(loved.filter((it) => it.chip).map((it) => it.chip))}
              style={{ flex: 2, padding: "17px 0", borderRadius: 14, border: "none", background: C.primary, boxShadow: SHADOW_BTN, color: "#fff", fontSize: 16.5, fontWeight: 700, fontFamily: FONT, cursor: "pointer" }}>Reach out</button>
          </div>
        </>
      )}
    </div>,
    document.body
  );
}
