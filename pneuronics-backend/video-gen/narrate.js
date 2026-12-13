// Turns a lesson (blocks from DB) into a list of slides, each with timed "items".
// Each item has `show` (what appears on screen) and `say` (what the voice reads).
// Pure and deterministic: no network, no model.

const WORD_BUDGET = +process.env.WORD_BUDGET || 1450; // ~10 min at the narration rate

// ── text helpers ──────────────────────────────────────────────
const words = s => (s.match(/\S+/g) || []).length;

function stripMd(s) {
  return String(s == null ? '' : s)
    .replace(/```[a-z]*\n?/gi, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1').replace(/^#{1,6}\s*/gm, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/[ \t]+/g, ' ').trim();
}

function speak(s) {
  s = stripMd(s);
  s = s.replace(/https?:\/\/\S+/g, 'a link')
    .replace(/\be\.g\./gi, 'for example,').replace(/\bi\.e\./gi, 'that is,').replace(/\bvs\.?(?=\s)/gi, 'versus')
    .replace(/\betc\./gi, 'and so on.').replace(/\bapprox\./gi, 'approximately')
    .replace(/->|→|⇒|=>/g, ' gives ').replace(/<-|←/g, ' from ')
    .replace(/≈/g, ' approximately ').replace(/≥|>=/g, ' at least ').replace(/≤|<=/g, ' at most ')
    .replace(/!=|≠/g, ' is not equal to ').replace(/==/g, ' equals ').replace(/×/g, ' times ')
    .replace(/(\d)\s*%/g, '$1 percent').replace(/~\s*(\d)/g, 'about $1')
    .replace(/\s=\s/g, ' equals ').replace(/\s\+\s/g, ' plus ').replace(/\s&\s/g, ' and ')
    .replace(/\s\/\s/g, ' or ').replace(/&/g, ' and ')
    .replace(/([A-Za-z0-9])_(?=[A-Za-z0-9])/g, '$1 ')
    .replace(/[─-╿▀-▟|]/g, ' ').replace(/[{}\[\]<>\\^`#*_~]/g, ' ')
    .replace(/\s*[\n\r]+\s*/g, '. ').replace(/\.\s*\./g, '.').replace(/\s*--+\s*/g, ', ')
    .replace(/\s+/g, ' ').replace(/\s+([.,;:!?])/g, '$1').trim();
  return s;
}

function splitSentences(s) {
  const out = s.match(/[^.!?]+(?:[.!?]+(?=\s|$)|$)/g) || [s];
  return out.map(x => x.trim()).filter(Boolean);
}

// split a long bullet into chunks of <= max words, on sentence (then clause) boundaries
function chunkText(t, max = 42) {
  if (words(t) <= max) return [t];
  const chunks = []; let cur = '';
  const push = piece => {
    if (cur && words(cur + ' ' + piece) > max) { chunks.push(cur); cur = piece; }
    else cur = cur ? cur + ' ' + piece : piece;
  };
  for (const sen of splitSentences(t)) {
    if (words(sen) <= max) push(sen);
    else for (const cl of sen.split(/(?<=[,;:])\s+/)) {
      if (words(cl) <= max) push(cl);
      else { const w = cl.split(/\s+/); for (let i = 0; i < w.length; i += max) push(w.slice(i, i + max).join(' ')); }
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

function bulletsOf(body) {
  const lines = stripMd(body).split('\n').map(l => l.trim()).filter(Boolean);
  const bullets = [];
  for (const l of lines) {
    if (/^[•\-*–]\s*/.test(l) || !bullets.length) bullets.push(l.replace(/^[•\-*–]\s*/, ''));
    else if (/^\d+[.)]\s/.test(l)) bullets.push(l);
    else bullets[bullets.length - 1] += ' ' + l;
  }
  return bullets.filter(Boolean);
}

// ── code explainer ────────────────────────────────────────────
function explainLine(l) {
  const t = l.trim(); let m;
  if (!t) return '';
  if ((m = t.match(/^#+\s*(.+)/)) || (m = t.match(/^\/\/\s*(.+)/))) return speak(m[1]) + '.';
  if ((m = t.match(/^(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)/))) {
    const a = m[2].split(',').map(x => x.split(/[:=]/)[0].trim()).filter(x => x && x !== 'self');
    return `This defines a function called ${speak(m[1])}${a.length ? ', which takes ' + a.slice(0, 4).map(speak).join(', ') : ''}.`;
  }
  if ((m = t.match(/^function\s+(\w+)/))) return `This defines a function called ${speak(m[1])}.`;
  if ((m = t.match(/^class\s+(\w+)/))) return `This defines a class called ${speak(m[1])}.`;
  if ((m = t.match(/^import\s+([\w., ]+)/))) return `It imports ${speak(m[1])}.`;
  if ((m = t.match(/^from\s+([\w.]+)\s+import\s+(.+)/))) return `It imports ${speak(m[2])} from ${speak(m[1])}.`;
  if ((m = t.match(/^for\s+(.+?)\s+in\s+(.+?):?$/))) return `A loop goes over ${speak(m[2])}, one ${speak(m[1])} at a time.`;
  if ((m = t.match(/^while\s+(.+?):?$/))) return `This loop keeps running while ${speak(m[1])}.`;
  if ((m = t.match(/^(?:if|elif)\s+(.+?):?$/))) return `If ${speak(m[1])}, then the next lines run.`;
  if (/^else\s*:?$/.test(t)) return 'Otherwise, the else branch runs.';
  if ((m = t.match(/^return\s+(.+)/))) return `It returns ${speak(m[1])}.`;
  if ((m = t.match(/^print\((.*)\)$/))) return `It prints ${speak(m[1])}.`;
  if ((m = t.match(/^(?:const|let|var)?\s*([\w.\[\]]+)\s*=\s*(.+)$/)) && !/==/.test(t)) return `It sets ${speak(m[1])} to ${speak(m[2])}.`;
  if (/^(try|except|finally|with)\b/.test(t)) return `This is a ${t.split(/\W/)[0]} block.`;
  return '';
}

function codeSteps(code) {
  const lines = String(code).replace(/\s+$/, '').split('\n');
  const shown = lines.slice(0, 60);
  const chunks = [];
  let cur = [];
  const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
  shown.forEach((l, i) => {
    if (/^\s*(def |class |function |async def )/.test(l) && cur.length > 2) flush();
    cur.push(i);
    if (cur.length >= 7 || (!l.trim() && cur.length > 3)) flush();
  });
  flush();
  return { lines: shown, truncated: lines.length > shown.length, total: lines.length,
    chunks: chunks.map(idx => {
      const sentences = idx.map(i => explainLine(shown[i])).filter(Boolean).slice(0, 3);
      return { a: idx[0], b: idx[idx.length - 1], say: sentences.join(' ') || 'This part continues the same logic with a few supporting lines.' };
    }) };
}

// ── main ──────────────────────────────────────────────────────
function narrate(lesson) {
  const slides = [];
  const title = stripMd(lesson.title);
  const ctx = [lesson.module, lesson.phase].filter(Boolean).map(stripMd);

  slides.push({ kind: 'title', heading: title, sub: ctx.join('  ·  '), items: [
    { show: title, say: `Welcome to Neuronix Learning. In this lesson: ${speak(title)}.`, prio: 0 },
    ...(ctx.length ? [{ show: ctx.join(' · '), say: `This lesson is part of ${speak(ctx[0])}${ctx[1] ? ', in ' + speak(ctx[1]) : ''}.`, prio: 0 }] : [])] });

  const objs = (lesson.objectives || []).map(stripMd).filter(Boolean).slice(0, 6);
  if (objs.length) slides.push({ kind: 'bullets', heading: 'What you will learn', items: [
    { show: '', say: 'By the end of this lesson, you will be able to do the following.', prio: 0, lead: true },
    ...objs.map(o => ({ show: o, say: speak(o) + '.', prio: 0 }))] });

  let section = ''; let lead = '';
  const h2s = [];
  const addSlide = sl => { sl.section = sl.section || section; if (lead && sl.items[0]) { sl.items[0].say = lead + ' ' + sl.items[0].say; lead = ''; } slides.push(sl); };

  for (const b of lesson.blocks) {
    const d = b.data || {};
    switch (b.type) {
      case 'heading': {
        const t = stripMd(d.textEn || '');
        if (!t || d.level === 'H1') break;
        section = t; h2s.push(t);
        lead = `Next, ${speak(t)}.`;
        break;
      }
      case 'concept': case 'text': {
        const head = stripMd(d.headingEn || '');
        if (/^lesson info$/i.test(head)) break;
        const body = d.bodyEn || d.descEn || '';
        const bl = bulletsOf(body);
        const items = [];
        bl.forEach((bu, bi) => chunkText(bu).forEach((c, ci) => items.push({ show: c, say: speak(c), prio: bi === 0 && ci === 0 ? 0 : bi < 2 ? 1 : 2, cont: ci > 0 })));
        if (head) items.unshift({ show: '', say: speak(head) + '.', prio: 0, lead: true });
        // paginate: <= 5 bullets and <= 85 words per slide
        let page = [], w = 0, n = 0, first = true;
        const flush = () => { if (page.some(i => !i.lead)) addSlide({ kind: 'bullets', heading: head || section || title, items: page }); page = []; w = 0; n = 0; };
        for (const it of items) {
          if (!it.lead && (n >= 5 || w + words(it.show) > 110)) flush();
          page.push(it); if (!it.lead) { n++; w += words(it.show); }
        }
        flush();
        break;
      }
      case 'example': {
        const lines = stripMd(d.textEn || '').split('\n').map(x => x.trim()).filter(Boolean);
        addSlide({ kind: 'bullets', heading: d.tag || 'Example', items: [
          { show: '', say: 'Here is an example.', prio: 1, lead: true },
          ...lines.slice(0, 5).map((l, i) => ({ show: l, say: speak(l), prio: i ? 2 : 1 }))] });
        break;
      }
      case 'table': {
        const head = stripMd(d.headingEn || '');
        let H = d.headers, R = d.rows;
        if (typeof R === 'string') { const g = R.split('\n').filter(x => x.trim()).map(x => x.split('|').map(c => c.trim())); if (!H || !H.length) H = g.shift(); else if (g.length) {} R = g; }
        if (!Array.isArray(R)) break;
        const hs = (H || []).map(stripMd); const rows = R.filter(Array.isArray).map(r => r.map(stripMd));
        if (!hs.length || !rows.length) break;
        for (let p = 0; p < Math.min(rows.length, 14); p += 7) {
          const pr = rows.slice(p, p + 7);
          addSlide({ kind: 'table', heading: head || 'Summary', headers: hs, rows: pr, items: [
            { show: '', say: (p ? 'The table continues.' : (head ? speak(head) + '. ' : '') + 'Let us go through this table.'), prio: 0, lead: true },
            ...pr.map((r, ri) => ({ row: ri, show: '', say: r.map((c, ci) => (ci ? speak(hs[ci]) + ': ' : '') + speak(c)).join('. ') + '.', prio: p + ri < 2 ? 1 : 2 }))] });
        }
        break;
      }
      case 'code': {
        const head = stripMd(d.headingEn || d.filename || 'Code');
        const cs = codeSteps(d.code || '');
        const desc = speak(d.descEn || '');
        addSlide({ kind: 'code', heading: head, filename: d.filename || '', lines: cs.lines, truncated: cs.truncated, total: cs.total, items: [
          { show: '', say: `Let us look at the code. ${speak(head)}. ${desc}`, prio: 0, hl: null },
          ...cs.chunks.map((c, i) => ({ show: '', say: c.say, prio: i < 2 ? 1 : 3, hl: [c.a, c.b] }))] });
        break;
      }
      case 'output': {
        const raw = String(d.output || '').replace(/\s+$/, '');
        if (!raw) break;
        const lines = raw.split('\n');
        const key = lines.map(l => l.trim()).filter(l => l && words(l) <= 14 && /[A-Za-z0-9]/.test(l)).slice(0, 3);
        addSlide({ kind: 'output', heading: 'Output', lines: lines.slice(0, 16), truncated: lines.length > 16, items: [
          { show: '', say: 'Running it produces this output.', prio: 1 },
          ...(key.length ? [{ show: '', say: 'The key lines are: ' + key.map(speak).join('. ') + '.', prio: 3 }] : [])] });
        break;
      }
      case 'diagram': {
        if (!d.svgCode) break;
        const head = stripMd(d.headingEn || 'Diagram');
        addSlide({ kind: 'diagram', heading: head, svg: d.svgCode, items: [
          { show: '', say: `Here is a diagram${/^diagram$/i.test(head) ? '' : ': ' + speak(head)}. ${speak(d.captionEn || '')}`, prio: 0 }] });
        break;
      }
      case 'math': {
        const f = String(d.formula || '').trim(); if (!f) break;
        addSlide({ kind: 'math', heading: stripMd(d.headingEn || 'Formula'), formula: f, items: [
          { show: '', say: `Look at this. ${speak(d.headingEn || '')}. ${speak(d.descEn || '')}`, prio: 1 }] });
        break;
      }
      case 'quiz': {
        const qs = (d.questions || []).slice(0, 5);
        qs.forEach((q, qi) => {
          const opts = (q.opts || []).map(stripMd); const L = 'ABCD';
          addSlide({ kind: 'quiz', heading: `Quick check ${qi + 1} of ${qs.length}`, q: stripMd(q.q), opts, correct: q.correct, items: [
            { show: '', say: `${qi === 0 ? 'Time for a quick check. ' : ''}Question ${qi + 1}. ${speak(q.q)}`, prio: 0 },
            { show: '', say: opts.map((o, i) => `${L[i]}: ${speak(o)}`).join('. ') + '.', prio: 0 },
            { show: '', say: 'Pause the video and think about it.', pause: 3.5, prio: 0 },
            { show: '', say: `The answer is ${L[q.correct]}: ${speak(opts[q.correct] || '')}.`, prio: 0, reveal: true }] });
        });
        break;
      }
      default: break;
    }
  }

  const topics = h2s.slice(0, 6).map(speak);
  slides.push({ kind: 'bullets', heading: 'Recap', items: [
    { show: '', say: "Let's recap what we covered.", prio: 0, lead: true },
    ...h2s.slice(0, 6).map(t => ({ show: t, say: speak(t) + '.', prio: 0 })),
    { show: '', say: 'Now try the practice exercises to lock this in. Thanks for watching, and see you in the next lesson.', prio: 0, lead: true }] });

  return trim(slides);
}

// Drop low-priority items (latest first) until the word budget fits.
function trim(slides) {
  for (const s of slides) s.items = s.items.filter(i => /[A-Za-z0-9]{2}/.test(i.say));
  const total = () => slides.reduce((a, s) => a + s.items.reduce((b, i) => b + words(i.say), 0), 0);
  for (let prio = 3; prio >= 1 && total() > WORD_BUDGET; prio--) {
    for (let si = slides.length - 1; si >= 0 && total() > WORD_BUDGET; si--) {
      const s = slides[si];
      for (let ii = s.items.length - 1; ii >= 0 && total() > WORD_BUDGET; ii--)
        if (s.items[ii].prio === prio && !s.items[ii].lead && s.kind !== 'quiz') s.items.splice(ii, 1);
    }
  }
  const out = slides.filter(s => s.items.length && !(s.kind === 'bullets' && s.items.every(i => i.lead) && s.heading !== 'Recap'));
  // table/code slides: remove row data whose item was dropped is unnecessary (rows revealed by index of kept items)
  return out;
}

module.exports = { narrate, speak, words };
