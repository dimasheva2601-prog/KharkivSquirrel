import { FilesetResolver, ImageEmbedder } from '../vendor/mediapipe/vision_bundle.mjs';
export { distance } from './gps.js';

// Усі шляхи відносні: працює і на username.github.io/repo/, і локально.
const url = (p) => new URL('../' + p, import.meta.url).href;
export const MODEL = 'mobilenet_v1_1.0_224_quant_embedding_extractor';
const DRAFTS = 'bilochky.drafts.v1';
const CAUGHT = 'bilochky.caught.v1';

export const $ = (s) => document.querySelector(s);

/* ---------- локальне сховище ---------- */
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const getDrafts = () => read(DRAFTS);
export const saveDraft = (loc) => write(DRAFTS, { ...getDrafts(), [loc.id]: loc });
export const deleteDraft = (id) => { const d = getDrafts(); delete d[id]; write(DRAFTS, d); };
export const getCaught = () => read(CAUGHT);
export const saveCaught = (id, info) => write(CAUGHT, { ...getCaught(), [id]: info });
export const resetCaught = () => write(CAUGHT, {});

/* ---------- дані з репозиторію + чернетки з телефона ---------- */
async function fetchJson(path) {
  const r = await fetch(url(path), { cache: 'no-cache' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}

export const BACKGROUND = 'background';

async function loadVectors(id) {
  let refs = null;
  try { refs = await fetchJson(`data/refs/${id}.json`); } catch (e) { console.warn(e); }
  return refs && refs.model === MODEL ? refs.vectors : [];
}

// Повертає місця та «фон»: кадри сторонніх речей, схожість із якими скасовує збіг.
export async function loadData() {
  const base = await fetchJson('data/locations.json');
  if (!base) throw new Error('Немає data/locations.json');
  const locations = await Promise.all(base.locations.map(
    async (loc) => ({ ...loc, vectors: await loadVectors(loc.id) })));
  let background = { id: BACKGROUND, name: '🚫 Фон (сторонні речі)', vectors: await loadVectors(BACKGROUND) };
  for (const draft of Object.values(getDrafts())) {
    const merged = { ...draft, draft: true };
    if (draft.id === BACKGROUND) { background = merged; continue; }
    const i = locations.findIndex((l) => l.id === draft.id);
    if (i >= 0) locations[i] = merged; else locations.push(merged);
  }
  return { locations, background };
}

/* ---------- ембедінги ---------- */
// int8 + base64: ~1.4 КБ на один еталонний кадр.
export function encodeVector(v) {
  let max = 0;
  for (const x of v) max = Math.max(max, Math.abs(x));
  const q = Int8Array.from(v, (x) => Math.round((x / (max || 1)) * 127));
  return btoa(String.fromCharCode(...new Uint8Array(q.buffer)));
}
function normalize(v) {
  let n = 0;
  for (const x of v) n += x * x;
  n = Math.sqrt(n) || 1;
  return v.map((x) => x / n);
}
const cache = new Map();
export function decodeVector(s) {
  if (!cache.has(s)) {
    const bytes = Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    cache.set(s, normalize(Float32Array.from(new Int8Array(bytes.buffer))));
  }
  return cache.get(s);
}

export async function createEmbedder() {
  const fileset = await FilesetResolver.forVisionTasks(url('vendor/mediapipe'));
  const embedder = await ImageEmbedder.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: url(`models/${MODEL}.tflite`) },
  });
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 224;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Центральний квадрат кадру -> вектор (центрований і нормований).
  return function embed(source) {
    const w = source.videoWidth || source.naturalWidth || source.width;
    const h = source.videoHeight || source.naturalHeight || source.height;
    if (!w || !h) return null;
    const s = Math.min(w, h);
    ctx.drawImage(source, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 224, 224);
    const raw = Float32Array.from(embedder.embed(canvas).embeddings[0].floatEmbedding);
    const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
    return normalize(raw.map((x) => x - mean));
  };
}

// Оцінка місця = середнє двох найсхожіших еталонів (стійкіше до одного випадкового збігу).
export function score(vector, loc) {
  if (!loc.vectors?.length) return null;
  const sims = loc.vectors.map((s) => {
    const r = decodeVector(s);
    let d = 0;
    for (let i = 0; i < r.length; i++) d += r[i] * vector[i];
    return d;
  }).sort((a, b) => b - a);
  return sims.length > 1 ? (sims[0] + sims[1]) / 2 : sims[0];
}

/* ---------- гео та камера ---------- */
export const hasCoords = (l) => Number.isFinite(l.lat) && Number.isFinite(l.lon);
export const formatDistance = (m) => (m < 950 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toFixed(1)} км`);

export function watchPosition(onPos, onError) {
  if (!navigator.geolocation) { onError(); return; }
  navigator.geolocation.watchPosition(
    (p) => onPos({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy }),
    onError,
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );
}

export async function startCamera(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Камера доступна лише через HTTPS (або localhost).');
  video.srcObject = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  await video.play();
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
