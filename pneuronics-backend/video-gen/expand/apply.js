// Expands short lessons to >= 30 blocks.
//   node expand/apply.js                 -> dry run (validate + preview, no DB writes)
//   node expand/apply.js --apply         -> back up originals, then write builderEn to MongoDB
//   node expand/apply.js --only <file>   -> limit to one topic file in expand/topics/
//
// Topic files (expand/topics/*.js) export { lessons: { "<exact lesson title>": [ compact blocks ] } }.
// Compact blocks (English + Kannada):
//   ['h',  en, kn]                                  H2 heading
//   ['c',  headEn, headKn, bodyEn, bodyKn]          concept (bullets separated by \n, each starting with "• ")
//   ['t',  headEn, headKn, [headers], [[row]...]]   table (cells are English)
//   ['code', filename, headEn, headKn, descEn, descKn, code]
//   ['ex', en, kn]                                  example
//   ['q',  [ {q,qKn,opts,optsKn,correct} ... ]]     quiz
// New blocks go after the lesson's existing body blocks and before its "Key Takeaways" block.
const fs = require('fs'), path = require('path');
process.chdir(path.join(__dirname, '..', '..'));
require('dotenv').config();
const mongoose = require('mongoose');
const { Lesson } = require('../../models/Curriculum');

const APPLY = process.argv.includes('--apply');
const ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const MIN = 30;
const BACKUP = path.join('video-gen', 'expand', 'backup');

function toBlock(c) {
  const [t, ...a] = c;
  switch (t) {
    case 'h': return { type: 'heading', data: { level: 'H2', textEn: a[0], textKn: a[1] } };
    case 'c': return { type: 'concept', data: { headingEn: a[0], headingKn: a[1], bodyEn: a[2], bodyKn: a[3] } };
    case 't': return { type: 'table', data: { headingEn: a[0], headingKn: a[1], headers: a[2], rows: a[3] } };
    case 'code': return { type: 'code', data: { filename: a[0], headingEn: a[1], headingKn: a[2], descEn: a[3], descKn: a[4], code: a[5] } };
    case 'ex': return { type: 'example', data: { tag: 'Example', textEn: a[0], textKn: a[1] } };
    case 'q': return { type: 'quiz', data: { questions: a[0].map((q, i) => {
      // rotate options so the correct answer is not always first (deterministic)
      const n = q.opts.length, k = (i * 3 + 1) % n, rot = arr => arr.slice(k).concat(arr.slice(0, k));
      return { q: q.q, qKn: q.qKn, opts: rot(q.opts), optsKn: rot(q.optsKn), correct: (q.correct - k + n) % n };
    }) } };
    default: throw new Error('unknown compact block ' + t);
  }
}

function validate(title, blocks) {
  const errs = [];
  if (blocks.length < MIN) errs.push(`only ${blocks.length} blocks (< ${MIN})`);
  blocks.forEach((b, i) => {
    const d = b.data || {};
    if (b.type === 'concept' && (!d.bodyEn || !d.bodyKn || !d.headingEn || !d.headingKn)) errs.push(`block ${i} concept missing En/Kn text`);
    if (b.type === 'heading' && (!d.textEn || !d.textKn)) errs.push(`block ${i} heading missing En/Kn`);
    if (b.type === 'code' && (!d.code || !d.descEn || !d.descKn)) errs.push(`block ${i} code missing field`);
    if (b.type === 'table' && !(Array.isArray(d.rows) && d.rows.every(r => Array.isArray(r) && r.length === d.headers.length))) errs.push(`block ${i} table rows do not match headers`);
    if (b.type === 'quiz') for (const q of d.questions) {
      if (!(q.opts && q.optsKn && q.opts.length === q.optsKn.length && q.correct >= 0 && q.correct < q.opts.length && q.q && q.qKn)) errs.push(`block ${i} quiz question malformed: ${q.q}`);
    }
    if (b.type === 'concept' && /[ಀ-೿]/.test(d.bodyEn || '')) errs.push(`block ${i} bodyEn contains Kannada`);
  });
  return errs;
}

(async () => {
  const dir = path.join(__dirname, 'topics');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js') && (!ONLY || f === ONLY));
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 20000 });
  fs.mkdirSync(BACKUP, { recursive: true });
  let ok = 0, bad = 0;
  for (const f of files) {
    const { lessons } = require(path.join(dir, f));
    for (const [title, compact] of Object.entries(lessons)) {
      const doc = await Lesson.findOne({ title });
      if (!doc) { console.log('MISSING lesson:', title); bad++; continue; }
      let cur = JSON.parse(doc.builderEn);
      if (!Array.isArray(cur)) cur = cur.blocks;
      if (cur.some(b => b.__expanded)) { console.log('already expanded, skipping:', title); continue; }
      if (cur.length >= MIN) { console.log('already >= 30 blocks, skipping:', title, cur.length); continue; }
      const ti = cur.findIndex(b => b.type === 'concept' && /key takeaways/i.test((b.data || {}).headingEn || ''));
      const at = ti >= 0 ? ti : cur.length - 1;
      const merged = [...cur.slice(0, at), ...compact.map(toBlock), ...cur.slice(at)]
        .map((b, i) => ({ id: 'b' + (i + 1), type: b.type, data: b.data }));
      const errs = validate(title, merged);
      if (errs.length) { console.log('INVALID', title, '\n  - ' + errs.join('\n  - ')); bad++; continue; }
      console.log(`${APPLY ? 'WRITE' : 'ok   '} ${merged.length} blocks (was ${cur.length})  ${title}`);
      if (APPLY) {
        fs.writeFileSync(path.join(BACKUP, doc._id + '.json'), JSON.stringify({ id: String(doc._id), title, builderEn: doc.builderEn, builderKn: doc.builderKn }));
        // builderKn mirrors builderEn blocks (the page reads textKn/bodyKn fields from the same block objects)
        const json = JSON.stringify(merged);
        const hadKn = !!doc.builderKn;
        doc.builderEn = json; if (hadKn) doc.builderKn = json;
        await doc.save();
      }
      ok++;
    }
  }
  console.log({ ok, bad, applied: APPLY });
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
