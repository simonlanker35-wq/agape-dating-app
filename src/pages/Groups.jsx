import { useState, useEffect, useCallback } from "react";
import { ChevronLeft, Plus, X, Check, Users, CalendarDays } from "lucide-react";
import { useApp } from "../context/AppContext";
import * as api from "../services/api";
import { track } from "../services/posthog";
import { haversineKm } from "../utils/algorithm";
import LocationPicker from "../components/LocationPicker";
import Pip from "../components/Pip";
import { PostCard, PostView, NewPostSheet, NewEventSheet, MemberProfile } from "./Community";

// Groups: Christian Unions and churches. Only approved hosts open one; anyone can see and join.

const C = { bg: "#FFFFFF", card: "#FAFAF8", surface: "#F4F2EE", primary: "#B8912A", primarySoft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };
const FONT = "'Outfit', system-ui, sans-serif";
const SERIF = "'Lora', Georgia, serif";
const field = { width: "100%", boxSizing: "border-box", padding: "13px 14px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.surface, fontSize: 15, fontFamily: FONT, color: C.text, outline: "none", marginBottom: 8 };
const primaryBtn = { padding: "12px 18px", borderRadius: 12, fontSize: 14, fontWeight: 700, fontFamily: FONT, background: C.primary, color: "#fff", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 };
const outlineBtn = { ...primaryBtn, background: C.bg, color: C.text, border: `1px solid ${C.border}` };

function Badge({ name, size = 48 }) {
  const letters = (name || "?").split(/\s+/).filter((w) => /^[A-Za-zÀ-ž]/.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  return (
    <div aria-hidden="true" style={{ width: size, height: size, borderRadius: size / 3.4, background: C.primarySoft, color: C.primary, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SERIF, fontWeight: 700, fontSize: size * 0.38, flexShrink: 0 }}>{letters}</div>
  );
}

function Sheet({ title, onClose, children }) {
  return (
    <div data-dismiss onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 650, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxWidth: 430, background: C.bg, borderRadius: "24px 24px 0 0", padding: "14px 16px max(20px, env(safe-area-inset-bottom, 20px))", maxHeight: "92dvh", overflowY: "auto" }}>
        <div style={{ width: 36, height: 4, borderRadius: 2, background: C.border, margin: "0 auto 12px" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
          <p style={{ fontSize: 18, fontWeight: 700, color: C.text, fontFamily: FONT, margin: 0 }}>{title}</p>
          <button onClick={onClose} aria-label="Close" style={{ width: 32, height: 32, borderRadius: 16, border: "none", background: C.surface, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

// A Christian Union leader asks to open a group; Agape approves it by hand
function RequestSheet({ onClose, onSent }) {
  const [organisation, setOrganisation] = useState("");
  const [role, setRole] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const ok = organisation.trim().length >= 2 && role.trim().length >= 2;
  const send = async () => {
    if (!ok || sending) return;
    setSending(true);
    setError("");
    try { await api.requestGroupHost({ organisation, role, note }); track("group_host_requested"); onSent(); }
    catch (e) { setError(e.message); setSending(false); }
  };
  return (
    <Sheet title="Open a group" onClose={onClose}>
      <p style={{ fontSize: 13.5, color: C.sub, fontFamily: FONT, margin: "0 0 12px", lineHeight: 1.5 }}>Groups are opened by Christian Unions, churches and ministries. Tell us who you are and we'll get back to you, usually within a few days.</p>
      <input value={organisation} onChange={(e) => setOrganisation(e.target.value)} placeholder="Your CU or church, e.g. Leeds University CU" maxLength={120} style={{ ...field, fontWeight: 600 }} />
      <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="Your role, e.g. president, youth leader" maxLength={120} style={field} />
      <textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Anything else we should know? A website or social account helps us check." rows={4} maxLength={1000} style={{ ...field, resize: "none", lineHeight: 1.5 }} />
      {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, margin: "0 0 8px" }}>{error}</p>}
      <button onClick={send} disabled={!ok || sending} style={{ ...primaryBtn, width: "100%", background: ok ? C.primary : C.border, cursor: ok ? "pointer" : "default" }}>{sending ? "Sending…" : "Send request"}</button>
    </Sheet>
  );
}

// An approved host opens a group
function OpenGroupSheet({ organisation, onClose, onCreated }) {
  const [name, setName] = useState(organisation || "");
  const [about, setAbout] = useState("");
  const [city, setCity] = useState("");
  const [loc, setLoc] = useState(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const ok = name.trim().length >= 3 && city.trim().length >= 2;
  const send = async () => {
    if (!ok || sending) return;
    setSending(true);
    setError("");
    try { const g = await api.createGroup({ name, about, city: loc?.city || city, lat: loc?.lat, lng: loc?.lng }); track("group_created"); onCreated(g); }
    catch (e) { setError(e.message); setSending(false); }
  };
  return (
    <Sheet title="Open your group" onClose={onClose}>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Group name" maxLength={80} style={{ ...field, fontWeight: 600, fontSize: 16 }} />
      <LocationPicker value={city} onChange={(t) => { setCity(t); setLoc(null); }} onSelect={(item) => { setCity(item.city); setLoc(item); }} placeholder="Town or city" inputStyle={field}
        dropdownStyle={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, marginTop: -4, marginBottom: 8, overflow: "hidden" }}
        itemStyle={{ padding: "10px 14px", fontSize: 14, fontFamily: FONT, color: C.text, cursor: "pointer" }} />
      <textarea value={about} onChange={(e) => setAbout(e.target.value)} placeholder="What is the group about? When do you meet?" rows={5} maxLength={1000} style={{ ...field, resize: "none", lineHeight: 1.5 }} />
      {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, margin: "0 0 8px" }}>{error}</p>}
      <p style={{ fontSize: 12, color: C.sub, fontFamily: FONT, margin: "0 0 10px", lineHeight: 1.45 }}>Pick the town from the list so the group shows to people near it. Anyone on Agape can find and join it; only members can post.</p>
      <button onClick={send} disabled={!ok || sending} style={{ ...primaryBtn, width: "100%", background: ok ? C.primary : C.border, cursor: ok ? "pointer" : "default" }}>{sending ? "Opening…" : "Open group"}</button>
    </Sheet>
  );
}

// One group: about, join or leave, and its posts and events
function GroupView({ group, onBack, onChanged }) {
  const { state } = useApp();
  const myId = state.currentUser?.id;
  const [role, setRole] = useState(group.role);
  const [count, setCount] = useState(group.memberCount);
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(null);
  const [compose, setCompose] = useState(null); // "post" | "event"
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setPosts((await api.getCommunityPosts("all", 80, { groupId: group.id })) || []); setError(""); } catch (e) { setError(e.message); }
    setLoading(false);
  }, [group.id]);
  useEffect(() => { load(); }, [load]);

  const join = async () => {
    if (busy) return;
    setBusy(true);
    try { await api.joinGroup(group.id); track("group_joined"); setRole("member"); setCount((n) => n + 1); onChanged(); } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const leave = async () => {
    if (busy) return;
    setBusy(true);
    try { await api.leaveGroup(group.id); track("group_left"); setRole(null); setCount((n) => Math.max(0, n - 1)); onChanged(); } catch (e) { setError(e.message); }
    setBusy(false);
  };

  if (open) return <PostView postId={open} initial={posts.find((p) => p.id === open)} onBack={() => setOpen(null)} onChanged={load} />;

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.bg }}>
      <div style={{ padding: "max(64px, calc(env(safe-area-inset-top, 0px) + 60px)) 16px 4px" }}>
        <button onClick={onBack} style={{ display: "inline-flex", alignItems: "center", gap: 2, background: "none", border: "none", padding: "4px 0", color: C.sub, fontFamily: FONT, fontSize: 14, cursor: "pointer" }}><ChevronLeft size={18} /> Groups</button>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "0 16px 140px" }}>
        <div style={{ display: "flex", gap: 14, alignItems: "center", margin: "8px 0 12px" }}>
          <Badge name={group.name} size={60} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontFamily: SERIF, fontSize: 24, fontWeight: 700, color: C.text, margin: 0, lineHeight: 1.2 }}>{group.name}</h1>
            <p style={{ fontSize: 13.5, color: C.sub, fontFamily: FONT, margin: "4px 0 0" }}>{[group.city, `${count} ${count === 1 ? "member" : "members"}`].filter(Boolean).join(" · ")}</p>
          </div>
        </div>
        {group.about && <p style={{ fontSize: 15, color: C.text, fontFamily: FONT, lineHeight: 1.6, margin: "0 0 14px", whiteSpace: "pre-wrap" }}>{group.about}</p>}
        <div style={{ display: "flex", gap: 8, marginBottom: 22 }}>
          {role === "host" ? (
            <span style={{ ...outlineBtn, cursor: "default", color: C.primary }}><Check size={16} /> You host this group</span>
          ) : role === "member" ? (
            <button onClick={leave} disabled={busy} style={outlineBtn}><Check size={16} /> Joined · Leave</button>
          ) : (
            <button onClick={join} disabled={busy} style={primaryBtn}><Users size={16} /> {busy ? "Joining…" : "Join group"}</button>
          )}
          {role && <button onClick={() => setCompose("event")} style={outlineBtn}><CalendarDays size={16} /> New event</button>}
        </div>
        {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, margin: "0 0 10px" }}>{error}</p>}
        {loading && posts.length === 0 ? (
          <p style={{ color: C.sub, fontFamily: FONT, textAlign: "center", padding: 30 }}>Loading…</p>
        ) : posts.length === 0 ? (
          <p style={{ color: C.sub, fontFamily: FONT, textAlign: "center", padding: "24px 10px", fontSize: 14, lineHeight: 1.5 }}>{role ? "Nothing posted yet. Say hello or share what's coming up." : "Nothing posted yet. Join to write the first post."}</p>
        ) : posts.map((p) => (
          <PostCard key={p.id} p={p} myId={myId} onOpen={() => { track("group_post_opened"); setOpen(p.id); }} onAuthor={() => setProfile(p.author)} />
        ))}
      </div>
      {role && (
        <button onClick={() => setCompose("post")} aria-label="New post" style={{ ...primaryBtn, position: "fixed", right: "max(16px, calc(50% - 215px + 16px))", bottom: "calc(max(18px, env(safe-area-inset-bottom, 18px)) + 84px)", zIndex: 120, borderRadius: 9999, padding: "13px 18px", boxShadow: "0 8px 24px rgba(184,145,42,0.4)" }}>
          <Plus size={18} strokeWidth={2.4} /> New post
        </button>
      )}
      {compose === "post" && <NewPostSheet groupId={group.id} onClose={() => setCompose(null)} onCreated={(post) => { setCompose(null); load(); setOpen(post.id); }} />}
      {compose === "event" && <NewEventSheet groupId={group.id} onClose={() => setCompose(null)} onCreated={(post) => { setCompose(null); load(); setOpen(post.id); }} />}
      {profile && <MemberProfile profile={profile} onClose={() => setProfile(null)} />}
    </div>
  );
}

export default function Groups() {
  const { state } = useApp();
  const [groups, setGroups] = useState([]);
  const [notReady, setNotReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState({ host: false, request: null });
  const [open, setOpen] = useState(null);
  const [sheet, setSheet] = useState(null); // "request" | "open"
  const [error, setError] = useState("");
  const me = state.currentUser?.location;
  const km = (g) => (me?.lat && me?.lng && g.lat && g.lng ? haversineKm(me.lat, me.lng, g.lat, g.lng) : null);

  const load = useCallback(async () => {
    try {
      const list = await api.getGroups();
      if (list === null) { setNotReady(true); setGroups([]); } else { setNotReady(false); setGroups(list); }
      setStatus(await api.getGroupHostStatus().catch(() => ({ host: false, request: null })));
      setError("");
    } catch (e) { setError(e.message); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const openGroup = groups.find((g) => g.id === open);
  if (openGroup) return <GroupView group={openGroup} onBack={() => { setOpen(null); load(); }} onChanged={() => {}} />;

  // Your groups first, then the nearest
  const withKm = groups.map((g) => ({ ...g, km: km(g) }));
  const mine = withKm.filter((g) => g.role);
  const others = withKm.filter((g) => !g.role).sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9) || b.memberCount - a.memberCount);

  const row = (g) => (
    <button key={g.id} onClick={() => { track("group_opened"); setOpen(g.id); }} style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", textAlign: "left", background: C.bg, border: "none", borderTop: `1px solid ${C.border}`, padding: "16px 0", cursor: "pointer" }}>
      <Badge name={g.name} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontFamily: SERIF, fontSize: 17, fontWeight: 700, color: C.text, margin: 0, lineHeight: 1.3 }}>{g.name}</p>
        <p style={{ fontSize: 13, color: C.sub, fontFamily: FONT, margin: "3px 0 0" }}>
          {[g.city, `${g.memberCount} ${g.memberCount === 1 ? "member" : "members"}`, g.km !== null && `${g.km < 1 ? "under 1" : Math.round(g.km)} km away`].filter(Boolean).join(" · ")}
        </p>
      </div>
      {g.role && <span style={{ fontSize: 12, fontWeight: 700, color: C.primary, fontFamily: FONT }}>{g.role === "host" ? "Host" : "Joined"}</span>}
    </button>
  );

  const req = status.request;
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", background: C.bg }}>
      <div style={{ padding: "max(64px, calc(env(safe-area-inset-top, 0px) + 60px)) 20px 8px" }}>
        <h1 style={{ color: C.text, fontFamily: FONT, fontSize: 24, fontWeight: 700, letterSpacing: "-0.4px", margin: 0 }}>Groups</h1>
        <p style={{ color: C.sub, fontSize: 13, marginTop: 4, fontFamily: FONT }}>Christian Unions, churches and ministries on Agape</p>
      </div>
      <div style={{ flex: 1, overflowY: "auto", padding: "8px 20px 120px" }}>
        {notReady ? (
          <div style={{ textAlign: "center", padding: "50px 10px", color: C.sub, fontFamily: FONT }}>
            <Pip pose="sprig" size={140} float style={{ marginBottom: 10, marginLeft: "auto", marginRight: "auto" }} />
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>Groups open soon</p>
            <p style={{ fontSize: 13.5, margin: 0 }}>Christian Unions and churches are being set up. Check back in a little while.</p>
          </div>
        ) : loading && groups.length === 0 ? (
          <p style={{ color: C.sub, fontFamily: FONT, textAlign: "center", padding: 40 }}>Loading…</p>
        ) : (
          <>
            {mine.length > 0 && (
              <>
                <p style={{ fontSize: 13, fontWeight: 700, color: C.sub, fontFamily: FONT, margin: "6px 0 2px", textTransform: "uppercase", letterSpacing: "0.06em" }}>Your groups</p>
                {mine.map(row)}
              </>
            )}
            {others.length > 0 && (
              <>
                <p style={{ fontSize: 13, fontWeight: 700, color: C.sub, fontFamily: FONT, margin: `${mine.length ? 26 : 6}px 0 2px`, textTransform: "uppercase", letterSpacing: "0.06em" }}>{me?.lat ? "Near you" : "All groups"}</p>
                {others.map(row)}
              </>
            )}
            {groups.length === 0 && (
              <div style={{ textAlign: "center", padding: "40px 10px 10px", color: C.sub, fontFamily: FONT }}>
                <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>No groups yet</p>
                <p style={{ fontSize: 13.5, margin: 0 }}>The first Christian Unions and churches are joining soon.</p>
              </div>
            )}
            <div style={{ marginTop: 28, padding: 18, borderRadius: 16, border: `1px solid ${C.border}`, fontFamily: FONT }}>
              <p style={{ fontFamily: SERIF, fontSize: 17, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>Lead a Christian Union or church group?</p>
              {status.host ? (
                <>
                  <p style={{ fontSize: 13.5, color: C.sub, margin: "0 0 12px", lineHeight: 1.5 }}>You can open a group for {status.organisation || "your community"}.</p>
                  <button onClick={() => setSheet("open")} style={primaryBtn}><Plus size={16} /> Open a group</button>
                </>
              ) : req && req.status === "new" ? (
                <p style={{ fontSize: 13.5, color: C.sub, margin: 0, lineHeight: 1.5 }}>Thanks, we have your request for {req.organisation}. We'll get back to you soon.</p>
              ) : (
                <>
                  <p style={{ fontSize: 13.5, color: C.sub, margin: "0 0 12px", lineHeight: 1.5 }}>Open a group so your members can post, plan events and find each other here.</p>
                  <button onClick={() => setSheet("request")} style={outlineBtn}>Ask to open a group</button>
                </>
              )}
            </div>
          </>
        )}
        {error && <p style={{ color: "#EF4444", fontFamily: FONT, fontSize: 13, textAlign: "center", marginTop: 12 }}>{error}</p>}
      </div>
      {sheet === "request" && <RequestSheet onClose={() => setSheet(null)} onSent={() => { setSheet(null); load(); }} />}
      {sheet === "open" && <OpenGroupSheet organisation={status.organisation} onClose={() => setSheet(null)} onCreated={(g) => { setSheet(null); setGroups((l) => [g, ...l]); setOpen(g.id); }} />}
    </div>
  );
}
