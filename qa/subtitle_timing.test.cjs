/** Pure unit tests for the exact TypeScript editor/playback helpers.
 * Run: node --test qa/subtitle_timing.test.cjs (existing npm dependencies only).
 * No audio, external API, or user data. */
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { execFileSync } = require('node:child_process');
const root = resolve(__dirname, '..');
const temp = mkdtempSync(join(tmpdir(), 'folio-timing-unit-'));
after(() => rmSync(temp, { recursive: true, force: true }));
execFileSync(process.execPath, [
  join(root, 'node_modules/typescript/bin/tsc'),
  'src/lib/subtitleTiming.ts', '--target', 'es2022', '--module', 'commonjs',
  '--skipLibCheck', '--resolveJsonModule', '--esModuleInterop', '--ignoreConfig', '--outDir', temp,
], { cwd: root, stdio: 'inherit' });
const { editorRows, editedCueLines, appendEditorRow, cueSelection } = require(join(temp, 'subtitleTiming.js'));
const source = (type = 'import:srt', offsetMs = 0) => ({
  version: 1, hash: 'timing-fixture', title: 'Test cues', artist: '', source: type,
  sourceLang: '', targetLang: '', translator: '', offsetMs,
  lines: [
    { t: 1000, end: 3000, text: 'Cue A', translation: '甲' },
    { t: 4000, end: 7000, text: 'Cue B', translation: '乙' },
    { t: 8003, end: 8115, text: 'Cue C', translation: '丙' },
  ],
});
const intervals = lines => lines.map(l => [l.t, l.end]);
const save = (doc, rows) => { const result = editedCueLines(doc, rows); assert.equal(result.error, undefined); return result.lines; };
test('unchanged millisecond start/end survive translation and text edits', () => {
  const doc = source(), rows = editorRows(doc.lines);
  assert.equal(rows[2].t, '00:08.003');
  rows[0].text = 'Edited A'; rows[1].translation = 'Edited B';
  const lines = save(doc, rows);
  assert.deepEqual(intervals(lines), intervals(doc.lines));
  assert.equal(lines[0].text, 'Edited A'); assert.equal(lines[1].translation, 'Edited B');
  assert.equal(doc.lines[0].text, 'Cue A');
});
test('a zero-start SRT cue keeps its explicit ending', () => {
  const doc=source();doc.lines[0].t=0;
  const rows=editorRows(doc.lines);rows[0].translation='Edited zero cue';
  assert.deepEqual(intervals(save(doc,rows)),[[0,3000],[4000,7000],[8003,8115]]);
});
test('equivalent timestamp entry is not a retime', () => {
  const doc = source(), rows = editorRows(doc.lines);
  rows[0].t = '00:01.000';
  assert.deepEqual(intervals(save(doc, rows)), intervals(doc.lines));
});
test('moving SRT start retains duration in a gap', () => {
  const doc = source(), rows = editorRows(doc.lines);
  rows[0].t = '00:01.50';
  assert.deepEqual(intervals(save(doc, rows)), [[1500,3500],[4000,7000],[8003,8115]]);
});
test('overlap introduced by moving SRT start is capped at next cue', () => {
  const doc = source(), rows = editorRows(doc.lines);
  rows[0].t = '00:02.50';
  assert.deepEqual(intervals(save(doc, rows)), [[2500,4000],[4000,7000],[8003,8115]]);
});
test('deleting a middle cue preserves explicit gap and last end', () => {
  const doc = source(), rows = editorRows(doc.lines).filter((_,i)=>i!==1);
  assert.deepEqual(intervals(save(doc, rows)), [[1000,3000],[8003,8115]]);
});
test('blank row removal follows same rule as deletion', () => {
  const doc = source(), rows = editorRows(doc.lines);
  rows[1].text = ''; rows[1].translation = '';
  assert.deepEqual(intervals(save(doc, rows)), [[1000,3000],[8003,8115]]);
});
test('new SRT row inside gap gets inferred bounded end', () => {
  const doc = source(), rows = appendEditorRow(editorRows(doc.lines), doc.source);
  rows.at(-1).t = '00:03.50'; rows.at(-1).text='Inserted';
  assert.deepEqual(intervals(save(doc, rows)), [[1000,3000],[3500,4000],[4000,7000],[8003,8115]]);
});
test('new default SRT row starts after a long explicit prior cue', () => {
  const doc = source(); doc.lines.at(-1).end = 20000;
  const rows = appendEditorRow(editorRows(doc.lines),doc.source);
  assert.equal(rows.at(-1).t,'00:20.00');
  rows.at(-1).text='New cue';
  assert.deepEqual(intervals(save(doc,rows)).slice(-2),[[8003,20000],[20000,24000]]);
});
test('row timing follows the edited cue when sorted', () => {
  const doc = source(), rows=editorRows(doc.lines);
  rows[0].t='00:09.00';
  const lines=save(doc,rows);
  assert.deepEqual(intervals(lines),[[4000,7000],[8003,8115],[9000,11000]]);
  assert.equal(lines[2].text,'Cue A');
});
test('new duplicated SRT start is rejected instead of overlapping', () => {
  const doc = source(), rows=editorRows(doc.lines);
  rows[0].t='00:04.00';
  assert.match(editedCueLines(doc,rows).error,/不能重复/);
});
test('invalid old cue end derives next start or four seconds, not negative time', () => {
  const doc = source(); doc.lines[0].end=0;doc.lines[2].end=8000;
  const lines=save(doc,editorRows(doc.lines));
  assert.deepEqual(intervals(lines),[[1000,4000],[4000,7000],[8003,12003]]);
});
test('invalid timestamp and empty document are rejected', () => {
  const doc=source(),rows=editorRows(doc.lines);rows[0].t='not-a-time';
  assert.match(editedCueLines(doc,rows).error,/时间格式不对/);
  assert.match(editedCueLines(doc,[]).error,/至少要保留/);
});
test('long existing timestamps remain exact without centisecond quantization', () => {
  const doc=source();doc.lines=[{t:60000093,end:60000121,text:'Long cue',translation:'测试'}];
  const rows=editorRows(doc.lines);assert.equal(rows[0].t,'16:40:00.093');
  assert.deepEqual(intervals(save(doc,rows)),[[60000093,60000121]]);
});
for (const type of ['import:lrc','lrclib','import:txt','asr:synthetic','manual']) {
  test(type+' structural edit keeps next-start LRC inference', () => {
    const doc=source(type),rows=editorRows(doc.lines);
    assert.deepEqual(intervals(save(doc,rows)),intervals(doc.lines));
    rows.splice(1,1);
    assert.deepEqual(intervals(save(doc,rows)),[[1000,8003],[8003,12003]]);
  });
}
test('SRT uses inclusive start and exclusive end including short milliseconds', () => {
  const doc=source();
  for (const [ms,active,focus] of [[0,-1,0],[999,-1,0],[1000,0,0],[2999,0,0],[3000,-1,0],[3999,-1,0],[4000,1,1],[6999,1,1],[7000,-1,1],[8002,-1,1],[8003,2,2],[8114,2,2],[8115,-1,2],[50000,-1,2]]) {
    assert.deepEqual(cueSelection(doc,ms),{activeIndex:active,highlightIndex:active,focusIndex:focus});
  }
});
test('positive and negative offsets move both SRT interval boundaries', () => {
  for (const offset of [-1200,-200,200,1600]) {
    const doc=source('import:srt',offset);
    assert.equal(cueSelection(doc,3000+offset).activeIndex,-1);
    assert.equal(cueSelection(doc,4000+offset).activeIndex,1);
    assert.equal(cueSelection(doc,6999+offset).activeIndex,1);
    assert.equal(cueSelection(doc,7000+offset).activeIndex,-1);
  }
  const clipped=source('import:srt',-1200);
  assert.equal(cueSelection(clipped,0).activeIndex,0);
  assert.equal(cueSelection(clipped,1800).activeIndex,-1);
});
test('legacy invalid SRT end has a bounded playback fallback', () => {
  const doc=source();doc.lines[0].end=0;doc.lines[2].end=0;
  assert.equal(cueSelection(doc,3500).activeIndex,0);
  assert.equal(cueSelection(doc,12002).activeIndex,2);
  assert.equal(cueSelection(doc,12003).activeIndex,-1);
});
for (const type of ['import:lrc','lrclib','asr:synthetic','manual','']) {
  test(type+' playback exactly matches prior start-only rule across offsets', () => {
    for (const offset of [-1200,0,200]) {
      const doc=source(type,offset);
      for (let ms=0;ms<=16000;ms++) {
        let previous=-1;
        for (let i=0;i<doc.lines.length;i++) {
          if(doc.lines[i].t+offset<=ms) previous=i;
          else break;
        }
        const focus=Math.max(0,previous);
        assert.deepEqual(cueSelection(doc,ms),{activeIndex:previous,highlightIndex:focus,focusIndex:focus});
      }
    }
  });
}
test('null and empty documents have no active or focus row', () => {
  assert.deepEqual(cueSelection(null,0),{activeIndex:-1,highlightIndex:-1,focusIndex:-1});
  assert.deepEqual(cueSelection({...source(),lines:[]},0),{activeIndex:-1,highlightIndex:-1,focusIndex:-1});
});

test('AudioShake line timings respect real end boundaries, gaps, and editing', () => {
  const doc=source('asr:audioshake');
  assert.equal(cueSelection(doc,2999).activeIndex,0);
  assert.equal(cueSelection(doc,3000).activeIndex,-1);
  assert.equal(cueSelection(doc,3500).highlightIndex,-1);
  assert.equal(cueSelection(doc,4000).activeIndex,1);
  assert.equal(cueSelection(doc,8115).activeIndex,-1);
  const rows=editorRows(doc.lines);rows[0].translation='Updated';
  assert.deepEqual(intervals(save(doc,rows)),intervals(doc.lines));
  assert.deepEqual(intervals(save(doc,rows.filter((_,i)=>i!==1))),[[1000,3000],[8003,8115]]);
});
