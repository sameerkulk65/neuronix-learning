// HTML for one slide in one "state" (which item is currently being narrated).
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const KW = /(#.*$|\/\/.*$|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b(?:def|class|import|from|return|if|elif|else|for|while|in|try|except|finally|with|as|lambda|yield|raise|None|True|False|and|or|not|const|let|var|function|async|await|new|export|interface|type)\b|\b\d+(?:\.\d+)?\b)/g;
function hl(line) {
  let out = '', last = 0, m; KW.lastIndex = 0;
  while ((m = KW.exec(line))) {
    out += esc(line.slice(last, m.index));
    const t = m[0], c = /^(#|\/\/)/.test(t) ? 'c' : /^["']/.test(t) ? 's' : /^\d/.test(t) ? 'n' : 'k';
    out += `<span class="${c}">${esc(t)}</span>`; last = m.index + t.length;
  }
  return out + esc(line.slice(last));
}

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{width:1280px;height:720px;overflow:hidden;background:#0b1020;color:#e6edf7;font-family:'Segoe UI',Arial,sans-serif;position:relative}
.bg{position:absolute;inset:0;background:radial-gradient(900px 500px at 85% -10%,#1d2f6b55,transparent),radial-gradient(700px 500px at -5% 110%,#0f766e44,transparent)}
.top{position:absolute;left:0;right:0;top:0;height:58px;display:flex;align-items:center;justify-content:space-between;padding:0 40px;font-size:18px;color:#8da2c7;border-bottom:1px solid #1e2a4a}
.logo{font-weight:700;color:#7dd3fc;letter-spacing:.5px}
.logo b{color:#fff}
.main{position:absolute;left:56px;right:56px;top:84px;bottom:64px}
h1.h{font-size:40px;line-height:1.15;color:#fff;font-weight:700;margin-bottom:22px;padding-left:18px;border-left:6px solid #38bdf8}
ul{list-style:none}
li{font-size:29px;line-height:1.38;margin:0 0 14px;padding-left:34px;position:relative;color:#7f8fb0;transition:none}
li:before{content:'';position:absolute;left:6px;top:15px;width:11px;height:11px;border-radius:50%;background:#334155}
li.cur{color:#fff}li.cur:before{background:#38bdf8;box-shadow:0 0 12px #38bdf8}
.foot{position:absolute;left:0;right:0;bottom:0;height:40px;display:flex;align-items:center;padding:0 40px;font-size:15px;color:#64779c;gap:20px}
.bar{flex:1;height:6px;background:#1b2745;border-radius:3px;overflow:hidden}.bar i{display:block;height:100%;background:linear-gradient(90deg,#38bdf8,#34d399)}
.sec{color:#5eead4;max-width:520px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.title-card{display:flex;flex-direction:column;justify-content:center;height:100%}
.title-card .t{font-size:58px;line-height:1.12;font-weight:800;color:#fff;max-width:1060px}
.title-card .s{margin-top:28px;font-size:26px;color:#7dd3fc}
.tag{display:inline-block;margin-bottom:22px;padding:6px 16px;border-radius:20px;background:#0ea5e933;color:#7dd3fc;font-size:18px;letter-spacing:1px;text-transform:uppercase;width:max-content}
table{border-collapse:collapse;width:100%;font-size:22px}
th{background:#16264d;color:#7dd3fc;text-align:left;padding:10px 14px;border:1px solid #243662}
td{padding:9px 14px;border:1px solid #1e2a4a;color:#9fb0cf;vertical-align:top}
tr.cur td{background:#12315a;color:#fff}
pre.code,pre.out{font-family:Consolas,'Courier New',monospace;font-size:18px;line-height:1.6;background:#060a16;border:1px solid #1e2a4a;border-radius:10px;padding:16px 0;overflow:hidden;height:100%}
.ln{display:block;padding:0 22px 0 0;white-space:pre;color:#8ea0bf;height:29px;overflow:hidden}
.ln .no{display:inline-block;width:56px;text-align:right;color:#3b4a66;margin-right:18px}
.ln.on{background:#1d3a6e;color:#fff}.ln.on .no{color:#7dd3fc}.ln.off{opacity:.7}
.c{color:#6b8e7a}.s{color:#f0b27a}.k{color:#c792ea}.n{color:#7fdbca}
.fn{font-size:16px;color:#8da2c7;margin:-14px 0 10px 24px}
pre.out{color:#a7f3d0;padding:18px 26px;font-size:22px;white-space:pre-wrap}
.diag{display:flex;align-items:center;justify-content:center;height:calc(100% - 70px)}.diag svg{width:100%;height:100%;border-radius:10px}
pre.math{font-family:Consolas,monospace;font-size:26px;line-height:1.4;background:#060a16;border:1px solid #1e2a4a;border-radius:10px;padding:24px 34px;color:#fde68a;white-space:pre-wrap}
.q{font-size:34px;line-height:1.3;color:#fff;margin-bottom:26px}
.opt{font-size:28px;margin:0 0 12px;padding:12px 20px;border-radius:10px;border:2px solid #243662;color:#cbd5e1;background:#0f1a36}
.opt b{color:#7dd3fc;margin-right:14px}
.opt.ok{border-color:#22c55e;background:#06402433;color:#fff}.opt.ok b{color:#4ade80}
.opt.dim{opacity:.35}
.pause{position:absolute;right:56px;bottom:70px;font-size:22px;color:#fbbf24}
`;

function bodyFor(s, idx) {
  const it = s.items[idx];
  switch (s.kind) {
    case 'title':
      return `<div class="title-card"><div class="tag">Neuronix Learning · Lesson</div><div class="t">${esc(s.heading)}</div>${s.sub ? `<div class="s">${esc(s.sub)}</div>` : ''}</div>`;
    case 'bullets': {
      const shown = s.items.slice(0, idx + 1).filter(i => !i.lead && i.show);
      const curIsBullet = !it.lead && it.show;
      const lis = shown.map((i, k) => `<li class="${curIsBullet && k === shown.length - 1 ? 'cur' : ''}">${esc(i.show)}</li>`).join('');
      return `<h1 class="h">${esc(s.heading)}</h1><ul>${lis}</ul>`;
    }
    case 'table': {
      const upTo = Math.max(-1, ...s.items.slice(0, idx + 1).map(i => (i.row == null ? -1 : i.row)));
      const rows = s.rows.slice(0, upTo + 1).map((r, ri) => `<tr class="${ri === it.row ? 'cur' : ''}">${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
      return `<h1 class="h">${esc(s.heading)}</h1><table><tr>${s.headers.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows}</table>`;
    }
    case 'code': {
      const hlr = it.hl || (s.items.slice(0, idx + 1).reverse().find(i => i.hl) || {}).hl;
      const win = 15; let start = 0;
      if (hlr) start = Math.max(0, Math.min(hlr[0] - 1, Math.max(0, s.lines.length - win)));
      const lines = s.lines.slice(start, start + win).map((l, k) => {
        const n = start + k; const on = it.hl && n >= it.hl[0] && n <= it.hl[1];
        return `<span class="ln ${it.hl ? (on ? 'on' : 'off') : ''}"><span class="no">${n + 1}</span>${hl(l)}</span>`;
      }).join('');
      return `<h1 class="h">${esc(s.heading)}</h1>${s.filename ? `<div class="fn">${esc(s.filename)}${s.truncated ? ' · first ' + s.lines.length + ' of ' + s.total + ' lines' : ''}</div>` : ''}<div style="height:calc(100% - 100px)"><pre class="code">${lines}</pre></div>`;
    }
    case 'output':
      return `<h1 class="h">${esc(s.heading)}</h1><div style="height:calc(100% - 80px)"><pre class="out">${esc(s.lines.join('\n'))}${s.truncated ? '\n…' : ''}</pre></div>`;
    case 'diagram':
      return `<h1 class="h">${esc(s.heading)}</h1><div class="diag">${s.svg}</div>`;
    case 'math':
      return `<h1 class="h">${esc(s.heading)}</h1><pre class="math">${esc(s.formula)}</pre>`;
    case 'quiz': {
      const L = 'ABCD'; const reveal = !!(s.items.slice(0, idx + 1).some(i => i.reveal));
      const showOpts = idx >= 1;
      const opts = showOpts ? s.opts.map((o, i) => `<div class="opt ${reveal ? (i === s.correct ? 'ok' : 'dim') : ''}"><b>${L[i]}</b>${esc(o)}</div>`).join('') : '';
      return `<div class="tag">${esc(s.heading)}</div><div class="q">${esc(s.q)}</div>${opts}${it.pause ? '<div class="pause">⏱ Think about it…</div>' : ''}`;
    }
    default: return '';
  }
}

function slideHtml(lesson, s, idx, progress) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body><div class="bg"></div>
<div class="top"><div class="logo"><b>Neuronix</b> Learning</div><div class="sec">${esc(s.kind !== 'title' && s.section ? s.section : (lesson.module || lesson.phase || ''))}</div></div>
<div class="main">${bodyFor(s, idx)}</div>
<div class="foot"><div class="bar"><i style="width:${(progress * 100).toFixed(1)}%"></i></div><div>${esc(lesson.title).slice(0, 70)}</div></div></body></html>`;
}

module.exports = { slideHtml };
