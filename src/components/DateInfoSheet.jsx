import { Calendar, MapPin, ShieldCheck, Star, User, XCircle } from "lucide-react";
import Sheet from "./Sheet";

const C = { primary: "#B8912A", text: "#1A1612", sub: "#6F6A62", border: "#E8E4DF", surface: "#F4F2EE" };

function Row({ Icon, label, value, children }) {
  return (
    <div style={{ display: "flex", gap: 12, padding: "13px 0", borderTop: `1px solid ${C.border}` }}>
      <span style={{ width: 40, height: 40, borderRadius: 20, background: C.surface, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon size={19} color={C.primary} strokeWidth={1.8} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 12.5, fontWeight: 600, color: C.sub, margin: 0 }}>{label}</p>
        {value && <p style={{ fontSize: 16.5, fontWeight: 700, color: C.text, margin: "2px 0 0", lineHeight: 1.35, overflowWrap: "anywhere" }}>{value}</p>}
        {children && <div style={{ fontSize: 14, color: C.sub, lineHeight: 1.5, marginTop: 3 }}>{children}</div>}
      </div>
    </div>
  );
}

function countdown(ms) {
  if (ms <= 0) return "";
  const h = Math.floor(ms / 3600e3);
  if (h < 1) return "in less than an hour";
  if (h < 24) return `in ${h} hour${h === 1 ? "" : "s"}`;
  const d = Math.floor(h / 24);
  return `in ${d} day${d === 1 ? "" : "s"}`;
}

// Everything about a date that is set: when, where, what, who planned it and what happens next
export default function DateInfoSheet({ invitation, type, dress, themName, plannedByMe, onClose }) {
  const t = invitation.confirmed_time || {};
  const start = new Date(`${t.date}T${t.time || "12:00"}:00`);
  const left = start.getTime() - Date.now();
  const cancelUntil = new Date(start.getTime() - 24 * 3600e3);
  const stamp = (d) => d.toLocaleString("en", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false });
  return (
    <Sheet title={`${type?.label || "Date"} with ${themName}`} onClose={onClose}>
      <div style={{ borderRadius: 18, background: "#F0FDF4", padding: 16, marginBottom: 14 }}>
        <p style={{ fontSize: 13, fontWeight: 700, color: "#15803D", margin: 0 }}>{left > 0 ? `Confirmed · ${countdown(left)}` : "This date has started or is over"}</p>
        <p style={{ fontSize: 22, fontWeight: 700, color: C.text, margin: "4px 0 0", lineHeight: 1.25 }}>{start.toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" })}</p>
        <p style={{ fontSize: 30, fontWeight: 700, color: C.text, margin: "2px 0 0", lineHeight: 1.15 }}>{t.time || "Time not given"}</p>
      </div>
      <Row Icon={MapPin} label="Where" value={invitation.location || "No place given"}>
        {invitation.location && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(invitation.location)}`} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", marginTop: 4, padding: "9px 16px", borderRadius: 9999, border: `1px solid ${C.border}`, color: C.text, fontWeight: 600, textDecoration: "none" }}>Open in Maps</a>}
      </Row>
      <Row Icon={type?.Icon || Calendar} label="What" value={type?.label || "Date"}>{type?.hint}{dress ? `${type?.hint ? " · " : ""}Dress code: ${dress}` : ""}</Row>
      <Row Icon={User} label="Planned by" value={plannedByMe ? "You" : themName} />
      {left > 0 && (
        <Row Icon={XCircle} label="If something comes up">
          {cancelUntil > new Date() ? `You can cancel it in the chat until ${stamp(cancelUntil)}.` : `It can no longer be cancelled here. Please tell ${themName} in the chat.`}
        </Row>
      )}
      <Row Icon={Star} label="After the date">Agape asks each of you whether the other showed up. The answers count towards the reliability score on your profiles.</Row>
      <Row Icon={ShieldCheck} label="Stay safe">Meet in a public place and tell a friend where you're going.</Row>
    </Sheet>
  );
}
