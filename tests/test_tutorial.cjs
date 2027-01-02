const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const assets = path.resolve(__dirname, "..");
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) {
    const classes = new Set(id === "screen-home" ? [] : ["hidden"]);
    nodes.set(id, {
      events: {}, dataset: {}, textContent: "", innerHTML: "", src: "",
      classList: {
        contains: (name) => classes.has(name),
        toggle: (name, enabled) => enabled ? classes.add(name) : classes.delete(name)
      },
      addEventListener(name, callback) { this.events[name] = callback; },
      pause() {}, play() { return Promise.resolve(); }
    });
  }
  return nodes.get(id);
}

const document = { getElementById: node, addEventListener() {} };
const window = { addEventListener() {}, requestAnimationFrame() { return 1; }, cancelAnimationFrame() {} };
vm.runInNewContext(fs.readFileSync(path.join(assets, "app.js"), "utf8"), { document, window, console });

node("open-tutorial-button").events.click();
node("tutorial-audio").events.error();
assert(!node("tutorial-audio").controls);
assert(!node("tutorial-resume").classList.contains("hidden"));
node("tutorial-resume").events.click();
assert(node("tutorial-resume").classList.contains("hidden"));
node("tutorial-audio").events.play();
assert(node("tutorial-stage").classList.contains("is-speaking"));
node("tutorial-audio").events.pause();
assert(!node("tutorial-stage").classList.contains("is-speaking"));
assert.equal(node("tutorial-audio").src, "tutorial/01.mp3");
assert.equal(node("tutorial-progress").textContent, "1 / 13");
node("tutorial-audio").events.ended();
assert.equal(node("tutorial-audio").src, "tutorial/02.mp3");
node("tutorial-back-button").events.click();
assert.equal(node("tutorial-audio").src, "tutorial/01.mp3");
node("tutorial-back-button").events.click();
assert(!node("screen-pack-info").classList.contains("hidden"));
node("open-tutorial-button").events.click();
for (let index = 2; index <= 13; index++) {
  node("tutorial-forward-button").events.click();
  assert.equal(node("tutorial-audio").src, `tutorial/${String(index).padStart(2, "0")}.mp3`);
  if (index === 3) assert.match(node("tutorial-scene").innerHTML, /demo-token-stack/);
  if (index === 4) {
    assert.match(node("tutorial-scene").innerHTML, /demo-back-stack/);
    assert.match(node("tutorial-scene").innerHTML, /demo-scan-beam/);
  }
  if (index === 5) {
    assert.equal((node("tutorial-scene").innerHTML.match(/demo-unknown/g) || []).length, 2);
    assert.match(node("tutorial-scene").innerHTML, /demo-placement-row/);
  }
  if (index === 6) assert.match(node("tutorial-scene").innerHTML, /demo-correct[\s\S]*demo-check[\s\S]*1985[\s\S]*demo-wrong[\s\S]*demo-discard/);
  if (index === 11) {
    assert.equal((node("tutorial-scene").innerHTML.match(/hitster-token\.svg/g) || []).length, 3);
    assert.match(node("tutorial-scene").innerHTML, /demo-card-drop/);
    assert.doesNotMatch(node("tutorial-scene").innerHTML, /OŚ CZASU/);
  }
  if (index === 12) assert.match(node("tutorial-scene").innerHTML, /10 ×[\s\S]*1985[\s\S]*★/);
}
assert.equal(node("tutorial-progress").textContent, "13 / 13");
assert(node("tutorial-bubble").classList.contains("hidden"));
assert(!node("tutorial-footer").classList.contains("hidden"));
assert(node("tutorial-forward-button").disabled);
node("tutorial-audio").events.ended();
assert.equal(node("tutorial-progress").textContent, "13 / 13");
for (let index = 1; index <= 13; index++) {
  assert(fs.existsSync(path.join(assets, "tutorial", `${String(index).padStart(2, "0")}.mp3`)));
}
assert(fs.existsSync(path.join(assets, "tutorial/card-back.png")));
assert(fs.existsSync(path.join(assets, "tutorial/hitster-token.svg")));
console.log("Tutorial steps and audio assets: OK");
