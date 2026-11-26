// Sterne, Bestzeiten und Freischaltungen – gespeichert im Browser (localStorage)
import { STORAGE_KEYS } from './config.js';
import { loadJSON, saveJSON } from './util.js';

export const UNLOCK_STARS = 2;   // so viele Sterne braucht die vorige Strecke

let data = loadJSON(STORAGE_KEYS.progress, {});

export function trackProgress(id) {
  return data[id] || { stars: 0, bestTime: null };
}

export function isUnlocked(tracks, index) {
  if (index === 0) return true;
  return trackProgress(tracks[index - 1].id).stars >= UNLOCK_STARS;
}

// ★ Ziel erreicht · ★★ unter Zielzeit · ★★★ unter Zielzeit, ohne Fehler und ohne Crash
export function computeStars(track, result) {
  let stars = 1;
  if (result.totalTime <= track.targetTime) {
    stars = 2;
    if (result.errors === 0 && result.crashes === 0) stars = 3;
  }
  return stars;
}

// Speichert ein Ergebnis; liefert, was neu ist (für den Abschlussbildschirm)
export function recordResult(track, result, stars) {
  const prev = trackProgress(track.id);
  const isNewBest = prev.bestTime === null || result.totalTime < prev.bestTime;
  const next = {
    stars: Math.max(prev.stars, stars),
    bestTime: isNewBest ? result.totalTime : prev.bestTime
  };
  data = { ...data, [track.id]: next };
  saveJSON(STORAGE_KEYS.progress, data);
  return { isNewBest, bestTime: next.bestTime, starsBefore: prev.stars, starsNow: next.stars };
}
