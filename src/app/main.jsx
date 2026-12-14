import React from "react";
import { createRoot } from "react-dom/client";
import { applyTheme } from "./theme.js";
import App from "./App.jsx";
import "./styles.css";

applyTheme();
createRoot(document.getElementById("root")).render(<App />);
