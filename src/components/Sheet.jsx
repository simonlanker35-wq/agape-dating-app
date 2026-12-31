import { createPortal } from "react-dom";
import { X } from "lucide-react";

const FONT = "-apple-system, BlinkMacSystemFont, system-ui, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

// A window that slides up from the bottom. Tapping outside, the cross or the phone's back button closes it.
export default function Sheet({ title, onClose, children, footer }) {
  return createPortal(
    <div data-dismiss onClick={onClose} style={{ position: "fixed", top: 0, left: 0, right: 0, height: "100dvh", maxWidth: 430, margin: "0 auto", zIndex: 600, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "flex-end" }}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} style={{ width: "100%", maxHeight: "90dvh", display: "flex", flexDirection: "column", borderRadius: "24px 24px 0 0", background: "#FFFFFF", fontFamily: FONT, animation: "sheetSlideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)" }}>
        <div style={{ flexShrink: 0, padding: "12px 16px 8px" }}>
          <div style={{ width: 36, height: 4, borderRadius: 2, background: "#E8E4DF", margin: "0 auto 12px" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <p style={{ flex: 1, minWidth: 0, fontSize: 20, fontWeight: 700, color: "#1A1612", margin: 0, letterSpacing: "-0.3px" }}>{title}</p>
            <button onClick={onClose} aria-label="Close" style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: "#F4F2EE", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }}>
              <X size={18} color="#8C857C" />
            </button>
          </div>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: footer ? "4px 16px 14px" : "4px 16px max(24px, env(safe-area-inset-bottom, 24px))" }}>{children}</div>
        {footer && <div style={{ flexShrink: 0, padding: "12px 16px max(20px, env(safe-area-inset-bottom, 20px))", borderTop: "1px solid #E8E4DF" }}>{footer}</div>}
      </div>
    </div>,
    document.body
  );
}
