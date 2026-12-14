import { useCallback, useEffect, useState } from "react";
import { ChevronUp, Flag, Plus, Trash2 } from "lucide-react";
import * as api from "../services/api";
import { useApp } from "../context/AppContext";
import { track } from "../services/posthog";
import Sheet from "./Sheet";
import ReportSheet from "./ReportSheet";

const C = { bg: "#FFFFFF", card: "#FAFAF8", primary: "#B8912A", soft: "#FBF5E6", text: "#1A1612", sub: "#8C857C", border: "#E8E4DF" };
const FONT = "'Outfit', system-ui, sans-serif";
const STATUS = { planned: { label: "Planned", color: "#1D4ED8", bg: "#EFF6FF" }, done: { label: "Done", color: "#15803D", bg: "#F0FDF4" } };
const button = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", padding: "14px 0", borderRadius: 14, border: "none", background: C.primary, color: "#fff", fontSize: 15.5, fontWeight: 700, fontFamily: FONT, cursor: "pointer" };

// Ideas from members. Everyone can add one and vote; the most wanted come first. No names are shown.
export default function IdeasBoard() {
  const { state, actions } = useApp();
  const myId = state.currentUser?.id;
  const [ideas, setIdeas] = useState(undefined); // undefined: loading, null: the board is not set up yet
  const [compose, setCompose] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);

  const load = useCallback(async () => {
    try { setIdeas(await api.getIdeas()); setError(""); }
    catch (e) { setIdeas((old) => old || []); setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const vote = async (idea) => {
    const on = !idea.voted;
    setIdeas((list) => list.map((i) => (i.id === idea.id ? { ...i, voted: on, votes: i.votes + (on ? 1 : -1) } : i)));
    track("idea_voted", { on });
    try { await api.voteIdea(idea.id, on); } catch (e) { await load(); setError(e.message); }
  };
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      await api.createIdea({ title, body });
      track("idea_created");
      setCompose(false); setTitle(""); setBody("");
      await load();
    } catch (e) { setError(e.message); }
    setBusy(false);
  };
  const remove = async (idea) => {
    if (!window.confirm("Delete your idea? Its votes go with it.")) return;
    try { await api.deleteIdea(idea.id); await load(); } catch (e) { setError(e.message); }
  };

  if (ideas === null) return (
    <div style={{ textAlign: "center", padding: "50px 20px", fontFamily: FONT, color: C.sub }}>
      <p style={{ fontSize: 17, fontWeight: 700, color: C.text, margin: "0 0 6px" }}>The ideas board opens soon</p>
      <p style={{ fontSize: 14, margin: "0 0 16px" }}>Until then, tell us your idea by email.</p>
      <a href="mailto:agape_dating@outlook.com?subject=Feature%20Suggestion" style={{ color: C.primary, fontWeight: 700 }}>agape_dating@outlook.com</a>
    </div>
  );

  const ok = title.trim().length >= 3;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, fontFamily: FONT }}>
      <p style={{ fontSize: 14.5, color: C.sub, margin: 0, lineHeight: 1.5 }}>What would make Agape better? Add your idea and vote for others. Names aren't shown.</p>
      <button onClick={() => { setError(""); setCompose(true); }} style={button}><Plus size={18} /> Add an idea</button>
      {error && !compose && <p role="alert" style={{ fontSize: 13.5, color: "#DC2626", margin: 0 }}>{error}</p>}
      {ideas === undefined && <p style={{ textAlign: "center", color: C.sub, padding: 30 }}>Loading…</p>}
      {ideas?.length === 0 && !error && <p style={{ textAlign: "center", color: C.sub, padding: "30px 10px", fontSize: 14.5 }}>No ideas yet. Yours can be the first.</p>}
      {(ideas || []).map((i) => (
        <div key={i.id} style={{ display: "flex", gap: 12, padding: 14, borderRadius: 18, background: C.card, border: `1px solid ${C.border}` }}>
          <button onClick={() => vote(i)} aria-pressed={i.voted} aria-label={`${i.voted ? "Remove your vote from" : "Vote for"} ${i.title}`}
            style={{ width: 52, minHeight: 60, alignSelf: "flex-start", borderRadius: 14, border: `1.5px solid ${i.voted ? C.primary : C.border}`, background: i.voted ? C.primary : C.bg, color: i.voted ? "#fff" : C.text, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 16, fontWeight: 700, fontFamily: FONT, cursor: "pointer", flexShrink: 0 }}>
            <ChevronUp size={20} strokeWidth={2.4} />{i.votes}
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            {STATUS[i.status] && <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 700, padding: "3px 9px", borderRadius: 9999, marginBottom: 5, color: STATUS[i.status].color, background: STATUS[i.status].bg }}>{STATUS[i.status].label}</span>}
            <p style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: 0, lineHeight: 1.35, overflowWrap: "anywhere" }}>{i.title}</p>
            {i.body && <p style={{ fontSize: 14, color: C.sub, margin: "4px 0 0", lineHeight: 1.5, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{i.body}</p>}
          </div>
          {i.author === myId
            ? <button onClick={() => remove(i)} aria-label="Delete my idea" style={{ width: 34, height: 34, border: "none", background: "none", color: C.sub, cursor: "pointer", flexShrink: 0 }}><Trash2 size={16} /></button>
            : <button onClick={() => setReport(i)} aria-label="Report this idea" style={{ width: 34, height: 34, border: "none", background: "none", color: C.sub, cursor: "pointer", flexShrink: 0 }}><Flag size={15} /></button>}
        </div>
      ))}

      {compose && (
        <Sheet title="Your idea" onClose={() => setCompose(false)} footer={<button onClick={submit} disabled={!ok || busy} style={{ ...button, background: ok ? C.primary : C.border }}>{busy ? "Sending…" : "Add to the board"}</button>}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="In a few words" aria-label="Your idea in a few words"
            style={{ width: "100%", boxSizing: "border-box", padding: "14px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.card, fontSize: 16, fontWeight: 600, fontFamily: FONT, color: C.text, outline: "none", marginBottom: 10 }} />
          <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={1000} rows={5} placeholder="How would it help you? (optional)" aria-label="More about it, optional"
            style={{ width: "100%", boxSizing: "border-box", resize: "none", padding: "12px 14px", borderRadius: 12, border: `1px solid ${C.border}`, background: C.card, fontSize: 16, lineHeight: 1.5, fontFamily: FONT, color: C.text, outline: "none" }} />
          {error && <p role="alert" style={{ fontSize: 13.5, color: "#DC2626", margin: "8px 0 0" }}>{error}</p>}
        </Sheet>
      )}
      {report && (
        <ReportSheet profileName="this idea" reportOnly onClose={() => setReport(null)}
          onReport={(reason) => actions.reportProfile({ id: report.author, name: "Ideas board", photos: [] }, reason, "ideas", `idea:${report.id} · ${report.title}`).catch((e) => setError(e.message))} />
      )}
    </div>
  );
}
