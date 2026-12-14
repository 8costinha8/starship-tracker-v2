import React from "react";
import { createRoot } from "react-dom/client";
import theme from "../../config/theme.json";

const root = document.documentElement.style;
for (const [name, value] of Object.entries(theme.colours)) root.setProperty("--" + name, value);
root.setProperty("--font-body", theme.fonts.body);
root.setProperty("--font-display", theme.fonts.display);
root.setProperty("--page-glow", theme.gradients.pageGlow);

const page = {
  minHeight: "100dvh",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  gap: "12px",
  padding: "env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)",
  textAlign: "center",
  background: "var(--page-glow)",
  color: "var(--text)",
  fontFamily: "var(--font-body)",
};

document.body.style.margin = "0";
document.body.style.background = "var(--bg)";

function App() {
  return (
    <main style={page}>
      <h1 style={{ margin: 0, fontFamily: "var(--font-display)", fontWeight: 700, fontSize: "28px" }}>
        Starship Tracker v2
      </h1>
      <p style={{ margin: 0, color: "var(--hot2)", fontWeight: 600 }}>coming soon</p>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
