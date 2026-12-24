"""Генерує аудіогід: нейромережевий синтез мовлення Piper TTS → MP3 (моно, 16 кГц, 32 кбіт/с).

Українською — сценарії з data/audio.json (числа словами), англійською — з полів *_en у data/places.json.
Голоси (завантажити з https://github.com/rhasspy/piper/releases/tag/v0.0.2 і розпакувати):
  uk-lada-x-low.onnx   (датасет lada, Apache 2.0)
  en-gb-alan-low.onnx  (mimic3 apope)
Запуск: python3 tools/make_audio.py <тека з голосами>
Результат: audio/<мова>/<id>.mp3 і data/audio-files.json (шляхи й тривалість).
"""
import json, os, subprocess, sys, tempfile, wave, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = sys.argv[1] if len(sys.argv) > 1 else '/tmp/voices'
def voice(name):
    hits = glob.glob(os.path.join(VOICES, '**', name), recursive=True)
    if not hits: sys.exit(f'Немає голосу {name} у {VOICES}')
    return hits[0]
VOICE = {'uk': voice('uk-lada-x-low.onnx'), 'en': voice('en-gb-alan-low.onnx')}
places = json.load(open(os.path.join(ROOT, 'data', 'places.json')))['places']
scripts = json.load(open(os.path.join(ROOT, 'data', 'audio.json')))

def en_script(p):
    name = p['name_en'].replace(' (lost)', '')
    return f"Hi! I'm {p['keeper_en']}, the keeper of {name}. {p['text_en']} And here is a fun fact: {p['fact_en']}"

out = {'voice': {'uk': 'Piper TTS · uk-lada-x-low', 'en': 'Piper TTS · en-gb-alan-low'}, 'files': {'uk': {}, 'en': {}}}
for lang in ('uk', 'en'):
    os.makedirs(os.path.join(ROOT, 'audio', lang), exist_ok=True)
    for p in places:
        text = scripts['uk'].get(p['id']) if lang == 'uk' else en_script(p)
        if not text: print('пропущено', lang, p['id']); continue
        with tempfile.TemporaryDirectory() as t:
            wav = os.path.join(t, 'a.wav')
            # length_scale 1.08 — трохи повільніше, щоб дитині й туристу було зручно слухати.
            subprocess.run([sys.executable, '-m', 'piper', '-m', VOICE[lang], '-f', wav, '--length-scale', '1.08', '--sentence-silence', '0.35'],
                           input=text.encode(), check=True, stderr=subprocess.DEVNULL)
            w = wave.open(wav); sec = w.getnframes() / w.getframerate(); w.close()
            mp3 = os.path.join(ROOT, 'audio', lang, f"{p['id']}.mp3")
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ac', '1', '-ar', '16000',
                            '-c:a', 'libmp3lame', '-b:a', '32k', mp3], check=True)
        out['files'][lang][p['id']] = {'src': f"audio/{lang}/{p['id']}.mp3", 'sec': round(sec), 'text': text}
        print(lang, p['id'], round(sec), 's', os.path.getsize(mp3) // 1024, 'KB')
json.dump(out, open(os.path.join(ROOT, 'data', 'audio-files.json'), 'w'), ensure_ascii=False, indent=1)
