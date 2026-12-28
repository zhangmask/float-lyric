// Run with Node 24+: node --test qa/srt_export.test.mjs
// Execute the actual browser mock's export IPC path, without a browser,
// audio, network, or a real download. All cue text is diagnostic.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';

const uri = source => 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
const read = name => stripTypeScriptTypes(
  readFileSync(new URL('../src/lib/' + name, import.meta.url), 'utf8'), { mode: 'transform' },
);
const catalog=uri('export default '+readFileSync(new URL('../src/lib/languageTargets.json',import.meta.url),'utf8'));
const languages=uri(read('languages.ts').replace(/(['"])\.\/languageTargets\.json\1/g,JSON.stringify(catalog)));
const types = uri(read('types.ts').replace(/(['"])\.\/languages\1/g,JSON.stringify(languages)));
const providers = uri(read('providers.ts'));
const format = uri(read('format.ts'));
const timing = uri(read('subtitleTiming.ts').replace(/(['"])\.\/format\1/g,JSON.stringify(format)));
const playback = uri(read('playbackPreferences.ts').replace(/(['"])\.\/types\1/g,JSON.stringify(types)).replace(/(['"])\.\/languages\1/g,JSON.stringify(languages)));
const { invoke } = await import(uri(read('mock.ts')
  .replace(/(['"])\.\/types\1/g, JSON.stringify(types))
  .replace(/(['"])\.\/providers\1/g, JSON.stringify(providers))
  .replace(/(['"])\.\/subtitleTiming\1/g, JSON.stringify(timing))
  .replace(/(['"])\.\/playbackPreferences\1/g, JSON.stringify(playback))
  .replace(/(['"])\.\/languages\1/g, JSON.stringify(languages))));
const cue = (t, end, text, translation = '') => ({ t, end, text, translation });
const base = [cue(100,150,'Diagnostic A'), cue(180,450,'Diagnostic B','乙'), cue(800,900,'Diagnostic C')];
const doc = (offsetMs, source='import:srt', lines=base) => ({
  version:1, hash:'qa', source, title:'Diagnostic only', artist:'', offsetMs, lines,
});
const message = '时间偏移后没有可见字幕可以导出，请调整字幕偏移';
let blob, downloads;
let fixture;
globalThis.localStorage = {
  getItem: () => JSON.stringify({ songs: [], subs: { qa:fixture }, settings:{}, keys:{} }),
};
URL.createObjectURL = b => { blob=b; return 'blob:qa'; };
URL.revokeObjectURL = () => {};
globalThis.document = {
  createElement: () => ({ click(){ downloads++; }, remove(){} }),
  body: { appendChild(){} },
};
async function exportDoc(d, format='srt') {
  fixture=d; blob=undefined; downloads=0;
  const result=await invoke('export_subtitle',{id:'qa',format,path:'test.'+format});
  assert.equal(result,'test.'+format);
  assert.equal(downloads,1);
  return blob.text();
}
function blocks(s) {
  return s.trim().split(/\n{2,}/).map(block => block.split('\n'));
}
test('negative offset removes clipped cue, clips partial cue and renumbers while preserving gap', async () => {
  const text=await exportDoc(doc(-200));
  assert.deepEqual(blocks(text), [
    ['1','00:00:00,000 --> 00:00:00,250','Diagnostic B','乙'],
    ['2','00:00:00,600 --> 00:00:00,700','Diagnostic C'],
  ]);
});
test('wholly clipped or exactly-zero-ending SRT rejects before creating a download', async () => {
  for (const d of [doc(-900),doc(-200,'import:srt',[cue(100,200,'Exact boundary')])]) {
    await assert.rejects(exportDoc(d), error=>error===message);
    assert.equal(downloads,0);
    assert.equal(blob,undefined);
  }
});
test('zero and positive offset keep all cues and their bounds', async () => {
  for (const [delta,expected] of [[0,['00:00:00,100 --> 00:00:00,150','00:00:00,180 --> 00:00:00,450','00:00:00,800 --> 00:00:00,900']],
    [200,['00:00:00,300 --> 00:00:00,350','00:00:00,380 --> 00:00:00,650','00:00:01,000 --> 00:00:01,100']]]) {
    assert.deepEqual(blocks(await exportDoc(doc(delta))).map(b=>b[1]),expected);
  }
});
test('SRT invalid duration fallback, LRC and ASR behavior remain unchanged', async () => {
  assert.match(await exportDoc(doc(-200,'import:srt',[cue(100,100,'Invalid')])),/00:00:00,000 --> 00:00:03,000/);
  for (const source of ['import:lrc','asr:synthetic','lrclib','manual']) {
    assert.match(await exportDoc(doc(-200,source)),/00:00:00,000 --> 00:00:03,000\nDiagnostic A/);
  }
  assert.match(await exportDoc(doc(-200),'lrc'),/\[00:00\.00\]Diagnostic A/);
  assert.match(await exportDoc(doc(-200),'txt'),/Diagnostic A/);
});

test('AudioShake uses real end times in offset export', async () => {
  assert.deepEqual(blocks(await exportDoc(doc(-200,'asr:audioshake'))),[
    ['1','00:00:00,000 --> 00:00:00,250','Diagnostic B','乙'],
    ['2','00:00:00,600 --> 00:00:00,700','Diagnostic C'],
  ]);
});
