import { useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X, Heart, Lock } from "lucide-react";
import { rateItems } from "../utils/taste";
import AudioPlayer from "./AudioPlayer";
import PhotoCarousel from "./PhotoCarousel";
import { SHADOW, SHADOW_BTN } from "../styles/ui";

const C = { bg: "#FFFFFF", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };
const FONT = "'Outfit', system-ui, sans-serif";
const SERIF = "'Lora', Georgia, serif";

const CHOICES = [
  { id: "no", label: "Not for me" },
  { id: "fine", label: "Fine" },
  { id: "love", label: "Love it" },
];

// Personality before photos: rate someone's prompts and the essentials (denomination, church,
// what they're looking for, children) one by one. Their photos unlock when everything is rated.
// onRated(ratings) is called once at the end; afterwards the reveal screen offers the next steps.
export default function GetToKnow({ profile, initialRatings = null, onRated, onClose, onReachOut, onPass, onSeeProfile }) {
  const items = rateItems(profile);
  const [ratings, setRatings] = useState(() => initialRatings || {});
  const [i, setI] = useState(() => (initialRatings ? items.length : 0));
  const done = i >= items.length;
  const item = items[i];

  const rate = (r) => {
    const next = { ...ratings, [item.key]: r };
    setRatings(next);
    if (i + 1 >= items.length) onRated?.(next);
    setI(i + 1);
  };

  const loved = items.filter((it) => ratings[it.key] === "love");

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

          <div style={{ display: "flex", gap: 8, padding: "12px 16px max(20px, env(safe-area-inset-bottom, 20px))" }}>
            {CHOICES.map((c) => (
              <button key={c.id} onClick={() => rate(c.id)}
                style={{ flex: c.id === "love" ? 1.3 : 1, padding: "18px 0", borderRadius: 16, border: "none", cursor: "pointer", fontSize: 16, fontWeight: 700, fontFamily: FONT,
                  background: c.id === "love" ? C.primary : "#fff", color: c.id === "love" ? "#fff" : c.id === "no" ? C.sub : C.text,
                  boxShadow: c.id === "love" ? SHADOW_BTN : SHADOW, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                {c.id === "love" && <Heart size={17} fill="#fff" />}{c.label}
              </button>
            ))}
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
