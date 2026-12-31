import { useState, useEffect, useCallback, useRef } from "react";
import DenominationIcon from "../components/DenominationIcon";
import { initialsAvatar } from "../utils/avatar";
import { ChevronLeft, MessageCircle, Plus, Trash2, Flag, RefreshCw, Send, X, Check, MapPin, CalendarDays, Mic } from "lucide-react";
import { useApp } from "../context/AppContext";
import { pressable } from "../utils/a11y";
import * as api from "../services/api";
import { track } from "../services/posthog";
import VerifiedBadge from "../components/VerifiedBadge";
import ProfileSheet from "../components/ProfileSheet";
import ReportSheet from "../components/ReportSheet";
import Pip from "../components/Pip";
import { SHADOW } from "../styles/ui";
import { haversineKm } from "../utils/algorithm";
import { verseOfTheDay } from "../data/dailyBread";
import VoiceRecorder from "../components/VoiceRecorder";
import AudioPlayer from "../components/AudioPlayer";
import { isRecordingSupported, extForMime, formatDuration } from "../services/media";

function Toast({ text }) {
  return (
    <div style={{ position: "fixed", left: "50%", transform: "translateX(-50%)", bottom: "calc(max(20px, env(safe-area-inset-bottom, 20px)) + 86px)", zIndex: 900, background: "#1A1612", color: "#F5F0E8", padding: "10px 16px", borderRadius: 12, fontSize: 13.5, fontFamily: "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif", maxWidth: 320, textAlign: "center", pointerEvents: "none" }}>{text}</div>
  );
}

// Tapping a name or photo opens the person's profile with a wave button; report and block live there too
// Community is only the forum and events: there is no like or wave from here
export function MemberProfile({ profile, onClose }) {
  const { state, actions } = useApp();
  const [report, setReport] = useState(false);
  const [note, setNote] = useState("");
  const myId = state.currentUser?.id;
  if (!profile || profile.id === myId) return null;
  const block = async () => {
    try { await actions.blockProfile(profile); onClose(); } catch (e) { setNote(e.message); }
  };
  return (
    <>
      <ProfileSheet
        profile={profile}
        onClose={onClose}
        onReport={() => setReport(true)}
        onBlock={block}
      />
      {note && <Toast text={note} />}
      {report && (
        <ReportSheet
          profileName={profile.name}
          onReport={(reason) => actions.reportProfile(profile, reason, "community").catch(() => {})}
          onBlock={block}
          onClose={() => setReport(false)}
        />
      )}
    </>
  );
}

const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF", sent: "#111111" };
const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

export const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "prayer", label: "Prayer requests" },
  { id: "faith", label: "Bible & faith" },
  { id: "life", label: "Life & advice" },
  { id: "church", label: "Church" },
  { id: "general", label: "General" },
];
// Events are posts in the "meetups" category; their date and place lead the text, readable in older app versions too
const EVENT = "meetups";
const catLabel = (id) => (id === EVENT ? "Event" : CATEGORIES.find((c) => c.id === id)?.label || "General");
const EVENT_HEAD = /^📅 (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})\n📍 ([^\n]+)\n*/;
export function parseEvent(body = "") {
  const m = EVENT_HEAD.exec(body);
  if (!m) return { at: null, place: "", details: body };
  const at = new Date(`${m[1]}T${m[2]}`);
  return { at: isNaN(at) ? null : at.getTime(), place: m[3].trim(), details: body.slice(m[0].length) };
}
const eventBody = (date, time, place, details) => `📅 ${date} ${time}\n📍 ${place.trim()}\n\n${details.trim()}`;
const fmtDay = (ts) => new Date(ts).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
const fmtTime = (ts) => new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

// A voice prayer is a reply whose text is a label and the recording's address in our own storage
const VOICE_HEAD = /^🎙 Voice prayer \((\d+):(\d{2})\)\n(\S+)$/;
function parseVoice(body = "") {
  const m = VOICE_HEAD.exec(body.trim());
  if (!m) return null;
  try {
    const u = new URL(m[3]);
    const local = u.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(u.hostname);
    if ((u.protocol !== "https:" && !local) || !u.pathname.includes("/storage/v1/object/public/media/")) return null;
  } catch (_) { return null; }
  return { url: m[3], duration: Number(m[1]) * 60 + Number(m[2]) };
}

function EventWhen({ ev }) {
  if (!ev.at && !ev.place) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, margin: "0 0 10px", fontSize: 14, color: C.text, fontFamily: FONT }}>
      {ev.at && <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><CalendarDays size={15} color={C.primary} /> {fmtDay(ev.at)}, {fmtTime(ev.at)}</span>}
      {ev.place && <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><MapPin size={15} color={C.primary} /> {ev.place}</span>}
    </div>
  );
}

function timeAgo(ts) {
  const diff = Date.now() - ts;
  if (diff < 60000) return "just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
  if (diff < 7 * 86400000) return `${Math.floor(diff / 86400000)}d`;
  return new Date(ts).toLocaleDateString("en", { day: "numeric", month: "short" });
}

function Avatar({ profile, size = 36, onClick }) {
  const name = profile?.name || "?";
  const src = profile?.photos?.[0] || initialsAvatar(name);
  return (
    <img src={src} alt={name} onClick={onClick} style={{ width: size, height: size, borderRadius: "50%", objectFit: "cover", objectPosition: "50% 20%", flexShrink: 0, cursor: onClick ? "pointer" : "default", background: C.surface }}
      onError={(e) => { e.currentTarget.src = initialsAvatar(name); }} />
  );
}

function Byline({ profile, when, mine }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 12.5, color: C.sub, fontFamily: FONT }}>
      <span style={{ fontWeight: 600, color: C.text, fontFamily: FONT, fontSize: 14, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flexShrink: 0, maxWidth: 120 }}>{mine ? "You" : profile?.name || "Member"}</span>
      {profile?.isVerified && <VerifiedBadge size={13} />}
      {profile?.points > 0 && <span title="Community points" style={{ color: C.primary, fontWeight: 700, whiteSpace: "nowrap" }}>✦ {profile.points}</span>}
      {profile?.denomination && <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>· <DenominationIcon denomination={profile.denomination} size={12} /> {profile.denomination}</span>}
      {profile?.location && <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>· {profile.location}</span>}
      <span style={{ whiteSpace: "nowrap" }}>· {timeAgo(when)}</span>
    </div>
  );
}

const pill = (on) => ({ padding: "7px 13px", borderRadius: 9999, fontSize: 12.5, fontWeight: 700, fontFamily: FONT, whiteSpace: "nowrap", cursor: "pointer", border: `1px solid ${on ? C.primary : C.border}`, background: on ? C.primary : C.bg, color: on ? "#fff" : C.text, flexShrink: 0 });
const primaryBtn = { padding: "12px 18px", borderRadius: 12, fontSize: 14, fontWeight: 700, fontFamily: FONT, background: C.primary, color: "#fff", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 8 };

// ── One post with its replies ──
export function PostView({ postId, initial, onBack, onChanged }) {
  const { state, actions } = useApp();
  const myId = state.currentUser?.id;
  const [post, setPost] = useState(initial || null);
  const [replies, setReplies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, setReported] = useState(false);
  const [viewProfile, setViewProfile] = useState(null);
  const [error, setError] = useState("");
  const [recording, setRecording] = useState(false);
  const [voiceBusy, setVoiceBusy] = useState(false);
  const listRef = useRef(null);
  const canPray = post?.category === "prayer" && isRecordingSupported();
  const sendVoice = async ({ blob, mime, duration }) => {
    if (voiceBusy) return;
    setVoiceBusy(true);
    setError("");
    try {
      const url = await api.uploadMedia(blob, "prayer", extForMime(mime), mime.split(";")[0]);
      await api.replyToCommunityPost(postId, `🎙 Voice prayer (${formatDuration(duration)})\n${url}`);
      track("community_voice_prayer_sent", { duration });
      setRecording(false);
      await load();
      onChanged?.();
      setTimeout(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, 50);
    } catch (e) { setError(/bucket|storage/i.test(e.message || "") ? "Voice prayers aren't available right now. Please try again later." : e.message); }
    setVoiceBusy(false);
  };

  const load = useCallback(async () => {
    try {
      const data = await api.getCommunityPost(postId);
      if (data) { setPost(data.post); setReplies(data.replies); }
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, [postId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => api.subscribeLive(`post-${postId}`, [{ table: "community_replies", filter: `post_id=eq.${postId}` }], () => load()), [postId, load]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    try {
      await api.replyToCommunityPost(postId, body);
      track("community_reply_sent");
      setText("");
      await load();
      onChanged?.();
      setTimeout(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" }); }, 50);
    } catch (e) { setError(e.message); }
    setSending(false);
  };

  const toggleAmen = async () => {
    if (!post) return;
    const was = post.amened;
    setPost({ ...post, amened: !was, amenCount: post.amenCount + (was ? -1 : 1) });
    try { await api.amenCommunityPost(post.id, !was); onChanged?.(); } catch (_) { load(); }
  };

  const removePost = async () => {
    try { await api.deleteCommunityPost(postId); track("community_post_deleted"); onChanged?.(); onBack(); } catch (e) { setError(e.message); }
  };
  const removeReply = async (id) => {
    try { await api.deleteCommunityReply(id); await load(); onChanged?.(); } catch (e) { setError(e.message); }
  };
  const report = async (reason) => {
    if (!post) return;
    try { await actions.reportProfile(post.author, reason || "Inappropriate community post", "community", `post:${post.id} · ${post.title}`); setReported(true); } catch (e) { setError(e.message); }
  };
  const blockAuthor = async () => {
    if (!post) return;
    try { await actions.blockProfile(post.author); onChanged?.(); onBack(); } catch (e) { setError(e.message); }
  };
  const isEvent = post?.category === EVENT;
  const ev = isEvent ? parseEvent(post.body) : null;
  const openProfile = (p) => { if (p && p.id !== myId) { track("community_profile_opened"); setViewProfile(p); } };

  return (
    <div className="thread-panel" style={{ background: C.bg }}>
      <div style={{ flexShrink: 0, padding: "max(44px, env(safe-area-inset-top, 44px)) 12px 10px", borderBottom: `1px solid ${C.border}`, display: "flex", alignItems: "center", gap: 8 }}>
        <button onClick={onBack} aria-label="Back" style={{ width: 36, height: 36, borderRadius: 18, background: "none", border: "none", cursor: "pointer", color: C.text, display: "flex", alignItems: "center", justifyContent: "center" }}><ChevronLeft size={22} strokeWidth={1.8} /></button>
        <p style={{ flex: 1, margin: 0, fontSize: 15, fontWeight: 700, color: C.text, fontFamily: FONT, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{post ? catLabel(post.category) : "Post"}</p>
        {post && post.author?.id !== myId && (
          <button onClick={() => (reported ? null : setReportOpen(true))} aria-label={reported ? "Reported" : "Report post"} style={{ height: 36, padding: "0 10px", borderRadius: 18, background: reported ? C.primarySoft : "none", border: "none", cursor: reported ? "default" : "pointer", color: reported ? C.primary : C.sub, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, fontSize: 12.5, fontWeight: 700, fontFamily: FONT }}><Flag size={18} strokeWidth={1.8} />{reported ? "Reported" : ""}</button>
        )}
        {post && post.author?.id === myId && (
          <button onClick={() => setConfirmDelete(true)} aria-label="Delete post" style={{ width: 36, height: 36, borderRadius: 18, background: "none", border: "none", cursor: "pointer", color: C.sub, display: "flex", alignItems: "center", justifyContent: "center" }}><Trash2 size={18} strokeWidth={1.8} /></button>
        )}
      </div>

      <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "16px 16px 20px" }}>
        {post && (
          <div style={{ marginBottom: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, cursor: post.author?.id !== myId ? "pointer" : "default" }} {...(post.author?.id !== myId ? pressable(() => openProfile(post.author)) : {})}>
              <Avatar profile={post.author} size={40} />
              <Byline profile={post.author} when={post.createdAt} mine={post.author?.id === myId} />
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: C.text, fontFamily: FONT, margin: "0 0 8px", lineHeight: 1.3, letterSpacing: "-0.2px" }}>{post.title}</h2>
            {isEvent && <EventWhen ev={ev} />}
            <p style={{ fontSize: 15, color: C.text, fontFamily: FONT, lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{isEvent ? ev.details : post.body}</p>
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button onClick={toggleAmen} aria-pressed={post.amened} style={{ ...pill(post.amened), display: "inline-flex", alignItems: "center", gap: 6 }}>{isEvent ? <><Check size={13} /> {post.amened ? "Going" : "I'm going"}</> : "🙏 Amen"}{post.amenCount > 0 ? ` · ${post.amenCount}` : ""}</button>
              <span style={{ ...pill(false), cursor: "default", display: "inline-flex", alignItems: "center", gap: 6 }}><MessageCircle size={13} /> {post.replyCount} {post.replyCount === 1 ? "reply" : "replies"}</span>
            </div>
          </div>
        )}
        {loading && !post && <p style={{ color: C.sub, fontFamily: FONT, textAlign: "center" }}>Loading…</p>}
        {replies.map((r) => (
          <div key={r.id} style={{ display: "flex", gap: 10, padding: "12px 0", borderTop: `1px solid ${C.border}` }}>
            <Avatar profile={r.author} size={32} onClick={r.author?.id !== myId ? () => openProfile(r.author) : undefined} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div {...(r.author?.id !== myId ? pressable(() => openProfile(r.author)) : {})} style={{ cursor: r.author?.id !== myId ? "pointer" : "default" }}><Byline profile={r.author} when={r.createdAt} mine={r.author?.id === myId} /></div>
              {(() => {
                const v = parseVoice(r.body);
                if (!v) return <p style={{ fontSize: 14.5, color: C.text, fontFamily: FONT, lineHeight: 1.55, margin: "4px 0 0", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{r.body}</p>;
                return (
                  <div style={{ marginTop: 6 }}>
                    <p style={{ fontSize: 12.5, color: C.primary, fontWeight: 700, fontFamily: FONT, margin: "0 0 6px" }}>🙏 Prayed for you</p>
                    <AudioPlayer src={v.url} duration={v.duration} compact />
                  </div>
                );
              })()}
            </div>
            {r.author?.id === myId && (
              <button onClick={() => removeReply(r.id)} aria-label="Delete reply" style={{ alignSelf: "flex-start", background: "none", border: "none", cursor: "pointer", color: C.sub, padding: 4 }}><Trash2 size={15} strokeWidth={1.8} /></button>
            )}
          </div>
        ))}
        {!loading && post && replies.length === 0 && <p style={{ color: C.sub, fontFamily: FONT, fontSize: 13.5, textAlign: "center", padding: "18px 0 0" }}>No replies yet. Be the first to answer.</p>}
        {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, textAlign: "center", marginTop: 10 }}>{error}</p>}
      </div>

      {recording && (
        <div style={{ flexShrink: 0, padding: "12px 12px 4px", borderTop: `1px solid ${C.border}`, background: C.bg }}>
          <p style={{ fontSize: 13, color: C.sub, fontFamily: FONT, margin: "0 0 8px" }}>Pray for {post?.author?.name || "them"} out loud, up to a minute.</p>
          <VoiceRecorder autoStart maxSeconds={60} confirmLabel="Send prayer" busy={voiceBusy} onDone={sendVoice} onCancel={() => setRecording(false)} />
        </div>
      )}
      <div style={{ flexShrink: 0, display: recording ? "none" : "flex", gap: 8, alignItems: "flex-end", padding: "10px 12px max(12px, env(safe-area-inset-bottom, 12px))", borderTop: `1px solid ${C.border}`, background: C.bg }}>
        {canPray && (
          <button onClick={() => { track("community_voice_prayer_opened"); setRecording(true); }} aria-label="Record a voice prayer" style={{ width: 42, height: 42, borderRadius: 21, border: `1px solid ${C.border}`, background: C.bg, color: C.primary, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Mic size={18} strokeWidth={2} /></button>
        )}
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={canPray ? "Write a prayer or a reply…" : "Write a reply…"} rows={1} maxLength={2000}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          style={{ flex: 1, resize: "none", minHeight: 42, maxHeight: 120, padding: "11px 14px", borderRadius: 14, border: `1px solid ${C.border}`, background: C.surface, fontSize: 15, fontFamily: FONT, color: C.text, outline: "none", lineHeight: 1.35 }} />
        <button onClick={send} disabled={!text.trim() || sending} aria-label="Send reply" style={{ width: 42, height: 42, borderRadius: 21, border: "none", background: text.trim() ? C.primary : C.border, color: "#fff", cursor: text.trim() ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Send size={18} strokeWidth={2} /></button>
      </div>

      {viewProfile && <MemberProfile profile={viewProfile} onClose={() => setViewProfile(null)} />}
      {reportOpen && post && (
        <ReportSheet
          profileName={post.author?.name || "this member"}
          onReport={(reason) => report(reason)}
          onBlock={blockAuthor}
          onClose={() => setReportOpen(false)}
        />
      )}
      {confirmDelete && (
        <div data-dismiss onClick={() => setConfirmDelete(false)} style={{ position: "fixed", inset: 0, zIndex: 700, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 20, padding: 22, width: "100%", maxWidth: 340 }}>
            <p style={{ fontSize: 17, fontWeight: 700, color: C.text, fontFamily: FONT, margin: "0 0 6px" }}>Delete this post?</p>
            <p style={{ fontSize: 13.5, color: C.sub, fontFamily: FONT, margin: "0 0 16px" }}>The replies go with it. This cannot be undone.</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setConfirmDelete(false)} style={{ flex: 1, padding: "12px 0", borderRadius: 12, border: "none", background: C.bg, color: C.text, fontWeight: 600, fontFamily: FONT, cursor: "pointer", boxShadow: SHADOW }}>Keep</button>
              <button onClick={removePost} style={{ flex: 1, padding: "12px 0", borderRadius: 12, border: "none", background: "#B91C1C", color: "#fff", fontWeight: 700, fontFamily: FONT, cursor: "pointer" }}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── New event sheet ──
export function NewEventSheet({ onClose, onCreated, groupId = null }) {
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("19:00");
  const [place, setPlace] = useState("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const today = new Date().toISOString().slice(0, 10);
  const ok = title.trim().length >= 3 && !!date && date >= today && !!time && place.trim().length >= 2 && details.trim().length >= 1;
  const field = { width: "100%", boxSizing: "border-box", padding: "13px 14px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface, fontSize: 15, fontFamily: FONT, color: C.text, outline: "none", marginBottom: 8 };

  const submit = async () => {
    if (!ok || sending) return;
    setSending(true);
    setError("");
    try {
      const post = await api.createCommunityPost({ category: EVENT, title: title.trim(), body: eventBody(date, time, place, details), groupId });
      track("community_event_created");
      onCreated(post);
    } catch (e) { setError(e.message); setSending(false); }
  };

  return (
    <div data-dismiss onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 650, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 430, background: C.bg, borderRadius: "24px 24px 0 0", padding: "14px 16px max(20px, env(safe-area-inset-bottom, 20px))", maxHeight: "92dvh", overflowY: "auto" }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: C.border, margin: "0 auto 12px" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <p style={{ fontSize: 18, fontWeight: 700, color: C.text, fontFamily: FONT, margin: 0 }}>New event</p>
          <button onClick={onClose} aria-label="Close" style={{ width: 32, height: 32, borderRadius: 16, border: "none", background: C.surface, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><X size={16} /></button>
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What is it? e.g. Bible study in the park" maxLength={120} style={{ ...field, fontWeight: 600, fontSize: 16 }} />
        <div style={{ display: "flex", gap: 8 }}>
          <input type="date" aria-label="Date" value={date} min={today} onChange={(e) => setDate(e.target.value)} style={{ ...field, flex: 1.4 }} />
          <input type="time" aria-label="Time" value={time} onChange={(e) => setTime(e.target.value)} style={{ ...field, flex: 1 }} />
        </div>
        <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Where? e.g. St Paul's Church, London" maxLength={140} style={field} />
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} placeholder="Tell people what to expect and what to bring" rows={5} maxLength={3600}
          style={{ ...field, resize: "none", lineHeight: 1.5, minHeight: 110 }} />
        {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, margin: "0 0 8px" }}>{error}</p>}
        <p style={{ fontSize: 12, color: C.sub, fontFamily: FONT, margin: "0 0 10px", lineHeight: 1.45 }}>Your name, denomination and city show with the event, and it is shown to members near your city. Meet in public places. Events that break the community guidelines are removed.</p>
        <button onClick={submit} disabled={!ok || sending} style={{ ...primaryBtn, width: "100%", justifyContent: "center", background: ok ? C.primary : C.border, cursor: ok ? "pointer" : "default" }}>{sending ? "Posting…" : "Post event"}</button>
      </div>
    </div>
  );
}

// ── New post sheet ──
export function NewPostSheet({ onClose, onCreated, initialCategory, initialTitle = "", groupId = null }) {
  const [category, setCategory] = useState(initialCategory && initialCategory !== "all" ? initialCategory : "general");
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const ok = title.trim().length >= 3 && body.trim().length >= 1;

  const submit = async () => {
    if (!ok || sending) return;
    setSending(true);
    setError("");
    try {
      const post = await api.createCommunityPost({ category, title: title.trim(), body: body.trim(), groupId });
      track("community_post_created", { category });
      onCreated(post);
    } catch (e) { setError(e.message); setSending(false); }
  };

  return (
    <div data-dismiss onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 650, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 430, background: C.bg, borderRadius: "24px 24px 0 0", padding: "14px 16px max(20px, env(safe-area-inset-bottom, 20px))", maxHeight: "92dvh", display: "flex", flexDirection: "column" }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: C.border, margin: "0 auto 12px" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
          <p style={{ fontSize: 18, fontWeight: 700, color: C.text, fontFamily: FONT, margin: 0 }}>New post</p>
          <button onClick={onClose} aria-label="Close" style={{ width: 32, height: 32, borderRadius: 16, border: "none", background: C.surface, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><X size={16} /></button>
        </div>
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", paddingBottom: 10, flexShrink: 0 }}>
          {CATEGORIES.filter((c) => c.id !== "all").map((c) => <button key={c.id} onClick={() => setCategory(c.id)} style={pill(category === c.id)}>{c.label}</button>)}
        </div>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" maxLength={120}
          style={{ width: "100%", boxSizing: "border-box", padding: "13px 14px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface, fontSize: 16, fontWeight: 600, fontFamily: FONT, color: C.text, outline: "none", marginBottom: 8 }} />
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={category === "prayer" ? "What can we pray for?" : "Share your thoughts…"} rows={6} maxLength={4000}
          style={{ width: "100%", boxSizing: "border-box", resize: "none", padding: "12px 14px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface, fontSize: 15, fontFamily: FONT, color: C.text, outline: "none", lineHeight: 1.5, flex: 1, minHeight: 120 }} />
        {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, margin: "8px 0 0" }}>{error}</p>}
        <p style={{ fontSize: 12, color: C.sub, fontFamily: FONT, margin: "8px 0 10px", lineHeight: 1.45 }}>Your name, denomination and city show with the post. Keep it kind — posts that break the community guidelines are removed.</p>
        <button onClick={submit} disabled={!ok || sending} style={{ ...primaryBtn, justifyContent: "center", background: ok ? C.primary : C.border, cursor: ok ? "pointer" : "default" }}>{sending ? "Posting…" : "Post"}</button>
      </div>
    </div>
  );
}

// One post in a list. Events show their date and place instead of the raw text.
export function PostCard({ p, myId, onOpen, onAuthor }) {
  const ev = p.category === EVENT ? parseEvent(p.body) : null;
  const preview = ev ? [ev.at && `${fmtDay(ev.at)}, ${fmtTime(ev.at)}`, ev.place].filter(Boolean).join(" · ") + (ev.details ? `\n${ev.details}` : "") : p.body;
  return (
    <button onClick={onOpen} style={{ display: "block", width: "100%", textAlign: "left", background: C.card, border: "none", borderRadius: 18, padding: "14px 14px 12px", marginBottom: 10, cursor: "pointer", boxShadow: SHADOW }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <span onClick={(e) => { if (p.author?.id !== myId) { e.stopPropagation(); onAuthor?.(); } }} style={{ display: "contents" }}>
          <Avatar profile={p.author} size={32} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}><Byline profile={p.author} when={p.lastActivity} mine={p.author?.id === myId} /></div>
        <span style={{ fontSize: 11, fontWeight: 700, color: C.primary, background: C.primarySoft, padding: "4px 9px", borderRadius: 9999, fontFamily: FONT, whiteSpace: "nowrap" }}>{catLabel(p.category)}</span>
      </div>
      <p style={{ fontSize: 16, fontWeight: 600, color: C.text, fontFamily: FONT, margin: "0 0 4px", lineHeight: 1.35 }}>{p.title}</p>
      <p style={{ fontSize: 14, color: C.sub, fontFamily: FONT, margin: 0, lineHeight: 1.5, display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden", wordBreak: "break-word", whiteSpace: "pre-line" }}>{preview}</p>
      <div style={{ display: "flex", gap: 14, marginTop: 10, fontSize: 12.5, color: p.amened ? C.primary : C.sub, fontFamily: FONT, fontWeight: 600 }}>
        <span>{ev ? `${p.amenCount} going` : `🙏 ${p.amenCount}`}</span>
        <span style={{ color: C.sub, display: "inline-flex", alignItems: "center", gap: 4 }}><MessageCircle size={13} /> {p.replyCount}</span>
      </div>
    </button>
  );
}

// Daily Bread: the same verse for everyone today, at the top of the Forum
function DailyBread({ onTalk }) {
  const v = verseOfTheDay();
  return (
    <div style={{ margin: "4px 0 18px", padding: "18px 18px 16px", borderRadius: 18, background: C.primarySoft, fontFamily: FONT }}>
      <p style={{ fontSize: 14, fontWeight: 600, color: C.text, margin: "0 0 10px" }}>Daily Bread <span style={{ fontWeight: 400, color: C.sub }}>· {new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span></p>
      <p style={{ fontFamily: FONT, fontSize: 17, lineHeight: 1.55, color: C.text, margin: "0 0 8px" }}>{v.text}</p>
      <p style={{ fontSize: 13.5, fontWeight: 600, color: C.sub, margin: "0 0 14px" }}>{v.ref}</p>
      <button onClick={() => onTalk(v)} style={{ padding: "9px 14px", borderRadius: 10, border: `1px solid #EFE3C4`, background: C.bg, color: C.text, fontSize: 13.5, fontWeight: 600, fontFamily: FONT, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}>
        <MessageCircle size={15} /> Talk about it
      </button>
    </div>
  );
}

// ── The Community tab ──
export default function Community({ events = false }) {
  const { state } = useApp();
  const myId = state.currentUser?.id;
  const [category, setCategory] = useState("all");
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notReady, setNotReady] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null); // post id
  const [compose, setCompose] = useState(false);
  const [composeTitle, setComposeTitle] = useState("");
  const [listProfile, setListProfile] = useState(null);
  const [pointsInfo, setPointsInfo] = useState(false);
  // Events near me: an event is placed at the city of the member who posted it
  const [everywhere, setEverywhere] = useState(false);
  const meLoc = state.currentUser?.location;
  const hasLoc = !!(meLoc?.lat && meLoc?.lng);
  const radius = state.filters?.maxDistance || 80;
  const kmTo = (p) => (hasLoc && p.author?.lat && p.author?.lng ? haversineKm(meLoc.lat, meLoc.lng, p.author.lat, p.author.lng) : null);

  const { dispatch } = useApp();
  const refreshMe = useCallback(async () => {
    try { const me = await api.getMe(); dispatch({ type: "SET_USER", payload: me }); } catch (_) {}
  }, [dispatch]);
  const load = useCallback(async (cat = category) => {
    refreshMe();
    try {
      const list = await api.getCommunityPosts(events ? EVENT : cat, 80, events ? {} : { noGroups: true });
      if (list === null) { setNotReady(true); setPosts([]); }
      else if (events) {
        // Upcoming first, soonest at the top; events from before today drop off
        const start = new Date(); start.setHours(0, 0, 0, 0);
        const withWhen = list.map((p) => ({ ...p, ev: parseEvent(p.body), km: kmTo(p) }));
        const dated = withWhen.filter((p) => p.ev.at && p.ev.at >= start.getTime()).sort((a, b) => a.ev.at - b.ev.at);
        const undated = withWhen.filter((p) => !p.ev.at);
        setNotReady(false); setPosts([...dated, ...undated]);
      } else { setNotReady(false); setPosts(list.filter((p) => p.category !== EVENT)); }
      setError("");
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, [category, refreshMe, events, hasLoc, meLoc?.lat, meLoc?.lng]);

  useEffect(() => { setLoading(true); load(category); }, [category, load]);
  useEffect(() => api.subscribeLive("community", [{ table: "community_posts" }], () => load()), [load]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const openPost = posts.find((p) => p.id === open);
  const nearOnly = events && hasLoc && !everywhere;
  const shown = nearOnly ? posts.filter((p) => p.km !== null && p.km <= radius) : posts;
  const elsewhere = nearOnly ? posts.length - shown.length : 0;

  if (open) return <PostView postId={open} initial={openPost} onBack={() => setOpen(null)} onChanged={() => load()} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.bg }}>
      <div style={{ padding: "max(64px, calc(env(safe-area-inset-top, 0px) + 60px)) 20px 8px", display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
        <div>
          <h1 style={{ color: C.text, fontFamily: FONT, fontSize: 24, fontWeight: 700, letterSpacing: "-0.4px", margin: 0 }}>{events ? "Events near me" : "Forum"}</h1>
          <p style={{ color: C.sub, fontSize: 13, marginTop: 4, fontFamily: FONT }}>{events ? (hasLoc ? `Bible studies, worship nights and get-togethers within ${radius} km of ${meLoc.city || "you"}` : "Add your city under Me to see the events near you") : "Prayer, Bible questions, church and life, for everyone on Agape"}</p>
          {!events && <button onClick={() => setPointsInfo(true)} style={{ marginTop: 6, display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 10px", borderRadius: 9999, border: `1px solid ${C.border}`, background: C.primarySoft, color: C.primary, fontSize: 12, fontWeight: 700, fontFamily: FONT, cursor: "pointer" }}>✦ {state.currentUser?.points || 0} points · how?</button>}
        </div>
        <button onClick={() => load()} aria-label="Refresh" style={{ width: 36, height: 36, borderRadius: 18, border: "none", background: C.bg, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: C.sub, flexShrink: 0, boxShadow: SHADOW }}><RefreshCw size={16} /></button>
      </div>
      {events && hasLoc && (
        <div style={{ display: "flex", gap: 6, padding: "6px 20px 10px", flexShrink: 0 }}>
          <button onClick={() => setEverywhere(false)} style={pill(!everywhere)}>Near me</button>
          <button onClick={() => setEverywhere(true)} style={pill(everywhere)}>Everywhere</button>
        </div>
      )}
      {!events && (
        <div style={{ display: "flex", gap: 6, overflowX: "auto", scrollbarWidth: "none", padding: "6px 20px 10px", flexShrink: 0 }}>
          {CATEGORIES.map((c) => <button key={c.id} onClick={() => setCategory(c.id)} style={pill(category === c.id)}>{c.label}</button>)}
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto", padding: "0 16px 120px" }}>
        {!events && category === "all" && !notReady && <DailyBread onTalk={(v) => { track("daily_bread_talk"); setComposeTitle(`Daily Bread: ${v.ref}`); setCompose(true); }} />}
        {notReady ? (
          <div style={{ textAlign: "center", padding: "60px 20px", color: C.sub, fontFamily: FONT }}>
            <MessageCircle size={44} strokeWidth={1.4} color={C.primary} style={{ marginBottom: 12 }} />
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>The community opens soon</p>
            <p style={{ fontSize: 13.5, margin: 0 }}>It is being set up on our side. Check back in a little while.</p>
          </div>
        ) : loading && posts.length === 0 ? (
          <p style={{ color: C.sub, fontFamily: FONT, textAlign: "center", padding: 40 }}>Loading…</p>
        ) : shown.length === 0 ? (
          <div style={{ textAlign: "center", padding: "60px 20px", color: C.sub, fontFamily: FONT }}>
            <Pip pose="sprig" size={150} float style={{ marginBottom: 10, marginLeft: "auto", marginRight: "auto" }} />
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>{events ? (nearOnly ? "No events near you yet" : "No events coming up") : "Nothing here yet"}</p>
            <p style={{ fontSize: 13.5, margin: 0 }}>{events ? `Planning a Bible study, a worship night or a walk? Post it so others nearby can join.${elsewhere ? ` There ${elsewhere === 1 ? "is 1 event" : `are ${elsewhere} events`} further away under Everywhere.` : ""}` : "Start the first conversation: a prayer request, a question or something from your week."}</p>
          </div>
        ) : (
          events ? shown.map((p) => (
            <button key={p.id} onClick={() => { track("community_event_opened"); setOpen(p.id); }} style={{ display: "flex", gap: 14, width: "100%", textAlign: "left", background: C.bg, border: `1px solid ${C.border}`, borderRadius: 16, padding: 14, marginBottom: 10, cursor: "pointer" }}>
              <div style={{ width: 54, flexShrink: 0, textAlign: "center", borderRadius: 12, background: C.primarySoft, padding: "8px 0", fontFamily: FONT, alignSelf: "flex-start" }}>
                {p.ev.at ? (
                  <>
                    <div style={{ fontSize: 12, fontWeight: 600, color: C.primary }}>{new Date(p.ev.at).toLocaleDateString("en-GB", { month: "short" })}</div>
                    <div style={{ fontSize: 21, fontWeight: 600, color: C.text, fontFamily: FONT, lineHeight: 1.15 }}>{new Date(p.ev.at).getDate()}</div>
                  </>
                ) : <CalendarDays size={22} color={C.primary} style={{ margin: "6px 0" }} />}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 16, fontWeight: 600, color: C.text, fontFamily: FONT, margin: "0 0 4px", lineHeight: 1.35 }}>{p.title}</p>
                <p style={{ fontSize: 13.5, color: C.sub, fontFamily: FONT, margin: 0, lineHeight: 1.5 }}>
                  {[
                    p.ev.at && `${new Date(p.ev.at).toLocaleDateString("en-GB", { weekday: "long" })}, ${fmtTime(p.ev.at)}`,
                    p.ev.place,
                    p.km !== null && `${p.km < 1 ? "under 1" : Math.round(p.km)} km away`,
                  ].filter(Boolean).join(" · ")}
                </p>
                <p style={{ fontSize: 12.5, color: p.amened ? C.primary : C.sub, fontFamily: FONT, fontWeight: 600, margin: "8px 0 0" }}>
                  {p.amened ? "You're going" : `${p.amenCount} going`}{p.amened && p.amenCount > 1 ? ` · ${p.amenCount} going` : ""} · {p.author?.id === myId ? "by you" : `by ${p.author?.name || "a member"}`}
                </p>
              </div>
            </button>
          )) : shown.map((p) => (
            <PostCard key={p.id} p={p} myId={myId} onOpen={() => { track("community_post_opened"); setOpen(p.id); }} onAuthor={() => { track("community_profile_opened"); setListProfile(p.author); }} />
          ))
        )}
        {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, textAlign: "center" }}>{error}</p>}
      </div>

      {!notReady && (
        <button onClick={() => { track("community_compose_opened"); setCompose(true); }} aria-label={events ? "New event" : "New post"} style={{ ...primaryBtn, position: "fixed", right: "max(16px, calc(50% - 215px + 16px))", bottom: "calc(max(18px, env(safe-area-inset-bottom, 18px)) + 84px)", zIndex: 120, borderRadius: 9999, padding: "13px 18px", boxShadow: "0 8px 24px rgba(184,145,42,0.4)" }}>
          <Plus size={18} strokeWidth={2.4} /> {events ? "New event" : "New post"}
        </button>
      )}

      {listProfile && <MemberProfile profile={listProfile} onClose={() => setListProfile(null)} />}
      {pointsInfo && (
        <div data-dismiss onClick={() => setPointsInfo(false)} style={{ position: "fixed", inset: 0, zIndex: 650, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 20, padding: 22, width: "100%", maxWidth: 340, fontFamily: FONT }}>
            <p style={{ fontSize: 18, fontWeight: 800, color: C.text, margin: "0 0 6px" }}>Community points</p>
            <p style={{ fontSize: 13.5, color: C.sub, margin: "0 0 12px", lineHeight: 1.5 }}>They show next to your name and lift the posts people care about. You earn them by taking part:</p>
            <ul style={{ margin: "0 0 14px", paddingLeft: 18, fontSize: 14, color: C.text, lineHeight: 1.7 }}>
              <li>Someone says Amen to your post: <b>+2</b></li>
              <li>Someone replies to your post: <b>+3</b></li>
              <li>You write a reply: <b>+1</b></li>
              <li>You write a post: <b>+1</b></li>
            </ul>
            <p style={{ fontSize: 12.5, color: C.sub, margin: "0 0 14px" }}>Posts with more Amens and replies rank higher, and recent activity counts for more.</p>
            <button onClick={() => setPointsInfo(false)} style={{ width: "100%", padding: "12px 0", borderRadius: 12, border: "none", background: C.primary, color: "#fff", fontWeight: 700, fontFamily: FONT, cursor: "pointer" }}>Got it</button>
          </div>
        </div>
      )}
      {compose && events && <NewEventSheet onClose={() => setCompose(false)} onCreated={(post) => { setCompose(false); load(); setOpen(post.id); }} />}
      {compose && !events && <NewPostSheet initialCategory={composeTitle ? "faith" : category} initialTitle={composeTitle} onClose={() => { setCompose(false); setComposeTitle(""); }} onCreated={(post) => { setCompose(false); setComposeTitle(""); load(); setOpen(post.id); }} />}
    </div>
  );
}
