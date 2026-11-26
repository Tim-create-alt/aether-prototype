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
  tunnels: [{ from: m.bumpStart - 12, to: m.bumpEnd + 12, x: 14, y: 0, radius: 5.5 }],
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
