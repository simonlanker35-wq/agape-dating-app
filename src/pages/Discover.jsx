import AboutMe from "../components/AboutMe";
import { useState, useRef, useEffect, useMemo } from "react";
import DenominationIcon from "../components/DenominationIcon";
import { initialsAvatar } from "../utils/avatar";
import { useApp } from "../context/AppContext";
import { pressable } from "../utils/a11y";
import { Heart, X, MessageCircle, Ban, Flag, UserPlus } from "lucide-react";
import DoveIcon from "../components/DoveIcon";
import ReliabilityBadge from "../components/ReliabilityBadge";
import AgapeCross from "../components/AgapeCross";
import { DETAIL_FIELDS } from "../data/profiles";
import WaveformBar from "../components/WaveformBar";
import { rankProfiles } from "../utils/algorithm";
import AudioPlayer from "../components/AudioPlayer";
import VerifiedBadge from "../components/VerifiedBadge";
import CompatibilityRing from "../components/CompatibilityRing";
import FilterSheet from "../components/FilterSheet";
import Pip from "../components/Pip";
import ReportSheet from "../components/ReportSheet";
import { getLikesRemaining, getDovesRemaining, recordLike, recordDove, getWavesRemaining, recordWave, LIMITS } from "../services/limits";
import * as api from "../services/api";
import { track } from "../services/posthog";
import { offersPlus } from "../utils/native";
import LikeComposer from "../components/LikeComposer";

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

export default function Discover() {
  const { state, dispatch, actions } = useApp();
  const [commentTarget, setCommentTarget] = useState(null);
  const [commentText, setCommentText] = useState("");
  const [showDove, setShowDove] = useState(false);
  // Dating likes and Doves: { type, index, isDove } while the pick-and-comment sheet is open
  const [composer, setComposer] = useState(null);
  const [likeFlash, setLikeFlash] = useState(null);
  const [likeError, setLikeError] = useState("");
  const [cardEnter, setCardEnter] = useState(true);
  const [photoIdx, setPhotoIdx] = useState(0);
  const photoStrip = useRef(null);
  // Photos swipe left and right; the bars follow the scroll position
  const onPhotoScroll = () => {
    const el = photoStrip.current;
    if (!el || !el.clientWidth) return;
    const i = Math.round(el.scrollLeft / el.clientWidth);
    setPhotoIdx((p) => (p === i ? p : i));
  };
  const goToPhoto = (i, count) => {
    const el = photoStrip.current;
    if (!el) return;
    const n = Math.max(0, Math.min(count - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: "smooth" });
  };
  // Tap the left or right half of the photo to go back or forward, as in Chosen (swiping works too)
  const onPhotoTap = (e, count) => {
    const el = photoStrip.current;
    if (!el || count < 2) return;
    const r = el.getBoundingClientRect();
    goToPhoto(photoIdx + (e.clientX - r.left < r.width / 2 ? -1 : 1), count);
  };
  const [likeChoice, setLikeChoice] = useState(null);
  const [doveBrowse, setDoveBrowse] = useState(false); // keep browsing for a Dove after the daily likes are gone
  const [localLikes, setLocalLikes] = useState(new Set());
  const [showFilter, setShowFilter] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const cardRef = useRef(null);
  const isPremium = state.currentUser?.subscriptionStatus === "active";
  // Friends side: a wave instead of a like, no Doves, its own daily allowance
  const friends = state.mode === "friends";
  const [likesLeft, setLikesLeft] = useState(friends ? getWavesRemaining(isPremium) : getLikesRemaining(isPremium));
  const [dovesLeft, setDovesLeft] = useState(friends ? 0 : getDovesRemaining(isPremium));

  useEffect(() => {
    setLikesLeft(friends ? getWavesRemaining(isPremium) : getLikesRemaining(isPremium));
    setDovesLeft(friends ? 0 : getDovesRemaining(isPremium));
  }, [isPremium, state.usage, friends]);

  const userLat = state.currentUser?.location?.lat;
  const userLng = state.currentUser?.location?.lng;
  const filters = state.filters;

  const filteredProfiles = useMemo(() => {
    const passing = state.profiles.filter((p) => {
      if (state.likes.some((l) => l.profileId === p.id)) return false;
      if (state.blocked.some((b) => (b.id || b) === p.id)) return false;
      if (state.skipped.includes(`${state.mode}:${p.id}`)) return false;
      if (localLikes.has(p.id)) return false;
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
    // Most compatible first (see utils/algorithm.js)
    return rankProfiles(passing, state.currentUser, filters);
  }, [state.profiles, state.likes, state.blocked, state.skipped, state.mode, localLikes, filters, userLat, userLng, state.currentUser]);

  // A refresh in the background may rank people anew; whoever is on screen stays until you decide
  const shownId = useRef(null);
  const profile = filteredProfiles.find((p) => p.id === shownId.current) || filteredProfiles[0];
  useEffect(() => { shownId.current = profile?.id || null; }, [profile?.id]);

  // Load the next people's photos while this card is on screen, so the next card shows at once
  const preloaded = useRef(new Map());
  useEffect(() => {
    const next = filteredProfiles.filter((p) => p.id !== profile?.id).slice(0, 3);
    const keep = new Map();
    next.forEach((p) => (p.photos || []).slice(0, 2).forEach((src) => {
      if (!src) return;
      let img = preloaded.current.get(src);
      if (!img) { img = new Image(); img.decoding = "async"; img.src = src; }
      keep.set(src, img);
    }));
    preloaded.current = keep;
  }, [filteredProfiles, profile?.id]);

  // Opening Seek with nobody in it looks for people again
  useEffect(() => {
    if (!profile && state.seekStatus !== "loading") actions.refreshDiscover();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApplyFilters = async (newFilters) => {
    track("filters_applied", { maxAge: newFilters.maxAge, maxDistance: newFilters.maxDistance, denominationCount: (newFilters.denominations || []).length });
    dispatch({ type: "UPDATE_FILTERS", payload: newFilters });
    await actions.updateProfile({ filters: { ...state.currentUser?.filters, ...newFilters } });
    actions.refreshDiscover();
  };

  useEffect(() => {
    setCardEnter(true);
    setPhotoIdx(0);
    photoStrip.current?.scrollTo({ left: 0 });
    const t = setTimeout(() => setCardEnter(false), 400);
    return () => clearTimeout(t);
  }, [profile?.id]);

  if (likesLeft <= 0 && !(doveBrowse && dovesLeft > 0)) {
    const limit = friends ? (isPremium ? LIMITS.PREMIUM.dailyWaves : LIMITS.FREE.dailyWaves) : (isPremium ? LIMITS.PREMIUM.dailyLikes : LIMITS.FREE.dailyLikes);
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", padding: "60px 20px", textAlign: "center" }}>
        <Pip pose="sleepy" size={160} float style={{ marginBottom: 12 }} />
        <h2 style={{ color: "#1A1612", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", fontSize: 20, fontWeight: 700, margin: 0 }}>{friends ? "No waves left today" : "No likes left today"}</h2>
        <p style={{ color: "#8C857C", fontSize: 14, marginTop: 4 }}>You've used all {limit} {isPremium ? "" : "free "}{friends ? "waves" : "likes"} for today. Come back tomorrow!</p>
        {dovesLeft > 0 && (
          <button className="filter-apply-btn" style={{ marginTop: 16, flex: "none" }} onClick={() => { track("dove_browse_after_limit"); setDoveBrowse(true); }}>
            You still have {dovesLeft} Dove{dovesLeft === 1 ? "" : "s"} this week · keep browsing
          </button>
        )}
        {!isPremium && offersPlus && (
          <button className="filter-apply-btn" style={{ marginTop: 16, flex: "none", background: "#B8912A" }} onClick={() => { track("upgrade_tapped", { source: "no_likes_left" }); dispatch({ type: "SET_TAB", payload: "profile" }); }}>
            Get Agape+ for {LIMITS.PREMIUM.dailyLikes} likes/day
          </button>
        )}
      </div>
    );
  }

  // Still looking, or the connection failed: never claim that everyone has been seen
  if (!profile && state.seekStatus !== "ready") {
    const failed = state.seekStatus === "error";
    return (
      <div role="status" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", padding: "60px 20px", textAlign: "center" }}>
        <Pip pose={failed ? "sleepy" : "curious"} size={160} float style={{ marginBottom: 12 }} />
        <h2 style={{ color: "#1A1612", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", fontSize: 20, fontWeight: 700, margin: 0 }}>{failed ? "Couldn't load people" : "Finding people…"}</h2>
        <p style={{ color: "#8C857C", fontSize: 14, marginTop: 4 }}>{failed ? "Please check your connection and try again." : "Just a moment."}</p>
        {failed && (
          <button className="filter-apply-btn" style={{ marginTop: 16, flex: "none" }} onClick={() => actions.refreshDiscover()}>Try again</button>
        )}
      </div>
    );
  }

  if (!profile) {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", padding: "60px 20px", textAlign: "center" }}>
        <Pip pose="curious" size={160} float style={{ marginBottom: 12 }} />
        <h2 style={{ color: "#1A1612", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", fontSize: 20, fontWeight: 700, margin: 0 }}>You've seen everyone!</h2>
        <p style={{ color: "#8C857C", fontSize: 14, marginTop: 4 }}>Check back later for new profiles or adjust your filters.</p>
        <button className="filter-apply-btn" style={{ marginTop: 16, flex: "none" }} onClick={() => setShowFilter(true)}>
          Adjust Filters
        </button>
        {showFilter && (
          <FilterSheet
            filters={filters}
            onApply={handleApplyFilters}
            onClose={() => setShowFilter(false)}
          />
        )}
      </div>
    );
  }

  const handleLike = async (targetType, targetIndex, comment = null, isDove = false, highlights = []) => {
    if (isDove && dovesLeft <= 0) return;
    if (!isDove && likesLeft <= 0) return;
    const flashType = comment ? "comment" : isDove ? "dove" : friends ? "wave" : "heart";
    const likedId = profile.id;
    const likedProfile = profile;
    setCommentTarget(null);
    setCommentText("");
    setShowDove(false);
    setLikeFlash(flashType);
    // Doves come from their own weekly allowance and do not use up a daily like
    if (friends) { recordWave(); setLikesLeft(getWavesRemaining(isPremium)); }
    else if (isDove) { recordDove(); setDovesLeft(getDovesRemaining(isPremium)); }
    else { recordLike(); setLikesLeft(getLikesRemaining(isPremium)); }

    setTimeout(async () => {
      setLocalLikes((prev) => new Set(prev).add(likedId));
      try {
        await actions.likeProfile(likedId, targetType, targetIndex, comment, isDove, highlights);
        setLikeFlash(null);

      } catch (err) {
        console.error("Like failed:", err);
        setLikeFlash(null);
        setLocalLikes((prev) => { const n = new Set(prev); n.delete(likedId); return n; });
        // The database refused it because the allowance is used up: show that, and correct the counters
        const limited = api.isLimitError(err);
        const rule = /3 to 5 things|at least 3 words/.test(err?.message || "");
        setLikeError(limited || rule ? err.message : "Your like didn't go through — please try again");
        if (limited) { actions.refreshUsage(); }
        setTimeout(() => setLikeError(""), 4000);
      }
    }, 500);
  };

  const handleSkip = async () => {
    try {
      await actions.skipProfile(profile.id);
    } catch (err) {
      console.error("Skip failed:", err);
    }
  };

  const handleComment = () => {
    if (commentText.trim()) {
      track("comment_sent", { isDove: showDove, targetType: commentTarget.type });
      handleLike(commentTarget.type, commentTarget.index, commentText.trim(), showDove);
    }
  };

  const onHeartPress = (type, index) => {
    track("like_options_opened", { targetType: type });
    // Friends side: a wave is still one tap (or a wave with a comment)
    if (friends) { if (likesLeft > 0) setLikeChoice({ type, index }); return; }
    // Dating: every like comes with picks and a comment. Out of likes but a Dove left: send a Dove.
    if (likesLeft <= 0 && dovesLeft <= 0) { setLikeError("You've used all your likes for today"); setTimeout(() => setLikeError(""), 4000); return; }
    setComposer({ type, index, isDove: likesLeft <= 0 });
  };

  const onDovePress = () => {
    track("dove_button_tapped", { source: "discover" });
    if (dovesLeft <= 0) { setLikeError("No Doves left this week"); setTimeout(() => setLikeError(""), 4000); return; }
    setComposer({ type: "profile", index: 0, isDove: true });
  };

  const onComposerSend = ({ comment, highlights, isDove }) => {
    track("comment_sent", { isDove, targetType: composer.type, highlights: highlights.length });
    if (isDove) track("dove_sent", { source: "discover" });
    const { type, index } = composer;
    setComposer(null);
    handleLike(type, index, comment, isDove, highlights);
  };

  const onSendHeart = () => {
    track("heart_sent", { targetType: likeChoice.type });
    handleLike(likeChoice.type, likeChoice.index);
    setLikeChoice(null);
  };

  const onAddComment = () => {
    track("comment_modal_opened");
    setCommentTarget(likeChoice);
    setLikeChoice(null);
  };


  const handleBlock = () => {
    track("profile_blocked", { source: "discover" });
    setLikeFlash("block");
    setTimeout(() => {
      setLikeFlash(null);
      actions.blockProfile(profile).catch((err) => console.error("Block failed:", err));
      actions.skipProfile(profile.id).catch(() => {});
    }, 1200);
  };

  const handleReport = (reason) => {
    track("profile_reported", { source: "discover", reason });
    setLikeFlash("report");
    setTimeout(() => {
      setLikeFlash(null);
      actions.blockProfile(profile).catch((err) => console.error("Block failed:", err));
      actions.reportProfile(profile, reason, "discover").catch((err) => console.error("Report failed:", err));
      actions.skipProfile(profile.id).catch(() => {});
    }, 1200);
  };

  const photos = profile.photos || [];
  const prompts = (profile.prompts || []).filter((p) => p.prompt && (p.answer || p.voice?.url));

  return (
    <div className="discover">
      {likeError && (
        <div style={{ position: "fixed", top: "max(16px, env(safe-area-inset-top, 16px))", left: "50%", transform: "translateX(-50%)", zIndex: 300, background: "#1A1612", color: "#F5F0E8", padding: "10px 16px", borderRadius: 999, fontSize: 13, fontWeight: 600, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxShadow: "0 4px 16px rgba(0,0,0,0.25)", whiteSpace: "nowrap" }}>
          {likeError}
        </div>
      )}
      {likeFlash && (
        <div className={`like-flash-overlay ${likeFlash}`}>
          <span className="flash-emoji">
            {likeFlash === "wave" ? <UserPlus size={120} strokeWidth={1.3} color="#B8912A" /> : likeFlash === "dove" ? <DoveIcon size={120} color="#B8912A" strokeWidth={1.2} /> : likeFlash === "comment" ? <MessageCircle size={120} strokeWidth={1.4} color="#B8912A" /> : likeFlash === "block" ? <Ban size={120} strokeWidth={1.4} color="#EF4444" /> : likeFlash === "report" ? <Flag size={120} strokeWidth={1.4} color="#EF4444" /> : <Heart size={120} strokeWidth={1.4} fill="#DC3232" color="#DC3232" />}
          </span>
        </div>
      )}
      <div className={`profile-card ${cardEnter ? "enter" : ""}`} ref={cardRef}>
        {/* Hero photo — full bleed with overlay */}
        <div className="hero-section">
          <div className="hero-photo-block">
            <div ref={photoStrip} onScroll={onPhotoScroll} onClick={(e) => onPhotoTap(e, photos.length)} className="photo-carousel hero-photo-strip">
              {(photos.length ? photos : [null]).map((src, i) => (
                <img
                  key={`${profile.id}-${i}`}
                  src={src || initialsAvatar(profile.name)}
                  alt={i === 0 ? `${profile.name}'s photo` : `${profile.name}'s photo ${i + 1}`}
                  className="hero-photo"
                  draggable={false}
                  loading={i < 2 ? "eager" : "lazy"}
                  fetchPriority={i === 0 ? "high" : "auto"}
                  onError={(e) => {
                    e.target.src = initialsAvatar(profile.name);
                  }}
                />
              ))}
            </div>

            {/* Top gradient */}
            <div className="hero-top-gradient" />

            {/* Photo progress dots */}
            {photos.length > 1 && (
              <div className="photo-indicators">
                {photos.map((_, i) => (
                  <div
                    key={i}
                    className={`photo-indicator ${i === photoIdx ? "active" : ""}`}
                    {...pressable(() => goToPhoto(i, photos.length), `Photo ${i + 1}`)}
                  />
                ))}
              </div>
            )}

            {/* Top overlay: skip left, shield + filter right */}
            <div className="photo-overlay-icons">
              <button aria-label="Skip" className="photo-overlay-btn discover-skip-btn" onClick={handleSkip}>
                <X size={18} strokeWidth={2.5} />
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="photo-overlay-btn" aria-label="Safety" onClick={() => setShowReport(true)}>
                  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2.5}>
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  </svg>
                </button>
                <button className="photo-overlay-btn" aria-label="Filters" onClick={() => setShowFilter(true)}>
                  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={2}>
                    <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Arrows for a mouse; on a phone you swipe */}
            {photos.length > 1 && photoIdx > 0 && (
              <button className="photo-carousel-arrow hero-photo-arrow" style={{ left: 10 }} onClick={() => goToPhoto(photoIdx - 1, photos.length)} aria-label="Previous photo">
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.5} strokeLinecap="round"><polyline points="15 18 9 12 15 6" /></svg>
              </button>
            )}
            {photos.length > 1 && photoIdx < photos.length - 1 && (
              <button className="photo-carousel-arrow hero-photo-arrow" style={{ right: 10 }} onClick={() => goToPhoto(photoIdx + 1, photos.length)} aria-label="Next photo">
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.5} strokeLinecap="round"><polyline points="9 18 15 12 9 6" /></svg>
              </button>
            )}

            {/* Bottom gradient */}
            <div className="hero-gradient" />

            {/* Identity block — pinned to bottom of photo */}
            <div className="id-block">
              <div className="id-info">
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  {!friends && <CompatibilityRing profile={profile} size={76} light />}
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
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8 }}>
                <div style={{ display: "flex", gap: 20 }}>
                  <button
                    onClick={() => onHeartPress("profile", 0)}
                    aria-label={friends ? "Wave" : "Like"}
                    style={{ width: 56, height: 38, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", background: "#B8912A", opacity: likesLeft > 0 ? 1 : 0.4, border: "none", cursor: "pointer", boxShadow: "0 3px 12px rgba(184,145,42,0.45)", opacity: likesLeft > 0 ? 1 : 0.5, position: "relative" }}
                  >
                    {friends ? <UserPlus size={19} stroke="white" strokeWidth={2.3} /> : <Heart size={18} fill="white" stroke="white" />}
                    <span style={{ position: "absolute", top: -6, right: -6, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: "white", color: "#B8912A", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}>{likesLeft}</span>
                  </button>
                  {!friends && (
                  <button
                    onClick={onDovePress}
                    aria-label="Send a Dove"
                    style={{ width: 56, height: 38, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", background: "#B8912A", border: "none", cursor: "pointer", boxShadow: "0 3px 12px rgba(184,145,42,0.45)", opacity: dovesLeft > 0 ? 1 : 0.5, position: "relative" }}
                  >
                    <DoveIcon size={20} color="white" strokeWidth={2.2} />
                    <span style={{ position: "absolute", top: -6, right: -6, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 9, background: "white", color: "#B8912A", fontSize: 11, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", boxShadow: "0 1px 4px rgba(0,0,0,0.2)" }}>{dovesLeft}</span>
                  </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Prompts — white sheet with rounded top overlapping photo */}
        <div className="prompts-sheet">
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
                  <button aria-label={friends ? "Wave" : "Like this answer"} className="mini-btn prompt-heart" onClick={() => onHeartPress("prompt", i)}>
                    {friends ? <UserPlus size={13} stroke="white" strokeWidth={2.4} /> : <Heart size={13} fill="white" stroke="white" />}
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* Details */}
          {DETAIL_FIELDS.some((f) => profile.details?.[f.key]) && (
            <div className="profile-interests-section">
              <div className="interests-label">Good to know</div>
              <div className="interests-wrap">
                {DETAIL_FIELDS.filter((f) => profile.details?.[f.key]).map((f) => (
                  <span key={f.key} className="interest-chip"><span style={{ opacity: 0.6 }}>{f.label} · </span>{profile.details[f.key]}</span>
                ))}
              </div>
            </div>
          )}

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


      {likeChoice && (() => {
        const theyLikedYou = state.likesReceived.find((l) => l.fromId === profile.id);
        const theyCommented = theyLikedYou?.comment;
        return (
          <div data-dismiss className="like-choice-overlay" onClick={() => setLikeChoice(null)}>
            <div className="like-choice-sheet" onClick={(e) => e.stopPropagation()}>
              {theyCommented && (
                <p style={{ fontSize: 12, color: "#8C857C", textAlign: "center", margin: "0 0 8px", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" }}>
                  {profile.name} already sent you a comment
                </p>
              )}
              <button className="like-choice-btn heart-choice" onClick={onSendHeart}>
                {friends ? <UserPlus size={20} stroke="white" strokeWidth={2.2} /> : <Heart size={20} fill="white" stroke="white" />}
                <span>{friends ? "Send a wave" : "Send a like"}</span>
              </button>
              {!theyCommented && (
                <button className="like-choice-btn comment-choice" onClick={onAddComment}>
                  <MessageCircle size={18} />
                  <span>Add a Comment</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {composer && (
        <LikeComposer
          profile={profile}
          target={composer}
          dove={composer.isDove}
          doveLocked={likesLeft <= 0}
          dovesLeft={dovesLeft}
          onSend={onComposerSend}
          onClose={() => setComposer(null)}
        />
      )}

      {commentTarget && (
        <div data-dismiss className="comment-modal-overlay" onClick={() => { setCommentTarget(null); setShowDove(false); }}>
          <div className="comment-modal" onClick={(e) => e.stopPropagation()}>
            {!friends && <button
              onClick={() => { if (dovesLeft > 0 || showDove) setShowDove((v) => !v); }}
              disabled={dovesLeft <= 0 && !showDove}
              style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "6px 12px", borderRadius: 9999, fontSize: 12, fontWeight: 700, marginBottom: 10, cursor: "pointer", fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", background: showDove ? "#B8912A" : "#F4F2EE", color: showDove ? "white" : "#8C857C", border: "none", opacity: dovesLeft <= 0 && !showDove ? 0.5 : 1 }}
            >
              <DoveIcon size={14} strokeWidth={2.2} />
              {showDove ? "Sending with a Dove" : `Send with a Dove · ${dovesLeft} left`}
            </button>}
            <h3>
              {commentTarget.type === "prompt"
                ? profile.prompts[commentTarget.index]?.prompt
                : `Say something to ${profile.name}...`}
            </h3>
            <p className="comment-hint">A comment gives them something to answer</p>
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Add a comment…"
              maxLength={300}
              autoFocus
              rows={3}
            />
            <button
              className="send-comment-btn"
              onClick={handleComment}
              disabled={!commentText.trim()}
            >
              Send {showDove ? "Dove" : "Like"} with Comment
            </button>
          </div>
        </div>
      )}

      {showFilter && (
        <FilterSheet
          filters={filters}
          onApply={handleApplyFilters}
          onClose={() => setShowFilter(false)}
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
