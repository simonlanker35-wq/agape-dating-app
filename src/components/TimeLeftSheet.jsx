import { Calendar, Clock, Flower2, Video } from "lucide-react";
import Sheet from "./Sheet";
import { FIVE_DAYS, NUDGE_BONUS } from "../utils/deadline";
import {  } from "../styles/ui";

const C = { primary: "#B8912A", soft: "#FBF5E6", text: "#1A1612", sub: "#6F6A62", border: "#E8E4DF", card: "#FAFAF8" };

function Part({ Icon, title, children }) {
  return (
    <div style={{ display: "flex", gap: 12, padding: "14px 0", borderTop: `1px solid ${C.border}` }}>
      <span style={{ width: 40, height: 40, borderRadius: 20, background: C.soft, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon size={19} color={C.primary} strokeWidth={1.8} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px" }}>{title}</p>
        <div style={{ fontSize: 14.5, color: C.sub, lineHeight: 1.55 }}>{children}</div>
      </div>
    </div>
  );
}

const Steps = ({ items }) => (
  <ol style={{ margin: "6px 0 0", paddingLeft: 20 }}>{items.map((s) => <li key={s} style={{ marginBottom: 3 }}>{s}</li>)}</ol>
);

// Explains the countdown, the rose and the date planner (the rules live in utils/deadline.js)
export default function TimeLeftSheet({ isMale, themName, timeLeft, timeLeftMs, deadlineMs, locked, paused, hasRose, onClose, action }) {
  const total = FIVE_DAYS + (hasRose ? NUDGE_BONUS : 0);
  const share = timeLeftMs ? Math.max(0, Math.min(1, timeLeftMs / total)) : 0;
  const end = deadlineMs ? new Date(deadlineMs).toLocaleString("en", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hour12: false }) : "";
  const running = !locked && !paused && timeLeftMs !== null;
  return (
    <Sheet title="Time to plan a date" onClose={onClose}
      footer={action && <button onClick={action.onClick} disabled={action.disabled} style={{ width: "100%", padding: "17px 0", borderRadius: 14, border: "none", background: C.text, color: "#fff", fontSize: 16, fontWeight: 700, fontFamily: "inherit", cursor: "pointer" }}>{action.label}</button>}>
      <div style={{ borderRadius: 18, background: locked ? "#FEF2F2" : C.soft, padding: 16, marginBottom: 14 }}>
        <p style={{ fontSize: running ? 30 : 19, fontWeight: 700, color: locked ? "#B91C1C" : C.text, margin: 0, lineHeight: 1.15 }}>{locked ? "This chat has closed" : running ? `${timeLeft} left` : "The countdown is paused"}</p>
        {running && <div style={{ height: 8, borderRadius: 4, background: "#EADFC2", overflow: "hidden", margin: "12px 0 10px" }}><div style={{ width: `${share * 100}%`, height: "100%", borderRadius: 4, background: C.primary }} /></div>}
        <p style={{ fontSize: 14, color: C.sub, margin: running ? 0 : "4px 0 0", lineHeight: 1.5 }}>{locked ? "No date was planned in time." : running ? `Until ${end}. Without a plan, the chat closes then.` : "No time is lost while a plan or a video call is open."}</p>
      </div>

      <Part Icon={Clock} title="The countdown">
        It starts with the first message. From then on {isMale ? "you have" : "he has"} <b>5 days</b> to plan a date, so that chatting leads to meeting. If a plan is declined or cancelled, there is time for a new one.
      </Part>
      <Part Icon={Flower2} title="Roses">
        {isMale ? <>A rose from {themName} means: "I'd love to go on a date with you." It also gives you <b>36 more hours</b>.</> : <>Send {themName} a rose to say: "I'd love to go on a date with you." It also gives him <b>36 more hours</b>. You have one rose per chat.</>}
      </Part>
      <Part Icon={Calendar} title="The date planner">
        <Steps items={isMale
          ? ["You pick what you'd like to do and where.", `${themName} picks the hours when she's free.`, "You choose one of them, and the date is set."]
          : [`${themName} picks what to do and where.`, "You pick the hours when you're free.", "He chooses one of them, and the date is set."]} />
      </Part>
      <Part Icon={Video} title="Video call first?">
        Schedule one in the chat. The countdown pauses until two hours after the call, then 5 fresh days start.
      </Part>
    </Sheet>
  );
}
