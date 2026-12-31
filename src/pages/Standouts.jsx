import AboutMe from "../components/AboutMe";
import { useState, useMemo, useRef, useEffect } from "react";
import DenominationIcon from "../components/DenominationIcon";
import { initialsAvatar } from "../utils/avatar";
import { useApp } from "../context/AppContext";
import { pressable } from "../utils/a11y";
import { Heart, X, MessageCircle, Ban, Flag, Star, ChevronLeft, ChevronRight } from "lucide-react";
import AgapeCross from "../components/AgapeCross";
import DoveIcon from "../components/DoveIcon";
import ReliabilityBadge from "../components/ReliabilityBadge";
import WaveformBar from "../components/WaveformBar";
import { rankProfiles } from "../utils/algorithm";
import AudioPlayer from "../components/AudioPlayer";
import VerifiedBadge from "../components/VerifiedBadge";
import CompatibilityRing from "../components/CompatibilityRing";
import Pip from "../components/Pip";
import ReportSheet from "../components/ReportSheet";
import { getDovesRemaining, recordDove } from "../services/limits";
import { track } from "../services/posthog";
import { offersPlus } from "../utils/native";
import LikeComposer from "../components/LikeComposer";
import { SHADOW } from "../styles/ui";

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF", sent: "#111111" };
const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export default function Standouts() {
  const { state, dispatch, actions } = useApp();
  const [idx, setIdx] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [likeFlash, setLikeFlash] = useState(null);
  const [likeError, setLikeError] = useState("");
  // { type, index } while the pick-and-comment sheet for a Dove is open
  const [composer, setComposer] = useState(null);
  const [cardEnter, setCardEnter] = useState(true);
  const [showReport, setShowReport] = useState(false);
  const [localLikes, setLocalLikes] = useState(new Set());
  // the one of the three whose full profile is open; null shows the three side by side
  const [openId, setOpenId] = useState(null);
  const cardRef = useRef(null);

  const userLat = state.currentUser?.location?.lat;
  const userLng = state.currentUser?.location?.lng;
  const filters = state.filters;

  const now = new Date();
  const isWednesday = now.getDay() === 3;
  const weekKey = `${now.getFullYear()}-W${Math.ceil(((now - new Date(now.getFullYear(),0,1)) / 86400000 + new Date(now.getFullYear(),0,1).getDay() + 1) / 7)}`;

  const [doveSentData, setDoveSentData] = useState(() => {
    try {
      const raw = localStorage.getItem("agape_dove_sent");
      if (raw) {
        const data = JSON.parse(raw);
        if (data.weekKey === weekKey) return data;
      }
    } catch {}
    return null;
  });

  const weeklyPicks = useMemo(() => {
    const matching = state.profiles.filter((p) => {
      if (state.likes.some((l) => l.profileId === p.id)) return false;
      if (localLikes.has(p.id)) return false;
      if (p.id === "current_user") return false;
      if (state.blocked.some((b) => (b.id || b) === p.id)) return false;
      if (p.age < filters.minAge || p.age > filters.maxAge) return false;
      if (filters.denominations.length > 0 && !filters.denominations.includes(p.denomination)) return false;
      for (const [key, wanted] of Object.entries(filters.details || {})) {
        if (wanted.length > 0 && !wanted.includes(p.details?.[key])) return false;
      }
      if (userLat && userLng && p.lat && p.lng) {
        const dist = haversine(userLat, userLng, p.lat, p.lng);
        if (dist > filters.maxDistance) return false;
      }
      return true;
    });
    // The three most compatible people who fit the filters (see utils/algorithm.js), best first.
    // The first three of the week are pinned on this device, so profile edits during the day cannot
    // swap them. Someone who is skipped, liked or blocked drops out and is not replaced, so the
    // choice stays between these three.
    const ranked = rankProfiles(matching, state.currentUser, filters)
      .sort((x, y) => y.compatibilityScore - x.compatibilityScore || new Date(y.lastActive || 0) - new Date(x.lastActive || 0));
    const uid = state.currentUser?.id || "";
    const pinKey = `agape_chosen3_${uid}_${weekKey}`;
    let pinned = null;
    try { pinned = JSON.parse(localStorage.getItem(pinKey) || "null"); } catch (_) {}
    if (!Array.isArray(pinned) || !pinned.length) {
      pinned = ranked.slice(0, 3).map((p) => p.id);
      if (pinned.length) { try { localStorage.setItem(pinKey, JSON.stringify(pinned)); } catch (_) {} }
    }
    return pinned.map((id) => ranked.find((p) => p.id === id)).filter(Boolean);
  }, [state.profiles, state.likes, state.blocked, localLikes, filters, userLat, userLng, weekKey, state.currentUser]);

  const picks = isWednesday ? weeklyPicks : [];

  const profile = picks.find((p) => p.id === openId) || null;
  useEffect(() => {
    setCardEnter(true);
    setPhotoIdx(0);
    cardRef.current?.closest(".discover")?.scrollTo?.(0, 0);
    const t = setTimeout(() => setCardEnter(false), 400);
    return () => clearTimeout(t);
  }, [idx, openId]);

  // Hooks must come before any early return
  const isPremium = state.currentUser?.subscriptionStatus === "active";
  const [standoutLikesLeft, setStandoutLikesLeft] = useState(getDovesRemaining(isPremium));
  useEffect(() => {
    setStandoutLikesLeft(getDovesRemaining(isPremium));
  }, [isPremium, state.usage]);

  if (doveSentData) {
    const nextWed = new Date(now);
    nextWed.setDate(now.getDate() + ((3 - now.getDay() + 7) % 7 || 7));
    const dayName = nextWed.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    const diff = nextWed - now;
    const daysLeft = Math.floor(diff / 86400000);
    const hoursLeft = Math.floor((diff % 86400000) / 3600000);
    return (
      <div className="discover-empty" style={{ background: C.surface }}>
        <DoveIcon size={64} color={C.primary} strokeWidth={1.2} />
        <h2 style={{ fontFamily: FONT, fontSize: 22, fontWeight: 700, color: C.text }}>Your Dove has been sent!</h2>
        <p style={{ color: C.sub, fontSize: 14, lineHeight: 1.5 }}>
          {doveSentData.name} will see your Dove. Good things take time.
        </p>
        <div style={{ background: C.primarySoft, borderRadius: 16, padding: "16px 24px", marginTop: 16 }}>
          <p style={{ color: C.sub, fontSize: 11, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.1em", marginBottom: 4 }}>Next Chosen pick</p>
          <p style={{ color: C.text, fontSize: 20, fontWeight: 700, fontFamily: FONT }}>{dayName}</p>
          <p style={{ color: C.primary, fontSize: 13, fontWeight: 600, fontFamily: FONT, marginTop: 4 }}>
            {daysLeft > 0 ? `${daysLeft}d ${hoursLeft}h remaining` : `${hoursLeft}h remaining`}
          </p>
        </div>
        <p style={{ color: C.sub, fontSize: 12, marginTop: 16 }}>Every Wednesday you get the three people who match you best</p>
      </div>
    );
  }

  if (!picks.length) {
    const nextWed = new Date(now);
    nextWed.setDate(now.getDate() + ((3 - now.getDay() + 7) % 7 || 7));
    const dayName = nextWed.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
    // this week's three were shown already and have all been passed on
    let seenAll = false;
    try { seenAll = isWednesday && (JSON.parse(localStorage.getItem(`agape_chosen3_${state.currentUser?.id || ""}_${weekKey}`) || "[]") || []).length > 0; } catch (_) {}
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", padding: "60px 20px", textAlign: "center" }}>
        <Pip pose="sprig" size={160} float style={{ marginBottom: 12 }} />
        <h2 style={{ color: C.text, fontFamily: FONT, fontSize: 20, fontWeight: 700 }}>{seenAll ? "That's all for this week" : isWednesday ? "No pick this week" : "Your next pick arrives Wednesday"}</h2>
        <p style={{ color: C.sub, fontSize: 14, marginTop: 4 }}>
          {seenAll
            ? `You passed on this week's picks. Your next three arrive ${dayName}.`
            : isWednesday
            ? "Nobody new matches your filters right now. Widen your age range or distance in Seek and check back — the next pick comes next Wednesday."
            : `Every Wednesday we show you the three people who match you best on faith, values and what you're both looking for, and you pick one. Come back ${dayName}.`}
        </p>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="discover" style={{ background: C.bg }}>
        <div style={{ padding: "calc(env(safe-area-inset-top, 0px) + 72px) 16px 120px", maxWidth: 520, margin: "0 auto" }}>
          <p style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", color: C.primary, margin: 0 }}>✦ CHOSEN FOR YOU</p>
          <h2 style={{ fontFamily: "'Lora', Georgia, serif", fontSize: 26, fontWeight: 600, color: C.text, margin: "6px 0 4px", lineHeight: 1.2 }}>{picks.length === 1 ? "Your best match this week" : `Your ${picks.length === 2 ? "two" : "three"} best matches this week`}</h2>
          <p style={{ fontSize: 14, color: C.sub, margin: "0 0 18px", lineHeight: 1.5 }}>
            {picks.length > 1 ? "Look at each one, then pick one and send them a Dove. Once you've picked, the others are gone until next Wednesday." : "Have a look, and send them a Dove if you like what you see."}
          </p>
          {standoutLikesLeft <= 0 && (
            <p style={{ fontSize: 13, color: C.text, background: C.primarySoft, borderRadius: 12, padding: "10px 12px", margin: "0 0 14px", lineHeight: 1.5 }}>You've used your Dove for this week, so you can look but not pick.{offersPlus && " With Agape+ you get 3 Doves a week."}</p>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {picks.map((p, i) => (
              <button key={p.id} onClick={() => { track("chosen_opened", { rank: i + 1 }); setOpenId(p.id); }}
                aria-label={`See ${p.name}'s profile`}
                style={{ display: "flex", gap: 14, alignItems: "stretch", width: "100%", padding: 10, borderRadius: 18, border: "none", boxShadow: SHADOW, background: i === 0 ? C.primarySoft : "#fff", cursor: "pointer", textAlign: "left", fontFamily: FONT }}>
                <img src={(p.photos || [])[0] || initialsAvatar(p.name)} alt="" onError={(e) => { e.target.src = initialsAvatar(p.name); }}
                  style={{ width: 104, height: 138, borderRadius: 12, objectFit: "cover", objectPosition: "50% 20%", flexShrink: 0, background: C.surface }} />
                <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4, padding: "4px 0" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span style={{ fontFamily: "'Lora', Georgia, serif", fontSize: 21, fontWeight: 600, color: C.text }}>{p.name}, <span style={{ fontFamily: FONT, fontWeight: 400 }}>{p.age}</span></span>
                    {p.isVerified && <VerifiedBadge size={16} />}
                  </span>
                  <span style={{ fontSize: 12.5, color: C.sub, display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    {p.denomination && <><DenominationIcon denomination={p.denomination} size={12} /> {p.denomination}</>}
                    {p.denomination && p.location && <span>·</span>}
                    {p.location}
                  </span>
                  <span style={{ alignSelf: "flex-start", fontSize: 12, fontWeight: 700, color: C.primary, background: C.bg, border: "1px solid #EFE3C4", borderRadius: 999, padding: "3px 10px", marginTop: 2 }}>{p.compatibilityScore}% match</span>
                  {p.compatibilityReason && <span style={{ fontSize: 12.5, color: C.text, lineHeight: 1.4, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{p.compatibilityReason}</span>}
                  <span style={{ marginTop: "auto", fontSize: 13, fontWeight: 600, color: C.primary, display: "inline-flex", alignItems: "center", gap: 2 }}>See profile <ChevronRight size={15} /></span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const photos = profile.photos || [];
  const prompts = (profile.prompts || []).filter((p) => p.prompt && (p.answer || p.voice?.url));

  const handleLike = async (targetType, targetIndex, comment = null, highlights = []) => {
    if (standoutLikesLeft <= 0) return;
    const flashType = comment ? "comment" : "dove";
    const likedId = profile.id;
    setComposer(null);
    setLikeFlash(flashType);
    recordDove();
    setStandoutLikesLeft(getDovesRemaining(isPremium));

    const doveData = { weekKey, photo: photos[0], name: profile.name, sentAt: Date.now() };
    try { localStorage.setItem("agape_dove_sent", JSON.stringify(doveData)); } catch {}

    setTimeout(async () => {
      setDoveSentData(doveData);
      try {
        await actions.likeProfile(likedId, targetType, targetIndex, comment, true, highlights);
        setLikeFlash(null);
      } catch (err) {
        console.error("Like failed:", err);
        setLikeFlash(null);
        setDoveSentData(null);
        try { localStorage.removeItem("agape_dove_sent"); } catch {}
        setLikeError("Your Dove didn't go through — please try again");
        setTimeout(() => setLikeError(""), 4000);
      }
    }, 500);
  };

  const handleSkip = () => {
    track("chosen_skipped");
    setPhotoIdx(0);
    setComposer(null);
    setOpenId(null);
    setLocalLikes((prev) => new Set(prev).add(profile.id));
    // drop them from this week's three on this device too, so a reload does not bring them back
    try {
      const pinKey = `agape_chosen3_${state.currentUser?.id || ""}_${weekKey}`;
      const left = (JSON.parse(localStorage.getItem(pinKey) || "[]") || []).filter((id) => id !== profile.id);
      localStorage.setItem(pinKey, JSON.stringify(left.length ? left : ["none"]));
    } catch (_) {}
    actions.skipProfile(profile.id).catch(() => {});
  };

  const handleBlock = () => {
    track("profile_blocked", { source: "chosen" });
    setLikeFlash("block");
    setTimeout(() => {
      setLikeFlash(null);
      actions.blockProfile(profile).catch((err) => console.error("Block failed:", err));
      actions.skipProfile(profile.id).catch(() => {});
    }, 1200);
  };

  const handleReport = (reason) => {
    track("profile_reported", { source: "chosen", reason });
    setLikeFlash("report");
    setTimeout(() => {
      setLikeFlash(null);
      actions.blockProfile(profile).catch((err) => console.error("Block failed:", err));
      actions.reportProfile(profile, reason, "chosen").catch((err) => console.error("Report failed:", err));
      actions.skipProfile(profile.id).catch(() => {});
    }, 1200);
  };

  const onDovePress = (type, index) => {
    if (standoutLikesLeft <= 0) { setLikeError("No Doves left this week"); setTimeout(() => setLikeError(""), 4000); return; }
    track("dove_options_opened", { targetType: type });
    setComposer({ type, index });
  };

  const onComposerSend = ({ comment, highlights }) => {
    track("dove_comment_sent", { highlights: highlights.length });
    handleLike(composer.type, composer.index, comment, highlights);
  };

  return (
    <div className="discover">
      {likeError && (
        <div style={{ position: "fixed", top: "max(16px, env(safe-area-inset-top, 16px))", left: "50%", transform: "translateX(-50%)", zIndex: 300, background: "#1A1612", color: "#F5F0E8", padding: "10px 16px", borderRadius: 999, fontSize: 13, fontWeight: 600, fontFamily: FONT, boxShadow: "0 4px 16px rgba(0,0,0,0.25)", whiteSpace: "nowrap" }}>
          {likeError}
        </div>
      )}
      {likeFlash && (
        <div className={`like-flash-overlay ${likeFlash}`}>
          <span className="flash-emoji">
            {likeFlash === "comment" ? <MessageCircle size={120} strokeWidth={1.4} color={C.primary} /> : likeFlash === "block" ? <Ban size={120} strokeWidth={1.4} color="#EF4444" /> : likeFlash === "report" ? <Flag size={120} strokeWidth={1.4} color="#EF4444" /> : <DoveIcon size={120} color={C.primary} strokeWidth={1.2} />}
          </span>
        </div>
      )}

      <div className={`profile-card ${cardEnter ? "enter" : ""}`} ref={cardRef}>
        {/* Hero photo */}
        <div className="hero-section">
          <div className="hero-photo-block">
            <img
              src={photos[photoIdx] || photos[0]}
              alt={`${profile.name}'s photo`}
              className="hero-photo"
              onError={(e) => {
                e.target.src = initialsAvatar(profile.name);
              }}
            />

            {/* Top gradient */}
            <div className="hero-top-gradient" />

            {/* Photo progress bars */}
            {photos.length > 1 && (
              <div className="photo-indicators">
                {photos.map((_, i) => (
                  <div
                    key={i}
                    className={`photo-indicator ${i === photoIdx ? "active" : ""}`}
                    {...pressable(() => setPhotoIdx(i), `Photo ${i + 1}`)}
                  />
                ))}
              </div>
            )}

            {/* CHOSEN FOR YOU badge */}
            <div className="chosen-badge" style={{ left: 60 }}>
              <span style={{ fontSize: 11 }}>✦</span>
              <span>CHOSEN FOR YOU</span>
            </div>

            {/* Shield icon */}
            <div className="photo-overlay-icons">
              <button aria-label="Back to all three" className="photo-overlay-btn" onClick={() => setOpenId(null)} style={{ width: 38, height: 38 }}>
                <ChevronLeft size={20} strokeWidth={2.5} color="white" />
              </button>
              <button aria-label="Report" className="photo-overlay-btn" onClick={() => setShowReport(true)}>
                <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.5}>
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
              </button>
            </div>

            {/* Tap zones for photo navigation */}
            <div className="hero-tap-zones">
              <div className="hero-tap-zone" onClick={() => setPhotoIdx((p) => Math.max(0, p - 1))} />
              <div className="hero-tap-zone" onClick={() => setPhotoIdx((p) => Math.min(photos.length - 1, p + 1))} />
            </div>

            {/* Bottom gradient */}
            <div className="hero-gradient" />

            {/* Identity block */}
            <div className="id-block">
              <div className="id-info">
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <CompatibilityRing profile={profile} size={46} light />
                  {profile.isVerified && <VerifiedBadge size={18} label />}
                </div>
                <div className="id-line1">
                  <span className="id-name">{profile.name},</span>
                  <span className="id-age">{profile.age}</span>
                  
                </div>
                <div className="id-line2">
                  {profile.location && (
                    <span className="id-detail">
                      <svg width={10} height={10} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                        <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                        <circle cx="12" cy="10" r="3" />
                      </svg>
                      {profile.location}
                    </span>
                  )}
                  {profile.location && profile.denomination && <span className="id-dot">·</span>}
                  {profile.denomination && (
                    <span className="id-detail" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><DenominationIcon denomination={profile.denomination} size={14} /> {profile.denomination}</span>
                  )}
                  {profile.reliability?.dates > 0 && <span className="id-dot">·</span>}
                  {profile.reliability?.dates > 0 && <ReliabilityBadge reliability={profile.reliability} light />}
                </div>
              </div>
              <div className="id-actions">
                <button aria-label="Skip" className="id-btn id-skip" onClick={handleSkip}>
                  <X size={17} />
                </button>
                <button aria-label="Send a Dove" className="id-btn id-heart" onClick={() => onDovePress("profile", 0)}>
                  <DoveIcon size={18} strokeWidth={2} />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Prompts sheet */}
        <div className="prompts-sheet">
          {/* Why they were chosen */}
          {profile.compatibilityReason && (
            <div className="hinge-prompt-card">
              <div className="hinge-prompt-inner">
                <div className="hinge-prompt-accent" />
                <div className="hinge-prompt-content">
                  <div className="hinge-prompt-label">Why they were chosen{profile.compatibilityScore ? ` · ${profile.compatibilityScore}% compatible` : ""}</div>
                  <div className="hinge-prompt-answer">{profile.compatibilityReason}</div>
                </div>
              </div>
            </div>
          )}

          <AboutMe profile={profile} style={{ marginBottom: 16 }} />
          {prompts.map((p, i) => (
            <div key={`prompt-${i}`} className="hinge-prompt-card">
              <div className="hinge-prompt-inner">
                <div className="hinge-prompt-accent" />
                <div className="hinge-prompt-content">
                  <div className="hinge-prompt-label">{p.prompt}</div>
                  {p.answer && <div className="hinge-prompt-answer" style={{ marginBottom: p.voice?.url ? 10 : 0 }}>{p.answer}</div>}
                  {p.voice?.url ? (
                    <AudioPlayer src={p.voice.url} duration={p.voice.duration} />
                  ) : p.voice && !p.answer ? (
                    <WaveformBar duration={p.voice.duration} color="#8C857C" />
                  ) : null}
                </div>
                <div className="prompt-side-actions">
                  <button aria-label="Skip" className="mini-btn prompt-skip" onClick={handleSkip}>
                    <X size={13} />
                  </button>
                  <button aria-label="Send a Dove" className="mini-btn prompt-heart" onClick={() => onDovePress("prompt", i)}>
                    <DoveIcon size={14} strokeWidth={2} />
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Interests */}
          {profile.interests?.length > 0 && (
            <div className="profile-interests-section">
              <div className="interests-label">Interests</div>
              <div className="interests-wrap">
                {profile.interests.map((interest) => (
                  <span key={interest} className="interest-chip">{interest}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {composer && (
        <LikeComposer
          profile={profile}
          target={composer}
          doveLocked
          onSend={onComposerSend}
          onClose={() => setComposer(null)}
        />
      )}

      {showReport && (
        <ReportSheet
          profileName={profile.name}
          onReport={handleReport}
          onBlock={handleBlock}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
}
