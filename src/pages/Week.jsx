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
import { SHADOW, SHADOW_BTN } from "../styles/ui";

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
    ? `Today: ${todaySlot.snap.name}`
    : !slots.length
    ? "Your week"
    : slots.every((s) => s.day > today)
    ? "Your new week is ready"
    : nextSlot
    ? `Next: ${weekdayName(nextSlot.day)}`
    : "That's your week";

  return (
    <div className="discover" style={{ background: C.bg }}>
      <div style={{ padding: "calc(env(safe-area-inset-top, 0px) + 76px) 16px 130px", maxWidth: 520, margin: "0 auto", fontFamily: FONT }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <p style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.1em", color: C.primary, margin: 0 }}>✦ YOUR WEEK</p>
            <h2 style={{ fontFamily: SERIF, fontSize: 27, fontWeight: 600, color: C.text, margin: "6px 0 6px", lineHeight: 1.2 }}>{title}</h2>
          </div>
          <button onClick={() => setShowFilter(true)} aria-label="Filters"
            style={{ width: 46, height: 46, borderRadius: 23, border: "none", background: "#fff", boxShadow: SHADOW, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
            <SlidersHorizontal size={20} color={C.text} />
          </button>
        </div>
        <p style={{ fontSize: 15, color: C.sub, margin: "0 0 20px", lineHeight: 1.5 }}>
          Three people a week, one a day, chosen for you on faith, values and what you both want. Get to know them first — photos unlock after — and reach out only on their day.
        </p>

        {loading && <p style={{ fontSize: 15, color: C.sub, textAlign: "center", padding: 40 }}>Preparing your week…</p>}

        {failed && (
          <div style={{ textAlign: "center", padding: "20px 10px" }}>
            <h3 style={{ fontSize: 19, fontWeight: 700, color: C.text, margin: "0 0 6px" }}>Couldn't load your week</h3>
            <p style={{ fontSize: 15, color: C.sub, lineHeight: 1.5, margin: "0 0 16px" }}>Check your connection and try again.</p>
            <button onClick={() => actions.refreshDiscover()} style={{ padding: "15px 24px", borderRadius: 14, border: "none", background: C.primary, color: "#fff", fontSize: 16, fontWeight: 700, fontFamily: FONT, cursor: "pointer", boxShadow: SHADOW_BTN }}>Try again</button>
          </div>
        )}

        {!loading && !failed && !slots.length && (
          <div style={{ textAlign: "center", padding: "20px 10px" }}>
            <Pip pose="sprig" size={140} float style={{ marginBottom: 10 }} />
            <h3 style={{ fontSize: 19, fontWeight: 700, color: C.text, margin: "0 0 6px" }}>Nobody new fits right now</h3>
            <p style={{ fontSize: 15, color: C.sub, lineHeight: 1.5, margin: "0 0 16px" }}>We only show people who really fit you. Widen your age range or distance, or check back soon — new members join every week.</p>
            <button onClick={() => setShowFilter(true)} style={{ padding: "15px 24px", borderRadius: 14, border: "none", background: C.primary, color: "#fff", fontSize: 16, fontWeight: 700, fontFamily: FONT, cursor: "pointer", boxShadow: SHADOW_BTN }}>Adjust filters</button>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {slots.map((s) => {
            const st = slotState(s, today);
            const day = s.day === today ? "Today" : weekdayName(s.day);
            if (st === "today") {
              const p = full(s.id);
              return (
                <div key={s.id} style={{ borderRadius: 20, background: C.primarySoft, boxShadow: SHADOW, padding: 12 }}>
                  <div style={{ display: "flex", gap: 14 }}>
                    {/* photos stay hidden until you've rated their prompts, values and interests */}
                    <div style={{ position: "relative", width: 112, height: 150, borderRadius: 14, overflow: "hidden", flexShrink: 0, background: C.surface }}>
                      <img src={s.snap.photo || initialsAvatar(s.snap.name)} alt="" onError={(e) => { e.target.src = initialsAvatar(s.snap.name); }}
                        style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 20%", filter: s.ratings ? "none" : "blur(18px)", transform: s.ratings ? "none" : "scale(1.2)" }} />
                      {!s.ratings && <span style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, color: "#fff", fontSize: 12, fontWeight: 700, textAlign: "center", padding: 8, background: "rgba(26,22,18,0.25)" }}><Lock size={22} />Photos unlock after you get to know them</span>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 5, paddingTop: 2 }}>
                      <span style={{ fontSize: 12, fontWeight: 800, color: C.primary, letterSpacing: "0.08em" }}>TODAY</span>
                      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontFamily: SERIF, fontSize: 22, fontWeight: 600, color: C.text }}>{s.snap.name}{s.snap.age ? <span style={{ fontFamily: FONT, fontWeight: 400 }}>, {s.snap.age}</span> : null}</span>
                        {p?.isVerified && <VerifiedBadge size={16} />}
                      </span>
                      {p && <span style={{ fontSize: 14, color: C.sub, display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                        {p.denomination && <><DenominationIcon denomination={p.denomination} size={13} /> {p.denomination}</>}
                        {p.denomination && p.location && <span>·</span>}{p.location}
                      </span>}
                      {p?.compatibilityScore != null && <span style={{ alignSelf: "flex-start", fontSize: 13, fontWeight: 700, color: C.primary, background: "#fff", borderRadius: 999, padding: "4px 11px" }}>{p.compatibilityScore}% match</span>}
                      {p?.compatibilityReason && <span style={{ fontSize: 13.5, color: C.text, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.compatibilityReason}</span>}
                    </div>
                  </div>
                  {p ? (
                    <button onClick={() => open(s)}
                      style={{ width: "100%", marginTop: 12, padding: "16px 0", borderRadius: 14, border: "none", background: C.primary, color: "#fff", fontSize: 16.5, fontWeight: 700, fontFamily: FONT, cursor: "pointer", boxShadow: SHADOW_BTN, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                      {s.ratings ? `See ${s.snap.name}'s profile` : `Get to know ${s.snap.name}`} <ChevronRight size={18} />
                    </button>
                  ) : (
                    <p style={{ fontSize: 14, color: C.sub, margin: "12px 4px 2px" }}>This profile isn't available any more.</p>
                  )}
                  <p style={{ fontSize: 13, color: C.sub, textAlign: "center", margin: "10px 0 2px" }}>You can reach out until midnight.</p>
                </div>
              );
            }
            const label = st === "locked" ? `Unlocks ${weekdayName(s.day)}` : st === "reached" ? `You reached out to ${s.snap.name}` : st === "passed" ? `Not for you: ${s.snap.name}` : `Missed: ${s.snap.name}`;
            return (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 14, padding: 14, borderRadius: 18, background: "#fff", boxShadow: SHADOW }}>
                <div style={{ width: 52, height: 52, borderRadius: 14, background: st === "locked" ? C.surface : C.primarySoft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, overflow: "hidden" }}>
                  {st === "locked" ? <Lock size={22} color={C.sub} /> : st === "reached" ? <Heart size={22} color={C.primary} fill={C.primary} /> : st === "passed" ? <XIcon size={22} color={C.sub} /> : <Check size={22} color={C.sub} />}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ fontSize: 13, fontWeight: 700, color: C.sub, letterSpacing: "0.06em", textTransform: "uppercase", margin: 0 }}>{day}</p>
                  <p style={{ fontSize: 16, fontWeight: 600, color: st === "locked" ? C.sub : C.text, margin: "2px 0 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</p>
                  {st === "reached" && <p style={{ fontSize: 13, color: C.sub, margin: "2px 0 0" }}>They'll see it in their Sparks.</p>}
                </div>
              </div>
            );
          })}
        </div>

        {slots.length > 0 && !nextSlot && !todaySlot && (
          <p style={{ fontSize: 14, color: C.sub, textAlign: "center", margin: "20px 10px 0", lineHeight: 1.5 }}>
            Sunday is a day of rest. Your next three people arrive on {weekdayName(nextMonday)}, {parseYmd(nextMonday).toLocaleDateString("en-US", { month: "short", day: "numeric" })}.
          </p>
        )}
        {error && <p style={{ fontSize: 14, color: "#EF4444", textAlign: "center", marginTop: 14 }}>{error}</p>}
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
