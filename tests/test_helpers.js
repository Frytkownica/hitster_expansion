const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "app.js"), "utf8");
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) {
    const classes = new Set(["hidden"]);
    nodes.set(id, {
      events: {}, dataset: {}, textContent: "",
      classList: {
        add: name => classes.add(name), remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
      },
      replaceChildren() {},
      addEventListener(name, callback) { this.events[name] = callback; }
    });
  }
  return nodes.get(id);
}

const timers = new Map();
const delays = new Map();
let timerId = 0;
const events = new Map();
const window = {
  addEventListener(name, fn) { events.set(name, fn); },
  removeEventListener(name, fn) { if (events.get(name) === fn) events.delete(name); },
  requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
  setTimeout(fn, ms) { timers.set(++timerId, fn); delays.set(timerId, ms); return timerId; },
  clearTimeout(id) { timers.delete(id); }
};
const navigator = { userAgent: "iPhone" };
const document = { getElementById: node, createElement: () => ({}), addEventListener(name, fn) { events.set(name, fn); } };
const context = vm.createContext({ window, navigator, document, console });
const run = code => vm.runInContext(code, context);
run(source);
const START_MS = 100;
const PROGRESS_MS = 200;
const uri = "spotify:track:test";
const listeners = {};
const spotify = { plays: 0, destroyed: 0 };
context.setSpotifyIframeApi({
  createController(host, options, done) {
    done({
      addListener(name, fn) { listeners[name] = fn; },
      play() { spotify.plays++; }, destroy() { spotify.destroyed++; }
    });
  }
});
function update(position, extra = {}) {
  listeners.playback_update({ data: { playingURI: uri, position, isPaused: false, isBuffering: false, ...extra } });
}
function checkTurn(ready) {
  assert.equal(node("turn-phone").classList.contains("turn-phone-active"), ready);
  assert.equal(node("turn-status").textContent.includes("ODWRÓĆ"), ready);
  assert.equal(node("screen-resolve").classList.contains("hidden"), true);
}
module.exports = {
  context, run, node, window, navigator, document, timers, delays, events,
  spotify, listeners, uri, update, checkTurn, START_MS, PROGRESS_MS
};
