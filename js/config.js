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

window.QWILLION_API =/\.github\.io$/.test(location.hostname)
  ? "https://qwillion-api.qwillion-api.workers.dev"
  : "";
