import { DETAIL_FIELDS } from "../data/profiles";

// Before someone's photos unlock in "Your week", you rate their prompts and the essentials
// (denomination, church, what they're looking for, children) on a slider from not for me to love it. Those ratings teach the ranking
// what you care about, so later weeks lean towards people with more of what you loved.
// v1 keeps what it learns on the device.

export const RATING = { love: 1, fine: 0.25, no: -1 }; // older saved ratings
export const LOVED_AT = 0.6; // from here on the slider counts as "love it"
// A rating is the slider's value from -1 (not for me) to 1 (love it); older ratings were words
export const ratingValue = (r) => (typeof r === "number" ? Math.max(-1, Math.min(1, r)) : r in RATING ? RATING[r] : null);
const MAX_BONUS = 10; // at most this many points up or down on top of the compatibility score

// What to rate on one profile, in the order shown: their prompts, then the essentials —
// denomination, church attendance, what they're looking for, and children.
// `chip` is the matching pick in the like composer (utils/highlights.js), if there is one.
const fieldLabel = (key) => DETAIL_FIELDS.find((f) => f.key === key)?.label || key;
export function rateItems(profile) {
  const prompts = (profile?.prompts || [])
    .filter((p) => p.prompt && (p.answer || p.voice?.url))
    .map((p, i) => ({ key: `Prompt:${p.prompt}`, group: "Prompt", label: p.prompt, answer: p.answer || "", voice: p.voice || null, index: i }));
  const d = profile?.details || {};
  const essentials = [];
  if (profile?.denomination) essentials.push({ key: `Denomination:${profile.denomination}`, group: "Faith", label: profile.denomination });
  if (d.churchAttendance) essentials.push({ key: `churchAttendance:${d.churchAttendance}`, group: "Faith", label: `Church: ${d.churchAttendance}`, chip: `${fieldLabel("churchAttendance")} · ${d.churchAttendance}` });
  if (d.lookingFor) essentials.push({ key: `lookingFor:${d.lookingFor}`, group: "Looking for", label: d.lookingFor, chip: `${fieldLabel("lookingFor")} · ${d.lookingFor}` });
  if (d.wantsChildren) essentials.push({ key: `wantsChildren:${d.wantsChildren}`, group: "Children", label: `Wants children: ${d.wantsChildren}`, chip: `${fieldLabel("wantsChildren")} · ${d.wantsChildren}` });
  if (d.hasChildren) essentials.push({ key: `hasChildren:${d.hasChildren}`, group: "Children", label: d.hasChildren === "Yes" ? "Has children" : "No children yet" });
  return [...prompts, ...essentials];
}

// What the ranking can recognise on any profile (prompt answers are free text, so they don't count)
const features = (profile) => rateItems(profile).filter((it) => it.group !== "Prompt").map((it) => it.key);

const storeKey = (uid) => `agape_taste_${uid || "anon"}`;
export function loadTaste(uid) {
  try { const v = JSON.parse(localStorage.getItem(storeKey(uid)) || "null"); if (v?.w) return v; } catch (_) {}
  return { w: {}, n: {}, rated: 0 };
}

// ratings: { [itemKey]: slider value -1 … 1 } (older: "love" | "fine" | "no")
export function learn(uid, ratings) {
  const t = loadTaste(uid);
  for (const [key, r] of Object.entries(ratings || {})) {
    const v = ratingValue(r);
    if (key.startsWith("Prompt:") || v == null) continue;
    t.w[key] = (t.w[key] || 0) + v;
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
