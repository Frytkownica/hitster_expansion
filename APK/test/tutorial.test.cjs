const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const assets = path.join(__dirname, "../app/src/main/assets");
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
assert.equal(node("tutorial-audio").src, "tutorial/01.mp3");
assert.equal(node("tutorial-progress").textContent, "1 / 13");
node("tutorial-audio").events.ended();
assert.equal(node("tutorial-audio").src, "tutorial/02.mp3");
for (let index = 3; index <= 13; index++) {
  node("tutorial-next-button").events.click();
  assert.equal(node("tutorial-audio").src, `tutorial/${String(index).padStart(2, "0")}.mp3`);
}
assert.equal(node("tutorial-progress").textContent, "13 / 13");
assert(node("tutorial-bubble").classList.contains("hidden"));
assert(!node("tutorial-scan-button").classList.contains("hidden"));
node("tutorial-audio").events.ended();
assert.equal(node("tutorial-progress").textContent, "13 / 13");
for (let index = 1; index <= 13; index++) {
  assert(fs.existsSync(path.join(assets, "tutorial", `${String(index).padStart(2, "0")}.mp3`)));
}
console.log("Tutorial steps and audio assets: OK");
