const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("app.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");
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
let timerId = 0;
const events = new Map();
const window = {
  addEventListener(name, fn) { events.set(name, fn); },
  removeEventListener(name, fn) { if (events.get(name) === fn) events.delete(name); },
  requestAnimationFrame() { return 1; }, cancelAnimationFrame() {},
  setTimeout(fn) { timers.set(++timerId, fn); return timerId; },
  clearTimeout(id) { timers.delete(id); }
};
const navigator = { userAgent: "iPhone" };
const document = { getElementById: node, createElement: () => ({}), addEventListener(name, fn) { events.set(name, fn); } };
const context = vm.createContext({ window, navigator, document, console });
const run = code => vm.runInContext(code, context);
run(source);
const SPOTIFY_MAX_ATTEMPTS = run("SPOTIFY_MAX_ATTEMPTS");
const START_MS = 100;
const PROGRESS_MS = 200;
const RESUMED_MS = 300;
const AFTER_RESUME_MS = 500;
const isFaceDown = context.isFaceDown;
assert.equal(isFaceDown(90, 0), false, "upright scanning must not reveal the song");
assert.equal(isFaceDown(175, 5), true, "face-down must reveal the song");
assert.equal(isFaceDown(null, null), false, "missing sensor data must stay blocked");

assert.ok(html.indexOf("window.__spotifyIframeApi") < html.indexOf("https://open.spotify.com/embed/iframe-api/v1"));
const uri = "spotify:track:test";
const listeners = {};
let plays = 0;
let destroyed = 0;
context.setSpotifyIframeApi({
  createController(host, options, done) {
    done({
      addListener(name, fn) { listeners[name] = fn; },
      loadUri() {}, resume() { plays++; }, pause() {}, destroy() { destroyed++; }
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
for (const automatic of [false, true]) {
  navigator.userAgent = automatic ? "FxiOS iPhone" : "iPhone";
  run('activeSong = { spotify_id: "test" }');
  const before = plays;
  context.showTurnScreen();
  update(0, { isPaused: true });
  checkTurn(false);
  assert.equal(plays, before + Number(automatic));
  if (!automatic) node("turn-ready-button").events.click();
  assert.equal(plays, before + 1);
  update(START_MS);
  update(PROGRESS_MS, { playingURI: "spotify:track:other" });
  update(START_MS);
  checkTurn(false);
  update(PROGRESS_MS, { isBuffering: true });
  update(RESUMED_MS);
  checkTurn(false);
  update(AFTER_RESUME_MS);
  checkTurn(true);
  update(AFTER_RESUME_MS);
  timers.get(run("spotifyProgressTimer"))();
  checkTurn(false);
  update(RESUMED_MS);
  update(AFTER_RESUME_MS);
  checkTurn(true);
  update(AFTER_RESUME_MS + 10, { isPaused: true });
  checkTurn(false);
  context.handleOrientation({ beta: 175, gamma: 0 });
  checkTurn(false);
  const beforeRetry = plays;
  timers.get(run("spotifyStartTimer"))();
  checkTurn(false);
  assert(node("turn-ready-button").classList.contains("hidden"));
  update(0, { isPaused: true });
  assert.equal(plays, beforeRetry + 1);
  update(START_MS);
  checkTurn(false);
  update(PROGRESS_MS);
  assert.equal(node("screen-resolve").classList.contains("hidden"), false);
  assert(!events.has("deviceorientation"));
  assert.equal(run("spotifyStartTimer"), null);
  context.resetResolveView();

  run('activeSong = { spotify_id: "test" }');
  const baseline = plays;
  const previousDestroyed = destroyed;
  const staleUpdate = listeners.playback_update;
  context.showTurnScreen();
  if (!automatic) node("turn-ready-button").events.click();
  for (let attempt = 1; attempt <= SPOTIFY_MAX_ATTEMPTS; attempt++) {
    update(0, { isBuffering: true });
    assert.equal(plays, baseline + attempt);
    checkTurn(false);
    assert(node("turn-rescan-button").classList.contains("hidden"));
    timers.get(run("spotifyStartTimer"))();
    if (destroyed > previousDestroyed) {
      for (const position of [START_MS, PROGRESS_MS]) {
        staleUpdate({ data: { playingURI: uri, position, isPaused: false, isBuffering: false } });
      }
      checkTurn(false);
    }
  }
  update(START_MS);
  update(PROGRESS_MS);
  checkTurn(false);
  assert.equal(node("turn-status").textContent, "Problemy z Spotify...");
  assert.equal(node("turn-rescan-button").classList.contains("hidden"), false);
  assert.equal(run("spotifyStartTimer"), null);
  assert.equal(run("pendingSpotifyUri"), null);
  assert(destroyed > previousDestroyed);
  assert(!events.has("deviceorientation"));
  context.resetResolveView();
}

run('activeSong = { spotify_id: "test" }');
context.showTurnScreen();
update(START_MS);
update(PROGRESS_MS);
timers.get(run("turnFallbackTimer"))();
assert.equal(node("turn-rescan-button").classList.contains("hidden"), false);
assert(!events.has("deviceorientation"));
context.showTurnScreen();
update(START_MS);
update(PROGRESS_MS);
document.hidden = true;
events.get("visibilitychange")();
assert(!events.has("deviceorientation"));
assert.equal(run("spotifyProgressTimer"), null);
assert.equal(run("pendingSpotifyUri"), null);
checkTurn(false);
document.hidden = false;
events.get("visibilitychange")();
node("turn-ready-button").events.click();
assert(events.has("deviceorientation"));
context.resetResolveView();

async function checkScanner() {
  let stops = 0;
  window.jsQR = () => null;
  navigator.mediaDevices = { getUserMedia: async () => ({ getTracks: () => [{ stop() { stops++; } }] }) };
  node("scanner-video").play = async () => {};
  run('packs = [{file:"test.json"}]; songPool.set("1965_1", [{spotify_id:"test"}])');
  await context.openScanner();
  let finishDelay;
  context.pause = () => new Promise(resolve => { finishDelay = resolve; });
  const pendingScan = context.onScanSuccess("hitsterexp:1965_1");
  await Promise.resolve();
  node("scanner-close-button").events.click();
  finishDelay();
  await pendingScan;
  assert.equal(stops, 1);
  assert.equal(run("currentScreen"), "home");
  assert.equal(run("activeSong"), null);
  assert.equal(run("songQueues.size"), 0);

  await context.openScanner();
  document.hidden = true;
  events.get("visibilitychange")();
  assert.equal(stops, 2);
  assert.equal(node("scanner-video").srcObject, null);
  document.hidden = false;
  events.get("visibilitychange")();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(run("scannerState"), "scanning");
  context.stopScanner();
}

async function checkBlockedStorage() {
  run("packs = []");
  const blocked = () => { throw new Error("Storage blocked"); };
  context.localStorage = { getItem: blocked, setItem: blocked };
  context.fetch = async path => ({
    ok: true,
    json: async () => path === "songs/packs.json"
      ? [{ file: "a.json" }, { file: "b.json" }]
      : [{ qr_code_id: "1965_1", songs: [{ collab: "TRUE" }] }]
  });
  await context.loadPacks();
  assert.deepEqual([...run("selectedPackFiles")], ["a.json", "b.json"]);
  node("packs-list").querySelectorAll = () => [{ value: "b.json" }];
  await node("save-options-button").events.click();
  assert.deepEqual([...run("selectedPackFiles")], ["b.json"]);
  assert.equal(run('songPool.get("1965_1")[0].collab'), true);
  assert.equal(run("currentScreen"), "home");
}

checkScanner().then(checkBlockedStorage).then(() => console.log("Scanner, playback, retry, sensor and storage checks passed"));
