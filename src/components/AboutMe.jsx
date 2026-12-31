export const ABOUT_MAX = 500;
const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

// What someone wrote about themselves, in their own words. Shown first on every profile; nothing if it's empty.
export default function AboutMe({ profile, style }) {
  const text = (profile?.bio || "").trim();
  if (!text) return null;
  return (
    <div data-about style={{ borderRadius: 16, padding: "14px 16px", background: "#FBF5E6", border: "1px solid #EFE3C4", fontFamily: FONT, ...style }}>
      <p style={{ fontSize: 16, fontWeight: 700, color: "#1A1612", margin: "0 0 6px", lineHeight: 1.4 }}>About {profile.name}</p>
      <p style={{ fontSize: 15.5, color: "#1A1612", margin: 0, lineHeight: 1.55, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{text}</p>
    </div>
  );
}
