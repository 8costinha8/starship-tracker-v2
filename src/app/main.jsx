import React from "react";
import { createRoot } from "react-dom/client";
import { applyTheme } from "./theme.js";
import { initMotion } from "./motion.js";
import App from "./App.jsx";
import "./styles.css";
import "./road.css";

applyTheme();
initMotion();
createRoot(document.getElementById("root")).render(<App />);
