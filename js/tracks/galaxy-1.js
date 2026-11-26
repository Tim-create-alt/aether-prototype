// Strecke 3 – Galaxie: Ringe im All, Meteoriten als Hindernisse, Steig- und Sinkflüge.
import { buildPath } from './builder.js';

const { points, marks: m } = buildPath([
  { straight: 140 },
  { turn: 30, radius: 150, dy: 20, mark: 'rise' },
  { straight: 120, mark: 'field1' },
  { turn: -60, radius: 120, dy: -25 },
  { straight: 140, mark: 'dive' },
  { turn: 45, radius: 110, dy: 15, mark: 'spiral' },
  { turn: 45, radius: 110, dy: 15 },
  { straight: 150, mark: 'field2' },
  { turn: -40, radius: 130, dy: -20 },
  { straight: 120, mark: 'boostRun' },
  { turn: 25, radius: 160 },
  { straight: 200, mark: 'final' }
]);

export default {
  id: 'galaxy-1',
  name: 'Asteroidengürtel',
  world: 'galaxy',
  seed: 37,
  targetTime: 37,
  palette: {
    background: 0x0a1430, skyTop: 0x02040c,
    nebula: [0x1d4f8a, 0x3a2a7a],
    skyBody: { color: 0xffc060, radius: 24, direction: [0.5, 0.3, -1], ring: false, glow: 0.12 },
    beacons: { color: 0x40e0ff, spacing: 14 },
    streaks: { count: 750, colors: [0xffffff, 0x9fdcff, 0xffd890] },
    finish: 0xffd060
  },
  path: points,
  corridor: { x: 16, up: 12, down: 12 },
  asteroids: 240,
  checkpoints: [{ s: m.field1 + 10 }, { s: m.spiral + 10 }, { s: m.field2 + 140 }, { s: m.final + 10 }],
  gates: [
    { s: 100, x: 0, y: 0, radius: 5.5 },
    { s: m.rise + 50, x: -4, y: 4, radius: 5.5 },
    { s: m.field1 + 60, x: 5, y: 0, radius: 5 },
    { s: m.field1 + 170, x: -4, y: -3, radius: 5 },
    { s: m.dive + 60, x: 0, y: -5, radius: 5 },
    { s: m.spiral + 70, x: -6, y: 3, radius: 5 },
    { s: m.spiral + 150, x: 0, y: 6, radius: 5, type: 'moving', axis: 'x', amplitude: 4, frequency: 0.4 },
    { s: m.field2 + 50, x: 6, y: 0, radius: 4.5 },
    { s: m.field2 + 120, x: -2, y: -4, radius: 4.5 },
    { s: m.boostRun + 20, x: 0, y: 0, radius: 4.5 },
    { s: m.final + 50, x: 5, y: 3, radius: 4.5 },
    { s: m.final + 130, x: -4, y: -2, radius: 4.5, type: 'moving', axis: 'y', amplitude: 3, frequency: 0.5 },
    { s: m.final + 190, x: 0, y: 0, radius: 4 }
  ],
  meteors: [
    { s: m.field1 + 25, x: -6, y: 2, radius: 3.5 },
    { s: m.field1 + 95, x: 2, y: -2, radius: 4 },
    { s: m.field1 + 130, x: 9, y: 5, radius: 3 },
    { s: m.field1 + 200, x: 5, y: -6, radius: 3.5, axis: 'x', amplitude: 5, frequency: 0.3 },
    { s: m.dive + 100, x: -5, y: 0, radius: 4 },
    { s: m.spiral + 110, x: 4, y: 2, radius: 3.5 },
    { s: m.field2 + 15, x: -3, y: 3, radius: 4, axis: 'y', amplitude: 4, frequency: 0.35 },
    { s: m.field2 + 85, x: 1, y: 2, radius: 3.5 },
    { s: m.field2 + 145, x: 6, y: -7, radius: 3 },
    { s: m.final + 90, x: -1, y: 1, radius: 4, axis: 'x', amplitude: 5, frequency: 0.25 },
    { s: m.final + 160, x: 6, y: -5, radius: 3 }
  ],
  boosts: [
    { s: m.boostRun + 75, x: 0, y: 0, w: 10, h: 10, d: 30 }
  ]
};
