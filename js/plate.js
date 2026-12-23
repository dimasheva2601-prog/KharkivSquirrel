// Ключ QR-таблички: перші 6 hex-символів SHA-256 від «id:КОД».
// Той самий алгоритм має plates/make_plates.py — тест tests/plate.test.mjs стежить за збігом.
export const norm = s => (s || '').trim().toUpperCase().replace(/[’'`\s-]/g, '');
export async function plateKey(p) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${p.id}:${norm(p.code)}`));
  return [...new Uint8Array(h)].slice(0, 3).map(x => x.toString(16).padStart(2, '0')).join('');
}
// Повертає місце, якщо посилання з таблички справжнє, інакше null.
export async function parsePlate(text, places, base = 'https://example.org/') {
  try {
    const u = new URL(text, base), q = new URLSearchParams(u.hash.slice(1));
    const p = places.find(x => x.id === q.get('p')); if (!p) return null;
    return (await plateKey(p)) === q.get('k') ? p : null;
  } catch { return null; }
}
