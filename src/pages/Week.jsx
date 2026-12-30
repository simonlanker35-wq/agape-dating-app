import { useEffect, useMemo, useState } from "react";
import { Lock, SlidersHorizontal, Check, X as XIcon, ChevronRight, Heart } from "lucide-react";
import { useApp } from "../context/AppContext";
import { rankProfiles, haversineKm } from "../utils/algorithm";
import { initialsAvatar } from "../utils/avatar";
import { track } from "../services/posthog";
import { loadWeek, saveWeek, needsNewRound, buildRound, slotState, ymd, parseYmd, weekdayName, addDays, mondayOf } from "../utils/week";
import ProfileSheet from "../components/ProfileSheet";
import LikeComposer from "../components/LikeComposer";
import GetToKnow from "../components/GetToKnow";
import { loadTaste, learn, tasteBonus, rateItems, ratingValue, LOVED_AT } from "../utils/taste";
import FilterSheet from "../components/FilterSheet";
import ReportSheet from "../components/ReportSheet";
import VerifiedBadge from "../components/VerifiedBadge";
import DenominationIcon from "../components/DenominationIcon";
import Pip from "../components/Pip";
import { SHADOW } from "../styles/ui";

const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };
const FONT = "'Outfit', system-ui, sans-serif";
const SERIF = "'Lora', Georgia, serif";

// Who could be in someone's week: the dating Seek list, minus people already liked, blocked or outside the filters
function eligible(state) {
  const f = state.filters || {};
  const me = state.currentUser;
  const lat = me?.location?.lat, lng = me?.location?.lng;
  return (state.profiles || []).filter((p) => {
    if (state.likes.some((l) => l.profileId === p.id)) return false;
    if (state.blocked.some((b) => (b.id || b) === p.id)) return false;
    if (f.minAge && p.age < f.minAge) return false;
    if (f.maxAge && p.age > f.maxAge) return false;
    if ((f.denominations || []).length && !f.denominations.includes(p.denomination)) return false;
    for (const [key, wanted] of Object.entries(f.details || {})) if (wanted.length && !wanted.includes(p.details?.[key])) return false;
    if (lat && lng && p.lat && p.lng && f.maxDistance && haversineKm(lat, lng, p.lat, p.lng) > f.maxDistance) return false;
    return true;
  });
}

export default function Week() {
  const { state, dispatch, actions } = useApp();
  const uid = state.currentUser?.id;
  const [today, setToday] = useState(() => ymd(new Date()));
  const [data, setData] = useState(() => loadWeek(uid));
  const [openId, setOpenId] = useState(null);
  const [composer, setComposer] = useState(false);
  const [view, setView] = useState("know"); // "know": rate before photos; "profile": the full profile
  const [startPicks, setStartPicks] = useState([]);
  const [taste, setTaste] = useState(() => loadTaste(uid));
  const [showFilter, setShowFilter] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [error, setError] = useState("");

  // the day can change while the app stays open
  useEffect(() => {
    const t = setInterval(() => setToday(ymd(new Date())), 60000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { setData(loadWeek(uid)); setTaste(loadTaste(uid)); }, [uid]);
  // Opening the week with nobody in the list looks for people again (as Seek did)
  useEffect(() => {
    if (!(state.profiles || []).length && state.seekStatus !== "loading") actions.refreshDiscover();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const ranked = useMemo(
    // compatibility plus what your ratings so far say you like (utils/taste.js)
    () => rankProfiles(eligible(state), state.currentUser, state.filters)
      .map((p) => ({ ...p, _week: p.compatibilityScore + tasteBonus(p, taste) }))
      .sort((a, b) => b._week - a._week || new Date(b.lastActive || 0) - new Date(a.lastActive || 0)),
    [state.profiles, state.likes, state.blocked, state.filters, state.currentUser, taste] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Prepare a new week when it is due and the Seek list has loaded
  useEffect(() => {
    if (!uid || state.seekStatus !== "ready" || !needsNewRound(data, today)) return;
    const round = buildRound(ranked, data, today);
    if (!round.slots.length) return; // nobody fits yet: try again when the list or the filters change
    const history = [...(data.history || []), ...((data.round?.slots || []).map((s) => s.id))];
    const next = { round, history };
    saveWeek(uid, next);
    setData(next);
    track("week_prepared", { people: round.slots.length });
  }, [uid, state.seekStatus, data, today, ranked]);

  const patch = (id, fields) => {
    const next = { ...data, round: { ...data.round, slots: data.round.slots.map((s) => (s.id === id ? { ...s, ...fields } : s)) } };
    saveWeek(uid, next);
    setData(next);
  };
  const update = (id, status) => patch(id, { status });
  const open = (s) => {
    const p = full(s.id);
    // nothing to rate on an empty profile: straight to the photos
    if (p && !s.ratings && !rateItems(p).length) patch(s.id, { ratings: {} });
    setView("know");
    setOpenId(s.id);
    track("week_opened", { rated: !!s.ratings });
  };
  const onRated = (ratings) => {
    patch(openId, { ratings });
    setTaste(learn(uid, ratings));
    track("week_rated", { items: Object.keys(ratings).length, loved: Object.values(ratings).filter((r) => (ratingValue(r) ?? -1) >= LOVED_AT).length });
  };

  const slots = needsNewRound(data, today) ? [] : (data.round?.slots || []);
  const todaySlot = slots.find((s) => slotState(s, today) === "today");
  const nextSlot = slots.find((s) => s.day > today);
  const full = (id) => ranked.find((p) => p.id === id) || (state.profiles || []).find((p) => p.id === id) || null;
  const openProfile = openId ? full(openId) : null;
  const openSlot = openId ? slots.find((s) => s.id === openId) : null;

  const reachOut = async ({ comment, highlights }) => {
    const id = openId;
    setComposer(false);
    setError("");
    try {
      await actions.likeProfile(id, "profile", 0, comment, false, highlights);
      update(id, "reached");
      track("week_reached_out", { highlights: highlights.length });
      setOpenId(null);
    } catch (err) {
      setError(err?.message === "Daily like limit reached" ? "You can't send more likes today." : "That didn't go through. Please try again.");
    }
  };
  const pass = () => {
    const id = openId;
    update(id, "passed");
    track("week_passed");
    setOpenId(null);
    actions.skipProfile(id).catch(() => {});
  };
  const applyFilters = async (f) => {
    track("filters_applied", { from: "week", maxAge: f.maxAge, maxDistance: f.maxDistance });
    dispatch({ type: "UPDATE_FILTERS", payload: f });
    await actions.updateProfile({ filters: { ...state.currentUser?.filters, ...f } });
    actions.refreshDiscover();
  };

  const loading = state.seekStatus === "loading" && !slots.length;
  const failed = state.seekStatus === "error" && !slots.length;
  const nextMonday = addDays(mondayOf(today), 7);
  const title = todaySlot
    ? `${todaySlot.snap.name}'s day`
    : !slots.length
    ? "Your week"
    : slots.every((s) => s.day > today)
    ? "Your week is ready"
    : nextSlot
    ? `Next up on ${weekdayName(nextSlot.day)}`
    : "That's this week";
  const dateLine = parseYmd(today).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  // a small calendar leaf: weekday over the day of the month
  const Leaf = ({ day, active }) => (
    <div style={{ width: 46, flexShrink: 0, textAlign: "center", lineHeight: 1 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: active ? C.primary : C.sub }}>{weekdayName(day, "short")}</div>
      <div style={{ fontFamily: SERIF, fontSize: 24, fontWeight: 600, color: active ? C.text : C.sub, marginTop: 4 }}>{parseYmd(day).getDate()}</div>
    </div>
  );

  return (
    <div className="discover" style={{ background: C.bg }}>
      <div style={{ padding: "calc(env(safe-area-inset-top, 0px) + 76px) 20px 130px", maxWidth: 520, margin: "0 auto", fontFamily: FONT }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ fontSize: 14, color: C.sub, margin: 0 }}>{dateLine}</p>
            <h2 style={{ fontFamily: SERIF, fontSize: 30, fontWeight: 600, color: C.text, margin: "6px 0 0", lineHeight: 1.15 }}>{title}</h2>
          </div>
          <button onClick={() => setShowFilter(true)} aria-label="Filters"
            style={{ width: 42, height: 42, borderRadius: 21, border: `1px solid ${C.border}`, background: "#fff", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
            <SlidersHorizontal size={18} color={C.text} />
          </button>
        </div>
        <p style={{ fontSize: 15, color: C.sub, margin: "14px 0 32px", lineHeight: 1.55 }}>
          Three people this week. You can write to each of them on their day only.
        </p>

        {loading && <p style={{ fontSize: 15, color: C.sub, padding: "30px 0" }}>Finding your people for this week…</p>}

        {failed && (
          <div style={{ padding: "10px 0" }}>
            <h3 style={{ fontFamily: SERIF, fontSize: 21, fontWeight: 600, color: C.text, margin: "0 0 6px" }}>Couldn't load your week</h3>
            <p style={{ fontSize: 15, color: C.sub, lineHeight: 1.5, margin: "0 0 16px" }}>Check your connection and try again.</p>
            <button onClick={() => actions.refreshDiscover()} style={{ padding: "14px 22px", borderRadius: 12, border: "none", background: C.primary, color: "#fff", fontSize: 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer" }}>Try again</button>
          </div>
        )}

        {!loading && !failed && !slots.length && (
          <div style={{ textAlign: "center", padding: "10px 10px" }}>
            <Pip pose="sprig" size={130} float style={{ marginBottom: 10 }} />
            <h3 style={{ fontFamily: SERIF, fontSize: 21, fontWeight: 600, color: C.text, margin: "0 0 6px" }}>Nobody new fits right now</h3>
            <p style={{ fontSize: 15, color: C.sub, lineHeight: 1.5, margin: "0 0 16px" }}>Try a wider age range or distance, or come back in a few days. New people join every week.</p>
            <button onClick={() => setShowFilter(true)} style={{ padding: "14px 22px", borderRadius: 12, border: "none", background: C.primary, color: "#fff", fontSize: 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer" }}>Change filters</button>
          </div>
        )}

        <div>
          {slots.map((s, idx) => {
            const st = slotState(s, today);
            if (st === "today") {
              const p = full(s.id);
              const reasons = (p?.compatibilityReasons || []).slice(0, 2);
              return (
                <div key={s.id} style={{ borderRadius: 18, background: "#fff", border: `1px solid ${C.border}`, boxShadow: SHADOW, padding: 20, marginBottom: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "0 0 18px" }}>
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.primary }}>Today</span>
                    <span style={{ fontSize: 13, color: C.sub }}>Open until midnight</span>
                  </div>
                  <div style={{ display: "flex", gap: 14 }}>
                    {/* photos stay hidden until you've rated their prompts and essentials */}
                    <div style={{ position: "relative", width: 104, height: 136, borderRadius: 12, overflow: "hidden", flexShrink: 0, background: C.surface }}>
                      <img src={s.snap.photo || initialsAvatar(s.snap.name)} alt="" onError={(e) => { e.target.src = initialsAvatar(s.snap.name); }}
                        style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 20%", filter: s.ratings ? "none" : "blur(16px) saturate(0.6)", transform: s.ratings ? "none" : "scale(1.2)" }} />
                      {!s.ratings && <span style={{ position: "absolute", left: 8, bottom: 8, width: 28, height: 28, borderRadius: 14, background: "rgba(255,255,255,0.9)", display: "flex", alignItems: "center", justifyContent: "center" }}><Lock size={14} color={C.text} /></span>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontFamily: SERIF, fontSize: 24, fontWeight: 600, color: C.text, lineHeight: 1.1 }}>{s.snap.name}{s.snap.age ? <span style={{ fontWeight: 400, color: C.sub }}> {s.snap.age}</span> : null}</span>
                        {p?.isVerified && <VerifiedBadge size={16} />}
                      </span>
                      {p && <p style={{ fontSize: 14, color: C.sub, margin: "8px 0 0", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        {p.denomination && <><DenominationIcon denomination={p.denomination} size={13} /> {p.denomination}</>}
                        {p.denomination && p.location && <span>·</span>}{p.location}
                      </p>}
                      {reasons.length > 0 && (
                        <p style={{ fontSize: 14, color: C.text, margin: "14px 0 0", lineHeight: 1.5 }}>
                          {reasons.map((r) => r.replace(/\.$/, "")).join(". ")}.
                        </p>
                      )}
                      {p?.compatibilityScore != null && <p style={{ fontSize: 13, color: C.sub, margin: "10px 0 0" }}>{p.compatibilityScore}% match</p>}
                    </div>
                  </div>
                  {!s.ratings && <p style={{ fontSize: 13.5, color: C.sub, margin: "18px 0 0", lineHeight: 1.5 }}>Read what {s.snap.name} wrote first. The photos show once you've rated it.</p>}
                  {p ? (
                    <button onClick={() => open(s)}
                      style={{ width: "100%", marginTop: 18, padding: "16px 0", borderRadius: 12, border: "none", background: C.primary, color: "#fff", fontSize: 16, fontWeight: 600, fontFamily: FONT, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                      {s.ratings ? `See ${s.snap.name}'s profile` : `Get to know ${s.snap.name}`} <ChevronRight size={18} />
                    </button>
                  ) : (
                    <p style={{ fontSize: 14, color: C.sub, margin: "12px 0 0" }}>This profile isn't available any more.</p>
                  )}
                </div>
              );
            }
            const label = st === "locked" ? "Someone new" : st === "reached" ? `You wrote to ${s.snap.name}` : st === "passed" ? `${s.snap.name}, not for you` : `${s.snap.name}, missed`;
            const note = st === "locked" ? `Arrives on ${weekdayName(s.day)}` : st === "reached" ? "They'll see it in their Sparks" : st === "missed" ? "Their day has passed" : null;
            return (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 0", borderTop: idx === 0 || slotState(slots[idx - 1], today) === "today" ? "none" : `1px solid ${C.border}` }}>
                <Leaf day={s.day} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 16, fontWeight: 500, color: st === "locked" ? C.sub : C.text, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</p>
                  {note && <p style={{ fontSize: 13.5, color: C.sub, margin: "2px 0 0" }}>{note}</p>}
                </div>
                <span style={{ flexShrink: 0, display: "flex" }}>
                  {st === "locked" ? <Lock size={17} color={C.sub} /> : st === "reached" ? <Heart size={17} color={C.primary} fill={C.primary} /> : st === "passed" ? <XIcon size={17} color={C.sub} /> : <Check size={17} color={C.sub} />}
                </span>
              </div>
            );
          })}
        </div>

        {slots.length > 0 && !nextSlot && !todaySlot && (
          <p style={{ fontSize: 14.5, color: C.sub, margin: "28px 0 0", lineHeight: 1.5 }}>
            Sunday is a day of rest. Your next three people arrive on {weekdayName(nextMonday)} {parseYmd(nextMonday).toLocaleDateString("en-GB", { day: "numeric", month: "long" })}.
          </p>
        )}
        {error && <p style={{ fontSize: 14, color: "#EF4444", marginTop: 14 }}>{error}</p>}
      </div>

      {openProfile && !composer && view === "know" && (
        <GetToKnow
          key={openProfile.id}
          profile={openProfile}
          initialRatings={openSlot?.ratings || null}
          onRated={onRated}
          onClose={() => setOpenId(null)}
          onPass={pass}
          onSeeProfile={() => setView("profile")}
          onReachOut={(picks) => { setStartPicks(picks); track("week_reach_out_started"); setComposer(true); }}
        />
      )}
      {openProfile && !composer && view === "profile" && (
        <ProfileSheet
          profile={openProfile}
          onClose={() => setView("know")}
          onReport={() => setShowReport(true)}
          actions={[
            { label: "Not for me", onClick: pass },
            { label: "Reach out", primary: true, onClick: () => { setStartPicks([]); track("week_reach_out_started"); setComposer(true); } },
          ]}
        />
      )}
      {openProfile && composer && (
        <LikeComposer profile={openProfile} initialPicks={startPicks} onSend={reachOut} onClose={() => setComposer(false)} />
      )}
      {showReport && openProfile && (
        <ReportSheet profileName={openProfile.name}
          onBlock={async () => { setShowReport(false); update(openProfile.id, "passed"); setOpenId(null); try { await actions.blockProfile(openProfile); } catch (_) {} }}
          onReport={async (reason) => { try { await actions.reportProfile(openProfile, reason, "week"); } catch (_) {} }}
          onClose={() => setShowReport(false)} />
      )}
      {showFilter && <FilterSheet filters={state.filters} onApply={applyFilters} onClose={() => setShowFilter(false)} />}
    </div>
  );
}
