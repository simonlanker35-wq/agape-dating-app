const FREE = { dailyLikes: 8, weeklyDoves: 1, weeklyStandouts: 1, weeklyReveals: 1, starterReveals: 10, dailyWaves: 15 };
const PREMIUM = { dailyLikes: 15, weeklyDoves: 3, weeklyStandouts: 2, weeklyReveals: Infinity, dailyWaves: 30 };

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

function weekKey() {
  const d = new Date();
  const jan1 = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d - jan1) / 86400000 + jan1.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

function getCount(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return 0;
    const { count, period } = JSON.parse(raw);
    const current = key.includes("daily") ? todayKey() : weekKey();
    return period === current ? count : 0;
  } catch { return 0; }
}

function increment(key) {
  const isDaily = key.includes("daily");
  const period = isDaily ? todayKey() : weekKey();
  const current = getCount(key);
  try {
    localStorage.setItem(key, JSON.stringify({ count: current + 1, period }));
  } catch {}
}

function tier(isPremium) { return isPremium ? PREMIUM : FREE; }

// Once usage_limits.sql has run, the database counts likes, Doves and reveals and refuses the one
// too many. The counts it reports replace the per-device numbers below, which stay as a fallback.
let server = null;
export function setServerUsage(u) {
  server = u && typeof u === "object" ? { ...u } : null;
}
export function getServerUsage() { return server; }
export function hasServerUsage() { return !!server; }

export function getLikesUsed() { return server ? server.likesUsed : getCount("agape_daily_likes"); }
export function getLikesRemaining(isPremium) {
  if (server) return Math.max(0, server.likesLimit - server.likesUsed);
  return Math.max(0, tier(isPremium).dailyLikes - getLikesUsed());
}
export function recordLike() { if (server) server.likesUsed += 1; increment("agape_daily_likes"); }

// Friend waves have their own daily allowance and never touch the dating likes
export function getWavesUsed() { return server ? server.wavesUsed : getCount("agape_daily_waves"); }
export function getWavesRemaining(isPremium) {
  if (server) return Math.max(0, (server.wavesLimit ?? tier(isPremium).dailyWaves) - (server.wavesUsed || 0));
  return Math.max(0, tier(isPremium).dailyWaves - getWavesUsed());
}
export function recordWave() { if (server) server.wavesUsed = (server.wavesUsed || 0) + 1; increment("agape_daily_waves"); }

export function getDovesUsed() { return server ? server.dovesUsed : getCount("agape_weekly_doves"); }
export function getDovesRemaining(isPremium) {
  if (server) return Math.max(0, server.dovesLimit - server.dovesUsed);
  return Math.max(0, tier(isPremium).weeklyDoves - getDovesUsed());
}
export function recordDove() { if (server) server.dovesUsed += 1; increment("agape_weekly_doves"); }

export function getStandoutLikesUsed() { return getCount("agape_weekly_standout"); }
export function getStandoutLikesRemaining(isPremium) { return Math.max(0, tier(isPremium).weeklyStandouts - getStandoutLikesUsed()); }
export function recordStandoutLike() { increment("agape_weekly_standout"); }

// Lifetime reveals on this device (the starter allowance); the database keeps the real count per account
function revealsTotal() { try { return Number(localStorage.getItem("agape_reveals_total")) || 0; } catch { return 0; } }
export function getRevealsUsed() { return server ? server.revealsUsed : getCount("agape_weekly_reveals"); }
export function getRevealsRemaining(isPremium) {
  if (server) return server.revealsLimit >= 1000000 ? Infinity : Math.max(0, server.revealsLimit - server.revealsUsed);
  if (isPremium) return Infinity;
  const starterLeft = FREE.starterReveals - revealsTotal();
  if (starterLeft > 0) return starterLeft;
  return Math.max(0, FREE.weeklyReveals - getRevealsUsed());
}
export function recordReveal() {
  // The database's own count is reloaded with every reveal (revealLike), so it is not raised here as well
  try { localStorage.setItem("agape_reveals_total", String(revealsTotal() + 1)); } catch {}
  increment("agape_weekly_reveals");
}

export const LIMITS = { FREE, PREMIUM };
