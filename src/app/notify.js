// Phase 5: turn pushes on or off on this phone. The phone's token is saved as subscribers/{token}
// with role "admin" (after ?admin=1) or "user". Firebase loads only when the card is used.
import app from "../../config/app.json";

const N = app.notify;
const TOKEN_KEY = "stv2-push-token", ADMIN_KEY = "stv2-admin";
const BASE = import.meta.env.BASE_URL;

/** ?admin=1 (or five taps on "Version 2") marks this phone as Bernardo's; ?admin=0 clears it. Never asks on the first visit. */
export function readAdminSwitch() {
  const q = new URLSearchParams(location.search).get("admin");
  if (q === "1") localStorage.setItem(ADMIN_KEY, "1");
  if (q === "0") localStorage.removeItem(ADMIN_KEY);
  return localStorage.getItem(ADMIN_KEY) === "1";
}

export const isAdmin = () => localStorage.getItem(ADMIN_KEY) === "1";

/** The Home Screen app keeps its own storage, so ?admin=1 opened in Safari never reaches it.
 * Five quick taps on "Version 2" in the menu flip the admin switch from inside the app. */
let taps = [];
export function tapVersion(now = Date.now()) {
  taps = [...taps.filter((t) => now - t < 3000), now];
  if (taps.length < 5) return false;
  taps = [];
  if (isAdmin()) localStorage.removeItem(ADMIN_KEY); else localStorage.setItem(ADMIN_KEY, "1");
  window.dispatchEvent(new Event("stv2-admin"));
  return true;
}
export const showCard = () => N.showToAll || isAdmin();

/** "on" | "off" | "homeScreen" | "blocked" | "unsupported" */
export function pushState() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  if (ios && !standalone) return "homeScreen";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(TOKEN_KEY) ? "on" : "off";
}

async function firebase() {
  const [{ initializeApp, getApps }, m, fs] = await Promise.all([import("firebase/app"), import("firebase/messaging"), import("firebase/firestore/lite")]);
  const fb = getApps()[0] || initializeApp(N.web);
  return { m, fs, messaging: m.getMessaging(fb), db: fs.getFirestore(fb) };
}

export async function turnOn() {
  if ((await Notification.requestPermission()) !== "granted") return pushState();
  // the worker gets the public web settings in its URL, so they live only in config/app.json
  const reg = await navigator.serviceWorker.register(BASE + "firebase-messaging-sw.js?" + new URLSearchParams(N.web), { scope: BASE });
  await navigator.serviceWorker.ready;
  const { m, fs, messaging, db } = await firebase();
  const token = await m.getToken(messaging, { vapidKey: N.vapidKey, serviceWorkerRegistration: reg });
  if (!token) throw new Error("no token");
  const platform = /iPhone|iPad|iPod/.test(navigator.userAgent) ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "desktop";
  await fs.setDoc(fs.doc(db, "subscribers", token), { role: isAdmin() ? "admin" : "user", platform, updatedAt: fs.serverTimestamp() });
  localStorage.setItem(TOKEN_KEY, token);
  return "on";
}

export async function turnOff() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    const { m, fs, messaging, db } = await firebase();
    await fs.deleteDoc(fs.doc(db, "subscribers", token)).catch(() => {});
    await m.deleteToken(messaging).catch(() => {});
  }
  localStorage.removeItem(TOKEN_KEY);
  return "off";
}
