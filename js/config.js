// Where the Qwillion API lives. Locally (`npm run dev` in worker/) the Worker
// serves the site and the API on one origin, so this is "". On the live site
// (GitHub Pages) it's the deployed Worker's URL.
// Each daily goes live at midnight in this timezone (keep in step with
// RELEASE_TZ in worker/wrangler.toml).
window.QWILLION_RELEASE_TZ = "America/Chicago";

// Today's date (YYYY-MM-DD) in the release timezone, by this device's clock.
// Used where the server's answer isn't to hand: random routes and the
// Updates board. A daily's own date always comes from the server.
window.qwillionReleaseToday = function () {
  return new Intl.DateTimeFormat("en-CA", { timeZone: window.QWILLION_RELEASE_TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date());
};

// Player accounts sign in with Firebase Auth (Google). Paste
// the web app config from the Firebase console (Project settings -> Your
// apps) here; null leaves sign-in off and the profile works on this device
// only. Its projectId must match FIREBASE_PROJECT_ID in worker/wrangler.toml.
// These values aren't secret: every Firebase web app ships them to browsers.
window.QWILLION_FIREBASE = {
  apiKey: "AIzaSyDc2cAHPKjWXH4bGZOGb_FOYrRTasPDm4w",
  authDomain: "qwillion-e8502.firebaseapp.com",
  projectId: "qwillion-e8502",
  appId: "1:330343633932:web:25db910207ba0752ae8a29"
};

window.QWILLION_API =/\.github\.io$/.test(location.hostname)
  ? "https://qwillion-api.qwillion-api.workers.dev"
  : "";
