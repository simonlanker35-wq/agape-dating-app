import { createContext, useContext, useReducer, useEffect, useCallback, useRef } from "react";
import * as api from "../services/api";
import { supabase } from "../services/supabase";
import { getSubscriptionStatus } from "../services/stripe";
import { syncPushSubscription } from "../services/push";
import { identify, track, reset as resetPosthog } from "../services/posthog";
import { geocodeCity, reverseCity } from "../services/geo";
import { setServerUsage } from "../services/limits";

const AppContext = createContext();

const initialState = {
  currentUser: null,
  profiles: [],
  // The last Seek list of each side, so switching between dating and friends shows people at once
  seekLists: { date: null, friends: null },
  seekStatus: "loading", // "loading" | "ready" | "error"
  skipped: [], // "date:<id>" / "friends:<id>": skipped since the app was opened, kept when changing tabs
  currentProfileIndex: 0,
  likes: [],
  likesReceived: [],
  matches: [],
  conversations: {},
  // "date" or "friends": which of the two front ends is showing (people here for both can switch)
  mode: (() => { try { return localStorage.getItem("agape_mode") === "friends" ? "friends" : "date"; } catch { return "date"; } })(),
  // "main" or "community": Community is its own space next to dating and friends, open to everyone
  space: "main",
  notice: null, // a short message shown at the top of the app, e.g. a welcome gift
  sessionChecked: false, // true once we know whether a stored login exists; the app shows a splash until then
  doves: 3,
  blocked: [],
  reports: [],
  filters: {
    minAge: 18,
    maxAge: 35,
    maxDistance: 80,
    denominations: [],
  },
  onboardingComplete: false,
  roseAlert: null,
  matchAlert: null,
  reviewAlert: null,
  openPhotoEditor: false,
  myVerifications: {},
  verificationsLoaded: false,
  usage: null,
  matchesLoaded: false,
  // People you liked back from Sparks whose photos you haven't opened yet: their photos stay blurred
  // in Messages until you open their profile in the chat (kept per account on this device)
  hiddenPhotos: [],
  openChatId: null,
  needsProfile: false,
  passwordRecovery: false,
  activeTab: "discover",
  loading: false,
  error: null,
};

function reducer(state, action) {
  switch (action.type) {
    case "SET_USER": {
      // The saved filters are the source of truth; without this they fell back to the defaults on every reload
      const f = action.payload?.filters;
      const saved = f ? {
        minAge: Number(f.minAge) || 18,
        maxAge: Number(f.maxAge) || 35,
        maxDistance: Number(f.maxDistance) || 80,
        denominations: Array.isArray(f.denominations) ? f.denominations : [],
        details: f.details && typeof f.details === "object" ? f.details : {},
      } : null;
      // Someone here only for friends (or only to date) always sees that front end
      const intent = action.payload?.intent || "date";
      const mode = intent === "friends" ? "friends" : intent === "date" ? "date" : state.mode;
      try { localStorage.setItem("agape_mode", mode); } catch {}
      return {
        ...state,
        currentUser: action.payload,
        filters: saved ? { ...state.filters, ...saved } : state.filters,
        mode,
        ...(mode !== state.mode ? { profiles: state.seekLists[mode] || [], seekStatus: "loading" } : {}),
        activeTab: mode === "friends" && state.activeTab === "standouts" ? "discover" : state.activeTab,
        sessionChecked: true, onboardingComplete: !!action.payload,
        needsProfile: false,
      };
    }

    case "SET_MODE": {
      const mode = action.payload === "friends" ? "friends" : "date";
      // Picking dating or friends always leaves Community
      const leave = state.space === "community" ? { space: "main", activeTab: ["community", "events", "groups"].includes(state.activeTab) ? "discover" : state.activeTab } : {};
      if (mode === state.mode) return { ...state, ...leave };
      try { localStorage.setItem("agape_mode", mode); } catch {}
      // Seek and the likes belong to one side and are reloaded for the other; Seek shows its last list
      // meanwhile. The chats of both sides are always in one list and stay.
      return { ...state, mode, profiles: state.seekLists[mode] || [], seekStatus: "loading", likesReceived: [], openChatId: null, activeTab: ["standouts", "community", "events", "groups"].includes(state.activeTab) ? "discover" : state.activeTab, space: "main" };
    }

    // Signed in (e.g. via Google/Apple) but the profile row was never created — resume onboarding
    case "NEEDS_PROFILE":
      return { ...state, needsProfile: true, currentUser: null, onboardingComplete: false, sessionChecked: true };

    case "SESSION_CHECKED":
      return { ...state, sessionChecked: true };

    case "SET_NOTICE":
      return { ...state, notice: action.payload || null };

    case "SET_SUBSCRIPTION_STATUS":
      return state.currentUser ? { ...state, currentUser: { ...state.currentUser, subscriptionStatus: action.payload } } : state;

    case "SET_RECOVERY":
      return { ...state, passwordRecovery: action.payload };

    case "COMPLETE_ONBOARDING":
      return {
        ...state,
        currentUser: action.payload,
        onboardingComplete: true,
      };

    // These lists carry the side they were loaded for: an answer that arrives after switching
    // between dating and friends belongs to the other side and is dropped
    case "SET_PROFILES":
      if (action.mode && action.mode !== state.mode) return state;
      return { ...state, profiles: action.payload, seekLists: { ...state.seekLists, [state.mode]: action.payload }, seekStatus: "ready", currentProfileIndex: 0 };

    case "SEEK_STATUS":
      if (action.mode && action.mode !== state.mode) return state;
      return { ...state, seekStatus: action.payload };

    case "SET_LIKES_RECEIVED":
      if (action.mode && action.mode !== state.mode) return state;
      return { ...state, likesReceived: action.payload };

    case "MARK_READ":
      return {
        ...state,
        matches: state.matches.map((m) => (m.id === action.payload && m.lastMessage ? { ...m, lastMessage: { ...m.lastMessage, read: true } } : m)),
      };

    case "SET_MATCHES": {
      // A partner's profile can be missing for one load (network hiccup, a view timing out); keep the
      // last one we had so the chat does not disappear from the list for a polling interval
      const prev = new Map((state.matches || []).map((m) => [m.id, m]));
      const merged = (action.payload || []).map((m) => (!m.profile && prev.get(m.id)?.profile ? { ...m, profile: prev.get(m.id).profile } : m));
      // Someone you're matched with no longer belongs in Seek (the loaded list is otherwise kept until the next refresh)
      const matched = new Set(merged.map((m) => m.profileId));
      const profiles = state.profiles.some((p) => matched.has(p.id)) ? state.profiles.filter((p) => !matched.has(p.id)) : state.profiles;
      const without = (list) => (list && list.some((p) => matched.has(p.id)) ? list.filter((p) => !matched.has(p.id)) : list);
      const seekLists = { date: without(state.seekLists.date), friends: without(state.seekLists.friends) };
      return { ...state, matches: merged, matchesLoaded: true, profiles, seekLists };
    }

    case "SET_HIDDEN_PHOTOS":
      return { ...state, hiddenPhotos: action.payload };

    case "SET_VERIFICATIONS":
      return { ...state, myVerifications: action.payload, verificationsLoaded: true };

    case "SET_USAGE":
      return { ...state, usage: action.payload };

    case "SHOW_REVIEW":
      return { ...state, reviewAlert: action.payload };

    case "DISMISS_REVIEW":
      return { ...state, reviewAlert: null };

    // Jump straight to the photo editor on the profile tab
    case "OPEN_PHOTO_EDITOR":
      return { ...state, activeTab: "profile", openPhotoEditor: true };

    case "CLEAR_OPEN_PHOTO_EDITOR":
      return { ...state, openPhotoEditor: false };

    case "SHOW_MATCH":
      return { ...state, matchAlert: action.payload };

    case "DISMISS_MATCH":
      return { ...state, matchAlert: null };

    case "NEXT_PROFILE":
      return { ...state, currentProfileIndex: state.currentProfileIndex + 1 };

    case "LIKE_PROFILE": {
      return {
        ...state,
        likes: [...state.likes, { profileId: action.payload.profileId, timestamp: Date.now() }],
        currentProfileIndex: state.currentProfileIndex + 1,
        doves: action.payload.isDove ? state.doves - 1 : state.doves,
      };
    }

    case "SKIP_PROFILE":
      return { ...state, skipped: [...state.skipped, `${action.mode}:${action.payload}`], currentProfileIndex: state.currentProfileIndex + 1 };

    case "MATCH_FROM_LIKES": {
      const { like } = action.payload;
      return {
        ...state,
        likesReceived: state.likesReceived.filter((l) => l.id !== like.id),
      };
    }

    case "DISMISS_LIKE":
      return {
        ...state,
        likesReceived: state.likesReceived.filter((l) => l.id !== action.payload),
      };

    case "SET_CONVERSATIONS":
      return {
        ...state,
        conversations: { ...state.conversations, ...action.payload },
      };

    case "SET_MESSAGE_REACTIONS": {
      const { matchId, messageId, reactions } = action.payload;
      const convo = state.conversations[matchId];
      if (!convo) return state;
      return {
        ...state,
        conversations: {
          ...state.conversations,
          [matchId]: { ...convo, messages: convo.messages.map((m) => (m.id === messageId ? { ...m, reactions } : m)) },
        },
      };
    }

    case "ADD_MESSAGE": {
      const { matchId, message } = action.payload;
      const convo = state.conversations[matchId] || { messages: [] };
      return {
        ...state,
        conversations: {
          ...state.conversations,
          [matchId]: {
            messages: [...convo.messages, message],
            lastActivity: Date.now(),
          },
        },
      };
    }

    case "SET_TAB": {
      // Forum, Events and Groups belong to Community; Week, Seek and Sparks/Waves to dating or friends
      const t = action.payload;
      const space = ["community", "events", "groups"].includes(t) ? "community" : ["discover", "likes", "standouts"].includes(t) ? "main" : state.space;
      return { ...state, activeTab: t, space };
    }

    case "SHOW_ROSE":
      return { ...state, roseAlert: action.payload };

    case "DISMISS_ROSE":
      return { ...state, roseAlert: null };

    case "OPEN_CHAT": {
      const p = action.payload;
      const id = typeof p === "object" && p ? p.id : p;
      return { ...state, activeTab: "matches", openChatId: id, openDateBuilder: !!(typeof p === "object" && p?.planDate) };
    }

    case "CLEAR_OPEN_DATE_BUILDER":
      return { ...state, openDateBuilder: false };

    case "CLEAR_OPEN_CHAT":
      return { ...state, openChatId: null };

    case "UPDATE_FILTERS":
      return { ...state, filters: { ...state.filters, ...action.payload } };

    case "SET_USER_LOCATION":
      return {
        ...state,
        currentUser: {
          ...state.currentUser,
          location: { ...state.currentUser?.location, ...action.payload },
        },
      };

    case "BLOCK_PROFILE": {
      const b = typeof action.payload === "string" ? { id: action.payload } : action.payload;
      if (state.blocked.some((x) => (x.id || x) === b.id)) return state;
      return { ...state, blocked: [...state.blocked, b] };
    }

    case "SET_BLOCKED":
      return { ...state, blocked: action.payload };

    case "SET_REPORTS":
      return { ...state, reports: action.payload };

    case "UNBLOCK_PROFILE":
      return { ...state, blocked: state.blocked.filter((b) => (b.id || b) !== action.payload) };

    case "ADD_REPORT":
      return { ...state, reports: [...(state.reports || []), action.payload] };

    case "SET_LOADING":
      return { ...state, loading: action.payload };

    case "SET_ERROR":
      return { ...state, error: action.payload };

    case "LOGOUT":
      return { ...initialState, sessionChecked: true };

    case "REMOVE_MATCH":
      return {
        ...state,
        matches: state.matches.filter((m) => m.id !== action.payload),
      };

    default:
      return state;
  }
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, initialState);

  // The DB is updated by the Stripe webhook, which can lag — ask Stripe directly when the DB says not active
  const withStripeFallback = async (user) => {
    if (user.subscriptionStatus !== "active") {
      const stripeStatus = await getSubscriptionStatus().catch(() => null);
      if (stripeStatus?.status === "active") {
        user.subscriptionStatus = "active";
        track("subscription_activated");
      }
    }
    return user;
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("subscription")) {
      track("subscription_checkout_returned", { result: params.get("subscription") });
    }
    if (params.get("tab")) dispatch({ type: "SET_TAB", payload: params.get("tab") });
    // An invite link: keep the code until the sign-up is complete
    if (params.get("ref")) { try { localStorage.setItem("agape_ref", params.get("ref")); } catch {} track("invite_link_opened"); }
    if (params.has("subscription") || params.has("tab") || params.has("ref")) window.history.replaceState({}, "", window.location.pathname);

    // A tapped notification hands us its target URL while the app is already open
    const onSwMessage = (e) => {
      if (e.data?.type !== "open") return;
      const tab = new URL(e.data.url, window.location.origin).searchParams.get("tab");
      if (tab) dispatch({ type: "SET_TAB", payload: tab });
    };
    navigator.serviceWorker?.addEventListener("message", onSwMessage);

    const oauthReturn = /access_token=|code=|type=recovery/.test(window.location.hash + window.location.search);

    const loadSessionUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        // Coming back from Google/Apple the session arrives a moment later; otherwise there is none
        if (!oauthReturn) dispatch({ type: "SESSION_CHECKED" });
        return;
      }
      try {
        const [exists, user] = await Promise.all([api.checkProfileExists(), api.getMe().catch(() => null)]);
        if (!exists || !user) { dispatch({ type: "NEEDS_PROFILE" }); return; }
        // Show the app right away; the Stripe check can take seconds when the server is cold
        dispatch({ type: "SET_USER", payload: user });
        identify(user.id, { gender: user.gender, subscriptionStatus: user.subscriptionStatus });
        withStripeFallback({ ...user }).then((u) => {
          if (u.subscriptionStatus !== user.subscriptionStatus) dispatch({ type: "SET_SUBSCRIPTION_STATUS", payload: u.subscriptionStatus });
        }).catch(() => {});
      } catch (_) {
        dispatch({ type: "SESSION_CHECKED" });
      }
    };
    loadSessionUser();
    // Never leave the splash up for long if something hangs
    const splashGuard = setTimeout(() => dispatch({ type: "SESSION_CHECKED" }), 10000);

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        dispatch({ type: "LOGOUT" });
        resetPosthog();
      }
      if (event === "PASSWORD_RECOVERY") dispatch({ type: "SET_RECOVERY", payload: true });
      // Returning from Google/Apple: the session arrives after the first getSession()
      if (event === "SIGNED_IN" && oauthReturn) {
        window.history.replaceState({}, "", window.location.pathname);
        setTimeout(loadSessionUser, 0);
      }
    });

    return () => {
      clearTimeout(splashGuard);
      subscription.unsubscribe();
      navigator.serviceWorker?.removeEventListener("message", onSwMessage);
    };
  }, []);

  useEffect(() => {
    if (state.onboardingComplete && state.currentUser) {
      syncPushSubscription();
      loadDiscover();
      loadLikesReceived();
      loadMatches();
      api.touchActivity();
      // Live updates refresh instantly. Polling stays as a safety net and slows down
      // once a live event has proven that realtime is switched on for this project.
      const uid = state.currentUser?.id;
      let live = false;
      let tick = 0;
      let debounce = 0;
      const refresh = () => { loadLikesReceived(); loadMatches(); };
      loadVerifications();
      loadUsage();
      api.getBlocks().then((b) => dispatch({ type: "SET_BLOCKED", payload: b })).catch(() => {});
      api.getMyReports().then((r) => dispatch({ type: "SET_REPORTS", payload: r })).catch(() => {});
      const poll = setInterval(() => {
        if (document.visibilityState !== "visible") return; // nothing to show while hidden; realtime catches up
        tick += 1;
        if (tick % 6 === 0) { loadVerifications(); loadUsage(); }
        if (live && tick % 6 !== 0) return;
        refresh();
      }, 30000);
      const stopLive = uid
        ? api.subscribeLive(`user-${uid}`, [
            { table: "likes", filter: `to_user=eq.${uid}` },
            { table: "matches", filter: `user1=eq.${uid}` },
            { table: "matches", filter: `user2=eq.${uid}` },
            { table: "messages" },
            { table: "photo_verifications", filter: `user_id=eq.${uid}` },
          ], (table) => {
            if (table === "photo_verifications") {
              loadVerifications();
              // a decision on the verification selfie can put the profile live: fetch it again
              api.getMe().then(withStripeFallback).then((me) => dispatch({ type: "SET_USER", payload: me })).catch(() => {});
              return;
            }
            live = true;
            clearTimeout(debounce);
            debounce = setTimeout(refresh, 250);
          })
        : () => {};
      const heartbeat = setInterval(() => { if (document.visibilityState === "visible") api.touchActivity(); }, 2 * 60 * 1000);
      const refreshProfile = async () => {
        if (document.visibilityState === "visible") {
          api.touchActivity();
          loadVerifications();
          try {
            const user = await withStripeFallback(await api.getMe());
            dispatch({ type: "SET_USER", payload: user });
          } catch (_) {}
        }
      };
      document.addEventListener("visibilitychange", refreshProfile);
      return () => { clearInterval(poll); clearInterval(heartbeat); clearTimeout(debounce); stopLive(); document.removeEventListener("visibilitychange", refreshProfile); };
    }
  }, [state.onboardingComplete, state.currentUser?.id]);

  // Photos still stored inside the profile row are moved to Storage once; the row then holds links only
  const migratedPhotosFor = useRef(null);
  useEffect(() => {
    const u = state.currentUser;
    if (!u?.id || migratedPhotosFor.current === u.id) return;
    if (!(u.photos || []).some(api.isInlineImage)) return;
    migratedPhotosFor.current = u.id;
    api.updateProfile({ photos: u.photos }).then((updated) => {
      dispatch({ type: "SET_USER", payload: updated });
      track("photos_moved_to_storage", { count: (u.photos || []).filter(api.isInlineImage).length });
    }).catch(() => { migratedPhotosFor.current = null; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.currentUser?.id, state.currentUser?.photos]);

  // Switching between dating and friends reloads the lists for that side
  const firstMode = useRef(true);
  useEffect(() => {
    if (firstMode.current) { firstMode.current = false; return; }
    if (!state.onboardingComplete || !state.currentUser) return;
    loadDiscover();
    loadLikesReceived();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.mode]);

  // Coordinates always belong to the city the person chose. A city without coordinates is geocoded;
  // the phone's GPS is used only when there is no location at all, so someone who picked Schwyz is
  // never shown around their actual whereabouts.
  useEffect(() => {
    const user = state.currentUser;
    if (!user) return;
    if (user.location?.lat && user.location?.lng) return;
    let cancelled = false;
    const city = (user.location?.city || "").trim();
    if (city) {
      geocodeCity(city).then((geo) => {
        if (cancelled || !geo) return;
        dispatch({ type: "SET_USER_LOCATION", payload: { lat: geo.lat, lng: geo.lng, city } });
        api.updateProfile({ location: city, locationLat: geo.lat, locationLng: geo.lng }).catch(() => {});
      });
      return () => { cancelled = true; };
    }
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        if (cancelled) return;
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const found = await reverseCity(lat, lng);
        dispatch({ type: "SET_USER_LOCATION", payload: { lat, lng, city: found || undefined } });
        api.updateProfile({ locationLat: lat, locationLng: lng, ...(found ? { location: found } : {}) }).catch(() => {});
      },
      () => {}
    );
    return () => { cancelled = true; };
  }, [state.currentUser?.id]);

  const modeRef = useRef(state.mode);
  modeRef.current = state.mode;

  // A failed or stalled load is tried once more (supabase-js also retries inside each attempt); only the newest request may fill the list
  const seekRequest = useRef(0);
  const loadDiscover = useCallback(async () => {
    const id = ++seekRequest.current;
    const mode = modeRef.current;
    dispatch({ type: "SEEK_STATUS", payload: "loading", mode });
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise((r) => setTimeout(r, 800 * attempt));
      if (id !== seekRequest.current) return;
      try {
        const profiles = await api.withTimeout(api.getDiscover(mode), 12000);
        if (id === seekRequest.current) dispatch({ type: "SET_PROFILES", payload: profiles, mode });
        return;
      } catch (err) {
        console.error("Failed to load discover:", err);
      }
    }
    if (id === seekRequest.current) dispatch({ type: "SEEK_STATUS", payload: "error", mode });
  }, []);

  const loadLikesReceived = useCallback(async () => {
    try {
      const mode = modeRef.current;
      const likes = await api.getLikesReceived(mode);
      dispatch({ type: "SET_LIKES_RECEIVED", payload: likes, mode });
    } catch (err) {
      console.error("Failed to load likes:", err);
    }
  }, []);

  // Likes, Doves and reveals used, as counted by the database
  const loadUsage = useCallback(async () => {
    try {
      const u = await api.getUsage();
      setServerUsage(u);
      dispatch({ type: "SET_USAGE", payload: u });
    } catch (_) {
      // offline: the per-device counts stay in use
    }
  }, []);

  const loadVerifications = useCallback(async () => {
    try {
      const v = await api.getMyVerifications();
      dispatch({ type: "SET_VERIFICATIONS", payload: v });
    } catch (_) {
      // table not set up yet, or offline: nothing to show
    }
  }, []);

  // Tell the user once when the team has approved or rejected a verification selfie.
  // What was already announced is remembered per device, keyed by status and photo.
  useEffect(() => {
    const uid = state.currentUser?.id;
    if (!uid || !state.verificationsLoaded || state.reviewAlert) return;
    const key = `agape_verif_seen_${uid}`;
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch (_) {}
    const v = state.myVerifications || {};
    const mark = (k) => `${v[k].status}|${String(v[k].url || "").slice(-24)}`;
    const reviewed = (k) => v[k] && (v[k].status === "approved" || v[k].status === "rejected");
    const KINDS = ["selfie", "church", "bible"];
    // A new profile that is sent back already sees the full review screen: no popup on top of it
    const quiet = (k) => k === "selfie" && v[k].status === "rejected" && (state.currentUser?.reviewStatus || "approved") !== "approved";
    const fresh = KINDS.find((k) => reviewed(k) && seen[k] !== mark(k) && !quiet(k));
    const next = { ...seen };
    KINDS.forEach((k) => {
      if (!v[k]) delete next[k];
      else if (!reviewed(k) || k === fresh) next[k] = mark(k);
    });
    try { localStorage.setItem(key, JSON.stringify(next)); } catch (_) {}
    if (fresh) dispatch({ type: "SHOW_REVIEW", payload: { kind: fresh, status: v[fresh].status, note: v[fresh].note || "", url: v[fresh].url } });
  }, [state.myVerifications, state.verificationsLoaded, state.currentUser?.id, state.currentUser?.reviewStatus, state.reviewAlert]);

  const hiddenPhotosKey = (uid) => `agape_hidden_photos_${uid}`;
  useEffect(() => {
    const uid = state.currentUser?.id;
    if (!uid) return;
    let list = [];
    try { list = JSON.parse(localStorage.getItem(hiddenPhotosKey(uid)) || "[]"); } catch (_) {}
    dispatch({ type: "SET_HIDDEN_PHOTOS", payload: Array.isArray(list) ? list : [] });
  }, [state.currentUser?.id]);
  const saveHiddenPhotos = (list) => {
    const uid = state.currentUser?.id;
    try { if (uid) localStorage.setItem(hiddenPhotosKey(uid), JSON.stringify(list.slice(-500))); } catch (_) {}
    dispatch({ type: "SET_HIDDEN_PHOTOS", payload: list });
  };
  // A match you don't need celebrating (the "It's a match" screen would show their photo)
  const markMatchSeen = (matchId) => {
    const uid = state.currentUser?.id;
    if (!uid || !matchId) return;
    const key = `agape_seen_matches_${uid}`;
    try {
      const seen = JSON.parse(localStorage.getItem(key) || "[]") || [];
      if (!seen.includes(matchId)) localStorage.setItem(key, JSON.stringify([...seen, matchId].slice(-500)));
    } catch (_) {}
  };

  // Celebrate every new match, wherever the user is. Matches already known on this device are remembered
  // in localStorage; the first time this runs, existing matches are recorded silently.
  useEffect(() => {
    const uid = state.currentUser?.id;
    if (!uid || !state.matchesLoaded || state.matchAlert) return;
    const key = `agape_seen_matches_${uid}`;
    const real = state.matches.filter((m) => m.profile && !String(m.id).startsWith("temp-"));
    let raw = null;
    try { raw = localStorage.getItem(key); } catch (_) {}
    if (raw === null) {
      try { localStorage.setItem(key, JSON.stringify(real.map((m) => m.id))); localStorage.setItem(`agape_seen_both_${uid}`, "1"); } catch (_) {}
      return;
    }
    let seen = [];
    try { seen = JSON.parse(raw) || []; } catch (_) {}
    // Messages used to load one side at a time: chats of the other side are not new, so they are
    // recorded silently the first time both sides are loaded together
    const bothKey = `agape_seen_both_${uid}`;
    let both = "1";
    try { both = localStorage.getItem(bothKey); } catch (_) {}
    if (!both) {
      try {
        localStorage.setItem(key, JSON.stringify([...new Set([...seen, ...real.map((m) => m.id)])].slice(-500)));
        localStorage.setItem(bothKey, "1");
      } catch (_) {}
      return;
    }
    const fresh = real.find((m) => !seen.includes(m.id));
    if (!fresh) return;
    try { localStorage.setItem(key, JSON.stringify([...seen, fresh.id].slice(-500))); } catch (_) {}
    dispatch({ type: "SHOW_MATCH", payload: { match: fresh } });
  }, [state.matches, state.matchesLoaded, state.currentUser?.id, state.matchAlert]);

  // Pop up when she sends a rose: any match whose rose timestamp we have not shown yet
  useEffect(() => {
    const uid = state.currentUser?.id;
    if (!uid || state.currentUser?.gender !== "male" || state.roseAlert || state.matchAlert) return;
    const key = `agape_seen_roses_${uid}`;
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem(key) || "{}"); } catch (_) {}
    const fresh = state.matches.find((m) => m.nudgeAt && m.profile && seen[m.id] !== m.nudgeAt);
    if (!fresh) return;
    seen[fresh.id] = fresh.nudgeAt;
    try { localStorage.setItem(key, JSON.stringify(seen)); } catch (_) {}
    dispatch({ type: "SHOW_ROSE", payload: { match: fresh } });
  }, [state.matches, state.currentUser?.id, state.currentUser?.gender, state.roseAlert, state.matchAlert]);

  const loadMatches = useCallback(async () => {
    try {
      const matches = await api.getMatches();
      dispatch({ type: "SET_MATCHES", payload: matches });
    } catch (err) {
      console.error("Failed to load matches:", err);
    }
  }, []);

  const actions = {
    sendOtp: async (phone) => {
      return api.sendOtp(phone);
    },

    verifyOtp: async (phone, token) => {
      const result = await api.verifyOtp(phone, token);
      const hasProfile = await api.checkProfileExists();
      if (hasProfile) {
        const user = await api.getMe();
        dispatch({ type: "SET_USER", payload: user });
        return { isNewUser: false };
      }
      return { isNewUser: true };
    },

    setPassword: async (password) => {
      return api.setPassword(password);
    },

    verifyOtpForReset: async (phone, token) => {
      return api.verifyOtp(phone, token);
    },

    loginWithEmail: async (email, password) => {
      const user = await api.signInWithEmail(email, password);
      if (!user) {
        track("login_needs_profile");
        return { needsProfile: true };
      }
      dispatch({ type: "SET_USER", payload: user });
      identify(user.id, { gender: user.gender, subscriptionStatus: user.subscriptionStatus });
      track("login", { method: "email" });
      return user;
    },

    signUpWithEmail: async (email, password) => {
      const res = await api.signUpWithEmail(email, password);
      track("signup_email_started", { confirmed: res.confirmed });
      return res;
    },

    signInWithProvider: async (provider) => {
      track("oauth_started", { provider });
      await api.signInWithProvider(provider);
    },

    sendPasswordResetEmail: (email) => api.sendPasswordResetEmail(email),
    getSessionUser: () => api.getSessionUser(),
    clearRecovery: () => dispatch({ type: "SET_RECOVERY", payload: false }),

    completePasswordReset: async (password) => {
      await api.setPassword(password);
      const user = await withStripeFallback(await api.getMe());
      dispatch({ type: "SET_USER", payload: user });
      identify(user.id, { gender: user.gender, subscriptionStatus: user.subscriptionStatus });
      return user;
    },

    register: async (data) => {
      const user = await api.createProfile(data);
      dispatch({ type: "COMPLETE_ONBOARDING", payload: user });
      identify(user.id, { gender: user.gender });
      track("signup_completed", { gender: user.gender });
      // Signed up through a friend's link: both get their gift
      let code = null;
      try { code = localStorage.getItem("agape_ref"); } catch {}
      if (code) {
        try {
          const res = await api.applyReferral(code);
          track("invite_redeemed", { ok: !!res?.ok, reason: res?.reason || null });
          if (res?.ok) {
            try { const me = await api.getMe(); dispatch({ type: "SET_USER", payload: me }); } catch (_) {}
            dispatch({ type: "SET_NOTICE", payload: `Welcome gift: ${res.referrerName ? `${res.referrerName} invited you, so` : ""} you both get 7 days of Agape+.` });
          }
        } catch (_) {}
        try { localStorage.removeItem("agape_ref"); } catch {}
      }
      return user;
    },

    loginWithPhone: async (phone, password) => {
      const user = await api.loginWithPhone(phone, password);
      if (!user) {
        track("login_needs_profile");
        return { needsProfile: true };
      }
      dispatch({ type: "SET_USER", payload: user });
      identify(user.id, { gender: user.gender, subscriptionStatus: user.subscriptionStatus });
      track("login", { method: "phone" });
      return user;
    },

    login: async (email, password) => {
      const user = await api.login(email, password);
      dispatch({ type: "SET_USER", payload: user });
      identify(user.id, { gender: user.gender, subscriptionStatus: user.subscriptionStatus });
      track("login", { method: "email" });
      return user;
    },

    updateProfile: async (data) => {
      const profile = await api.updateProfile(data);
      dispatch({ type: "SET_USER", payload: profile });
      return profile;
    },

    likeProfile: async (profileId, targetType, targetIndex, comment, isDove, highlights = []) => {
      const friends = modeRef.current === "friends";
      const kind = api.kindOf(modeRef.current);
      const res = await api.sendLike(profileId, targetType, targetIndex, comment, friends ? false : isDove, kind, friends ? [] : highlights);
      track(friends ? "wave_sent" : "like_sent", { targetType, isDove: !!isDove && !friends, hasComment: !!comment, highlights: highlights.length });
      let matchData = null;
      if (res.matched) {
        track(friends ? "friend_connected" : "match_created", { fromDiscover: true });
        const matches = await api.getMatches();
        dispatch({ type: "SET_MATCHES", payload: matches });
        matchData = matches.find((m) => m.profileId === profileId && m.kind === kind) || null;
        api.notifyUser(profileId, friends
          ? { title: "You're friends now", body: `You and ${state.currentUser?.name || "someone"} waved at each other. Say hello.`, url: "/?tab=matches", tag: "match" }
          : { title: "It's a match", body: `You and ${state.currentUser?.name || "someone"} liked each other. Say hello and plan a date together.`, url: "/?tab=matches", tag: "match" });
      } else if ((state.currentUser?.reviewStatus || "approved") === "approved") {
        // From a profile still being checked the like is held back, so nobody is told about it yet
        api.notifyUser(profileId, friends
          ? { title: "Someone waved at you", body: "Open Waves to see who.", url: "/?tab=likes", tag: "like" }
          : { title: isDove ? "You received a Dove" : "Someone new likes you", body: "Open Sparks to see who.", url: "/?tab=likes", tag: "like" });
      }
      dispatch({
        type: "LIKE_PROFILE",
        payload: { profileId, matched: res.matched, matchData, isDove },
      });
      loadUsage();
      return res;
    },

    revealLike: async (likeId) => {
      const stored = await api.revealLike(likeId);
      // the sender's profile is sent only once the reveal is recorded
      await Promise.all([loadUsage(), loadLikesReceived()]);
      return stored;
    },

    skipProfile: async (profileId) => {
      const mode = modeRef.current;
      dispatch({ type: "SKIP_PROFILE", payload: profileId, mode });
      track("profile_skipped");
      await api.skipProfile(profileId, mode);
    },

    // highlights: what you picked about them before accepting (dating Sparks)
    matchFromLike: async (like, highlights = []) => {
      let res;
      const kind = like.kind || api.kindOf(modeRef.current);
      const friends = kind === "friend";
      try {
        res = await api.sendLike(like.fromId, "profile", 0, null, false, kind, friends ? [] : highlights);
      } catch (err) {
        if (err.message === "Already liked") {
          // My like exists already; the database creates the match if theirs does too
          const matchId = await api.ensureMatch(like.fromId, kind);
          res = { matched: !!matchId, matchId };
          if (!matchId) throw new Error("Could not connect right now. Please try again.");
        } else {
          throw err;
        }
      }
      if (res.matched) {
        track(friends ? "friend_connected" : "match_created", { fromSparks: true });
        // Dating: no "It's a match" screen and no photo. You go straight to the chat and see their
        // photos once you open their profile there.
        if (!friends) {
          markMatchSeen(res.matchId);
          if (!state.hiddenPhotos.includes(like.fromId)) saveHiddenPhotos([...state.hiddenPhotos, like.fromId]);
        }
        api.notifyUser(like.fromId, friends
          ? { title: "You're friends now", body: `${state.currentUser?.name || "Someone"} waved back. Say hello.`, url: "/?tab=matches", tag: "match" }
          : { title: "It's a match", body: `${state.currentUser?.name || "Someone"} liked you back. Say hello and plan a date together.`, url: "/?tab=matches", tag: "match" });
        try {
          const matches = await api.getMatches();
          dispatch({ type: "SET_MATCHES", payload: matches });
        } catch (_) {
          const alreadyMatched = state.matches.some((m) => m.profileId === like.fromId && m.kind === kind);
          if (!alreadyMatched) {
            const newMatch = {
              id: res.matchId || `temp-${Date.now()}`,
              kind,
              profileId: like.fromId,
              profile: like.profile,
              timestamp: Date.now(),
              lastMessage: like.comment ? { text: like.comment, sender: like.fromId, timestamp: Date.now() } : null,
            };
            dispatch({ type: "SET_MATCHES", payload: [...state.matches, newMatch] });
          }
        }
        dispatch({ type: "MATCH_FROM_LIKES", payload: { like, matchData: null } });
        if (!friends && res.matchId) dispatch({ type: "OPEN_CHAT", payload: res.matchId });
      }
      return res;
    },

    // Opening someone's profile in the chat shows their photos from then on
    showPhotosOf: (profileId) => {
      if (state.hiddenPhotos.includes(profileId)) saveHiddenPhotos(state.hiddenPhotos.filter((id) => id !== profileId));
    },

    dismissLike: async (likeId) => {
      await api.dismissLike(likeId);
      dispatch({ type: "DISMISS_LIKE", payload: likeId });
    },

    loadMessages: async (matchId) => {
      const messages = await api.getMessages(matchId);
      const myId = state.currentUser?.id;
      const unread = messages.some((m) => m.sender !== myId && !m.read && !m.isComment);
      dispatch({
        type: "SET_CONVERSATIONS",
        payload: { [matchId]: { messages: unread ? messages.map((m) => (m.sender !== myId ? { ...m, read: true } : m)) : messages, lastActivity: messages.at(-1)?.timestamp } }, // opening a chat does not move it up
      });
      if (unread) {
        dispatch({ type: "MARK_READ", payload: matchId });
        api.markMessagesRead(matchId).catch(() => {});
      }
    },

    // emoji "" removes my reaction. Updates the chat immediately and rolls back if saving fails.
    reactToMessage: async (matchId, message, emoji) => {
      const myId = state.currentUser?.id;
      const before = message.reactions || {};
      const optimistic = { ...before };
      if (emoji) optimistic[myId] = emoji; else delete optimistic[myId];
      dispatch({ type: "SET_MESSAGE_REACTIONS", payload: { matchId, messageId: message.id, reactions: optimistic } });
      try {
        const saved = await api.reactToMessage(message.id, emoji);
        dispatch({ type: "SET_MESSAGE_REACTIONS", payload: { matchId, messageId: message.id, reactions: saved } });
        track("message_reaction", { media: message.media?.type || "text", removed: !emoji });
        const m = state.matches.find((x) => x.id === matchId);
        if (emoji && m?.profileId && message.sender !== myId) {
          const what = message.media?.type === "image" ? "your photo" : message.media?.type === "audio" ? "your voice note" : "your message";
          api.notifyUser(m.profileId, { title: state.currentUser?.name || "New reaction", body: `Reacted ${emoji} to ${what}`, url: "/?tab=matches", tag: `react-${message.id}` });
        }
      } catch (err) {
        dispatch({ type: "SET_MESSAGE_REACTIONS", payload: { matchId, messageId: message.id, reactions: before } });
        throw err;
      }
    },

    sendMessage: async (matchId, text, media = null, replyTo = null) => {
      const message = await api.sendMessage(matchId, text, media, replyTo);
      track("message_sent", { media: media?.type || "text" });
      dispatch({ type: "ADD_MESSAGE", payload: { matchId, message } });
      const m = state.matches.find((x) => x.id === matchId);
      if (m?.profileId) {
        const body = media?.type === "image" ? "Sent you a photo" : media?.type === "audio" ? "Sent you a voice note" : text.slice(0, 120);
        api.notifyUser(m.profileId, { title: state.currentUser?.name || "New message", body, url: "/?tab=matches", tag: `msg-${matchId}` });
      }
      return message;
    },

    unmatch: async (matchId) => {
      await api.unmatch(matchId);
      track("unmatch");
      dispatch({ type: "REMOVE_MATCH", payload: matchId });
    },

    logout: async () => {
      await supabase.auth.signOut();
    },

    refreshDiscover: loadDiscover,
    setMode: (mode) => dispatch({ type: "SET_MODE", payload: mode }),
    refreshLikes: loadLikesReceived,
    // Blocks and reports are saved on the server; the lists update immediately
    blockProfile: async (profile) => {
      dispatch({ type: "BLOCK_PROFILE", payload: { id: profile.id, name: profile.name, photo: profile.photos?.[0] } });
      await api.blockUser(profile);
      loadDiscover();
    },
    unblockProfile: async (id) => {
      dispatch({ type: "UNBLOCK_PROFILE", payload: id });
      await api.unblockUser(id);
      loadDiscover();
    },
    reportProfile: async (profile, reason, source, details = null) => {
      const report = await api.reportUser({ profile, reason, details, source });
      dispatch({ type: "ADD_REPORT", payload: report });
      return report;
    },
    refreshMatches: loadMatches,
    refreshVerifications: loadVerifications,
    refreshUsage: loadUsage,
  };

  return (
    <AppContext.Provider value={{ state, dispatch, actions }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within AppProvider");
  return context;
}
