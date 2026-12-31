import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { track } from "../services/posthog";
import { offersPlus } from "../utils/native";
import { useApp } from "../context/AppContext";
import Pip from "./Pip";
import { SHADOW_BTN } from "../styles/ui";

// Which pose of the dove goes with a tip
const POSE_FOR_TITLE = {
  "How well you match": "curious", "Like": "love", "Send a Dove": "fly", "Like a prompt": "sprig", "Not for you?": "sleepy",
  "Safety": "angry", "Safety options": "angry", "Filters": "curious", "Plan a date": "sprig", "Time left": "curious", "Send a rose": "love", "Video call": "lookback",
  "Chosen": "sprig", "Your week": "sprig", "Words before photos": "curious", "Who you see": "lookback", "Sparks": "love", "Messages": "curious", "Meet Christian friends": "lookback", "Waves": "love", "Friends": "fly", "Community": "sprig",
};

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";
const C = { primary: "#B8912A", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };

// One tour per tab; steps with a selector spotlight that element, `full` steps are a centered intro card.
// `for` limits a step to one gender, because the chat buttons differ for him and her.
const TOURS = {
  discover: [
    { selector: 'button[aria-label$="Tap to see why."]', title: "How well you match", text: "The ring shows your compatibility in percent, based on faith, what you both want, lifestyle and shared interests. Tap it to see what stands out." },
    { selector: 'button[aria-label="Like"]', title: "Like", text: `Like this person: pick 3 to 5 things you like about them, then write a comment of at least 3 words. You have 8 likes a day${offersPlus ? " — 15 with Agape+" : ""}. The number on the button is what's left today.` },
    { selector: 'button[aria-label="Send a Dove"]', title: "Send a Dove", text: `A Dove says you're serious: you're revealed to them instantly, ahead of everyone else. Like a like, it comes with your picks and a comment. 1 per week${offersPlus ? ", 3 with Agape+" : ""}.` },
    { selector: ".prompt-heart", title: "Like a prompt", text: "Tap the heart on a prompt to like that exact thing. Your comment answers it, so they have something to reply to." },
    { selector: ".discover-skip-btn", title: "Not for you?", text: "Skip and move on — they won't know." },
    { selector: 'button[aria-label="Safety"]', title: "Safety", text: "Report or block anyone, at any time. Reports reach our team." },
    { selector: 'button[aria-label="Filters"]', title: "Filters", text: "Set the age range, distance and denominations you want to see, and preferences such as children or church attendance." },
  ],
  chat: [
    { selector: 'button[aria-label^="Time left"]', title: "Time left", text: "How long there is to plan a date. Tap it any time to see how the countdown, roses and the date planner work." },
    { selector: 'button[aria-label="Safety options"]', title: "Safety options", text: "Report, block or unmatch from here — anytime." },
    { selector: 'button[aria-label="Plan a date"]', for: "male", title: "Plan a date", text: "Pick what and where. She then says which hours she's free and you choose one of them. You have 5 days after the first message." },
    { selector: 'button[aria-label="Send a rose"]', for: "female", title: "Send a rose", text: "Tell him you'd love to go on a date — it gives him 36 extra hours to plan one." },
    { selector: 'button[aria-label="Video call"]', title: "Video call", text: "Rather meet on a call first? Schedule one here — the planning clock pauses until after the call." },
  ],
  week: [
    { full: true, title: "Your week", text: "Three people a week, one each on Monday, Wednesday and Friday, picked for you on faith, values and what you both want. Each person has one day, and you can reach out until midnight. When someone reaches out to you, there is no rush: it waits in your Sparks. Sunday is a day of rest." },
    { full: true, title: "Words before photos", text: "Start by reading what today's person wrote and rate each part on the slider. Their photos show after that. Your ratings help choose your next weeks." },
    { full: true, title: "Who you see", text: "To change the age, distance, denomination and more, go to Me, then Settings, then Who you see." },
  ],
  standouts: [
    { full: true, title: "Chosen", text: "Every Wednesday we pick the three people who match you best on faith, what you both want, lifestyle and shared interests. Open each one, then pick one and send them a Dove, with your picks and a comment." },
  ],
  likes: [
    { full: true, title: "Sparks", text: `People who liked you land here. Your first 10 reveals are free, then one a week${offersPlus ? " — with Agape+ you see everyone" : ""}. Open one, pick 3 to 5 things you like about them and like back. You see their photos in the chat, by opening their profile.` },
  ],
  "discover-friends": [
    { full: true, title: "Meet Christian friends", text: "Seek now shows people who are here for friendship — men and women near you. Wave at someone you'd like to know; if they wave back, you're friends and can chat." },
  ],
  // A new profile while a person on the team checks it (shown once, before the page tours)
  review: [
    { full: true, title: "Welcome to agape", text: "A person on our team checks every new profile before it goes live, so everyone you meet is real. Yours is being checked now, which usually takes less than a day." },
    { full: true, title: "Look around now", text: "You don't have to wait. Meet your week, read profiles and send likes. They're kept safe and sent the moment you're verified, so nobody misses them." },
    { full: true, title: "The bar at the bottom", text: "It shows where you stand and how many likes are waiting. Tap it any time, for example to take your selfie if we still need one. Once you're verified, you get the gold badge next to your name." },
  ],
  community: [
    { full: true, title: "Community", text: "A forum for everyone on Agape, whether you're here to date or for friends: prayer requests, Bible questions, church and life. Open a post to reply, tap Amen to say you're with them." },
  ],
  groups: [
    { full: true, title: "Groups", text: "Christian Unions, churches and ministries have their own groups here. Join one to post, plan events and get to know the people in it. Leading one? Ask to open a group at the bottom of the list." },
  ],
  events: [
    { full: true, title: "Events", text: "Bible studies, worship nights, hikes and more near you. Post your own with a date and place, and tap Going on the ones you'll be at." },
  ],
  "likes-friends": [
    { full: true, title: "Waves", text: "People who waved at you land here. Wave back to become friends." },
  ],
  "matches-friends": [
    { full: true, title: "Messages", text: "All your chats are here, friends and dates together. Friend chats have no clock and no date plans." },
  ],
  "chat-friends": [
    { selector: 'button[aria-label="Safety options"]', title: "Safety options", text: "Report, block or unfriend from here — anytime." },
  ],
  matches: [
    { full: true, title: "Messages", text: "The chat opens as soon as you match. After the first message he has 5 days to plan a date: he picks what and where, she says which hours she's free, he picks one of them." },
  ],
};

// Tours are remembered per account, so a second person on the same phone gets them too
// Raise a tour's version when its text changes a lot, so everyone sees it once more
const TOUR_VERSION = { week: 2 };
const key = (uid, screen) => `agape_tour_${uid || "anon"}_${screen}${TOUR_VERSION[screen] > 1 ? `_v${TOUR_VERSION[screen]}` : ""}`;
export const TOUR_RESET_EVENT = "agape-tour-reset";

// Forget every finished tour on this device; the tabs show their tips again
export function resetTours() {
  try {
    const gone = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith("agape_tour_")) gone.push(k);
    }
    gone.forEach((k) => localStorage.removeItem(k));
  } catch {}
  window.dispatchEvent(new Event(TOUR_RESET_EVENT));
}

// Only one tour on screen at a time: the Messages intro and the chat tour can both want to show
// when a chat opens straight away, and would otherwise stack on top of each other.
let activeTour = null;
const lockListeners = new Set();
const claimTour = (id) => { if (activeTour && activeTour !== id) return false; activeTour = id; return true; };
const releaseTour = (id) => { if (activeTour === id) { activeTour = null; lockListeners.forEach((fn) => fn()); } };

const READY_WAIT_MS = 8000;   // how long a tour waits for its first button before giving up (data still loading)
const MISSING_SKIP_MS = 900;  // how long a step waits for its button before it is skipped

// Among all matches, prefer one that is actually laid out and on screen
function findTarget(selector) {
  const els = [...document.querySelectorAll(selector)].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
  if (!els.length) return null;
  const vh = window.innerHeight;
  return els.find((el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < vh; }) || els[0];
}

const sameRect = (a, b) => !!a && !!b && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.left - b.left) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

export default function TutorialOverlay({ screen, paused = false }) {
  const { state } = useApp();
  const uid = state.currentUser?.id || null;
  const gender = state.currentUser?.gender || null;
  const allSteps = TOURS[screen];
  // Steps meant for the other gender are left out, so nothing waits for a button that never appears
  const steps = allSteps ? allSteps.filter((s) => !s.for || !gender || s.for === gender) : null;

  const id = useRef(`tour-${Math.random().toString(36).slice(2)}`);
  const [wanted, setWanted] = useState(false);   // this tour has not been seen yet
  const [owner, setOwner] = useState(false);     // and it holds the one-tour-at-a-time lock
  const [ready, setReady] = useState(false);     // and its first button is on screen
  const [idx, setIdx] = useState(0);
  const [rect, setRect] = useState(null);
  const [bubbleH, setBubbleH] = useState(170);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const shown = useRef(0);
  const bubbleRef = useRef(null);

  // Decide whether this tour is due, now and again after "show the tips again"
  useEffect(() => {
    const check = () => {
      let done = false;
      try { done = localStorage.getItem(key(uid, screen)) === "1"; } catch {}
      shown.current = 0;
      setIdx(0);
      setRect(null);
      setReady(false);
      setWanted(!!steps?.length && !done);
    };
    check();
    window.addEventListener(TOUR_RESET_EVENT, check);
    return () => window.removeEventListener(TOUR_RESET_EVENT, check);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, uid]);

  // Take the lock when due; wait for it when another tour is showing
  useEffect(() => {
    const me = id.current;
    if (!wanted) { setOwner(false); releaseTour(me); return; }
    const attempt = () => { if (claimTour(me)) setOwner(true); };
    attempt();
    lockListeners.add(attempt);
    return () => { lockListeners.delete(attempt); releaseTour(me); };
  }, [wanted]);

  // A spotlight tour starts only once one of its buttons is on screen; if none shows up (the page is
  // empty or still loading) it stays hidden and is tried again next time
  useEffect(() => {
    if (!wanted || !owner || paused) return;
    if (!steps?.length) return;
    if (steps.every((s) => s.full)) { setReady(true); return; }
    const startedAt = performance.now();
    let timer = 0;
    const poll = () => {
      if (steps.some((s) => s.selector && findTarget(s.selector))) { setReady(true); return; }
      if (performance.now() - startedAt > READY_WAIT_MS) { setWanted(false); return; }
      timer = setTimeout(poll, 150);
    };
    poll();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, owner, paused, screen]);

  const finish = (skipped = false) => {
    if (shown.current > 0) {
      try { localStorage.setItem(key(uid, screen), "1"); } catch {}
      track(skipped ? "tour_skipped" : "tour_completed", { screen, steps: shown.current });
    }
    setWanted(false);
  };

  const next = () => {
    if (!steps) return;
    if (idx + 1 >= steps.length) finish();
    else setIdx(idx + 1);
  };

  const live = wanted && owner && ready && !paused;
  const step = live && steps ? steps[idx] : null;

  // Follow the target every frame: it can move after first paint (images loading, sheets and cards
  // still animating in, scrolling, the mobile address bar collapsing). The spotlight is only shown
  // once the target has held still for a few frames, then keeps tracking it.
  useEffect(() => {
    if (!step) return;
    setRect(null);
    if (step.full) { shown.current += 1; return; }

    let raf = 0;
    let timer = 0;
    let cancelled = false;
    // Animation frames pause while the page is not being painted; a slow timer keeps the loop alive
    const schedule = () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      raf = requestAnimationFrame(loop);
      timer = setTimeout(loop, 150);
    };
    let last = null;
    let stable = 0;
    let displayed = false;
    let scrolled = false;
    const startedAt = performance.now();

    const loop = () => {
      if (cancelled) return;
      const vw = window.innerWidth, vh = window.innerHeight;
      setViewport((v) => (v.w === vw && v.h === vh ? v : { w: vw, h: vh }));

      const el = findTarget(step.selector);
      if (!el) {
        // A button that is not there (no prompts on this profile, a rose already sent) is skipped quickly
        if (!displayed && performance.now() - startedAt > MISSING_SKIP_MS) {
          if (idx + 1 < steps.length) setIdx(idx + 1); else finish();
          return;
        }
        schedule();
        return;
      }

      let r = el.getBoundingClientRect();
      // Bring an off-screen or edge-hugging target into view once, without animation
      if (!scrolled && (r.top < 70 || r.bottom > vh - 70)) {
        scrolled = true;
        try { el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" }); } catch { el.scrollIntoView(); }
        r = el.getBoundingClientRect();
      }

      const cur = { top: r.top, left: r.left, width: r.width, height: r.height };
      stable = sameRect(cur, last) ? stable + 1 : 0;
      last = cur;

      if (displayed || stable >= 3) {
        if (!displayed) { displayed = true; shown.current += 1; }
        setRect((prev) => (sameRect(prev, cur) ? prev : cur));
      }
      schedule();
    };
    schedule();
    return () => { cancelled = true; cancelAnimationFrame(raf); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, idx]);

  // Real bubble height, so above/below placement never relies on a guess
  useLayoutEffect(() => {
    const h = bubbleRef.current?.offsetHeight;
    if (h && Math.abs(h - bubbleH) > 1) setBubbleH(h);
  });

  if (!step) return null;
  if (!step.full && !rect) return null;

  const pad = 8;
  const gap = 14;
  const edge = 12;
  const vh = viewport.h;
  const vw = Math.min(viewport.w, 430);
  const vLeft = (viewport.w - vw) / 2;

  let bubbleTop;
  let placeBelow = true;
  if (rect) {
    const spaceBelow = vh - (rect.top + rect.height + pad + gap);
    const spaceAbove = rect.top - pad - gap;
    placeBelow = bubbleH + edge <= spaceBelow || spaceBelow >= spaceAbove;
    const wanted = placeBelow ? rect.top + rect.height + pad + gap : rect.top - pad - gap - bubbleH;
    bubbleTop = Math.max(edge, Math.min(vh - bubbleH - edge, wanted));
  } else {
    bubbleTop = Math.max(edge, (vh - bubbleH) / 2);
  }
  const arrowX = rect ? Math.max(14, Math.min(vw - 32 - 30, rect.left + rect.width / 2 - (vLeft + 16) - 8)) : 0;
  const isLast = idx + 1 >= steps.length;

  return createPortal(
    <div role="dialog" aria-label={step.title} style={{ position: "fixed", inset: 0, zIndex: 9000, fontFamily: FONT, touchAction: "none", overscrollBehavior: "contain" }} onClick={next}>
      {rect ? (
        <div style={{ position: "fixed", boxSizing: "border-box", top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2, borderRadius: 16, boxShadow: "0 0 0 9999px rgba(0,0,0,0.64)", border: "2px solid rgba(255,255,255,0.9)", pointerEvents: "none" }} />
      ) : (
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.64)" }} />
      )}

      <div ref={bubbleRef} onClick={(e) => e.stopPropagation()} style={{ position: "fixed", boxSizing: "border-box", left: vLeft + 16, width: vw - 32, top: bubbleTop, background: "#fff", borderRadius: 18, padding: step.full ? "12px 16px 12px" : "16px 16px 12px", boxShadow: "0 12px 40px rgba(0,0,0,0.3)" }}>
        {rect && (
          <div style={{ position: "absolute", left: arrowX, [placeBelow ? "top" : "bottom"]: -8, width: 16, height: 16, background: "#fff", transform: "rotate(45deg)", borderRadius: 3 }} />
        )}
        {step.full ? (
          <>
            <div style={{ display: "flex", justifyContent: "center", marginBottom: 4 }}><Pip pose={POSE_FOR_TITLE[step.title] || "curious"} size={150} float /></div>
            <p style={{ fontSize: 17, fontWeight: 800, color: C.text, margin: "0 0 6px" }}>{step.title}</p>
            <p style={{ fontSize: 14, color: C.sub, lineHeight: 1.5, margin: 0 }}>{step.text}</p>
          </>
        ) : (
          <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ fontSize: 17, fontWeight: 800, color: C.text, margin: "0 0 6px" }}>{step.title}</p>
              <p style={{ fontSize: 14, color: C.sub, lineHeight: 1.5, margin: 0 }}>{step.text}</p>
            </div>
            <Pip pose={POSE_FOR_TITLE[step.title] || "curious"} size={96} style={{ flexShrink: 0, alignSelf: "center" }} />
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }}>
          {steps.length > 1 && (
            <div style={{ display: "flex", gap: 5, flex: 1 }} aria-label={`Step ${idx + 1} of ${steps.length}`}>
              {steps.map((_, i) => <span key={i} style={{ width: 6, height: 6, borderRadius: 3, background: i === idx ? C.primary : C.border }} />)}
            </div>
          )}
          {steps.length === 1 && <div style={{ flex: 1 }} />}
          {!isLast && (
            <button onClick={() => finish(true)} style={{ background: "none", border: "none", color: C.sub, fontSize: 14, fontWeight: 600, cursor: "pointer", padding: "10px 4px", fontFamily: FONT }}>Skip</button>
          )}
          <button onClick={next} style={{ padding: "12px 18px", borderRadius: 9999, background: C.primary, color: "#fff", border: "none", fontSize: 15, fontWeight: 700, cursor: "pointer", fontFamily: FONT, boxShadow: SHADOW_BTN }}>
            {isLast ? "Got it" : "Next"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
