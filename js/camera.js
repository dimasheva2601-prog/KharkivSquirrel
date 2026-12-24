// Камера: QR-табличка, AR «раніше / зараз». Кадри не залишають пристрій.
let stream = null, raf = 0;
export function stopCamera() { cancelAnimationFrame(raf); raf = 0; if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } }

export async function open(cam, onErr) {
  if (!navigator.mediaDevices?.getUserMedia) { onErr('Камера недоступна в цьому браузері. Введіть код із таблички вручну.'); return null; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
  } catch (e) { onErr(e.name === 'NotAllowedError' ? 'Доступ до камери заборонено. Дозвольте його в налаштуваннях браузера або введіть код із таблички.' : 'Не вдалося увімкнути камеру.'); return null; }
  const v = document.createElement('video'); v.playsInline = true; v.muted = true; v.srcObject = stream;
  cam.prepend(v); await v.play().catch(() => {});
  return v;
}

export async function startQr(cam, onText, onErr) {
  const frame = document.createElement('div'); frame.className = 'frame'; cam.append(frame);
  const v = await open(cam, onErr); if (!v) return;
  const det = 'BarcodeDetector' in window ? new window.BarcodeDetector({ formats: ['qr_code'] }) : null;
  // jsQR (≈ 250 КБ) потрібен лише там, де немає вбудованого BarcodeDetector (наприклад, iPhone), і лише коли сканер відкрито.
  if (!det && !window.jsQR) await new Promise(ok => { const s = document.createElement('script'); s.src = 'vendor/jsQR.js'; s.onload = s.onerror = ok; document.head.append(s); });
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
  let busy = false;
  const tick = async () => {
    if (!stream) return;
    if (!busy && v.readyState >= 2) {
      busy = true;
      try {
        let text = null;
        if (det) { const r = await det.detect(v); text = r[0]?.rawValue || null; }
        else if (window.jsQR) {
          const w = 480, h = Math.round(w * v.videoHeight / v.videoWidth) || 360; c.width = w; c.height = h;
          ctx.drawImage(v, 0, 0, w, h); const r = window.jsQR(ctx.getImageData(0, 0, w, h).data, w, h); text = r?.data || null;
        }
        if (text) { onText(text); }
      } catch { /* наступний кадр */ }
      busy = false;
    }
    raf = requestAnimationFrame(tick);
  };
  tick();
}

export async function startAr(cam, ov, onSeen, onErr) {
  cam.append(ov); ov.style.opacity = .7;
  const v = await open(cam, onErr); if (!v) return;
  setTimeout(() => stream && onSeen(), 4000);
}
