// Strecke 2 – Planet (Mondschlucht): engere Kurven, Höhenwechsel, bewegte Gates, Höhle links herum.
import { buildPath } from './builder.js';

const { points, marks: m } = buildPath([
  { straight: 120 },
  { turn: -40, radius: 110 },
  { straight: 80, dy: 10, mark: 'climb' },
  { turn: 60, radius: 100, mark: 'bigLeft' },
  { straight: 100, mark: 'hills' },
  { turn: -30, radius: 120, dy: -10 },
  { straight: 160, mark: 'pre' },
  // Umweg nach rechts um den Berg – Tunnel links geradeaus
  { turn: -55, radius: 65, mark: 'bumpStart' },
  { straight: 60 },
  { turn: 110, radius: 65 },
  { straight: 60 },
  { turn: -55, radius: 65, markEnd: 'bumpEnd' },
  { straight: 120, mark: 'post' },
  { turn: 45, radius: 90, mark: 'esses' },
  { straight: 100, dy: 8 },
  { turn: -45, radius: 90 },
  { straight: 180, mark: 'final' }
]);

const bumpMid = (m.bumpStart + m.bumpEnd) / 2;
const apex = 2 * 65 * (1 - Math.cos(55 * Math.PI / 180)) + 60 * Math.sin(55 * Math.PI / 180);

export default {
  id: 'planet-2',
  name: 'Mondschlucht',
  world: 'planet',
  seed: 23,
  targetTime: 42,
  palette: {
    background: 0x5a3c9c, skyTop: 0x0a0a2e, fogNear: 50, fogFar: 410,
    hemiSky: 0xb8a4ff, hemiGround: 0x10103a, sunColor: 0xd8c8ff, sunIntensity: 1.25, sunDirection: [0, 0.5, -1],
    terrainLow: 0x1c1c4c, terrainMid: 0x2c3c90, terrainHigh: 0x4c5cbc, terrainRock: 0x141438, strata: 0.1,
    stars: 400, dustColor: 0xd8b8ff, scatter: 'spires',
    skyBody: { color: 0xffc4ea, radius: 62, direction: [0, 0.22, -1], ring: false, glow: 0.3 },
    veins: [
      { height: -10.5, color: 0xff3af0 },
      { height: 6, color: 0xb040ff }
    ],
    river: { color: 0x5a76f0, width: 0.85, glow: 0.25, roughness: 0.1 },
    neon: 0xff3af0, neonAccent: 0x40c8ff, finish: 0xff4fa0
  },
  path: points,
  corridor: { x: 17, up: 13, down: 30 },
  terrain: {
    seed: 23,
    mountainHeight: 85,
    sections: [
      { from: 0, to: m.hills, type: 'canyon', width: 18 },
      { from: m.hills, to: m.pre + 40, type: 'hills', width: 22 },
      { from: m.pre + 40, to: m.esses, type: 'canyon', width: 19 },
      { from: m.esses, to: Infinity, type: 'canyon', width: 17 }
    ],
    peaks: [{ s: bumpMid, x: -(apex + 14), radius: 70, height: 75 }]
  },
  tunnels: [{
    from: m.bumpStart - 12, to: m.bumpEnd + 12, x: -14, y: 0, radius: 5.2,
    bends: [{ t: 0.28, x: -5, y: 2 }, { t: 0.52, x: 3, y: -3 }, { t: 0.76, x: -3, y: 2 }],
    rocks: [
      { s: 65, angle: 270, depth: 2.6 }, { s: 105, angle: 30, depth: 2.6 }, { s: 145, angle: 150, depth: 2.8 },
      { s: 190, angle: 80, depth: 2.8 }, { s: 235, angle: 300, depth: 2.6 }
    ]
  }],
  checkpoints: [{ s: m.bigLeft + 30 }, { s: m.pre + 30 }, { s: m.bumpEnd + 40 }, { s: m.final + 20 }],
  gates: [
    { s: 90, x: 0, y: 0, radius: 5.5 },
    { s: m.climb - 40, x: 6, y: 0, radius: 5 },
    { s: m.climb + 40, x: 0, y: 5, radius: 5 },
    { s: m.bigLeft + 60, x: -6, y: 2, radius: 5 },
    { s: m.hills + 30, x: 3, y: 3, radius: 5, type: 'moving', axis: 'y', amplitude: 2.5, frequency: 0.5 },
    { s: m.hills + 120, x: -5, y: 0, radius: 5 },
    { s: m.pre + 80, x: 5, y: 3, radius: 5, type: 'moving', axis: 'x', amplitude: 4, frequency: 0.45 },
    { s: m.bumpStart + 70, x: 3, y: 0, radius: 5 },
    { s: bumpMid, x: 0, y: -2, radius: 5 },
    { s: m.bumpEnd - 70, x: -3, y: 2, radius: 5 },
    { s: m.post + 60, x: 0, y: 0, radius: 4.5 },
    { s: m.esses + 50, x: -5, y: 2, radius: 4.5 },
    { s: m.esses + 160, x: 5, y: 4, radius: 4.5, type: 'moving', axis: 'y', amplitude: 3, frequency: 0.6 },
    { s: m.final + 70, x: 0, y: 0, radius: 4.5 },
    { s: m.final + 150, x: -4, y: 2, radius: 4 }
  ],
  obstacles: [
    { s: m.hills + 75, x: 0, y: 2, w: 5, h: 5, d: 4 },
    { s: m.esses + 110, x: 3, y: 0, w: 4, h: 16, d: 4 }
  ],
  boosts: [
    { s: m.post + 95, x: 0, y: 0, w: 10, h: 8, d: 25 }
  ]
};
