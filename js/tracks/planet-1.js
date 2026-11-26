// Strecke 1 – Planet: sanfter Einstieg. Canyon, Hügel, eine Höhlen-Abkürzung durch den Berg.
import { buildPath } from './builder.js';

const { points, marks: m } = buildPath([
  { straight: 160 },
  { turn: 25, radius: 160 },
  { straight: 120 },
  { turn: -35, radius: 140, mark: 'hillsStart', markEnd: 'hills' },
  { straight: 100 },
  { turn: 20, radius: 200, dy: 6 },
  { straight: 150, mark: 'pre' },
  // Umweg nach links um den Berg – der Tunnel geht geradeaus hindurch
  { turn: 50, radius: 70, mark: 'bumpStart' },
  { straight: 70 },
  { turn: -100, radius: 70, mark: 'apexArc' },
  { straight: 70 },
  { turn: 50, radius: 70, markEnd: 'bumpEnd' },
  { straight: 140, mark: 'post' },
  { turn: -30, radius: 150, mark: 'lastTurn' },
  { straight: 200, mark: 'final' }
]);

const bumpMid = (m.bumpStart + m.bumpEnd) / 2;

export default {
  id: 'planet-1',
  name: 'Roter Canyon',
  world: 'planet',
  seed: 11,
  targetTime: 43,
  palette: {
    background: 0x9cc4c6, skyTop: 0x4f7590, fogNear: 45, fogFar: 390,
    hemiSky: 0xffe6c8, hemiGround: 0x3a1a10, sunColor: 0xffc890, sunIntensity: 1.7, sunDirection: [0.3, 0.7, -0.6],
    terrainLow: 0xe0892a, terrainMid: 0x8e3c1e, terrainHigh: 0xd27a3c, terrainRock: 0x241c26, strata: 0.18,
    stars: 0, dustColor: 0xfff0d0,
    skyBody: { color: 0xfff2d8, radius: 20, direction: [0.3, 0.32, -1], ring: false, glow: 0.1 },
    veins: [
      { height: -9, color: 0xff7a1a },
      { height: 3, color: 0xff3ad0 },
      { height: 16, color: 0x3ae8ff }
    ],
    river: { color: 0x1fb4b0, width: 0.6, glow: 0.3 },
    beams: { count: 16, colors: [0xff40c0, 0x40f0ff, 0xffa030] },
    neon: 0x40f0ff, neonAccent: 0xff7a1a, finish: 0xff4fa0
  },
  path: points,
  corridor: { x: 18, up: 14, down: 30 },
  terrain: {
    seed: 11,
    sections: [
      { from: 0, to: m.hills, type: 'canyon', width: 20 },
      { from: m.hills, to: m.pre + 60, type: 'hills', width: 24 },
      { from: m.pre + 60, to: m.lastTurn, type: 'canyon', width: 21 },
      { from: m.lastTurn, to: Infinity, type: 'hills', width: 24 }
    ],
    // Berg in der Kurve: liegt genau auf der Höhlenlinie (Scheitel ≈ 104 m links der Hauptlinie)
    peaks: [{ s: bumpMid, x: 104 + 14, radius: 75, height: 70 }]
  },
  tunnels: [{
    from: m.bumpStart - 12, to: m.bumpEnd + 12, x: 14, y: 0, radius: 5.5,
    bends: [{ t: 0.3, x: 5, y: -3 }, { t: 0.55, x: -3, y: 3 }, { t: 0.78, x: 4, y: -1 }],
    rocks: [
      { s: 70, angle: 90, depth: 2.6 }, { s: 115, angle: 215, depth: 2.8 }, { s: 160, angle: 330, depth: 2.8 },
      { s: 205, angle: 100, depth: 3 }, { s: 250, angle: 250, depth: 2.6 }
    ]
  }],
  checkpoints: [{ s: m.hills + 20 }, { s: m.pre + 40 }, { s: m.bumpEnd + 45 }],
  gates: [
    { s: 110, x: 0, y: 0, radius: 6 },
    { s: 215, x: 5, y: 1, radius: 6 },
    { s: 320, x: -5, y: 0, radius: 5.5 },
    { s: m.hills - 20, x: 0, y: 4, radius: 5.5 },
    { s: m.hills + 70, x: 4, y: 0, radius: 5.5 },
    { s: m.hills + 170, x: -4, y: 1, radius: 5.5, type: 'moving', axis: 'x', amplitude: 3, frequency: 0.4 },
    { s: m.pre + 70, x: 0, y: 2, radius: 5.5 },
    { s: m.bumpStart + 60, x: -2, y: 0, radius: 5.5 },
    { s: bumpMid, x: 0, y: 3, radius: 5.5 },
    { s: m.bumpEnd - 60, x: 2, y: 0, radius: 5.5 },
    { s: m.bumpEnd + 80, x: 0, y: 0, radius: 5 },
    { s: m.lastTurn + 40, x: -5, y: 2, radius: 5 },
    { s: m.final + 60, x: 4, y: -1, radius: 5 },
    { s: m.final + 160, x: 0, y: 0, radius: 4.5 }
  ],
  obstacles: [
    { s: m.hills + 120, x: 7, y: 0, w: 4, h: 14, d: 4 }
  ],
  boosts: [
    { s: m.post + 120, x: 0, y: 0, w: 10, h: 8, d: 30 }
  ]
};
