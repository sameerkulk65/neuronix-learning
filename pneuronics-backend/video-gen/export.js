// Read-only: dump every lesson from MongoDB into video-gen/work/lessons/<id>.json
const path = require('path'), fs = require('fs');
process.chdir(path.join(__dirname, '..'));
require('dotenv').config();
const mongoose = require('mongoose');
const { Lesson, Module, Phase } = require('../models/Curriculum');
(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 20000 });
  const out = path.join(__dirname, 'work', 'lessons'); fs.mkdirSync(out, { recursive: true });
  const phases = Object.fromEntries((await Phase.find().lean()).map(p => [String(p._id), p]));
  const mods = Object.fromEntries((await Module.find().lean()).map(m => [String(m._id), m]));
  let n = 0, noBlocks = 0;
  for await (const l of Lesson.find().select('title desc objectives phaseId moduleId order builderEn contentEn').lean().cursor()) {
    let blocks = null;
    const raw = (l.builderEn || '').trim();
    try { const p = JSON.parse(raw); blocks = Array.isArray(p) ? p : p.blocks; } catch (e) {}
    if (!blocks || !blocks.length) { noBlocks++; continue; }
    const ph = phases[String(l.phaseId)], mo = mods[String(l.moduleId)];
    fs.writeFileSync(path.join(out, l._id + '.json'), JSON.stringify({
      id: String(l._id), title: l.title, desc: l.desc || '', objectives: l.objectives || [],
      phase: ph ? ph.title : '', phaseOrder: ph ? ph.order : 0, module: mo ? mo.title : '', moduleOrder: mo ? mo.order : 0,
      order: l.order || 0, blocks }));
    n++;
  }
  console.log({ exported: n, noBlocks }); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
