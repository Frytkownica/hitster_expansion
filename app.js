const PREFIX = "hitsterexp:";
const PACKS_FILE = "songs/packs.json";
const SELECTED_PACKS_KEY = "hitsterexp:selected-packs";
const TURN_FALLBACK_MS = 4500;
const SPOTIFY_START_TIMEOUT_MS = 8000;
const SPOTIFY_MAX_ATTEMPTS = 5;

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
const playNowLabel = document.getElementById("play-now-label");
const optionsButton = document.getElementById("options-button");
const optionsCloseButton = document.getElementById("options-close-button");
const saveOptionsButton = document.getElementById("save-options-button");
const packsList = document.getElementById("packs-list");
const packInfoBackButton = document.getElementById("pack-info-back-button");
const openTutorialButton = document.getElementById("open-tutorial-button");
const startScanButton = document.getElementById("start-scan-button");
const startScanLabel = document.getElementById("start-scan-label");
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
const turnSensorError = document.getElementById("turn-sensor-error");
const turnSensorRetryButton = document.getElementById("turn-sensor-retry-button");
const turnStatus = document.getElementById("turn-status");
const turnRescanButton = document.getElementById("turn-rescan-button");
const turnReadyButton = document.getElementById("turn-ready-button");
const nextCardButton = document.getElementById("next-card-button");
const nextCardLabel = document.getElementById("next-card-label");
const resolvePreviewBar = document.getElementById("resolve-preview-bar");
const resolveStopButton = document.getElementById("resolve-stop-button");
const resolveArtist = document.getElementById("resolve-artist");
const resolveYear = document.getElementById("resolve-year");
const resolveTitle = document.getElementById("resolve-title");
const collabIndicator = document.getElementById("collab-indicator");
const spotifyAutoplayHost = document.getElementById("spotify-autoplay-host");

let scannerStream = null;
let isScanning = false;
let scannerStarting = false;
let scannerSession = 0;
let scannerRaf = 0;
let lastScanAt = 0;
let activeSong = null;
let turnFallbackTimer = null;
let spotifyStartTimer = null;
let waitingForFlip = false;
let orientationSignalSeen = false;
let latestOrientationBeta = null;
let latestOrientationGamma = null;
let lastLoggedOrientationState = null;
let spotifyIframeApi = null;
let spotifyController = null;
let pendingSpotifyUri = null;
let spotifyLoadedUri = null;
let spotifyPlayRequested = false;
let spotifyPlayTimer = 0;
let spotifyPreviewStarted = false;
let spotifyPosition = null;
let fitRaf = 0;
let scannerFoundTimer = 0;
let packs = [];
let selectedPackFiles = [];
let songPool = new Map();
let songQueues = new Map();
let scanLocked = false;
let tutorialIndex = 0;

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
  if (pendingSpotifyUri) {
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
  localStorage.setItem(SELECTED_PACKS_KEY, JSON.stringify(selectedPackFiles));
  try {
    await prepareSelectedPacks(true);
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
  if (tutorialIndex < tutorialSteps.length - 1) playTutorialStep(tutorialIndex + 1);
});
tutorialAudio.addEventListener("error", () => {
  tutorialAudio.controls = true;
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) tutorialAudio.pause();
});

startScanButton.addEventListener("click", beginScan);
tutorialScanButton.addEventListener("click", beginScan);

async function beginScan() {
  if (isMobileDevice() && !(await ensureOrientationAccess())) return;
  await openScanner();
}

function playTutorialStep(index) {
  if (index >= tutorialSteps.length) return;
  tutorialAudio.pause();
  tutorialAudio.controls = false;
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
  tutorialAudio.play().catch(() => {
    tutorialAudio.controls = true;
  });
}

turnSensorRetryButton.addEventListener("click", async () => {
  if (await ensureOrientationAccess()) {
    showTurnScreen();
  } else {
    showTurnSensorError();
  }
});

scannerCloseButton.addEventListener("click", async () => {
  await stopScanner();
  showScreen("home");
});

nextCardButton.addEventListener("click", async () => {
  resetResolveView();
  await openScanner();
});

resolveStopButton.addEventListener("click", () => {
  stopSpotifyPreview();
});

function handleOrientation(event) {
  if (!waitingForFlip) {
    return;
  }

  const beta = Number(event.beta);
  const gamma = Number(event.gamma);
  latestOrientationBeta = beta;
  latestOrientationGamma = gamma;
  orientationSignalSeen = event.beta != null && event.gamma != null && Number.isFinite(beta) && Number.isFinite(gamma);
  if (orientationSignalSeen) {
    const state = isFaceDown(beta, gamma) ? "face-down" : "face-up-or-tilted";
    if (state !== lastLoggedOrientationState) {
      console.info(`[orientation] state=${state} beta=${beta.toFixed(1)} gamma=${gamma.toFixed(1)}`);
      lastLoggedOrientationState = state;
    }
  }
  finishTurnIfReady();
}

turnReadyButton.addEventListener("click", requestTurnPlayback);
turnRescanButton.addEventListener("click", () => {
  resetResolveView();
  openScanner();
});

async function openScanner() {
  showScreen("scanner");
  showScannerError("");
  scannerStatus.textContent = "Nakieruj aparat na kod QR.";
  scanLocked = false;
  await startScanner();
}

async function startScanner() {
  if (isScanning || scannerStarting) {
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
  scannerStarting = true;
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
    isScanning = true;
    scanCameraFrame();
  } catch (error) {
    if (session !== scannerSession) {
      return;
    }
    scannerStream?.getTracks().forEach((track) => track.stop());
    scannerStream = null;
    scannerVideo.srcObject = null;
    showScannerError(`Nie udalo sie uruchomic kamery: ${error.message || error}`);
  } finally {
    if (session === scannerSession) {
      scannerStarting = false;
    }
  }
}

async function stopScanner() {
  scannerSession += 1;
  scannerStarting = false;
  window.cancelAnimationFrame(scannerRaf);
  scannerRaf = 0;
  scannerStream?.getTracks().forEach((track) => track.stop());
  scannerStream = null;
  scannerVideo.srcObject = null;
  isScanning = false;
}

function scanCameraFrame(timestamp = 0) {
  if (!isScanning) {
    return;
  }

  scannerRaf = window.requestAnimationFrame(scanCameraFrame);
  if (timestamp - lastScanAt < 100 || scannerVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
    return;
  }
  lastScanAt = timestamp;

  const width = scannerVideo.videoWidth;
  const height = scannerVideo.videoHeight;
  if (!width || !height) {
    return;
  }

  scannerCanvas.width = width;
  scannerCanvas.height = height;
  const context = scannerCanvas.getContext("2d", { willReadFrequently: true });
  context.drawImage(scannerVideo, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  invertImage(image.data);
  let code = null;
  try {
    code = getQrDecoder()(image.data, width, height, { inversionAttempts: "dontInvert" });
  } catch (error) {
    showScannerError(`Nie udalo sie odczytac obrazu z kamery: ${error.message || error}`);
    return;
  }
  if (code) {
    onScanSuccess(code.data);
  }
}

function invertImage(data) {
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255 - data[i];
    data[i + 1] = 255 - data[i + 1];
    data[i + 2] = 255 - data[i + 2];
  }
}

function getQrDecoder() {
  return typeof window.jsQR === "function" ? window.jsQR : window.jsQR?.default;
}

async function onScanSuccess(decodedText) {
  if (scanLocked) {
    return;
  }

  const qrCodeId = parseQrCodeId(decodedText);
  if (!qrCodeId) {
    showScannerError(`Nieznany kod: ${decodedText}`);
    return;
  }

  scanLocked = true;
  scannerStatus.textContent = `Szukam utworu ${qrCodeId}...`;
  showScannerError("");
  flashScannerFound();

  try {
    const song = await fetchSong(qrCodeId);
    activeSong = { ...song, collab: gameMode.value === "1" ? song.collab : false };
    if (song.spotify_id) {
      const spotifyUri = `spotify:track:${song.spotify_id}`;
      preloadSpotifyPreview(spotifyUri);
    }
    await pause(180);
    showTurnScreen();
    try {
      await stopScanner();
    } catch (_) {
      // Firefox iOS can reject camera shutdown after the scan; the turn screen still works.
    }
  } catch (error) {
    scanLocked = false;
    showScannerError(error.message || "Nie udało sie pobrać utworu.");
  }
}

function parseQrCodeId(value) {
  const trimmed = (value || "").trim();
  if (!trimmed.toLowerCase().startsWith(PREFIX)) {
    return "";
  }

  return trimmed.slice(PREFIX.length).trim();
}

async function fetchSong(qrCodeId) {
  await prepareSelectedPacks();
  const songs = songPool.get(qrCodeId);
  if (!songs?.length) {
    throw new Error("Zeskanuj Inna karte!");
  }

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

  const response = await fetch(PACKS_FILE);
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
    localStorage.removeItem(SELECTED_PACKS_KEY);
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
    pool.set(card.qr_code_id, existing.concat(card.songs || []));
  });
  songPool = pool;
  songQueues = new Map();
}

async function loadPackSongs(pack) {
  const response = await fetch(`songs/${pack.file}`);
  if (!response.ok) {
    throw new Error(`Nie udało się wczytać ${pack.file}.`);
  }

  const cards = await response.json();
  if (!Array.isArray(cards)) {
    throw new Error(`Nieprawidłowy plik ${pack.file}.`);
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
    copy.innerHTML = `<strong>${pack.name}</strong><small>${pack.description || ""}</small>`;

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

  updateStartScanButton();
}

function updateStartScanButton() {
  startScanButton.disabled = false;
  startScanLabel.textContent = "SKANUJ KARTĘ";
}

function showTurnScreen() {
  if (!activeSong) {
    return;
  }

  showScreen("turn");
  waitingForFlip = true;
  orientationSignalSeen = false;
  latestOrientationBeta = null;
  latestOrientationGamma = null;
  clearTurnFallback();
  clearTurnSensorError();
  clearTurnAnimation();
  turnRescanButton.classList.add("hidden");
  turnReadyButton.classList.add("hidden");
  if (!activeSong.spotify_id) {
    turnStatus.textContent = "BRAK NAGRANIA W SPOTIFY";
    turnRescanButton.classList.remove("hidden");
    return;
  }
  if (isFirefoxBrowser()) {
    requestTurnPlayback();
  } else {
    turnStatus.textContent = spotifyLoadedUri ? "SPOTIFY POŁĄCZONE" : "ŁĄCZENIE ZE SPOTIFY…";
    turnReadyButton.textContent = "ROZPOCZNIJ MUZYKĘ";
    turnReadyButton.classList.remove("hidden");
  }
}

function requestTurnPlayback() {
  if (!waitingForFlip || !activeSong?.spotify_id) return;
  turnReadyButton.classList.add("hidden");
  turnRescanButton.classList.add("hidden");
  waitForPlayback();
  startSpotifyPreview(`spotify:track:${activeSong.spotify_id}`);
}

function waitForPlayback(attempt = 1) {
  clearTurnFallback();
  clearTurnAnimation();
  spotifyPreviewStarted = false;
  spotifyPosition = null;
  turnStatus.textContent = spotifyLoadedUri ? "BUFOROWANIE MUZYKI…" : "ŁĄCZENIE ZE SPOTIFY…";
  spotifyStartTimer = window.setTimeout(() => {
    spotifyStartTimer = null;
    stopSpotifyPreview();
    if (attempt < SPOTIFY_MAX_ATTEMPTS) {
      if (!spotifyIframeApi) {
        const script = document.getElementById("spotify-api");
        const retry = document.createElement("script");
        retry.id = script.id;
        retry.src = script.src;
        script.replaceWith(retry);
      }
      waitForPlayback(attempt + 1);
      startSpotifyPreview(`spotify:track:${activeSong.spotify_id}`);
      return;
    }
    waitingForFlip = false;
    turnStatus.textContent = "Problemy z Spotify...";
    turnRescanButton.classList.remove("hidden");
  }, SPOTIFY_START_TIMEOUT_MS);
}

function promptForFlip() {
  clearTurnFallback();
  turnStatus.textContent = "ODWRÓĆ TELEFON";
  turnPhone.classList.add("turn-phone-active");
  finishTurnIfReady();
  if (!waitingForFlip) return;
  turnFallbackTimer = window.setTimeout(() => {
    if (!waitingForFlip) {
      return;
    }

    if (!isMobileDevice()) {
      finishTurnFlow();
    } else if (!orientationSignalSeen) {
      showTurnSensorError();
    }
  }, TURN_FALLBACK_MS);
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
  scheduleTextFit();
  resolvePreviewBar.classList.add("hidden");

  if (isCollaboration(activeSong.collab)) {
    collabIndicator.classList.remove("hidden");
  } else {
    collabIndicator.classList.add("hidden");
  }

  if (activeSong.spotify_id) {
    resolvePreviewBar.classList.remove("hidden");
  } else {
    stopSpotifyPreview();
  }
}

function resetResolveView() {
  activeSong = null;
  waitingForFlip = false;
  clearTurnAnimation();
  clearTurnFallback();
  stopSpotifyPreview();
  clearTurnSensorError();
  resolvePreviewBar.classList.add("hidden");
  collabIndicator.classList.add("hidden");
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
  if (name !== "tutorial" && !screens.tutorial.classList.contains("hidden")) {
    tutorialAudio.pause();
  }
  Object.entries(screens).forEach(([key, element]) => {
    element.classList.toggle("hidden", key !== name);
  });
  scheduleTextFit();
}

function isCollaboration(value) {
  if (typeof value === "boolean") {
    return value;
  }

  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "true";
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
  window.addEventListener("deviceorientation", handleOrientation);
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
  waitingForFlip = false;
  turnStatus.textContent = "BRAK SYGNAŁU";
  stopSpotifyPreview();
  clearTurnAnimation();
  clearTurnFallback();
  turnSensorError.classList.remove("hidden");
  turnSensorRetryButton.classList.remove("hidden");
}

function clearTurnSensorError() {
  turnSensorError.classList.add("hidden");
  turnSensorRetryButton.classList.add("hidden");
}

function finishTurnFlow() {
  waitingForFlip = false;
  clearTurnAnimation();
  clearTurnFallback();
  clearTurnSensorError();
  renderResolve();
}

function finishTurnIfReady() {
  if (!orientationSignalSeen || !isFaceDown(latestOrientationBeta, latestOrientationGamma)) {
    return;
  }

  if (!waitingForFlip || !spotifyPreviewStarted) return;
  finishTurnFlow();
}

function startSpotifyPreview(uri) {
  if (pendingSpotifyUri !== uri) {
    preloadSpotifyPreview(uri);
  }
  spotifyPlayRequested = true;
  if (spotifyLoadedUri === uri) {
    playSpotifyPreview(uri);
    return;
  }

  if (spotifyPlayTimer) {
    window.clearTimeout(spotifyPlayTimer);
  }
  spotifyPlayTimer = window.setTimeout(() => {
    spotifyPlayTimer = 0;
    playSpotifyPreview(uri);
  }, 800);
}

function preloadSpotifyPreview(uri) {
  spotifyPosition = null;
  pendingSpotifyUri = uri;
  spotifyLoadedUri = null;
  spotifyPlayRequested = false;
  spotifyPreviewStarted = false;
  if (!spotifyController) {
    createSpotifyController(uri);
    return;
  }

  const load = spotifyController.loadEntity || spotifyController.loadUri;
  load?.call(spotifyController, uri);
}

function playSpotifyPreview(uri) {
  if (!spotifyPlayRequested || pendingSpotifyUri !== uri || !spotifyController) {
    return;
  }

  spotifyPlayRequested = false;
  if (spotifyPlayTimer) {
    window.clearTimeout(spotifyPlayTimer);
    spotifyPlayTimer = 0;
  }
  activateSpotifyElement();
  const playbackResult = typeof spotifyController.resume === "function"
    ? spotifyController.resume()
    : spotifyController.play?.();
  if (playbackResult && typeof playbackResult.catch === "function") {
    playbackResult.catch(() => {});
  }
}

function stopSpotifyPreview() {
  spotifyPosition = null;
  pendingSpotifyUri = null;
  spotifyLoadedUri = null;
  spotifyPlayRequested = false;
  spotifyPreviewStarted = false;
  if (spotifyPlayTimer) {
    window.clearTimeout(spotifyPlayTimer);
    spotifyPlayTimer = 0;
  }
  if (!spotifyController) {
    return;
  }

  const pauseResult = spotifyController.pause?.();
  if (pauseResult && typeof pauseResult.catch === "function") {
    pauseResult.catch(() => {});
  }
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
    const brand = document.querySelector(".brand-hitster");
    const subtitle = document.querySelector(".brand-subtitle");
    for (const element of [brand, resolveYear]) {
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
      if (element === brand && subtitle && size) subtitle.style.fontSize = `${size / 3}px`;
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
  if (!spotifyIframeApi || spotifyController) {
    return;
  }

  spotifyIframeApi.createController(
    spotifyAutoplayHost,
    {
      uri,
      width: "1",
      height: "1"
    },
    (controller) => {
      spotifyController = controller;
      controller.addListener?.("playback_update", handleSpotifyUpdate);
      if (pendingSpotifyUri) {
        const shouldPlay = spotifyPlayRequested;
        preloadSpotifyPreview(pendingSpotifyUri);
        if (shouldPlay) {
          startSpotifyPreview(pendingSpotifyUri);
        }
      }
    }
  );
}

function handleSpotifyUpdate({ data }) {
  if (!pendingSpotifyUri || data?.playingURI !== pendingSpotifyUri) return;
  spotifyLoadedUri = pendingSpotifyUri;
  if (spotifyPlayRequested) playSpotifyPreview(pendingSpotifyUri);
  if (!waitingForFlip) return;
  if (!spotifyStartTimer && !spotifyPreviewStarted) {
    if (turnRescanButton.classList.contains("hidden")) turnStatus.textContent = "SPOTIFY POŁĄCZONE";
    return;
  }

  if (data.isPaused !== false || data.isBuffering !== false || !Number.isFinite(data.position)) {
    if (spotifyPreviewStarted) waitForPlayback();
    spotifyPosition = null;
    turnStatus.textContent = "BUFOROWANIE MUZYKI…";
    return;
  }
  if (spotifyPreviewStarted) return;
  turnStatus.textContent = "BUFOROWANIE MUZYKI…";
  const advanced = spotifyPosition !== null && data.position > spotifyPosition;
  spotifyPosition = data.position;
  if (advanced) {
    spotifyPreviewStarted = true;
    promptForFlip();
  }
}
