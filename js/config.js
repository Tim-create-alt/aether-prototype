/* ==========================================================================
   CONFIG – alle Stellschrauben an einem Ort
   ========================================================================== */
export const CONFIG = {
  // Bewegung
  forwardSpeed: 40,        // Einheiten pro Sekunde
  lateralSpeed: 18,        // max. Seitwärts-/Höhengeschwindigkeit
  acceleration: 6,         // wie schnell die Zielgeschwindigkeit erreicht wird
  damping: 4,              // wie schnell die Bewegung beim Loslassen abklingt
  shipRadius: 0.8,

  // Optik
  maxBank: 35,             // Grad
  maxPitch: 15,            // Grad
  cameraOffset: { x: 0, y: 2.5, z: 9 },
  cameraSmoothing: 5,
  baseFov: 70,

  // Gameplay
  perfectRatio: 0.35,
  missPenalty: 2,          // Sekunden
  checkpointPenalty: 3,    // Sekunden Strafzeit pro Crash (Neustart am Checkpoint)
  respawnDelay: 1.2,       // Sekunden zwischen Crash und Weiterflug
  respawnShield: 0.5,      // Sekunden unverwundbar nach dem Neustart am Checkpoint (Schiff leuchtet)
  boostMultiplier: 1.6,
  boostDuration: 1.5,
  boostMaxCharges: 5,      // max. speicherbare Ladungen (1 pro perfektem Gate); 1 Ladung = boostDuration Sekunden gedrückt halten

  // Sensoren
  tiltSensitivity: 1.0,
  tiltDeadzone: 2,         // Grad
  tiltMaxAngle: 20,        // Grad Neigung = volle Auslenkung
  invertPitch: false,

  // Ton
  soundVolume: 0.6,

  // Technik & Feinheiten
  maxDeltaTime: 0.05,      // Sekunden, Obergrenze für deltaTime
  boostSmoothing: 3,       // wie weich der Boost ein- und ausblendet
  cameraLookAhead: 14,     // Kamera schaut so weit vor das Schiff
  cameraRoll: 0.3,         // Anteil der Schiffsschräglage, den die Kamera mitrollt
  gateTube: 0.22,          // Dicke des Gate-Rings (nur Optik)
  gateFadeTime: 0.6,       // Sekunden, bis durchflogene Gates ausgeblendet sind
  feedbackDuration: 0.8,   // Sekunden für „PERFEKT“ / „VERFEHLT“
  noticeDuration: 4,       // Sekunden für Hinweise
  boostFovAdd: 8,          // Grad zusätzliches Sichtfeld bei vollem Boost
  curveBank: 32,           // Schräglage in Kurven: Faktor auf die Bahnkrümmung (zeigt Kurven früh an)
  curveBankMax: 28,        // Grad, maximale automatische Kurvenneigung
  shakeDuration: 0.45,     // Sekunden Kamerawackeln beim Crash
  shakeAngle: 1.8,         // Grad maximale Wackel-Auslenkung
  crashParticles: 90,
  crashParticleSpeed: 22,
  crashParticleLife: 1.1,
  gatePulseFrequency: 1.6,
  gatePulseScale: 0.06,
  gatePulseMinOpacity: 0.6,
  ghostInterval: 0.05,     // Sekunden zwischen zwei Ghost-Aufzeichnungspunkten
  adaptiveResolution: true,
  targetFps: 55,
  minPixelRatio: 1,
  pixelRatioStep: 0.25,
  fpsCheckInterval: 2,
  tiltSmoothing: 12,
  joystickRadius: 60,
  joystickDeadzone: 0.12
};

// Bereiche der Schieberegler im Debug-Panel
export const CONFIG_RANGES = {
  forwardSpeed:    { min: 10,  max: 120, step: 1,    group: 'Flug' },
  lateralSpeed:    { min: 4,   max: 40,  step: 0.5,  group: 'Flug' },
  acceleration:    { min: 0.5, max: 20,  step: 0.1,  group: 'Flug' },
  damping:         { min: 0.5, max: 20,  step: 0.1,  group: 'Flug' },
  cameraSmoothing: { min: 0.5, max: 20,  step: 0.1,  group: 'Flug' },
  soundVolume:     { min: 0,   max: 1,   step: 0.05, group: 'Ton' },
  tiltSensitivity: { min: 0.2, max: 3,   step: 0.05, group: 'Sensoren' },
  tiltDeadzone:    { min: 0,   max: 10,  step: 0.5,  group: 'Sensoren' },
  tiltMaxAngle:    { min: 5,   max: 60,  step: 1,    group: 'Sensoren' },
  tiltSmoothing:   { min: 1,   max: 30,  step: 0.5,  group: 'Sensoren' }
};

// Farben & Darstellung, die nicht von der Welt abhängen
export const STYLE = {
  accent: 0x43c6f5,
  shipBody: 0xe8edf2,
  shipDark: 0x7d8a99,
  cockpit: 0x0d2a3a,
  ghost: 0x9fe8ff,
  ghostOpacity: 0.28,
  gate: 0x43c6f5,
  gateNext: 0xd4f6ff,
  gatePassed: 0x3cff8a,
  gateMissed: 0xff3c3c,
  gateOpacity: 0.5,
  gateMissedOpacity: 0.55,
  gateRadialSegments: 12,
  gateTubularSegments: 64,
  obstacle: 0xff5a3c,
  obstacleEdge: 0xffb199,
  obstacleGlow: 0.35,
  boost: 0x3cff8a,
  boostOpacity: 0.12,
  checkpoint: 0xffc46b,
  checkpointOpacity: 0.35,
  checkpointRadius: 15,
  finish: 0xffffff,
  finishBar: 0.35,
  finishOpacity: 0.06,
  caveThickness: 3.2,      // Felsdicke der Höhlenwand (Meter)
  caveRoughness: 0.22,     // Unregelmäßigkeit der Höhlenwand (Anteil des Radius, nur nach außen)
  caveCrystal: 0x5fe6ff,   // Standard-Neonfarbe der Höhlen
  caveArcSpacing: 9,       // Abstand der Neon-Ringbögen in der Höhle (Meter)
  caveGlow: 0.1,           // Eigenleuchten der Höhlenwände
  crashColor: 0xffa040,
  crashParticleSize: 0.22,
  engineBoostScale: 1.2,
  flashOpacity: 0.55,
  cameraNear: 0.1,
  cameraFarMargin: 30,
  fpsInterval: 0.5
};

// Aussehen der Welten (Strecken können einzelne Werte überschreiben)
export const WORLDS = {
  planet: {
    label: 'Planet',
    background: 0x3a1c3a,      // Horizont (Nebelfarbe)
    skyTop: 0x0c0718,          // Zenit
    fogNear: 60,
    fogFar: 430,
    ambient: 0.5,
    hemiSky: 0xffc9a0,
    hemiGround: 0x2a1020,
    sunColor: 0xffd9b0,
    sunIntensity: 1.6,
    sunDirection: [-0.4, 0.8, 0.3],
    terrainLow: 0x3a1c2a,      // Talboden / Sand
    terrainMid: 0x8a3a3a,      // Hänge
    terrainHigh: 0xd9774a,     // obere Lagen
    terrainRock: 0x4a2630,     // steile Felswände
    terrainCap: null,          // Schnee/Asche auf Gipfeln (optional)
    strata: 0.12,              // Stärke der Gesteinsschichten
    boulders: 260,
    scatter: null,             // zusätzliche Deko: 'spires' | 'embers'
    dustColor: 0xffc9a0,
    neon: 0x43c6f5,            // Neonfarbe der Höhlen
    neonAccent: 0xffa040,
    veins: null,               // Lichtadern an den Canyonwänden [{ offset, lift, color }]
    river: null,               // Fluss im Talboden { color, width, glow }
    beams: null,               // Lichtfälle { count, colors }
    finish: 0xff4fa0,          // Farbe des Ziel-Monolithen
    stars: 500,
    skyBody: { color: 0xf0b37a, radius: 38, direction: [0.5, 0.35, -1] }
  },
  galaxy: {
    label: 'Galaxie',
    background: 0x050817,
    skyTop: 0x02030a,
    fogNear: 90,
    fogFar: 420,
    ambient: 0.45,
    hemiSky: 0xa8c8ff,
    hemiGround: 0x2a1840,
    dustColor: 0x9fdcff,
    milkyWay: true,
    beacons: { color: 0x40e0ff, spacing: 14 },   // Leuchtbojen entlang der Bahn
    streaks: { count: 700, colors: [0xffffff, 0x9fdcff, 0xffd890] },   // vorbeiziehende Lichtstreifen
    neon: 0x40d8ff,
    neonAccent: 0xffa040,
    finish: 0x40e0ff,
    sunColor: 0xcfe4ff,
    sunIntensity: 1.3,
    sunDirection: [0.5, 0.6, 0.4],
    stars: 1400,
    meteorColor: 0x8a7f78,
    nebula: [0x5b2a86, 0x1d4f8a],
    skyBody: { color: 0x7a5cff, radius: 32, direction: [-0.6, 0.2, -1] }
  }
};

export const STORAGE_KEYS = {
  controlMode: 'aether.controlMode',
  progress: 'aether.progress',        // Sterne & Bestzeiten je Strecke
  ghostPrefix: 'aether.ghost.',       // Ghost je Strecke
  muted: 'aether.muted',
  lastTrack: 'aether.lastTrack'
};
