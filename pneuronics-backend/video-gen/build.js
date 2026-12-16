// Builds narrated, animated lesson videos.
//   node build.js [--ids a,b] [--limit N] [--skip N] [--conc N] [--force]
// Reads work/lessons/<id>.json (see export.js), writes ../videos/<id>.mp4
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const puppeteer = require('puppeteer-core');
const { narrate, words } = require('./narrate');
const { slideHtml } = require('./render');

const ARG = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? null : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const CONC = +ARG('conc') || 3;
const TTS_PAR = +process.env.TTS_PAR || 3;
const VOICE = process.env.TTS_VOICE || 'en-US-AndrewNeural';
const RATE = process.env.TTS_RATE ? +process.env.TTS_RATE : -0.05;
const FPS = 12, GAP = 0.55, XF = 0.5;
const EDGE = process.env.BROWSER || (fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe');
const ROOT = __dirname, WORK = path.join(ROOT, 'work'), OUT = path.join(ROOT, '..', 'videos');
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(path.join(WORK, 'done'), { recursive: true });

const run = (cmd, args) => new Promise((res, rej) => {
  const p = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
  p.stderr.on('data', d => { err += d; if (err.length > 4000) err = err.slice(-4000); });
  p.on('close', c => c === 0 ? res() : rej(new Error(cmd + ' exit ' + c + '\n' + err)));
});

const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function tts(clientBox, text, file) {
  if (fs.existsSync(file) && fs.statSync(file).size > 500) return;
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  let lastErr;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      if (!clientBox.c) { clientBox.c = new MsEdgeTTS(); await clientBox.c.setMetadata(VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3); }
      const { audioStream } = clientBox.c.toStream(xml(text), { rate: RATE });
      const bufs = [];
      await new Promise((res, rej) => { audioStream.on('data', d => bufs.push(d)); audioStream.on('error', rej); audioStream.on('close', res); });
      const buf = Buffer.concat(bufs);
      if (buf.length < 500) throw new Error('empty audio');
      fs.writeFileSync(file, buf); return;
    } catch (e) { lastErr = e; try { clientBox.c && clientBox.c.close && clientBox.c.close(); } catch (_) {} clientBox.c = null; await new Promise(r => setTimeout(r, 800 * (attempt + 1))); }
  }
  throw lastErr;
}

async function buildLesson(_unused, id) {
  const outFile = path.join(OUT, id + '.mp4');
  if (!ARG('force') && fs.existsSync(outFile)) return { skipped: true };
  const lesson = JSON.parse(fs.readFileSync(path.join(WORK, 'lessons', id + '.json'), 'utf8'));
  const slides = narrate(lesson);
  const steps = []; slides.forEach((s, si) => s.items.forEach((it, ii) => steps.push({ si, ii, say: it.say, pause: it.pause || 0 })));
  const dir = path.join(WORK, 'tmp', id); fs.mkdirSync(dir, { recursive: true });

  // 1) narration audio, one clip per step
  const T = [Date.now()];
  const boxes = Array.from({ length: TTS_PAR }, () => ({})); let tk = 0;
  await Promise.all(boxes.map(async box => {
    while (tk < steps.length) {
      const k = tk++; const f = path.join(dir, `s${k}.mp3`); await tts(box, steps[k].say, f);
      steps[k].dur = fs.statSync(f).size * 8 / 48000;       // CBR 48 kbps
    }
    try { box.c && box.c.close && box.c.close(); } catch (_) {}
  }));
  T.push(Date.now());

  // 2) one screenshot per step
  let browser; for (let a = 0; ; a++) { try { browser = await puppeteer.launch({ executablePath: EDGE, headless: true, timeout: 90000, args: ['--no-sandbox', '--disable-gpu'] }); break; } catch (e) { if (a >= 3) throw e; await new Promise(r => setTimeout(r, 3000)); } }
  const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720 });
  for (let k = 0; k < steps.length; k++) {
    const st = steps[k];
    await page.setContent(slideHtml(lesson, slides[st.si], st.ii, (k + 1) / steps.length), { waitUntil: 'domcontentloaded' });
    await page.screenshot({ path: path.join(dir, `i${k}.jpg`), type: 'jpeg', quality: 88 });
  }
  await browser.close(); T.push(Date.now());

  // 3) clips: crossfade from previous frame to this one while the line is spoken
  const vlist = [], alist = []; let total = 0;
  for (let k = 0; k < steps.length; k++) {
    const D = Math.ceil((steps[k].dur + GAP + steps[k].pause) * FPS) / FPS; total += D;
    const prev = path.join(dir, `i${Math.max(0, k - 1)}.jpg`), cur = path.join(dir, `i${k}.jpg`);
    const slideChange = k > 0 && steps[k].si !== steps[k - 1].si;
    await run('ffmpeg', ['-y', '-loglevel', 'error',
      '-loop', '1', '-framerate', FPS, '-t', D, '-i', prev, '-loop', '1', '-framerate', FPS, '-t', D, '-i', cur, '-i', path.join(dir, `s${k}.mp3`),
      '-filter_complex', `[0:v][1:v]xfade=transition=${slideChange ? 'fadeblack' : 'fade'}:duration=${slideChange ? 0.6 : XF}:offset=0,format=yuv420p[v];[2:a]aresample=48000,apad=whole_dur=${D}[a]`,
      '-map', '[v]', '-t', D, '-r', FPS, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '33', '-g', FPS * 4, `-movflags`, '+faststart', path.join(dir, `c${k}.mp4`),
      '-map', '[a]', '-t', D, '-ac', '1', path.join(dir, `a${k}.wav`)]);
    vlist.push(`file 'c${k}.mp4'`); alist.push(`file 'a${k}.wav'`);
  }
  fs.writeFileSync(path.join(dir, 'v.txt'), vlist.join('\n')); fs.writeFileSync(path.join(dir, 'a.txt'), alist.join('\n'));
  const tmpOut = path.join(dir, 'final.mp4');
  await run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'v.txt'), '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'a.txt'),
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '56k', '-movflags', '+faststart', tmpOut]);
  T.push(Date.now()); if (ARG('time')) console.log('tts/shots/ffmpeg s:', [1,2,3].map(i => ((T[i]-T[i-1])/1000).toFixed(0)).join('/'), 'steps', steps.length);
  fs.copyFileSync(tmpOut, outFile);
  fs.rmSync(dir, { recursive: true, force: true });
  const info = { id, title: lesson.title, seconds: Math.round(total), words: slides.reduce((a, s) => a + s.items.reduce((b, i) => b + words(i.say), 0), 0), steps: steps.length, bytes: fs.statSync(outFile).size };
  fs.writeFileSync(path.join(WORK, 'done', id + '.json'), JSON.stringify(info));
  return info;
}

(async () => {
  let ids = fs.readdirSync(path.join(WORK, 'lessons')).map(f => f.replace('.json', ''));
  // stable order: phase, module, lesson
  const meta = Object.fromEntries(ids.map(i => { const l = JSON.parse(fs.readFileSync(path.join(WORK, 'lessons', i + '.json'))); return [i, [l.phaseOrder, l.moduleOrder, l.order]]; }));
  ids.sort((a, b) => { for (let k = 0; k < 3; k++) if (meta[a][k] !== meta[b][k]) return meta[a][k] - meta[b][k]; return 0; });
  if (ARG('ids')) ids = ARG('ids').split(',');
  if (ARG('skip')) ids = ids.slice(+ARG('skip'));
  if (ARG('limit')) ids = ids.slice(0, +ARG('limit'));
  const browser = null;
  let next = 0, ok = 0, fail = 0, skip = 0; const t0 = Date.now();
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        const r = await buildLesson(browser, id);
        if (r.skipped) skip++; else { ok++; console.log(`[${ok + fail + skip}/${ids.length}] ${id} ${(r.seconds / 60).toFixed(1)}min ${(r.bytes / 1e6).toFixed(1)}MB ${r.title.slice(0, 60)}`); }
      } catch (e) { fail++; console.log(`FAIL ${id}: ${String(e.message).slice(0, 300)}`); fs.appendFileSync(path.join(WORK, 'failed.log'), id + '\t' + String(e.message).slice(0, 300).replace(/\s+/g, ' ') + '\n'); }
    }
  };
  await Promise.all(Array.from({ length: CONC }, worker));
  console.log({ ok, fail, skip, minutes: ((Date.now() - t0) / 60000).toFixed(1) });
})();
