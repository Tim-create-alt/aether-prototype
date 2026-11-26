// Eingaben: Tastatur, Touch-Joystick, Neigungssensoren, Boost-Button
import { CONFIG, STORAGE_KEYS } from './config.js';
import { DEG, clamp, smoothFactor } from './util.js';

export const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
if (isTouchDevice) document.body.classList.add('touch');

// Rückrufe, die main.js setzt (Start/Neustart, Pause, Debug, Moduswechsel)
const handlers = { onAction() {}, onPause() {}, onDebug() {}, onModeChanged() {} };
export function setInputHandlers(h) { Object.assign(handlers, h); }

export const input = { x: 0, y: 0 };   // jeweils −1 … +1

// ---------- Steuerungsmodus ----------
export const CONTROL_MODES = {
  C: { label: 'Touch-Joystick', desc: 'Joystick links unten steuert alles', tilt: false },
  D: { label: 'Neigen',         desc: 'Hoch/runter: iPhone kippen · Links/rechts: iPhone wie ein Lenkrad drehen', tilt: true }
};
const DEFAULT_CONTROL_MODE = 'C';
let controlMode = loadControlMode();
export function getControlMode() { return controlMode; }

function loadControlMode() {
  try {
    const m = localStorage.getItem(STORAGE_KEYS.controlMode);
    return m in CONTROL_MODES ? m : DEFAULT_CONTROL_MODE;
  } catch (_) { return DEFAULT_CONTROL_MODE; }
}
export function setControlMode(m) {
  if (!(m in CONTROL_MODES)) return;
  controlMode = m;
  try { localStorage.setItem(STORAGE_KEYS.controlMode, m); } catch (_) { /* ignorieren */ }
  touches.clear();
  joystickEl.hidden = controlMode !== 'C';
  joystickCenter = null;
  handlers.onModeChanged();
}

// ---------- Neigungssensoren ----------
export const sensor = {
  listening: false,
  permission: 'unknown',     // unknown | granted | denied | not-needed
  hasReading: false,
  raw: { alpha: null, beta: null, gamma: null },
  pitch: 0, roll: 0,
  smoothPitch: 0, smoothRoll: 0,
  zeroPitch: 0, zeroRoll: 0,
  calibratePending: false
};

export function screenAngle() {
  if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  if (typeof window.orientation === 'number') return window.orientation;
  return 0;
}

// Rechnet beta/gamma über den Schwerkraftvektor in Bildschirmkoordinaten um
// (korrekt in beiden Querformat-Richtungen, kein Sprung bei fast senkrechter Haltung)
function computeTilt(betaDeg, gammaDeg) {
  const b = betaDeg * DEG, g = gammaDeg * DEG;
  const dx = Math.sin(g) * Math.cos(b);
  const dy = -Math.sin(b);
  const dz = -Math.cos(g) * Math.cos(b);
  const a = screenAngle() * DEG, ca = Math.cos(a), sa = Math.sin(a);
  const sx = dx * ca - dy * sa;
  const sy = dx * sa + dy * ca;
  sensor.pitch = Math.atan2(-sy, -dz) / DEG;
  sensor.roll = Math.atan2(sx, Math.hypot(sy, dz)) / DEG;
}

function onDeviceOrientation(e) {
  if (e.beta == null || e.gamma == null) return;
  sensor.raw.alpha = e.alpha; sensor.raw.beta = e.beta; sensor.raw.gamma = e.gamma;
  computeTilt(e.beta, e.gamma);
  if (!sensor.hasReading) {
    sensor.hasReading = true;
    sensor.smoothPitch = sensor.pitch;
    sensor.smoothRoll = sensor.roll;
  }
  if (sensor.calibratePending) calibrate();
}

function enableSensors() {
  if (sensor.listening) return;
  addEventListener('deviceorientation', onDeviceOrientation);
  sensor.listening = true;
}

function needsSensorPermission() {
  return typeof DeviceOrientationEvent !== 'undefined' &&
         typeof DeviceOrientationEvent.requestPermission === 'function';
}

// WICHTIG (iOS): muss synchron direkt aus einem Tap-Handler aufgerufen werden.
export function requestSensorPermission() {
  if (!needsSensorPermission()) {
    sensor.permission = 'not-needed';
    enableSensors();
    return Promise.resolve(true);
  }
  if (sensor.permission === 'granted') return Promise.resolve(true);
  let request;
  try { request = DeviceOrientationEvent.requestPermission(); }
  catch (err) { request = Promise.reject(err); }
  return request
    .then(result => {
      const ok = result === 'granted';
      sensor.permission = ok ? 'granted' : 'denied';
      if (ok) enableSensors();
      return ok;
    })
    .catch(() => { sensor.permission = 'denied'; return false; });
}

export function calibrate() {
  if (!sensor.hasReading) { sensor.calibratePending = true; return; }
  sensor.zeroPitch = sensor.pitch;
  sensor.zeroRoll = sensor.roll;
  sensor.smoothPitch = sensor.pitch;
  sensor.smoothRoll = sensor.roll;
  sensor.calibratePending = false;
}

export function updateSensors(dt) {
  if (!sensor.hasReading) return;
  const k = smoothFactor(CONFIG.tiltSmoothing, dt);
  sensor.smoothPitch += wrapDeg(sensor.pitch - sensor.smoothPitch) * k;
  sensor.smoothRoll += wrapDeg(sensor.roll - sensor.smoothRoll) * k;
}

function wrapDeg(d) { return ((d + 180) % 360 + 360) % 360 - 180; }

function tiltAxis(deg) {
  const a = Math.abs(deg);
  if (a <= CONFIG.tiltDeadzone) return 0;
  const range = Math.max(CONFIG.tiltMaxAngle - CONFIG.tiltDeadzone, Number.EPSILON);
  return clamp(Math.sign(deg) * (a - CONFIG.tiltDeadzone) / range * CONFIG.tiltSensitivity, -1, 1);
}
export function relativePitch() { return wrapDeg(sensor.smoothPitch - sensor.zeroPitch); }
export function relativeRoll()  { return wrapDeg(sensor.smoothRoll - sensor.zeroRoll); }

if (!needsSensorPermission()) enableSensors();

// ---------- Touch-Joystick ----------
const canvas = document.getElementById('game');
const touches = new Map();
const touchInput = { x: 0, y: 0 };
const joystickEl = document.getElementById('joystick');
const joystickKnob = document.getElementById('joystick-knob');
joystickEl.style.width = joystickEl.style.height = `${CONFIG.joystickRadius * 2}px`;
joystickEl.hidden = controlMode !== 'C';
let joystickCenter = null;
let lastKnob = '';
addEventListener('resize', () => { joystickCenter = null; });

function onTouchStart(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    touches.set(t.identifier, { startX: t.clientX, startY: t.clientY, x: t.clientX, y: t.clientY });
  }
}
function onTouchMove(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    const s = touches.get(t.identifier);
    if (s) { s.x = t.clientX; s.y = t.clientY; }
  }
}
function onTouchEnd(e) {
  e.preventDefault();
  for (const t of e.changedTouches) touches.delete(t.identifier);
}
canvas.addEventListener('touchstart', onTouchStart, { passive: false });
canvas.addEventListener('touchmove', onTouchMove, { passive: false });
canvas.addEventListener('touchend', onTouchEnd, { passive: false });
canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });
document.addEventListener('gesturestart', e => e.preventDefault());

function readTouch() {
  touchInput.x = 0;
  touchInput.y = 0;
  if (controlMode !== 'C') return;
  const half = innerWidth / 2;
  let knobX = 0, knobY = 0;
  let t = null;
  for (const s of touches.values()) if (s.startX < half) { t = s; break; }
  if (t) {
    if (!joystickCenter) {
      const r = joystickEl.getBoundingClientRect();
      joystickCenter = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    let dx = (t.x - joystickCenter.x) / CONFIG.joystickRadius;
    let dy = (joystickCenter.y - t.y) / CONFIG.joystickRadius;
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    knobX = dx; knobY = dy;
    if (len >= CONFIG.joystickDeadzone) { touchInput.x = dx; touchInput.y = dy; }
  }
  const knob = `translate(${(knobX * CONFIG.joystickRadius).toFixed(1)}px, ${(-knobY * CONFIG.joystickRadius).toFixed(1)}px)`;
  if (knob !== lastKnob) { lastKnob = knob; joystickKnob.style.transform = knob; }
}

// ---------- Boost-Button (gedrückt halten) ----------
const boostBtn = document.getElementById('boost-btn');
const boostPointers = new Set();
let boostKeyHeld = false;
boostBtn.addEventListener('pointerdown', e => {
  e.preventDefault();
  boostPointers.add(e.pointerId);
  try { boostBtn.setPointerCapture(e.pointerId); } catch (_) { /* ignorieren */ }
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  boostBtn.addEventListener(type, e => boostPointers.delete(e.pointerId));
}
boostBtn.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
boostBtn.addEventListener('contextmenu', e => e.preventDefault());
export function isBoostHeld() { return boostKeyHeld || boostPointers.size > 0; }

// ---------- Tastatur ----------
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right'
};
const keys = { up: false, down: false, left: false, right: false };

addEventListener('keydown', e => {
  const dir = KEYMAP[e.code];
  if (dir) { keys[dir] = true; e.preventDefault(); return; }
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) handlers.onAction(); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) handlers.onPause(); return; }
  if (e.code === 'KeyB') { boostKeyHeld = true; return; }
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) handlers.onDebug(); }
});
addEventListener('keyup', e => {
  const dir = KEYMAP[e.code];
  if (dir) keys[dir] = false;
  if (e.code === 'KeyB') boostKeyHeld = false;
});
addEventListener('blur', () => {
  for (const k in keys) keys[k] = false;
  boostKeyHeld = false;
  boostPointers.clear();
});

// Tastatur wirkt in jedem Modus zusätzlich (Desktop-Tests)
export function readInput() {
  readTouch();
  let tiltX = 0, tiltY = 0;
  if (sensor.hasReading && controlMode === 'D') {
    tiltY = tiltAxis(relativePitch());
    tiltX = tiltAxis(relativeRoll());
  }
  const keyX = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const keyY = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
  input.x = clamp(keyX + touchInput.x + tiltX, -1, 1);
  input.y = clamp(keyY + touchInput.y + tiltY, -1, 1);
  if (CONFIG.invertPitch) input.y = -input.y;
}
