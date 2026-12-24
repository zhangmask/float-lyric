/** Package the actual React player as an explicitly marked, audio-free design
 * preview. No extra dependency, public upload, external asset or origin. */
import { build } from 'vite';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
if (!process.argv[2]) throw new Error('Usage: node tools/build-folio-preview.mjs /path/to/FloatLyric-preview.html');
const output = await build({build:{write:false,cssCodeSplit:false,assetsInlineLimit:1024*1024,
  modulePreload:false,rolldownOptions:{output:{codeSplitting:false}}}});
const files=(Array.isArray(output)?output:[output]).flatMap(r=>r.output);
const code=files.filter(f=>f.type==='chunk');const styles=files.filter(f=>f.type==='asset'&&f.fileName.endsWith('.css'));
if(code.length!==1 || styles.length!==1 || files.some(f=>f.type==='asset'&&!/\.(?:html|css)$/.test(f.fileName))) throw new Error('Preview must contain all resources inline.');
const seedPage=await readFile(new URL('../qa/visual.html',import.meta.url),'utf8');
const fixture=seedPage.match(/JSON\.stringify\((\{.*\})\)\)/)?.[1];
if(!fixture) throw new Error('No fictional fixture found');
const key='floatlyric-standalone-preview-v1';
// Namespacing keeps this sample independent from an existing mock library.
// The embedded native-only bridge is unreachable (no Tauri globals).
let script=code[0].code.replaceAll('floatlyric-mock-v2',key).replace(/<\/script/gi,'<\\/script');
await writeFile(resolve(process.argv[2]),`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; media-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FloatLyric 浮词 · 本地交互预览（无音频）</title><style>${styles[0].source}
.qa-note{position:fixed;z-index:20;left:8px;bottom:2px;color:#dbd9d0;background:#22231f;padding:1px 4px;border-radius:2px;font:10px/1.2 system-ui;letter-spacing:.01em;pointer-events:none}
</style></head><body><div id="root"></div><small class="qa-note">交互预览 · 模拟曲库 · 无音频</small><script>try {if(!localStorage.getItem('${key}')) localStorage.setItem('${key}',JSON.stringify(${fixture}));} catch (_) {}</script><script type="module">${script}</script></body></html>`);
