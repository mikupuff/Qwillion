// The site's data and quiz scripts attach themselves to `window`. In the
// Worker that's just the global object. Imported first by game.js.
globalThis.window = globalThis;
