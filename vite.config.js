import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

// The push service worker loads Firebase from the site itself (same pinned version as package.json), not from a CDN.
const FIREBASE_SW_LIBS = ["firebase-app-compat.js", "firebase-messaging-compat.js"];
const firebaseSwLibs = () => ({
  name: "firebase-sw-libs",
  generateBundle() {
    for (const f of FIREBASE_SW_LIBS) this.emitFile({ type: "asset", fileName: "firebase/" + f, source: readFileSync(new URL("./node_modules/firebase/" + f, import.meta.url)) });
  },
});

export default defineConfig({
  base: "/starship-tracker-v2/",
  plugins: [react(), firebaseSwLibs()],
});
