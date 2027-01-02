const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  context, run, node, navigator, timers, delays, spotify, listeners, update, checkTurn, START_MS, PROGRESS_MS
} = require("./test_helpers");

function checkBingoDraws() {
  const game = context.newBingoGame();
  const math = run("Math");
  const random = math.random;
  try {
    math.random = () => 0;
    for (let i = 0; i < 12; i++) {
      const round = context.drawBingoRound(game);
      assert.equal(round.joker, i === 5 || i === 11);
      context.completeBingoRound(game, round, 1985);
      assert.equal(game.colors[0], 0.25);
      assert.equal(game.categories[0], 0.25);
      assert.equal(game.categories[1], Math.min(1.5, 1 + (i + 1) * 0.25));
    }
    game.sinceJoker = 5;
    math.random = () => 0.05;
    assert(!context.drawBingoRound(game).joker);
    math.random = () => 0.049;
    assert(context.drawBingoRound(game).joker);
    const draw = (slot, variation, previousYear = null) => {
      const rolls = [0.99, (slot + 0.5) / 6, variation];
      math.random = () => rolls.shift();
      return context.drawBingoRound({ ...context.newBingoGame(), previousYear });
    };
    for (const slot of [0, 1]) {
      assert.equal(draw(slot, 0).detail, "± 2 lata");
      assert.equal(draw(slot, 0.99).detail, "± 5 lat");
      for (let year = 2; year <= 5; year++) {
        assert.equal(draw(slot, (year - 2) / 4).clip, `year_${year}`);
      }
    }
    assert.equal(draw(2, 0).clip, "before_2k");
    assert.equal(draw(2, 0, 1985).clip, "before_song");
    assert.deepEqual([3, 4, 5].map(slot => draw(slot).clip), ["solo", "decade", "words"]);
    assert.equal(draw(2, 0).detail, "roku 2000?");
    assert.match(draw(2, 0, 1985).detail, /1985/);
    assert.equal(draw(2, 0.5, 1985).detail, "roku 2000?");
    assert.equal(draw(3).title, "Singiel czy zespół?");
    assert.equal(draw(4).title, "Lata…");
    assert.equal(draw(5).title, "Długi tytuł");
  } finally {
    math.random = random;
  }
}
checkBingoDraws();

const files = fs.readdirSync(path.join(__dirname, "..", "audio"));
for (const name of ["Pink", "Yellow", "Green", "Blue", "Purple", "Category", "before_2k", "before_song",
  "year_2", "year_3", "year_4", "year_5", "solo", "decade", "words"]) {
  assert(files.includes(name + ".mp3"), name);
}

const clips = [];
context.Audio = class {
  play() { clips.push(this.src); return Promise.resolve(); }
  pause() { this.paused = true; }
};
run("bingo = newBingoGame()");
for (const slow of [false, true]) {
  const before = spotify.plays;
  clips.length = 0;
  navigator.userAgent = slow ? "iPhone" : "FxiOS iPhone";
  run('activeSong = { spotify_id: "test", year: 1998 }');
  context.showTurnScreen();
  const round = run("bingoRound");
  const voice = run("bingoVoice");
  const timer = run("bingoIntroTimer");
  assert(delays.get(timer) >= 4000);
  assert.equal(node("screen-turn").dataset.color, round.color);
  assert(!node("bingo-intro").classList.contains("hidden"));
  assert.equal(node("bingo-title").textContent, round.title);
  if (slow) {
    timers.get(run("spotifyStartTimer"))();
    assert.equal(run("bingoRound"), round);
    assert.equal(run("bingoVoice"), voice);
  }
  listeners.ready();
  if (slow) node("turn-ready-button").events.click();
  checkTurn(false);
  assert.equal(clips.length, 1);
  voice.onended();
  if (slow) timers.get(timer)();
  voice.onended();
  const color = round.color[0].toUpperCase() + round.color.slice(1);
  assert.deepEqual(clips, [`audio/${color}.mp3`, "audio/Category.mp3", `audio/${round.clip}.mp3`]);
  context.handleOrientation({ beta: 175, gamma: 0 });
  checkTurn(false);
  voice.onended();
  if (!slow) {
    checkTurn(false);
    timers.get(timer)();
  }
  checkTurn(true);
  assert(node("bingo-intro").classList.contains("hidden"));
  assert.equal(spotify.plays, before);
  context.handleOrientation({ beta: 175, gamma: 0 });
  assert.equal(spotify.plays, before + 1);
  update(START_MS);
  checkTurn(false);
  update(PROGRESS_MS);
  assert.equal(run("bingo.previousYear"), 1998);
  assert.equal(run("bingo.sinceJoker"), slow ? 2 : 1);
  assert.equal(node("screen-resolve").dataset.color, round.color);
  context.resetResolveView();
  assert.equal(node("screen-resolve").dataset.color, undefined);
}

function checkSlowConnection() {
  const before = spotify.plays;
  navigator.userAgent = "FxiOS iPhone";
  run('activeSong = { spotify_id: "test" }');
  context.showTurnScreen();
  const voice = run("bingoVoice");
  timers.get(run("bingoIntroTimer"))();
  for (let i = 0; i < 3; i++) voice.onended();
  checkTurn(false);
  assert(!node("bingo-intro").classList.contains("hidden"));
  listeners.ready();
  checkTurn(true);
  assert.equal(spotify.plays, before);
  context.resetResolveView();
}
checkSlowConnection();

async function checkBlockedVoice() {
  const before = spotify.plays;
  context.Audio.prototype.play = () => Promise.reject({ name: "NotAllowedError" });
  run('activeSong = { spotify_id: "test" }');
  context.showTurnScreen();
  const voice = run("bingoVoice");
  await Promise.resolve();
  listeners.ready();
  assert.equal(node("turn-ready-button").textContent, "ODTWÓRZ ZAPOWIEDŹ");
  voice.play = () => Promise.resolve();
  node("turn-ready-button").events.click();
  timers.get(run("bingoIntroTimer"))();
  checkTurn(false);
  const stale = voice.onended;
  context.suspendGame();
  stale();
  assert(voice.paused);
  assert.equal(run("bingoVoice"), null);
  assert.equal(spotify.plays, before);
}

checkBlockedVoice().then(() => console.log("Bingo draw, narration and playback checks passed"));
