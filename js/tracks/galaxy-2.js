// Strecke 5 – Galaxie (Nebelsturm): kleine Ringe, bewegte Meteoriten, enge Kurven, Raumstation zum Durchfliegen.
import { buildPath } from './builder.js';

const { points, marks: m } = buildPath([
  { straight: 120 },
  { turn: -50, radius: 100, dy: -15, mark: 'drop' },
  { straight: 100, mark: 'field1' },
  { turn: 70, radius: 90, dy: 20, mark: 'climb' },
  { straight: 90, mark: 'gap' },
  { turn: -40, radius: 100 },
  { turn: -40, radius: 100, dy: -20, mark: 'spiral' },
  { straight: 130, mark: 'field2' },
  { turn: 60, radius: 95, dy: 15, mark: 'hook' },
  { straight: 110, mark: 'boostRun' },
  { turn: -30, radius: 120 },
  { straight: 210, mark: 'final' }
]);

export default {
  id: 'galaxy-2',
  name: 'Nebelsturm',
  world: 'galaxy',
  seed: 71,
  targetTime: 32.5,
  palette: {
    background: 0x160828, skyTop: 0x040108,
    nebula: [0x8a2a7a, 0x2a3a9a, 0x7a2a3a],
    meteorColor: 0x7a6a8a,
    skyBody: { color: 0xff7ad0, radius: 30, direction: [0.5, 0.45, -1] },
    beacons: { color: 0xff4fd0, spacing: 14 },
    streaks: { count: 800, colors: [0xffb0f0, 0xffffff, 0x9fb0ff] },
    neon: 0x40d8ff, neonAccent: 0xffa040, finish: 0xff4fd0
  },
  stations: [{ from: m.field2 + 5, to: m.field2 + 125, radius: 8 }],
  path: points,
  corridor: { x: 15, up: 11, down: 11 },
  asteroids: 300,
  checkpoints: [{ s: m.field1 + 5 }, { s: m.gap + 10 }, { s: m.field2 + 5 }, { s: m.boostRun + 10 }],
  gates: [
    { s: 90, x: 0, y: 0, radius: 4.5 },
    { s: m.drop + 60, x: 5, y: -3, radius: 4.5 },
    { s: m.field1 + 50, x: -5, y: 2, radius: 4.5 },
    { s: m.climb + 50, x: 0, y: 6, radius: 4, type: 'moving', axis: 'x', amplitude: 4, frequency: 0.5 },
    { s: m.gap + 50, x: 6, y: 0, radius: 4 },
    { s: m.spiral - 40, x: -5, y: -3, radius: 4 },
    { s: m.spiral + 60, x: 3, y: 4, radius: 4, type: 'moving', axis: 'y', amplitude: 3, frequency: 0.6 },
    { s: m.field2 + 60, x: 0, y: -1.5, radius: 3.8 },
    { s: m.hook + 40, x: -6, y: 3, radius: 4 },
    { s: m.boostRun + 40, x: 0, y: 0, radius: 4 },
    { s: m.final + 40, x: 5, y: -2, radius: 3.8, type: 'moving', axis: 'x', amplitude: 4, frequency: 0.55 },
    { s: m.final + 120, x: -4, y: 3, radius: 3.8 },
    { s: m.final + 195, x: 0, y: 0, radius: 3.5 }
  ],
  meteors: [
    { s: m.drop + 20, x: -4, y: 0, radius: 3.5, axis: 'y', amplitude: 4, frequency: 0.4 },
    { s: m.field1 + 15, x: 2, y: -1, radius: 4, axis: 'x', amplitude: 5, frequency: 0.35 },
    { s: m.field1 + 85, x: -1, y: 4, radius: 3.5, axis: 'x', amplitude: 6, frequency: 0.3 },
    { s: m.climb + 15, x: 5, y: 3, radius: 3 },
    { s: m.gap + 15, x: 0, y: 0, radius: 4, axis: 'y', amplitude: 5, frequency: 0.4 },
    { s: m.gap + 85, x: -6, y: -2, radius: 3.5 },
    { s: m.spiral + 20, x: -2, y: 1, radius: 3.5, axis: 'x', amplitude: 5, frequency: 0.45 },
    { s: m.hook + 80, x: 3, y: -1, radius: 3.5, axis: 'y', amplitude: 5, frequency: 0.5 },
    { s: m.final + 80, x: 0, y: 2, radius: 4, axis: 'y', amplitude: 5, frequency: 0.3 },
    { s: m.final + 160, x: 5, y: -3, radius: 3, axis: 'x', amplitude: 4, frequency: 0.5 }
  ],
  boosts: [
    { s: m.boostRun + 75, x: 0, y: 0, w: 9, h: 9, d: 25 }
  ]
};
