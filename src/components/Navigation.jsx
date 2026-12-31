import { useApp } from "../context/AppContext";
import { initialsAvatar } from "../utils/avatar";
import { Compass, Heart, MessageCircle, User, Zap } from "lucide-react";
import DoveIcon from "./DoveIcon";
import AgapeCross from "./AgapeCross";
import { track } from "../services/posthog";

// Dating: one weekly lineup instead of a feed (pages/Week.jsx)
const TABS = [
  { id: "discover", label: "Week", icon: "week" },
  { id: "likes", label: "Sparks" },
  { id: "matches", label: "Messages" },
  { id: "profile", label: "Me" },
];
// The friends side has no weekly pick; waves replace sparks. Messages holds the chats of both sides.
const FRIEND_TABS = [
  { id: "discover", label: "Seek" },
  { id: "likes", label: "Waves" },
  { id: "matches", label: "Messages" },
  { id: "profile", label: "Me" },
];

// Community: the forum and events, open to everyone whatever they are here for
const COMMUNITY_TABS = [
  { id: "community", label: "Forum" },
  { id: "events", label: "Events" },
  { id: "groups", label: "Groups" },
  { id: "matches", label: "Messages" },
  { id: "profile", label: "Me" },
];

function NavIcon({ id, active }) {
  const color = active ? "white" : "#888";
  const sw = active ? 2.2 : 2;

  switch (id) {
    case "discover":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw}>
          <circle cx="12" cy="12" r="10" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" fill={active ? "white" : "none"} />
        </svg>
      );
    case "week":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="3" fill={active ? "white" : "none"} />
          <path d="M16 2v4M8 2v4M3 10h18" stroke={active ? "#B8912A" : color} />
        </svg>
      );
    case "standouts":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw}>
          <path d="M12 2L9 9H2l6 4.5L5.5 21 12 16.5 18.5 21 16 13.5 22 9h-7z" fill={active ? "white" : "none"} />
        </svg>
      );
    case "community":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 9a5 5 0 0 1-5 5H8l-4 3V9a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5z" fill={active ? "white" : "none"} />
          <path d="M20 11v1a5 5 0 0 1-5 5h-1l-3 2.5" />
        </svg>
      );
    case "events":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z" fill={active ? "white" : "none"} />
          <circle cx="12" cy="9.5" r="2.5" stroke={active ? "#B8912A" : color} />
        </svg>
      );
    case "groups":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="8" r="3.5" fill={active ? "white" : "none"} />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0" fill={active ? "white" : "none"} />
          <path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.5a6.5 6.5 0 0 1 3 5.5" />
        </svg>
      );
    case "likes":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw}>
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" fill={active ? "white" : "none"} />
        </svg>
      );
    case "matches":
      return (
        <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
      );
    default:
      return <User size={20} color={color} />;
  }
}

export default function Navigation() {
  const { state, dispatch } = useApp();
  const { activeTab, likesReceived } = state;

  const unreadCount = (tab) => {
    if (tab === "likes") return likesReceived.filter((l) => l.profile).length; // same people the list shows
    if (tab === "matches") {
      // One per chat where the last message is theirs and still unread
      const myId = state.currentUser?.id;
      return (state.matches || []).filter((m) => {
        const convo = state.conversations[m.id];
        const last = convo?.messages?.[convo.messages.length - 1] || m.lastMessage;
        return last && last.sender !== myId && !last.read && !last.isComment;
      }).length;
    }
    return 0;
  };

  return (
    <nav className="bottom-nav">
      <div className="bottom-nav-pill">
        {(state.space === "community" ? COMMUNITY_TABS : state.mode === "friends" ? FRIEND_TABS : TABS).map(({ id, label, icon }) => {
          const count = unreadCount(id);
          const isActive = activeTab === id;

          if (id === "profile") {
            return (
              <button
                key={id}
                className={`nav-tab ${isActive ? "active" : ""}`}
                onClick={() => { track("tab_viewed", { tab: id }); dispatch({ type: "SET_TAB", payload: id }); }}
              >
                <div className="nav-icon-wrapper">
                  <img
                    src={state.user?.photos?.[0] || initialsAvatar(state.user?.name || "Me")}
                    alt="Me"
                    className="nav-me-photo"
                  />
                </div>
                <span className="nav-label">{label}</span>
              </button>
            );
          }

          return (
            <button
              key={id}
              className={`nav-tab ${isActive ? "active" : ""}`}
              onClick={() => { track("tab_viewed", { tab: id }); dispatch({ type: "SET_TAB", payload: id }); }}
            >
              <div className="nav-icon-wrapper">
                <NavIcon id={icon || id} active={isActive} />
                {count > 0 && <span className="badge">{count}</span>}
              </div>
              <span className="nav-label">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
