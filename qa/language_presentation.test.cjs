const {test,after}=require('node:test');const assert=require('node:assert/strict');
const {mkdtempSync,rmSync,existsSync,readFileSync}=require('node:fs');
const {tmpdir}=require('node:os');const {join,resolve}=require('node:path');const {execFileSync}=require('node:child_process');
const root=resolve(__dirname,'..'),temp=mkdtempSync(join(tmpdir(),'language-presentation-'));after(()=>rmSync(temp,{recursive:true,force:true}));
execFileSync(process.execPath,[join(root,'node_modules/typescript/bin/tsc'),'src/lib/languagePresentation.ts','--target','es2022','--module','commonjs','--skipLibCheck','--ignoreConfig','--outDir',temp],{cwd:root,stdio:'inherit'});
const {sortLanguages,languageFlag}=require(join(temp,'languagePresentation.js'));
const catalog=JSON.parse(readFileSync(join(root,'src/lib/languageTargets.json'),'utf8'));
const targetOrder=['my','zh-Hans','zh-Hant','en','fil','fr','de','hi','id','it','ja','km','ko','lo','ms','fa','pl','pt','pt-BR','pt-PT','ru','es','es-419','es-ES','sw','th','tr','vi','ar','ar-EG','ar-LB','ar-MA','ar-SA'];
const uiOrder=['zh-Hans','zh-Hant','en','fil','fr','de','id','it','ja','ko','ms','pl','pt','ru','es','th','vi','ar'];
test('all 33 lyric targets group stable English A-Z, Arabic at end, no mutation',()=>{
 const prior=catalog.map(x=>x.id);assert.deepEqual(sortLanguages(catalog).map(x=>x.id),targetOrder);assert.deepEqual(catalog.map(x=>x.id),prior);
 assert.deepEqual(sortLanguages([...catalog].reverse()).map(x=>x.id),targetOrder);
});
test('all 18 interface locales have same locale-independent order',()=>{
 assert.deepEqual(sortLanguages(uiOrder.map(id=>({id}))).map(x=>x.id),uiOrder);
 assert.deepEqual(sortLanguages([...uiOrder].reverse().map(id=>({id}))).map(x=>x.id),uiOrder);
});
test('every language has a bundled representative or explicit region flag',()=>{
 const groups={ARAB:['EG','SA','LB','MA'],LATAM:['MX','CO','AR','CL']};
 for(const x of catalog){const flag=languageFlag(x.id,x.region);assert.ok(flag,x.id);
  for(const cc of groups[flag]||[flag])assert.ok(existsSync(join(root,'src/assets/flags',cc.toLowerCase()+'.svg')),cc);
 }
 assert.equal(languageFlag('ar'),'ARAB');assert.equal(languageFlag('ar-EG','EG'),'EG');assert.equal(languageFlag('es-419','419'),'LATAM');
 assert.equal(languageFlag('ms'),'MY');assert.equal(languageFlag('sw'),'TZ');assert.equal(languageFlag('system'),undefined);
});
