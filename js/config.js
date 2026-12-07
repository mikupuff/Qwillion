// Where the Qwillion API lives. Locally (`npm run dev` in worker/) the Worker
// serves the site and the API on one origin, so this is "". On the live site
// (GitHub Pages) it's the deployed Worker's URL.
window.QWILLION_API = /\.github\.io$/.test(location.hostname)
  ? "https://qwillion-api.qwillion-api.workers.dev"
  : "";
