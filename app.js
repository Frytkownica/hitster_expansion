const PREFIX = "hitsterexp:";
const PACKS_FILE = "songs/packs.json";
const SELECTED_PACKS_KEY = "hitsterexp:selected-packs";
const TURN_FALLBACK_MS = 4500;
const SPOTIFY_START_TIMEOUT_MS = 8000;
const SPOTIFY_MAX_ATTEMPTS = 5;
const VOICE_CLIP_TIMEOUT_MS = 10000;
const BINGO_INTRO_MS = 4000;
const BINGO_COLORS = { pink: "Różowy", yellow: "Żółty", green: "Zielony", blue: "Niebieski", purple: "Fioletowy" };
const BINGO_CATEGORIES = ["year1", "year2", "before", "artist", "decade", "title"];

const screens = {
  home: document.getElementById("screen-home"),
  options: document.getElementById("screen-options"),
  packInfo: document.getElementById("screen-pack-info"),
  tutorial: document.getElementById("screen-tutorial"),
  scanner: document.getElementById("screen-scanner"),
  turn: document.getElementById("screen-turn"),
  resolve: document.getElementById("screen-resolve")
};

const brandHitster = document.getElementById("brand-hitster");
const gameMode = document.getElementById("game-mode");
// Register the theme values once so CSS can interpolate gradient stops and colors.
if (window.CSS?.registerProperty) {
  const theme = getComputedStyle(document.documentElement);
  for (const name of theme.transitionProperty.split(/,\s*/)) {
    if (!name.startsWith("--")) continue;
    const initialValue = theme.getPropertyValue(name).trim();
    if (!initialValue) continue;
    const syntax = name === "--accent-rgb" ? "<number>#" : initialValue.endsWith("%") ? "<percentage>" : "<color>";
    CSS.registerProperty({ name, syntax, inherits: true, initialValue });
  }
}

function setGameMode(bingo) {
  const slider = gameMode.closest(".mode-slider");
  gameMode.value = bingo ? "1" : "0";
  slider.dataset.mode = bingo ? "bingo" : "classic";
  document.documentElement.dataset.gameMode = slider.dataset.mode;
  slider.querySelector(".mode-caption").textContent = bingo ? "Bingo!" : "Classic";
  gameMode.setAttribute("aria-valuetext", bingo ? "Bingo!" : "Classic");
}

let modeSwipe = null;
gameMode.addEventListener("input", () => setGameMode(gameMode.value === "1"));
gameMode.addEventListener("pointerdown", event => {
  if (!event.isPrimary || event.button !== 0) return;
  event.preventDefault();
  const slider = gameMode.closest(".mode-slider");
  modeSwipe = { id: event.pointerId, x: event.clientX, start: Number(gameMode.value), width: slider.clientWidth };
  slider.style.setProperty("--sweep-progress", modeSwipe.start);
  slider.classList.add("is-dragging");
  gameMode.focus({ preventScroll: true });
  gameMode.setPointerCapture(event.pointerId);
});
gameMode.addEventListener("pointermove", event => {
  if (!modeSwipe || event.pointerId !== modeSwipe.id || !modeSwipe.width) return;
  const slider = gameMode.closest(".mode-slider");
  const delta = (event.clientX - modeSwipe.x) / modeSwipe.width;
  const progress = Math.max(0, Math.min(1, modeSwipe.start + delta));
  const crossed = modeSwipe.start ? delta <= -0.3 : delta >= 0.3;
  slider.style.setProperty("--sweep-progress", progress);
  setGameMode(crossed ? !modeSwipe.start : !!modeSwipe.start);
});
function finishModeSwipe(event, cancelled = false) {
  if (!modeSwipe || event.pointerId !== modeSwipe.id) return;
  const slider = gameMode.closest(".mode-slider");
  if (cancelled) setGameMode(!!modeSwipe.start);
  modeSwipe = null;
  slider.classList.remove("is-dragging");
  slider.style.removeProperty("--sweep-progress");
}
gameMode.addEventListener("pointerup", event => finishModeSwipe(event));
gameMode.addEventListener("pointercancel", event => finishModeSwipe(event, true));
gameMode.addEventListener("lostpointercapture", event => finishModeSwipe(event, true));
const playNowButton = document.getElementById("play-now-button");
const optionsButton = document.getElementById("options-button");
const optionsCloseButton = document.getElementById("options-close-button");
const saveOptionsButton = document.getElementById("save-options-button");
const packsList = document.getElementById("packs-list");
const packInfoBackButton = document.getElementById("pack-info-back-button");
const openTutorialButton = document.getElementById("open-tutorial-button");
const startScanButton = document.getElementById("start-scan-button");
const tutorialBackButton = document.getElementById("tutorial-back-button");
const tutorialForwardButton = document.getElementById("tutorial-forward-button");
const tutorialProgress = document.getElementById("tutorial-progress");
const tutorialStage = document.getElementById("tutorial-stage");
const tutorialScene = document.getElementById("tutorial-scene");
const tutorialBubble = document.getElementById("tutorial-bubble");
const tutorialText = document.getElementById("tutorial-text");
const tutorialFooter = document.getElementById("tutorial-footer");
const tutorialScanButton = document.getElementById("tutorial-scan-button");
const tutorialAudio = document.getElementById("tutorial-audio");
const selectedYears = document.getElementById("selected-years");
const selectedSets = document.getElementById("selected-sets");
const scannerCloseButton = document.getElementById("scanner-close-button");
const scannerFrame = document.getElementById("scanner-frame");
const scannerStatus = document.getElementById("scanner-status");
const scannerError = document.getElementById("scanner-error");
const scannerVideo = document.getElementById("scanner-video");
const scannerCanvas = document.getElementById("scanner-canvas");
const turnPhone = document.getElementById("turn-phone");
const bingoIntro = document.getElementById("bingo-intro");
const turnSensorError = document.getElementById("turn-sensor-error");
const turnSensorRetryButton = document.getElementById("turn-sensor-retry-button");
const turnStatus = document.getElementById("turn-status");
const turnRescanButton = document.getElementById("turn-rescan-button");
const turnReadyButton = document.getElementById("turn-ready-button");
const nextCardButton = document.getElementById("next-card-button");
const resolveStopButton = document.getElementById("resolve-stop-button");
const resolveArtist = document.getElementById("resolve-artist");
const resolveYear = document.getElementById("resolve-year");
const resolveTitle = document.getElementById("resolve-title");
const collabIndicator = document.getElementById("collab-indicator");
const spotifyAutoplayHost = document.getElementById("spotify-autoplay-host");

let scannerStream = null;
let scannerState = "idle";
let scannerSession = 0;
let currentScreen = "home";
let scannerRaf = 0;
let lastScanAt = 0;
let activeSong = null;
let bingo = null;
let bingoRound = null;
let bingoIntroTimer = null;
let bingoVoice = null;
let voiceTimer = null;
let voiceNeedsTap = false;
let turnFallbackTimer = null;
let spotifyStartTimer = null;
let faceDown = null;
let spotifyIframeApi = null;
let spotifyController = null;
let controllerGeneration = 0;
let playbackState = "idle";
let spotifyAttempt = 0;
let turnArmed = false;
let pendingSpotifyUri = null;
let spotifyPosition = null;
let fitRaf = 0;
let scannerFoundTimer = 0;
let packs = [];
let selectedPackFiles = [];
let songPool = new Map();
let songQueues = new Map();
let tutorialIndex = 0;
const tutorialResume = document.getElementById("tutorial-resume");

const demoBack = '<img class="demo-card demo-back" src="tutorial/card-back.png" alt="">';
const demoToken = '<img class="demo-token" src="tutorial/hitster-token.svg" alt="">';
const demoPhone = '<div class="turn-phone demo-turn-phone"><div class="phone-glow"></div><div class="phone-frame"><span class="phone-notch"></span><span class="phone-side side-left side-left-up"></span><span class="phone-side side-left side-left-down"></span><span class="phone-side side-right side-right-main"></span><span class="phone-camera"></span></div><span class="demo-scan-beam"></span><span class="note note-main">♪</span><span class="note note-small">♫</span><span class="note note-tiny">♪</span></div>';

const tutorialSteps = [
  { text: "Witajcie w Hitsterze! Przed wami talia wybranych piosenek i jedno pytanie: kiedy to leciało? Bez zerkania w datę, spryciarze.", scene: `<div class="demo-back-stack">${demoBack}${demoBack}${demoBack}</div><div class="demo-note">♫</div><div class="demo-question">?</div>` },
  { text: "Ułóżcie karty w stos. Każdy dostaje jedną kartę odkrytą — jej data to początek waszej muzycznej osi czasu.", scene: `<div class="demo-back-stack">${demoBack}${demoBack}${demoBack}</div><div class="demo-arrow">➜</div><div class="demo-card demo-revealed">1985</div>` },
  { text: "Do tego każdy bierze jeden żeton Hitster z puli.", scene: `<div class="demo-token-stack">${demoToken}${demoToken}${demoToken}</div><div class="demo-arrow">➜</div>${demoToken}` },
  { text: "Gracz bierze wierzchnią kartę ze stosu i ją skanuje. Potem odwraca telefon ekranem do dołu i zaczyna grać fragment piosenki. Słuchając, kładzie zakrytą kartę tam, gdzie jego zdaniem pasuje wśród już odkrytych kart.", scene: `<div class="demo-back-stack">${demoBack}${demoBack}${demoBack}</div>${demoPhone}${demoBack}` },
  { text: "Na początku wybór jest prosty: przed pierwszą kartą albo po niej. Później robi się ciekawiej!", scene: `<div class="demo-placement">${demoBack}<div class="demo-placement-row"><div class="demo-card demo-unknown">?</div><div class="demo-card demo-revealed">1985</div><div class="demo-card demo-unknown">?</div></div></div>` },
  { text: "Po odsłuchaniu odkrywacie kartę i sprawdzacie datę. Trafiła na właściwe miejsce? Zostaje. Nie trafiła? Ląduje na stosie kart odrzuconych.", scene: '<div class="demo-results"><div class="demo-result"><div class="demo-card demo-correct">1978</div><div class="demo-check">✓</div></div><div class="demo-card demo-revealed">1985</div><div class="demo-result"><div class="demo-card demo-wrong">1978</div><div class="demo-discard">✕</div></div></div>' },
  { text: "W czasie słuchania każdy może krzyknąć „Hitster!” i podać tytuł piosenki lub wykonawcę.", scene: '<div class="demo-note">♫</div><div class="demo-shout">HITSTER!</div>' },
  { text: "Ktoś uważa, że to błędna odpowiedź? Też krzyczy „Hitster” i poprawia poprzednika.", scene: '<div class="demo-shout">HITSTER!</div><div class="demo-shout demo-correction">HITSTER!</div>' },
  { text: "Za trafną odpowiedź bierzesz żeton z puli; za błędną oddajesz jeden.", scene: `<div class="demo-plus">+1</div>${demoToken}<div class="demo-minus">−1</div>` },
  { text: "Nie masz żetonu? Za pomyłkę nic się nie dzieje — poza krótką chwilą muzycznego wstydu.", scene: '<div class="demo-empty-token">0</div><div class="demo-shrug">¯\\_(ツ)_/¯</div>' },
  { text: "Gdy uzbierasz cztery żetony, oddajesz trzy i bierzesz jedną odrzuconą kartę, jeśli jakaś jest. Jeśli nie, bierzesz kartę z wierzchu talii i odkrywasz ją. Bierzesz kartę i prawidłowo dokładasz do swojej osi czasu.", scene: `<div class="demo-exchange"><div class="demo-card demo-revealed demo-card-drop">1992</div><div class="demo-discard-tokens">${demoToken}${demoToken}${demoToken}</div></div>` },
  { text: "Kto pierwszy dołoży dziesiątą kartę, wygrywa!", scene: '<div class="demo-win-count"><strong>10 ×</strong><div class="demo-card demo-revealed">1985</div></div><div class="demo-winner">★</div>' },
  { text: "A teraz telefon w dół, uszy w górę — gramy!", scene: '<div class="demo-good-luck">POWODZENIA!</div>' }
];


function setSpotifyIframeApi(IFrameAPI) {
  spotifyIframeApi = IFrameAPI;
  if (playbackState === "connecting") {
    createSpotifyController(pendingSpotifyUri);
  }
}

window.onSpotifyIframeApiReady = setSpotifyIframeApi;
if (window.__spotifyIframeApi) {
  setSpotifyIframeApi(window.__spotifyIframeApi);
}

playNowButton.addEventListener("click", async () => {
  try {
    await prepareSelectedPacks();
    renderPackInfo();
    showScreen("packInfo");
  } catch (error) {
    alert(error.message || "Nie udało się wczytać rozszerzeń.");
  }
});

optionsButton.addEventListener("click", async () => {
  try {
    await loadPacks();
    renderOptions();
    showScreen("options");
  } catch (error) {
    alert(error.message || "Nie udało się wczytać rozszerzeń.");
  }
});

optionsCloseButton.addEventListener("click", () => {
  showScreen("home");
});

saveOptionsButton.addEventListener("click", async () => {
  selectedPackFiles = getCheckedPackFiles();
  if (!selectedPackFiles.length && packs.length) {
    selectedPackFiles = [packs[0].file];
  }
  try {
    await prepareSelectedPacks(true);
    try {
      localStorage.setItem(SELECTED_PACKS_KEY, JSON.stringify(selectedPackFiles));
    } catch {
      // The current selection remains usable when storage is disabled.
    }
    showScreen("home");
  } catch (error) {
    alert(error.message || "Nie udało się wczytać rozszerzeń.");
  }
});

packInfoBackButton.addEventListener("click", () => {
  showScreen("home");
});

openTutorialButton.addEventListener("click", () => {
  showScreen("tutorial");
  playTutorialStep(0);
});

tutorialBackButton.addEventListener("click", () => {
  if (tutorialIndex === 0) showScreen("packInfo");
  else playTutorialStep(tutorialIndex - 1);
});
tutorialForwardButton.addEventListener("click", () => playTutorialStep(tutorialIndex + 1));
tutorialAudio.addEventListener("play", () => tutorialStage.classList.toggle("is-speaking", true));
tutorialAudio.addEventListener("pause", () => tutorialStage.classList.toggle("is-speaking", false));
tutorialAudio.addEventListener("ended", () => {
  tutorialStage.classList.toggle("is-speaking", false);
  if (currentScreen !== "tutorial" || document.hidden) return;
  if (tutorialIndex < tutorialSteps.length - 1) playTutorialStep(tutorialIndex + 1);
});
tutorialAudio.addEventListener("error", () => {
  tutorialResume.classList.toggle("hidden", false);
});
tutorialResume.addEventListener("click", playNarration);
function playNarration() {
  const index = tutorialIndex;
  tutorialResume.classList.toggle("hidden", true);
  tutorialAudio.play().catch(() => {
    if (index === tutorialIndex) tutorialResume.classList.toggle("hidden", false);
  });
}

function suspendGame() {
  if (currentScreen === "tutorial" && !tutorialAudio.ended) {
    tutorialAudio.pause();
    tutorialResume.classList.toggle("hidden", false);
  }
  if (currentScreen === "scanner") stopScanner();
  if (currentScreen === "turn" && !["error", "idle"].includes(playbackState)) {
    stopSpotifyPreview();
    endTurnTracking();
    turnStatus.textContent = "GRA WSTRZYMANA";
    turnReadyButton.textContent = "WZNÓW MUZYKĘ";
    turnReadyButton.classList.remove("hidden");
    turnRescanButton.classList.remove("hidden");
  }
  if (currentScreen === "resolve") stopSpotifyPreview();
}

function resumeScanner() {
  if (!document.hidden && currentScreen === "scanner") startScanner();
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) suspendGame();
  else resumeScanner();
});
window.addEventListener("pagehide", suspendGame);
window.addEventListener("pageshow", resumeScanner);

startScanButton.addEventListener("click", beginScan);
tutorialScanButton.addEventListener("click", beginScan);

async function beginScan() {
  const source = currentScreen;
  if (isMobileDevice() && !(await ensureOrientationAccess())) return;
  if (currentScreen !== source || document.hidden) return;
  bingo = gameMode.value === "1" ? newBingoGame() : null;
  await openScanner();
}

function playTutorialStep(index) {
  if (index >= tutorialSteps.length) return;
  tutorialAudio.pause();
  tutorialIndex = index;
  const step = tutorialSteps[index];
  tutorialProgress.textContent = `${index + 1} / ${tutorialSteps.length}`;
  tutorialText.textContent = step.text;
  tutorialStage.dataset.step = String(index + 1);
  tutorialScene.innerHTML = step.scene;
  tutorialBubble.classList.toggle("hidden", index === tutorialSteps.length - 1);
  tutorialFooter.classList.toggle("hidden", index !== tutorialSteps.length - 1);
  tutorialForwardButton.disabled = index === tutorialSteps.length - 1;
  tutorialAudio.src = `tutorial/${String(index + 1).padStart(2, "0")}.mp3`;
  playNarration();
}

turnSensorRetryButton.addEventListener("click", async () => {
  if (await ensureOrientationAccess()) {
    if (currentScreen === "turn" && !document.hidden) showTurnScreen();
  } else {
    showTurnSensorError();
  }
});

scannerCloseButton.addEventListener("click", () => {
  stopScanner();
  showScreen("home");
});

function scanNextCard() {
  resetResolveView();
  openScanner();
}
nextCardButton.addEventListener("click", scanNextCard);
turnRescanButton.addEventListener("click", scanNextCard);
resolveStopButton.addEventListener("click", stopSpotifyPreview);

function handleOrientation(event) {
  if (currentScreen !== "turn" || document.hidden) return;
  if (playbackState !== "waiting" && faceDown === null) return;
  if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
  faceDown = isFaceDown(event.beta, event.gamma);
  if (faceDown) startSpotifyAfterFlip();
}

turnReadyButton.addEventListener("click", requestTurnPlayback);

async function openScanner() {
  showScreen("scanner");
  showScannerError("");
  scannerStatus.textContent = "Nakieruj aparat na kod QR.";
  await startScanner();
}

async function startScanner() {
  if (scannerState !== "idle" || document.hidden) {
    return;
  }

  if (!getQrDecoder()) {
    showScannerError("Biblioteka skanera nie zaladowala sie poprawnie.");
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    showScannerError("Ta przegladarka nie udostepnia kamery.");
    return;
  }

  // stopScanner() bumps the session, so a start that resolves after Powrót shuts itself down.
  const session = ++scannerSession;
  scannerState = "starting";
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    if (session !== scannerSession) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    scannerStream = stream;
    scannerVideo.srcObject = stream;
    await scannerVideo.play();
    if (session !== scannerSession) {
      return;
    }
    scannerState = "scanning";
    scanCameraFrame();
  } catch (error) {
    if (session !== scannerSession) {
      return;
    }
    stopScanner();
    showScannerError(`Nie udało się uruchomić kamery: ${error.message || error}`);
  }
}

function stopScanner() {
  scannerSession += 1;
  scannerState = "idle";
  window.clearTimeout(scannerFoundTimer);
  scannerFrame.classList.remove("scanner-frame-found");
  window.cancelAnimationFrame(scannerRaf);
  scannerRaf = 0;
  scannerStream?.getTracks().forEach((track) => track.stop());
  scannerStream = null;
  scannerVideo.srcObject = null;
  scannerCanvas.width = 0;
  scannerCanvas.height = 0;
}

function scanCameraFrame(timestamp = 0) {
  if (scannerState === "idle") {
    return;
  }

  scannerRaf = window.requestAnimationFrame(scanCameraFrame);
  if (scannerState !== "scanning" || timestamp - lastScanAt < 100 || scannerVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }
  lastScanAt = timestamp;

  const width = scannerVideo.videoWidth;
  const height = scannerVideo.videoHeight;
  if (!width || !height) {
    return;
  }

  if (scannerCanvas.width !== width) scannerCanvas.width = width;
  if (scannerCanvas.height !== height) scannerCanvas.height = height;
  const context = scannerCanvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(scannerVideo, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  let code = null;
  try {
    code = getQrDecoder()(image.data, width, height, { inversionAttempts: "invertFirst" });
  } catch (error) {
    showScannerError(`Nie udalo sie odczytac obrazu z kamery: ${error.message || error}`);
    return;
  }
  if (code) {
    onScanSuccess(code.data);
  }
}

function getQrDecoder() {
  return typeof window.jsQR === "function" ? window.jsQR : window.jsQR?.default;
}

async function onScanSuccess(decodedText) {
  if (scannerState !== "scanning") {
    return;
  }

  const qrCodeId = parseQrCodeId(decodedText);
  if (!qrCodeId) {
    showScannerError(`Nieznany kod: ${decodedText}`);
    return;
  }

  const session = scannerSession;
  scannerState = "reading";
  scannerStatus.textContent = `Szukam utworu ${qrCodeId}...`;
  showScannerError("");
  flashScannerFound();

  try {
    await prepareSelectedPacks();
    if (session !== scannerSession) return;
    if (!songPool.get(qrCodeId)?.length) throw new Error("Zeskanuj inną kartę!");
    await pause(180);
    if (session !== scannerSession) return;
  } catch (error) {
    if (session !== scannerSession) return;
    scannerState = "scanning";
    showScannerError(error.message || "Nie udało się pobrać utworu.");
    return;
  }
  const song = drawSong(qrCodeId);
  stopScanner();
  activeSong = { ...song, collab: !!bingo && song.collab };
  showTurnScreen();
}

function parseQrCodeId(value) {
  const trimmed = (value || "").trim();
  if (!trimmed.toLowerCase().startsWith(PREFIX)) {
    return "";
  }

  return trimmed.slice(PREFIX.length).trim();
}

function drawSong(qrCodeId) {
  const songs = songPool.get(qrCodeId);
  let queue = songQueues.get(qrCodeId);
  if (!queue?.length) {
    queue = [...songs];
    for (let index = queue.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [queue[index], queue[swapIndex]] = [queue[swapIndex], queue[index]];
    }
    songQueues.set(qrCodeId, queue);
  }

  return queue.pop();
}

async function loadPacks() {
  if (packs.length) {
    return;
  }

  const response = await fetch(PACKS_FILE, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error("Nie udało się wczytać listy rozszerzeń.");
  }

  packs = await response.json();
  if (!Array.isArray(packs)) {
    packs = [packs];
  }

  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(SELECTED_PACKS_KEY) || "null");
  } catch (_) {
    // Use all packs when preferences are unavailable or invalid.
  }
  // Drop saved files that no longer exist in packs.json (renamed or removed packs).
  const knownFiles = packs.map((pack) => pack.file);
  const validSaved = Array.isArray(saved) ? saved.filter((file) => knownFiles.includes(file)) : [];
  selectedPackFiles = validSaved.length ? validSaved : knownFiles;
}

async function prepareSelectedPacks(force = false) {
  if (!packs.length) {
    await loadPacks();
  }

  if (songPool.size && !force) {
    return;
  }

  // Build into a local map so a failed pack never leaves a half-filled pool behind;
  // an empty pool makes the next call retry the load.
  songPool = new Map();
  const selectedPacks = packs.filter((pack) => selectedPackFiles.includes(pack.file));
  const packCards = await Promise.all(selectedPacks.map(loadPackSongs));
  const pool = new Map();
  packCards.flat().forEach((card) => {
    const existing = pool.get(card.qr_code_id) || [];
    pool.set(card.qr_code_id, existing.concat(card.songs));
  });
  songPool = pool;
  songQueues = new Map();
}

async function loadPackSongs(pack) {
  const response = await fetch(`songs/${pack.file}`, { cache: "no-cache" });
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać ${pack.file}.`);
  }

  const cards = await response.json();
  if (!Array.isArray(cards)) {
    throw new Error(`Nieprawidłowy plik ${pack.file}.`);
  }
  for (const card of cards) {
    if (!Array.isArray(card.songs)) throw new Error(`Nieprawidłowa karta w ${pack.file}.`);
    for (const song of card.songs) song.collab = String(song.collab).trim().toLowerCase() === "true";
  }
  return cards;
}

function renderOptions() {
  packsList.innerHTML = "";
  packs.forEach((pack) => {
    const label = document.createElement("label");
    label.className = "pack-option";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = pack.file;
    input.checked = selectedPackFiles.includes(pack.file);

    const copy = document.createElement("span");
    const name = document.createElement("strong");
    name.textContent = `${pack.name} [${pack.songs} piosenek]`;
    const description = document.createElement("small");
    description.textContent = pack.description || "";
    copy.append(name, description);

    label.append(input, copy);
    packsList.append(label);
  });
}

function getCheckedPackFiles() {
  return [...packsList.querySelectorAll("input:checked")].map((input) => input.value);
}

function renderPackInfo() {
  const selectedPacks = packs.filter((pack) => selectedPackFiles.includes(pack.file));
  const minYear = Math.min(...selectedPacks.map((pack) => pack.years_min));
  const maxYear = Math.max(...selectedPacks.map((pack) => pack.years_max));
  const sets = [...new Set(selectedPacks.flatMap((pack) => pack.set || []))].sort();

  selectedYears.textContent = Number.isFinite(minYear) && Number.isFinite(maxYear) ? `${minYear}-${maxYear}` : "-";
  selectedSets.innerHTML = "";
  sets.forEach((set) => {
    const swatch = document.createElement("span");
    swatch.className = `set-swatch set-${set}`;
    swatch.textContent = set;
    selectedSets.append(swatch);
  });
}

function newBingoGame() {
  return {
    colors: Object.keys(BINGO_COLORS).map(() => 1),
    categories: BINGO_CATEGORIES.map(() => 1),
    sinceJoker: 0,
    previousYear: null
  };
}

function weightedIndex(weights) {
  let roll = Math.random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i];
    if (roll < 0) return i;
  }
  return weights.length - 1;
}

function drawBingoRound(game) {
  const colorIndex = weightedIndex(game.colors);
  const categoryIndex = weightedIndex(game.categories);
  const joker = game.sinceJoker >= 5 && Math.random() < 1 / 20;
  const round = { colorIndex, categoryIndex, joker, color: Object.keys(BINGO_COLORS)[colorIndex] };
  switch (BINGO_CATEGORIES[categoryIndex]) {
    case "year1":
    case "year2": {
      const years = 2 + Math.floor(Math.random() * 4);
      round.title = "Podaj rok";
      round.clip = `year_${years}`;
      round.detail = `± ${years} ${years === 5 ? "lat" : "lata"}`;
      break;
    }
    case "before": {
      const previous = game.previousYear && Math.random() < 0.5;
      round.title = "Przed czy po";
      round.clip = previous ? "before_song" : "before_2k";
      round.detail = previous
        ? `poprzedniej piosence (${game.previousYear})?` : "roku 2000?";
      break;
    }
    case "artist":
      round.clip = "solo";
      round.title = "Singiel czy zespół?";
      round.detail = "";
      break;
    case "decade":
      round.clip = "decade";
      round.title = "Lata…";
      round.detail = "Z której dekady jest ten utwór?";
      break;
    case "title":
      round.clip = "words";
      round.title = "Długi tytuł";
      round.detail = "Czy tytuł ma więcej niż dwa słowa?";
      break;
  }
  return round;
}

function completeBingoRound(game, round, year) {
  // Only revealed cards affect future draws. A picked slot recovers in three misses.
  for (const [weights, pick] of [[game.colors, round.colorIndex], [game.categories, round.categoryIndex]]) {
    weights.forEach((weight, i) => { weights[i] = i === pick ? 0.25 : Math.min(1.5, weight + 0.25); });
  }
  game.sinceJoker = round.joker ? 0 : game.sinceJoker + 1;
  game.previousYear = year;
}

function showBingoIntro() {
  document.getElementById("bingo-heading").textContent = bingoRound.joker ? "JOKER!" : "BINGO!";
  document.getElementById("bingo-color").textContent = BINGO_COLORS[bingoRound.color];
  document.getElementById("bingo-title").textContent = bingoRound.title;
  document.getElementById("bingo-detail").textContent = bingoRound.detail;
  bingoIntro.classList.remove("hidden");
  bingoIntroTimer = window.setTimeout(() => {
    bingoIntroTimer = null;
    promptForFlip();
  }, BINGO_INTRO_MS);

  const { color, clip } = bingoRound;
  const clips = [color[0].toUpperCase() + color.slice(1), "Category", clip];
  const voice = new Audio();
  bingoVoice = voice;
  function nextClip() {
    if (voice !== bingoVoice) return;
    if (clips.length) {
      voice.src = `audio/${clips.shift()}.mp3`;
      playBingoClip();
    } else {
      stopBingoVoice();
      promptForFlip();
    }
  }
  voice.onended = nextClip;
  voice.onerror = () => {
    if (voice === bingoVoice) showPlaybackError("BŁĄD ZAPOWIEDZI RÓŻY");
  };
  nextClip();
}

function playBingoClip() {
  const voice = bingoVoice;
  const src = voice.src;
  voiceNeedsTap = false;
  window.clearTimeout(voiceTimer);
  voiceTimer = window.setTimeout(voice.onerror, VOICE_CLIP_TIMEOUT_MS);
  voice.play().catch(error => {
    if (voice !== bingoVoice || voice.src !== src) return;
    if (error.name !== "NotAllowedError") return voice.onerror();
    window.clearTimeout(voiceTimer);
    voiceNeedsTap = true;
    turnReadyButton.textContent = "ODTWÓRZ ZAPOWIEDŹ";
    turnReadyButton.classList.remove("hidden");
  });
}

function stopBingoVoice() {
  window.clearTimeout(voiceTimer);
  voiceNeedsTap = false;
  if (!bingoVoice) return;
  bingoVoice.onended = bingoVoice.onerror = null;
  bingoVoice.pause();
  bingoVoice = null;
}

function showTurnScreen() {
  if (!activeSong || document.hidden) return;
  showScreen("turn");
  endTurnTracking();
  clearTurnSensorError();
  turnRescanButton.classList.add("hidden");
  turnReadyButton.classList.add("hidden");
  if (!activeSong.spotify_id) {
    showPlaybackError("BRAK NAGRANIA W SPOTIFY");
    return;
  }

  if (bingo && !bingoRound) {
    bingoRound = drawBingoRound(bingo);
    screens.turn.dataset.color = screens.resolve.dataset.color = bingoRound.color;
    document.getElementById("resolve-joker").classList.toggle("hidden", !bingoRound.joker);
  }
  if (bingoRound) showBingoIntro();
  turnArmed = isFirefoxBrowser();
  spotifyAttempt = 0;
  connectSpotify();
}

function requestTurnPlayback() {
  if (currentScreen !== "turn" || document.hidden || !activeSong?.spotify_id) return;
  if (playbackState === "idle") return showTurnScreen();
  turnReadyButton.classList.add("hidden");
  if (voiceNeedsTap) playBingoClip();
  if (playbackState === "ready") {
    activateSpotifyElement();
    turnArmed = true;
    promptForFlip();
  }
}

function connectSpotify() {
  playbackState = "connecting";
  pendingSpotifyUri = `spotify:track:${activeSong.spotify_id}`;
  spotifyAttempt++;
  turnStatus.textContent = "ŁĄCZENIE ZE SPOTIFY…";
  if (spotifyAttempt > 1) turnStatus.textContent += ` ${spotifyAttempt}/${SPOTIFY_MAX_ATTEMPTS}`;
  armSpotifyTimeout();
  if (!spotifyIframeApi && spotifyAttempt > 1) {
    const script = document.getElementById("spotify-api");
    const retry = document.createElement("script");
    retry.id = script.id;
    retry.src = script.src;
    script.replaceWith(retry);
  }
  createSpotifyController(pendingSpotifyUri);
}

function armSpotifyTimeout() {
  window.clearTimeout(spotifyStartTimer);
  spotifyStartTimer = window.setTimeout(() => {
    if (spotifyAttempt >= SPOTIFY_MAX_ATTEMPTS) {
      showPlaybackError("Problemy z Spotify...");
      return;
    }
    destroySpotifyController();
    connectSpotify();
  }, SPOTIFY_START_TIMEOUT_MS);
}

function showPlaybackError(message) {
  stopSpotifyPreview();
  endTurnTracking();
  playbackState = "error";
  turnStatus.textContent = message;
  turnReadyButton.classList.add("hidden");
  turnRescanButton.classList.remove("hidden");
}

function spotifyReady() {
  if (playbackState !== "connecting" || document.hidden) return;
  window.clearTimeout(spotifyStartTimer);
  spotifyStartTimer = null;
  playbackState = "ready";
  turnStatus.textContent = "SPOTIFY POŁĄCZONE";
  if (!turnArmed && !voiceNeedsTap) {
    turnReadyButton.textContent = "DALEJ";
    turnReadyButton.classList.remove("hidden");
  }
  promptForFlip();
}

function promptForFlip() {
  if (playbackState !== "ready" || !turnArmed || bingoIntroTimer !== null || bingoVoice || document.hidden) return;
  playbackState = "waiting";
  bingoIntro.classList.add("hidden");
  if (faceDown) return startSpotifyAfterFlip();
  turnStatus.textContent = "ODWRÓĆ TELEFON";
  turnPhone.classList.add("turn-phone-active");
  if (isMobileDevice()) window.addEventListener("deviceorientation", handleOrientation);
  turnFallbackTimer = window.setTimeout(() => {
    if (!isMobileDevice()) startSpotifyAfterFlip();
    else if (faceDown === null) showTurnSensorError();
  }, TURN_FALLBACK_MS);
}

function startSpotifyAfterFlip() {
  if (playbackState !== "waiting" || document.hidden || (isMobileDevice() && !faceDown)) return;
  clearTurnFallback();
  clearTurnAnimation();
  playbackState = "buffering";
  turnStatus.textContent = "BUFOROWANIE MUZYKI…";
  spotifyPosition = null;
  armSpotifyTimeout();
  try {
    const play = spotifyController.play || spotifyController.resume;
    play.call(spotifyController)?.catch?.(error => console.warn("Spotify playback failed", error));
  } catch (error) {
    console.warn("Spotify playback failed", error);
  }
}

function renderResolve() {
  if (!activeSong) {
    showScreen("home");
    return;
  }

  showScreen("resolve");
  resolveArtist.textContent = activeSong.artist || "";
  resolveYear.textContent = activeSong.year || "";
  resolveTitle.textContent = activeSong.title || "";
  collabIndicator.classList.toggle("hidden", !activeSong.collab);
  resolveStopButton.disabled = false;
}

function endTurnTracking() {
  stopBingoVoice();
  window.clearTimeout(bingoIntroTimer);
  bingoIntroTimer = null;
  bingoIntro.classList.add("hidden");
  window.removeEventListener("deviceorientation", handleOrientation);
  faceDown = null;
  clearTurnAnimation();
  clearTurnFallback();
}

function resetResolveView() {
  activeSong = null;
  bingoRound = null;
  delete screens.turn.dataset.color;
  delete screens.resolve.dataset.color;
  document.getElementById("resolve-joker").classList.add("hidden");
  endTurnTracking();
  stopSpotifyPreview();
  clearTurnSensorError();
}

function clearTurnAnimation() {
  turnPhone.classList.remove("turn-phone-active");
}

function clearTurnFallback() {
  if (turnFallbackTimer) {
    window.clearTimeout(turnFallbackTimer);
    turnFallbackTimer = null;
  }
  if (spotifyStartTimer) {
    window.clearTimeout(spotifyStartTimer);
    spotifyStartTimer = null;
  }
}

function showScannerError(message) {
  if (!message) {
    scannerError.textContent = "";
    scannerError.classList.add("hidden");
    return;
  }

  scannerError.textContent = message;
  scannerError.classList.remove("hidden");
}

function showScreen(name) {
  currentScreen = name;
  if (name !== "tutorial" && !screens.tutorial.classList.contains("hidden")) {
    tutorialAudio.pause();
  }
  Object.entries(screens).forEach(([key, element]) => {
    element.classList.toggle("hidden", key !== name);
  });
  scheduleTextFit();
}

function isFirefoxBrowser() {
  return /Firefox|FxiOS/i.test(navigator.userAgent);
}

function isMobileDevice() {
  if (navigator.userAgentData?.mobile === true) {
    return true;
  }

  return (
    /Android|iPhone|iPad|iPod|IEMobile|Windows Phone/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && window.matchMedia?.("(pointer: coarse)").matches)
  );
}

async function ensureOrientationAccess() {
  if (!window.isSecureContext) {
    alert("Aby wykryć odwrócenie telefonu, otwórz stronę przez HTTPS.");
    return false;
  }
  const orientation = window.DeviceOrientationEvent;
  if (!orientation && !("ondeviceorientation" in window)) {
    alert("Przeglądarka nie udostępnia orientacji telefonu. Otwórz stronę bezpośrednio w Safari lub Chrome.");
    return false;
  }
  const permission = orientation?.requestPermission ? orientation : window.DeviceMotionEvent;
  if (typeof permission?.requestPermission === "function") {
    try {
      if (await permission.requestPermission() !== "granted") {
        alert("Brak zgody na dostęp do ruchu i orientacji. Zezwól tej stronie na dostęp w ustawieniach przeglądarki i spróbuj ponownie.");
        return false;
      }
    } catch (error) {
      console.warn("Orientation permission request failed", error);
      alert("Nie udało się poprosić o dostęp do ruchu i orientacji. Otwórz stronę bezpośrednio w przeglądarce i spróbuj ponownie.");
      return false;
    }
  }
  return true;
}

function isFaceDown(beta, gamma) {
  if (beta === null || gamma === null) {
    return false;
  }

  beta = Number(beta);
  gamma = Number(gamma);
  if (!Number.isFinite(beta) || !Number.isFinite(gamma)) {
    return false;
  }

  const screenNormalZ = Math.cos(beta * Math.PI / 180) * Math.cos(gamma * Math.PI / 180);
  return screenNormalZ < -0.5;
}

function showTurnSensorError() {
  showPlaybackError("BRAK SYGNAŁU");
  turnSensorError.classList.remove("hidden");
  turnSensorRetryButton.classList.remove("hidden");
}

function clearTurnSensorError() {
  turnSensorError.classList.add("hidden");
  turnSensorRetryButton.classList.add("hidden");
}

function finishTurnFlow() {
  if (playbackState !== "buffering" || document.hidden) return;
  if (bingoRound) completeBingoRound(bingo, bingoRound, activeSong.year);
  playbackState = "revealed";
  endTurnTracking();
  renderResolve();
}

function stopSpotifyPreview() {
  clearTurnFallback();
  pendingSpotifyUri = null;
  playbackState = "idle";
  resolveStopButton.disabled = true;
  destroySpotifyController();
}

function destroySpotifyController() {
  controllerGeneration++;
  const previous = spotifyController;
  spotifyController = null;
  previous?.destroy?.();
  spotifyAutoplayHost.replaceChildren();
}

function activateSpotifyElement() {
  if (!spotifyController || typeof spotifyController.activateElement !== "function") {
    return;
  }

  try {
    spotifyController.activateElement();
  } catch (_) {
    // Ignore activation failures and still try normal playback.
  }
}

function flashScannerFound() {
  if (!scannerFrame) {
    return;
  }

  if (scannerFoundTimer) {
    window.clearTimeout(scannerFoundTimer);
  }

  scannerFrame.classList.add("scanner-frame-found");
  scannerFoundTimer = window.setTimeout(() => {
    scannerFrame.classList.remove("scanner-frame-found");
    scannerFoundTimer = 0;
  }, 320);
}

function pause(ms) {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

let pretext;
const preparedText = new Map();

function fitText(element, width, maxLines = 1, height = Infinity, grow = false) {
  if (!pretext || !element || width <= 0 || !element.clientWidth) return 0;
  element.style.fontSize = "";
  const style = getComputedStyle(element);
  const base = parseFloat(style.fontSize);
  const text = style.textTransform === "uppercase" ? element.textContent.toUpperCase() : element.textContent;
  if (!text || !base) return base;
  const spacing = (parseFloat(style.letterSpacing) || 0) / base;
  const font = `${style.fontStyle} ${style.fontWeight} 100px ${style.fontFamily}`;
  const key = JSON.stringify([text, font, spacing]);
  if (!preparedText.has(key)) {
    if (preparedText.size >= 300) preparedText.clear();
    preparedText.set(key, pretext.prepare(text, font, { letterSpacing: spacing * 100 }));
  }
  const prepared = preparedText.get(key);
  let low = 0, high = grow ? width / Math.max(1, pretext.measureNaturalWidth(prepared)) * 100 : base;
  for (let i = 0; i < 20; i++) {
    const size = (low + high) / 2;
    const result = pretext.layout(prepared, width * 100 / size, 100);
    if (result.lineCount <= maxLines && result.height * size / 100 <= height) low = size;
    else high = size;
  }
  element.style.fontSize = `${low}px`;
  return low;
}

function scheduleTextFit() {
  window.cancelAnimationFrame(fitRaf);
  fitRaf = window.requestAnimationFrame(() => {
    const subtitle = document.querySelector(".brand-subtitle");
    for (const element of [brandHitster, resolveYear]) {
      if (!element?.clientWidth) continue;
      const height = element === resolveYear ? element.clientHeight / 1.06 : Infinity;
      let size = fitText(element, element.clientWidth - 1, 1, height, true);
      if (size) {
        const range = document.createRange();
        range.selectNodeContents(element);
        const renderedWidth = range.getBoundingClientRect().width;
        if (renderedWidth > element.clientWidth - 1) {
          size *= (element.clientWidth - 1) / renderedWidth;
          element.style.fontSize = `${size}px`;
        }
      }
      if (element === brandHitster && subtitle && size) subtitle.style.fontSize = `${size / 3}px`;
    }
    document.querySelectorAll(".cta-button").forEach(button => {
      const label = button.querySelector(".cta-label");
      if (!label || !button.clientWidth) return;
      const style = getComputedStyle(button);
      fitText(label, button.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1);
    });
    [resolveArtist, resolveTitle].forEach(element => fitText(element, element.clientWidth - 1, 2, element.clientHeight));
  });
}

window.addEventListener("pretext-ready", () => {
  pretext = window.HitsterPretext;
  scheduleTextFit();
});
if (window.HitsterPretext) {
  pretext = window.HitsterPretext;
  scheduleTextFit();
}
window.addEventListener("resize", scheduleTextFit);
document.fonts?.ready.then(scheduleTextFit);
document.fonts?.addEventListener("loadingdone", scheduleTextFit);

function createSpotifyController(uri) {
  if (!spotifyIframeApi || spotifyController) return;
  const generation = ++controllerGeneration;
  // A fresh embed binds its ready event to this track and isolates late retries.
  const mount = document.createElement("div");
  spotifyAutoplayHost.replaceChildren(mount);
  try {
    spotifyIframeApi.createController(mount, { uri, width: "1", height: "1" }, controller => {
      if (generation !== controllerGeneration || !pendingSpotifyUri) {
        controller.destroy?.();
        return;
      }
      spotifyController = controller;
      controller.addListener("ready", () => {
        if (generation === controllerGeneration) spotifyReady();
      });
      controller.addListener("playback_update", event => {
        if (generation === controllerGeneration) handleSpotifyUpdate(event);
      });
    });
  } catch (error) {
    console.warn("Spotify connection failed", error);
  }
}

function handleSpotifyUpdate({ data }) {
  if (!pendingSpotifyUri || data?.playingURI !== pendingSpotifyUri || document.hidden) return;
  if (playbackState === "connecting" && data.isPaused && data.isBuffering === false) {
    spotifyReady();
    return;
  }
  if (playbackState !== "buffering") return;
  if (data.isPaused !== false || data.isBuffering !== false || !Number.isFinite(data.position)) {
    spotifyPosition = null;
    return;
  }
  const advanced = spotifyPosition !== null && data.position > spotifyPosition;
  spotifyPosition = data.position;
  if (advanced) finishTurnFlow();
}
