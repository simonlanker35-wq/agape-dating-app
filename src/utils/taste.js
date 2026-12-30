import { highlightGroups } from "./highlights";

// Before someone's photos unlock in "Your week", you rate each of their prompts, values, goals,
// lifestyle details and interests: love it / fine / not for me. Those ratings teach the ranking
// what you care about, so later weeks lean towards people with more of what you loved.
// v1 keeps what it learns on the device.

export const RATING = { love: 1, fine: 0.25, no: -1 };
const MAX_BONUS = 10; // at most this many points up or down on top of the compatibility score

// Everything to rate on one profile, in the order shown: prompts first, then the chip groups
export function rateItems(profile) {
  const prompts = (profile?.prompts || [])
    .filter((p) => p.prompt && (p.answer || p.voice?.url))
    .map((p, i) => ({ key: `Prompt:${p.prompt}`, group: "Prompt", label: p.prompt, answer: p.answer || "", voice: p.voice || null, index: i }));
  const chips = highlightGroups(profile).flatMap((g) => g.items.map((label) => ({ key: `${g.title}:${label}`, group: g.title, label })));
  return [...prompts, ...chips];
}

// What the ranking can recognise on any profile (prompt answers are free text, so they don't count)
const features = (profile) => highlightGroups(profile).flatMap((g) => g.items.map((label) => `${g.title}:${label}`));

const storeKey = (uid) => `agape_taste_${uid || "anon"}`;
export function loadTaste(uid) {
  try { const v = JSON.parse(localStorage.getItem(storeKey(uid)) || "null"); if (v?.w) return v; } catch (_) {}
  return { w: {}, n: {}, rated: 0 };
}

// ratings: { [itemKey]: "love" | "fine" | "no" }
export function learn(uid, ratings) {
  const t = loadTaste(uid);
  for (const [key, r] of Object.entries(ratings || {})) {
    if (key.startsWith("Prompt:") || !(r in RATING)) continue;
    t.w[key] = (t.w[key] || 0) + RATING[r];
    t.n[key] = (t.n[key] || 0) + 1;
  }
  t.rated = (t.rated || 0) + 1;
  try { localStorage.setItem(storeKey(uid), JSON.stringify(t)); } catch (_) {}
  return t;
}

// Points to add to someone's score from what you've loved or turned down before
export function tasteBonus(profile, taste) {
  if (!taste?.w) return 0;
  let sum = 0;
  for (const k of features(profile)) if (taste.n[k]) sum += taste.w[k] / taste.n[k];
  return Math.round(MAX_BONUS * Math.tanh(sum / 3) * 10) / 10;
}
