/** 83.456 → "1:23.45" */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.00';
  const totalCs = Math.round(seconds * 100);
  const m = Math.floor(totalCs / 6000);
  const s = Math.floor((totalCs % 6000) / 100);
  const cs = totalCs % 100;
  return `${m}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

/** 1536000 → "1.5 MB" */
export function formatBytes(bytes) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  const mb = bytes / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
}

/** "Drake - Hoe Phase.mp3" → "Drake - Hoe Phase" */
export function trackTitle(fileName) {
  const base = String(fileName || '').replace(/\.[^.]+$/, '').trim();
  return base || 'Untitled track';
}
