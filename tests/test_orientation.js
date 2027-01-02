const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  context, run, node, window, navigator, document, timers, events,
  spotify, listeners, uri, update, checkTurn, START_MS, PROGRESS_MS
} = require("./test_helpers");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const SPOTIFY_MAX_ATTEMPTS = run("SPOTIFY_MAX_ATTEMPTS");
const RESUMED_MS = 300;
const AFTER_RESUME_MS = 500;
const isFaceDown = context.isFaceDown;
assert.equal(isFaceDown(90, 0), false, "upright scanning must not reveal the song");
assert.equal(isFaceDown(175, 5), true, "face-down must reveal the song");
assert.equal(isFaceDown(null, null), false, "missing sensor data must stay blocked");

assert.ok(html.indexOf("window.__spotifyIframeApi") < html.indexOf("https://open.spotify.com/embed/iframe-api/v1"));

const flip = () => context.handleOrientation({ beta: 175, gamma: 0 });
for (const automatic of [false, true]) {
  navigator.userAgent = automatic ? "FxiOS iPhone" : "iPhone";
  run('activeSong = { spotify_id: "test" }');
  const before = spotify.plays;
  context.showTurnScreen();
  checkTurn(false);
  update(0, { playingURI: "spotify:track:other", isPaused: true });
  checkTurn(false);
  if (automatic) listeners.ready();
  else {
    update(0, { isPaused: true });
    checkTurn(false);
    node("turn-ready-button").events.click();
  }
  checkTurn(true);
  context.handleOrientation({ beta: 90, gamma: 0 });
  assert.equal(spotify.plays, before);
  flip();
  flip();
  assert.equal(spotify.plays, before + 1);
  checkTurn(false);
  update(START_MS);
  update(PROGRESS_MS, { playingURI: "spotify:track:other" });
  update(START_MS);
  checkTurn(false);
  update(PROGRESS_MS, { isBuffering: true });
  update(RESUMED_MS);
  checkTurn(false);
  update(AFTER_RESUME_MS);
  assert.equal(run("currentScreen"), "resolve");
  assert(!events.has("deviceorientation"));
  assert.equal(run("spotifyStartTimer"), null);
  context.resetResolveView();

  run('activeSong = { spotify_id: "test" }');
  const baseline = spotify.plays;
  const previousDestroyed = spotify.destroyed;
  context.showTurnScreen();
  for (let attempt = 1; attempt <= SPOTIFY_MAX_ATTEMPTS; attempt++) {
    const stale = { ...listeners };
    listeners.ready();
    if (attempt === 1) {
      if (!automatic) node("turn-ready-button").events.click();
      flip();
    }
    update(0, { isBuffering: true });
    assert.equal(spotify.plays, baseline + attempt);
    checkTurn(false);
    assert(node("turn-rescan-button").classList.contains("hidden"));
    timers.get(run("spotifyStartTimer"))();
    assert.equal(spotify.destroyed, previousDestroyed + attempt);
    stale.ready();
    for (const position of [START_MS, PROGRESS_MS]) {
      stale.playback_update({ data: { playingURI: uri, position, isPaused: false, isBuffering: false } });
    }
    checkTurn(false);
  }
  assert.equal(node("turn-status").textContent, "Problemy z Spotify...");
  assert(!node("turn-rescan-button").classList.contains("hidden"));
  assert.equal(run("spotifyStartTimer"), null);
  assert.equal(run("pendingSpotifyUri"), null);
  assert(!events.has("deviceorientation"));
  context.resetResolveView();
}

run('activeSong = { spotify_id: "test" }');
const before = spotify.plays;
context.showTurnScreen();
listeners.ready();
timers.get(run("turnFallbackTimer"))();
assert.equal(spotify.plays, before);
assert(!node("turn-rescan-button").classList.contains("hidden"));
assert(!events.has("deviceorientation"));
context.showTurnScreen();
listeners.ready();
document.hidden = true;
events.get("visibilitychange")();
assert(!events.has("deviceorientation"));
assert.equal(run("pendingSpotifyUri"), null);
checkTurn(false);
document.hidden = false;
events.get("visibilitychange")();
node("turn-ready-button").events.click();
listeners.ready();
assert(events.has("deviceorientation"));
assert.equal(spotify.plays, before);
context.resetResolveView();

navigator.userAgent = "Firefox desktop";
run('activeSong = { spotify_id: "test" }');
context.showTurnScreen();
listeners.ready();
assert.equal(spotify.plays, before);
timers.get(run("turnFallbackTimer"))();
assert.equal(spotify.plays, before + 1);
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
