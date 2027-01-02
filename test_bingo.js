const assert = require("node:assert/strict");
const {
  context, run, node, navigator, timers, update, checkTurn, START_MS, PROGRESS_MS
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
    }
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

run("bingo = newBingoGame()");
assert.equal(run("BINGO_INTRO_MS"), 4000);
for (const slow of [false, true]) {
  navigator.userAgent = slow ? "iPhone" : "FxiOS iPhone";
  run('activeSong = { spotify_id: "test", year: 1998 }');
  context.showTurnScreen();
  const round = run("bingoRound");
  assert.equal(node("screen-turn").dataset.color, round.color);
  assert(!node("bingo-intro").classList.contains("hidden"));
  assert.equal(node("bingo-title").textContent, round.title);
  if (slow) {
    assert(!node("turn-ready-button").classList.contains("hidden"));
    timers.get(run("bingoIntroTimer"))();
    checkTurn(false);
    node("turn-ready-button").events.click();
    assert.equal(run("bingoIntroTimer"), null);
    timers.get(run("spotifyStartTimer"))();
    assert.equal(run("bingoRound"), round);
    assert(!node("bingo-intro").classList.contains("hidden"));
  }
  update(START_MS);
  update(PROGRESS_MS);
  if (!slow) {
    context.handleOrientation({ beta: 175, gamma: 0 });
    checkTurn(false);
    assert.equal(run("bingo.sinceJoker"), 0);
    context.handleOrientation({ beta: 90, gamma: 0 });
    timers.get(run("bingoIntroTimer"))();
  }
  checkTurn(true);
  assert(node("bingo-intro").classList.contains("hidden"));
  context.handleOrientation({ beta: 175, gamma: 0 });
  assert.equal(run("bingo.previousYear"), 1998);
  assert.equal(run("bingo.sinceJoker"), slow ? 2 : 1);
  assert.equal(node("screen-resolve").dataset.color, round.color);
  context.resetResolveView();
  assert.equal(node("screen-resolve").dataset.color, undefined);
}
console.log("Bingo draw and playback checks passed");
