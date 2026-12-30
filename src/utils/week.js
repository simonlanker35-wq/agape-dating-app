// "Your week": instead of a feed, each member gets 3 people a week, one per day (Monday, Wednesday,
// Friday). Each person can only be reached out to on their own day. Everyone gets their own 3 —
// it does not matter whether the other person has them in their week too.
// A member's very first week starts on the day they open it (today, +2, +4 days), so nobody waits
// for Monday. Sunday is the rest day on which the next week is prepared.
//
// v1 keeps the week on the device (like Chosen did); moving it to the server comes later.

export const WEEK_DAYS = [0, 2, 4]; // offsets from Monday: Mon, Wed, Fri
export const HISTORY_MAX = 400;

const pad = (n) => String(n).padStart(2, "0");
// local calendar day as "YYYY-MM-DD"
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
export const mondayOf = (s) => { const d = parseYmd(s); return addDays(s, -((d.getDay() + 6) % 7)); };
export const weekdayName = (s, style = "long") => parseYmd(s).toLocaleDateString("en-US", { weekday: style });

const storeKey = (uid) => `agape_week_${uid || "anon"}`;
export function loadWeek(uid) {
  try { const v = JSON.parse(localStorage.getItem(storeKey(uid)) || "null"); if (v && typeof v === "object") return v; } catch (_) {}
  return { round: null, history: [] };
}
export function saveWeek(uid, data) {
  try { localStorage.setItem(storeKey(uid), JSON.stringify({ ...data, history: (data.history || []).slice(-HISTORY_MAX) })); } catch (_) {}
}

// A new week is prepared on the Sunday after the last day of the current one
export function needsNewRound(data, today) {
  const r = data?.round;
  if (!r || !r.slots?.length) return true;
  const last = r.slots[r.slots.length - 1].day;
  return today >= addDays(mondayOf(last), 6);
}

// The days of the next week. First week ever: starting today. Later: Mon/Wed/Fri of this week
// (only the days still ahead), or of next week when today is Sunday.
const isSunday = (s) => parseYmd(s).getDay() === 0;
export function roundDays(today, firstEver) {
  if (firstEver) {
    // every other day from today, never on a Sunday (the rest day)
    const days = [];
    let d = isSunday(today) ? addDays(today, 1) : today;
    while (days.length < WEEK_DAYS.length) {
      days.push(d);
      d = addDays(d, 2);
      if (isSunday(d)) d = addDays(d, 1);
    }
    return days;
  }
  const left = WEEK_DAYS.map((o) => addDays(mondayOf(today), o)).filter((d) => d >= today);
  if (left.length && !isSunday(today)) return left;
  // nothing left this week (Saturday or Sunday): next week's days
  const nextMonday = addDays(mondayOf(today), 7);
  return WEEK_DAYS.map((o) => addDays(nextMonday, o));
}

// ranked: candidates best first (already filtered). Takes the best ones not shown in an earlier week.
export function buildRound(ranked, data, today) {
  const firstEver = !(data?.history || []).length && !data?.round;
  const days = roundDays(today, firstEver);
  const seen = new Set([...(data?.history || []), ...((data?.round?.slots || []).map((s) => s.id))]);
  const fresh = ranked.filter((p) => !seen.has(p.id)).slice(0, days.length);
  const slots = fresh.map((p, i) => ({
    day: days[i], id: p.id, status: null,
    snap: { name: p.name, age: p.age, photo: (p.photos || [])[0] || null },
  }));
  return { created: today, slots };
}

export function slotState(slot, today) {
  if (slot.day > today) return "locked";
  if (slot.status) return slot.status; // "reached" | "passed"
  return slot.day === today ? "today" : "missed";
}
