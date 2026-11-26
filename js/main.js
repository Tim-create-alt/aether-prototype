// Einstiegspunkt: Renderer, Spielschleife und Verbindung der Module
import * as THREE from 'three';
import { CONFIG, STYLE, STORAGE_KEYS } from './config.js';
import { loadJSON, saveJSON } from './util.js';
import { TRACKS } from './tracks/index.js';
import { createShip, createGhost } from './ship.js';
import { createCrashFx } from './effects.js';
import { createCameraRig } from './camera.js';
import { createGhostSystem } from './ghost.js';
import { isUnlocked } from './progress.js';
import { unlockAudio, setMuted, isMuted, sfx } from './audio.js';
import {
  setInputHandlers, readInput, updateSensors, requestSensorPermission, setControlMode,
  getControlMode, CONTROL_MODES, isTouchDevice, input
} from './input.js';
import { game, initGame, loadTrack, startRun, togglePause, backToMenu, update, render, getLevel } from './game.js';
import * as hud from './hud.js';

// ---------- Renderer & Szene ----------
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: devicePixelRatio < 2, powerPreference: 'high-performance' });
const maxPixelRatio = Math.min(devicePixelRatio, 2);
let pixelRatio = maxPixelRatio;
renderer.setPixelRatio(pixelRatio);
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(CONFIG.baseFov, innerWidth / innerHeight, STYLE.cameraNear, 500);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  checkOrientation();
});

const ship = createShip(scene);
initGame({
  scene, camera, ship,
  ghost: createGhostSystem(createGhost(scene)),
  crashFx: createCrashFx(scene),
  rig: createCameraRig(camera)
});

// ---------- Ablauf ----------
let selectedIndex = clampIndex(loadJSON(STORAGE_KEYS.lastTrack, 0));
function clampIndex(i) {
  i = Math.max(0, Math.min(TRACKS.length - 1, i | 0));
  while (i > 0 && !isUnlocked(TRACKS, i)) i--;
  return i;
}

// Muss direkt aus einem Tap/Klick kommen (iOS: Ton + Sensor-Berechtigung)
function startTrackFromTap(index) {
  unlockAudio();
  sfx.click();
  selectedIndex = index;
  saveJSON(STORAGE_KEYS.lastTrack, index);
  requestSensorPermission().then(ok => {
    if (!ok && CONTROL_MODES[getControlMode()].tilt) {
      setControlMode('C');
      hud.showNotice(window.isSecureContext
        ? 'Bewegungssensoren nicht freigegeben – Touch-Joystick ist aktiv.'
        : 'Bewegungssensoren brauchen HTTPS – Touch-Joystick ist aktiv.');
    }
    startRun(index);
  });
}

hud.initHud({
  currentIndex: () => game.trackIndex,
  onStartTrack: startTrackFromTap,
  onResume: () => togglePause(),
  onRestart: () => { unlockAudio(); startRun(game.trackIndex); },
  onNext: () => {
    unlockAudio();
    selectedIndex = game.trackIndex + 1;
    saveJSON(STORAGE_KEYS.lastTrack, selectedIndex);
    startRun(selectedIndex);
  },
  onMenu: () => { selectedIndex = game.trackIndex; backToMenu(); },
  onPause: () => { if (game.state === 'running' || game.state === 'paused') togglePause(); },
  onToggleMute: () => { unlockAudio(); setMuted(!isMuted()); }
});

setInputHandlers({
  onAction() {
    if (game.state === 'menu') startTrackFromTap(selectedIndex);
    else if (game.state === 'finished') { unlockAudio(); startRun(game.trackIndex); }
  },
  onPause() { if (game.state === 'running' || game.state === 'paused') togglePause(); },
  onDebug() { hud.toggleDebug(); },
  onModeChanged() { hud.syncModeUi(); }
});

// ---------- Hochformat & App-Wechsel ----------
const portraitQuery = matchMedia('(orientation: portrait)');
function checkOrientation() {
  const portrait = isTouchDevice && portraitQuery.matches;
  hud.setRotateHint(portrait);
  if (portrait && game.state === 'running') togglePause();
}
if (portraitQuery.addEventListener) portraitQuery.addEventListener('change', checkOrientation);
else portraitQuery.addListener(checkOrientation);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'running') togglePause();
});

// ---------- Leistung: FPS-Anzeige & automatische Auflösung ----------
let fpsFrames = 0, fpsTime = 0, perfFrames = 0, perfTime = 0;
function trackPerformance(rawDt) {
  fpsFrames++; fpsTime += rawDt;
  if (fpsTime >= STYLE.fpsInterval) {
    hud.showPerformance(fpsFrames / fpsTime, pixelRatio, maxPixelRatio);
    fpsFrames = 0; fpsTime = 0;
  }
  // Im Flug dauerhaft zu langsam → Auflösung schrittweise senken (nie wieder erhöhen)
  if (!CONFIG.adaptiveResolution || game.state !== 'running') { perfFrames = 0; perfTime = 0; return; }
  perfFrames++; perfTime += rawDt;
  if (perfTime < CONFIG.fpsCheckInterval) return;
  const fps = perfFrames / perfTime;
  perfFrames = 0; perfTime = 0;
  if (fps < CONFIG.targetFps && pixelRatio > CONFIG.minPixelRatio) {
    pixelRatio = Math.max(CONFIG.minPixelRatio, pixelRatio - CONFIG.pixelRatioStep);
    renderer.setPixelRatio(pixelRatio);
  }
}

// ---------- Start ----------
loadTrack(selectedIndex);
hud.showMenu(selectedIndex);
checkOrientation();

let lastTime = performance.now();
function frame(now) {
  const rawDt = Math.max(0, (now - lastTime) / 1000);
  lastTime = now;
  const dt = Math.min(rawDt, CONFIG.maxDeltaTime);

  if (!testHook.manual) {
    updateSensors(dt);
    readInput();
    update(dt);
  }
  render(dt);
  trackPerformance(rawDt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Für automatische Tests im Browser (keine Wirkung im Spiel)
const testHook = { manual: false, renderer, game, scene, camera, TRACKS, input, update, render, startRun, loadTrack, getLevel };
window.__aether = testHook;
