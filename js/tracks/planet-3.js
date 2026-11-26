// Strecke 4 – Planet (Vulkanhochland): enge Canyons, kleine Gates, zwei Höhlen-Abkürzungen.
import { buildPath } from './builder.js';

const { points, marks: m } = buildPath([
  { straight: 110 },
  { turn: 45, radius: 90 },
  { straight: 90, mark: 'pre1' },
  // Umweg 1 (links) – Tunnel 1 rechts geradeaus
  { turn: 45, radius: 60, mark: 'bump1Start' },
  { straight: 55 },
  { turn: -90, radius: 60 },
  { straight: 55 },
  { turn: 45, radius: 60, markEnd: 'bump1End' },
  { straight: 110, mark: 'mid' },
  { turn: -50, radius: 85, dy: 8 },
  { straight: 90, mark: 'hills' },
  { turn: 50, radius: 85, dy: -8 },
  { straight: 120, mark: 'pre2' },
  // Umweg 2 (rechts) – Tunnel 2 links geradeaus
  { turn: -50, radius: 60, mark: 'bump2Start' },
  { straight: 60 },
  { turn: 100, radius: 60 },
  { straight: 60 },
  { turn: -50, radius: 60, markEnd: 'bump2End' },
  { straight: 110, mark: 'post' },
  { turn: 35, radius: 100 },
  { straight: 160, mark: 'final' }
]);

const apex = (deg, r, l) => 2 * r * (1 - Math.cos(deg * Math.PI / 180)) + l * Math.sin(deg * Math.PI / 180);
const mid1 = (m.bump1Start + m.bump1End) / 2;
const mid2 = (m.bump2Start + m.bump2End) / 2;

export default {
  id: 'planet-3',
  name: 'Vulkanhochland',
  world: 'planet',
  seed: 53,
  targetTime: 43,
  palette: {
    background: 0x3a1408,
    skyTop: 0x0a0404,
    hemiSky: 0xff9a5a,
    hemiGround: 0x3a0a04,
    sunColor: 0xffb48a,
    terrainLow: 0xc8401a,
    terrainMid: 0x3a1a16,
    terrainHigh: 0x2a1a1a,
    terrainRock: 0x1a1010,
    terrainCap: 0x6a6460,
    strata: 0.14,
    scatter: 'embers',
    dustColor: 0xffa060,
    skyBody: { color: 0xff8a4a, radius: 42, direction: [0.7, 0.3, -1] }
  },
  path: points,
  corridor: { x: 15, up: 12, down: 30 },
  terrain: {
    seed: 53,
    mountainHeight: 95,
    floorDepth: 12,
    sections: [
      { from: 0, to: m.hills, type: 'canyon', width: 16 },
      { from: m.hills, to: m.pre2, type: 'hills', width: 20 },
      { from: m.pre2, to: Infinity, type: 'canyon', width: 16 }
    ],
    peaks: [
      { s: mid1, x: apex(45, 60, 55) + 13, radius: 60, height: 80 },
      { s: mid2, x: -(apex(50, 60, 60) + 13), radius: 62, height: 85 }
    ]
  },
  tunnels: [
    { from: m.bump1Start - 10, to: m.bump1End + 10, x: 13, y: 0, radius: 4.8 },
    { from: m.bump2Start - 10, to: m.bump2End + 10, x: -13, y: 0, radius: 4.8 }
  ],
  checkpoints: [{ s: m.pre1 + 30 }, { s: m.mid + 30 }, { s: m.pre2 + 40 }, { s: m.post + 40 }],
  gates: [
    { s: 80, x: 0, y: 0, radius: 5 },
    { s: 170, x: -5, y: 2, radius: 4.5 },
    { s: m.pre1 + 15, x: 1, y: -2, radius: 4.5 },
    { s: m.bump1Start + 60, x: -2, y: 2, radius: 4.5 },
    { s: mid1, x: 3, y: 0, radius: 4.5, type: 'moving', axis: 'y', amplitude: 3, frequency: 0.55 },
    { s: m.bump1End - 55, x: 0, y: -2, radius: 4.5 },
    { s: m.mid + 70, x: -5, y: 3, radius: 4.5 },
    { s: m.hills + 20, x: 5, y: 0, radius: 4.5 },
    { s: m.hills + 110, x: -3, y: -1, radius: 4.5, type: 'moving', axis: 'x', amplitude: 4, frequency: 0.5 },
    { s: m.pre2 + 80, x: 0, y: 3, radius: 4 },
    { s: m.bump2Start + 65, x: 3, y: 0, radius: 4 },
    { s: mid2, x: -3, y: 2, radius: 4 },
    { s: m.bump2End - 60, x: 0, y: -1, radius: 4 },
    { s: m.post + 80, x: 4, y: 2, radius: 4 },
    { s: m.final + 60, x: -4, y: 0, radius: 4, type: 'moving', axis: 'x', amplitude: 3, frequency: 0.6 },
    { s: m.final + 140, x: 0, y: 2, radius: 3.5 }
  ],
  obstacles: [
    { s: 130, x: 5, y: 0, w: 4, h: 14, d: 4 },
    { s: m.mid + 35, x: 2, y: -3, w: 6, h: 4, d: 4 },
    { s: m.hills + 65, x: -6, y: 0, w: 4, h: 12, d: 4 },
    { s: m.post + 40, x: -3, y: 0, w: 4, h: 14, d: 4 }
  ],
  boosts: [
    { s: m.final + 100, x: 0, y: 0, w: 9, h: 8, d: 25 }
  ]
};
