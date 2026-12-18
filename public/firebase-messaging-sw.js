// Phase 5 push worker. Firebase comes from this site (copied from the pinned npm package at build time),
// and the public web settings arrive in this file's URL from config/app.json.
// It never calls showNotification(): the checker sends a webpush notification and Firebase shows it,
// so each push appears exactly once. Tapping it opens fcm_options.link (the card's deep link).
importScripts("firebase/firebase-app-compat.js", "firebase/firebase-messaging-compat.js");
firebase.initializeApp(Object.fromEntries(new URL(self.location).searchParams));
firebase.messaging();
