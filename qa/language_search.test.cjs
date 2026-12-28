const {test,after}=require('node:test');const assert=require('node:assert/strict');
const {mkdtempSync,rmSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os');const {join,resolve}=require('node:path');
const {execFileSync}=require('node:child_process');
const root=resolve(__dirname,'..'),temp=mkdtempSync(join(tmpdir(),'language-search-'));after(()=>rmSync(temp,{recursive:true,force:true}));
execFileSync(process.execPath,[join(root,'node_modules/typescript/bin/tsc'),'src/lib/languageSearch.ts','src/lib/languagePresentation.ts','--target','es2022','--module','commonjs','--skipLibCheck','--ignoreConfig','--outDir',temp],{cwd:root,stdio:'inherit'});
const {filterLanguageChoices,normalizeLanguageSearch}=require(join(temp,'languageSearch.js'));
const {sortLanguages}=require(join(temp,'languagePresentation.js'));
const rows=sortLanguages(JSON.parse(readFileSync(join(root,'src/lib/languageTargets.json'),'utf8')).map(x=>({...x,searchRegion:x.region})));
const find=(q,locale='en')=>filterLanguageChoices(rows,q,locale).map(x=>x.id);
test('all 33 targets can be found by exact code, native and English name',()=>{
 for(const row of rows)for(const q of [row.id,row.nativeName,row.englishName])assert.ok(find(q).includes(row.id),q+' '+row.id);
});
test('groups and dialects match without reordering; explicit code narrows precisely',()=>{
 assert.deepEqual(find('Arabic'),['ar','ar-EG','ar-LB','ar-MA','ar-SA']);
 assert.deepEqual(find('العَرَبِيَّة'),['ar','ar-EG','ar-LB','ar-MA','ar-SA']);
 assert.deepEqual(find('Egypt'),['ar-EG']);assert.deepEqual(find('AR_eg'),['ar-EG']);assert.deepEqual(find('Darija'),['ar-MA']);
 assert.deepEqual(find('中文'),['zh-Hans','zh-Hant']);assert.deepEqual(find('CHINESE'),['zh-Hans','zh-Hant']);
 assert.deepEqual(find('zh'),['zh-Hans','zh-Hant']);assert.deepEqual(find('ZH-hans'),['zh-Hans']);
 assert.deepEqual(find('pt'),['pt','pt-BR','pt-PT']);assert.deepEqual(find('Latin America'),['es-419']);
});
test('accent, localized language, script and no result',()=>{
 assert.deepEqual(find('Tieng Viet'),['vi']);assert.deepEqual(find('tiếng việt'),['vi']);
 assert.deepEqual(find('Francais'),['fr']);assert.ok(find('Tedesco','it').includes('de'));
 assert.ok(find('ภาษาไทย').includes('th'));assert.ok(find('हिन्दी').includes('hi'));
 assert.deepEqual(find('xxxx no match yyyy'),[]);assert.deepEqual(find('  '),rows.map(x=>x.id));
 assert.equal(normalizeLanguageSearch('العَرَبِيَّة'),'العربية');
});
test('system and custom are ordinary localized searchable actions; blank restores all rows',()=>{
 const actions=[{id:'system',label:'跟随系统语言'},...rows,{id:'__custom__',label:'其他语言…'}];
 const f=q=>filterLanguageChoices(actions,q,'zh-Hans').map(x=>x.id);
 assert.deepEqual(f('system'),['system']);assert.deepEqual(f('跟随系统'),['system']);assert.deepEqual(f('custom'),['__custom__']);
 assert.deepEqual(f('其他语言'),['__custom__']);assert.deepEqual(f(''),actions.map(x=>x.id));
});
