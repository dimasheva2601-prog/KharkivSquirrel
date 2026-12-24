// Збирає теку www/ для Android-застосунку (Capacitor): ті самі файли, що й сайт, без тестів, документів і модуля розпізнавання (22 МБ).
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname, OUT = ROOT + 'www/';
const KEEP = ['index.html', 'manifest.webmanifest', 'sw.js', 'css', 'js', 'data', 'img', 'icons', 'audio', 'vendor'];
rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT);
for (const f of KEEP) if (existsSync(ROOT + f)) cpSync(ROOT + f, OUT + f, { recursive: true });
console.log('www/ готово:', KEEP.join(', '));
