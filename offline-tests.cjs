// Run from the repository root: node offline-tests.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = name => JSON.parse(fs.readFileSync(name,'utf8'));
const ledger = read('restoration/chapter-selection.json');
const staged = read('restoration/staged-readings.json');
const revised = read('dwelling-with-god-whole-bible.json');
const oldMed = read('meditations.json');
const newMed = read('meditations-whole-bible.json');
const app = fs.readFileSync('app.js','utf8');
const html = fs.readFileSync('index.html','utf8');
const sw = fs.readFileSync('serviceworker.js','utf8');
const scope = 'https://example.invalid/dailylite/';
const cacheData = new Map();
let installedAssets = [];
let rejectInstall = false;
const caches = {
  keys:async()=>[...cacheData.keys()],
  delete:async name=>cacheData.delete(name),
  open:async name=>{
    if(!cacheData.has(name))cacheData.set(name,new Map());
    const map=cacheData.get(name);
    return {
      match:async url=>map.get(typeof url==='string'?url:url.url)?.clone(),
      put:async (url,response)=>map.set(typeof url==='string'?url:url.url,response.clone()),
      delete:async url=>map.delete(url),
      addAll:async requests=>{
        if(rejectInstall)throw new Error('missing asset');
        installedAssets=requests.map(r=>r.url);
        for(const req of requests)map.set(req.url,new Response('asset:'+req.url));
      }
    };
  }
};
const silent = {log:console.log,warn(){}};
async function main(){
  // Immutable ledger/bundle and context requirements.
  assert.deepEqual(revised.entries,staged.entries);
  assert.equal(revised.entries.length,1134);
  const refs=new Set(),days=new Set(),byRef=new Map(revised.entries.map(e=>[e.reference,e]));
  const books=new Map(ledger.bookReview.map(b=>[b.book,b.total]));
  for(let i=0;i<revised.entries.length;i++){
    const e=revised.entries[i],r=ledger.readingSequence[i];
    assert.equal(e.reference,r.reference);assert.equal(e.dayIndex,r.dayIndex);
    assert.ok(!refs.has(e.reference));assert.ok(!days.has(e.dayIndex));
    refs.add(e.reference);days.add(e.dayIndex);
    const [,book,chapter]=e.reference.match(/^(.+) (\d+)$/);
    assert.ok(+chapter>=1&&+chapter<=books.get(book),e.reference);
    for(const key of ['title','body','questions','prayer'])assert.ok(e[key]?.trim(),e.reference);
    assert.equal((e.questions.match(/\?/g)||[]).length,1);
  }
  assert.equal(books.size,66);assert.equal(ledger.chapters.length,1189);
  for(const c of ledger.chapters.filter(c=>['skip','condense'].includes(c.decision))){
    assert.ok(!refs.has(c.reference));assert.ok(c.reason);
    assert.ok(c.bridgeTargets.length);
    for(const t of c.bridgeTargets)assert.ok(byRef.get(t)?.contextNote,t);
  }
  const seen=new Set();
  for(const [key,group] of Object.entries(newMed.weeks)){
    for(const m of group){
      assert.ok(!seen.has(m.originalWeekStart));seen.add(m.originalWeekStart);
      assert.equal(revised.entries[m.anchorDay-1].reference,m.anchorReference);
      assert.ok(m.anchorDay>=+key && m.anchorDay<=+key+6);
      for(const [k,v] of Object.entries(oldMed.weeks[m.originalWeekStart]))assert.deepEqual(m[k],v);
    }
  }
  assert.equal(seen.size,117);
  // Worker installation, version scope isolation, offline shell and bypass.
  const handlers={};
  let claimed=false,networkCalls=0;
  const worker=vm.createContext({
    URL,Request,Response,caches,Set,console:silent,
    fetch:async()=>{networkCalls++;throw new Error('offline');},
    self:{registration:{scope},clients:{claim:async()=>{claimed=true;}},addEventListener:(name,fn)=>handlers[name]=fn}
  });
  vm.runInContext(sw,worker);
  const wait = async (event) => {
    let p;
    handlers[event]({waitUntil:v=>p=v});
    await p;
  };
  rejectInstall=true;await assert.rejects(wait('install'));
  rejectInstall=false;await wait('install');
  for(const name of ['dwelling-with-god-whole-bible.json','meditations-whole-bible.json','dwelling-with-god.json','meditations.json','index.html']){
    assert.ok(installedAssets.includes(scope+name));
  }
  for(const match of html.matchAll(/(?:href|src)="([^"]+)"/g)){
    const link=match[1];
    if(!link.startsWith('https:'))assert.ok(installedAssets.includes(scope+link),link);
  }
  await caches.open('dailylite-shell:/dailylite/:old');
  await caches.open('dailylite-shell:/other/:old');
  await caches.open('dailylite-bsb-v1:/dailylite/');
  await wait('activate');assert.ok(claimed);
  assert.ok(!(await caches.keys()).includes('dailylite-shell:/dailylite/:old'));
  assert.ok((await caches.keys()).includes('dailylite-shell:/other/:old'));
  assert.ok((await caches.keys()).includes('dailylite-bsb-v1:/dailylite/'));
  function workerFetch(url,mode='cors',method='GET'){
    let p;handlers.fetch({request:{url,mode,method},respondWith:v=>p=v});return p;
  }
  assert.equal(await (await workerFetch(scope,'navigate')).text(),'asset:'+scope+'index.html');
  assert.equal(await (await workerFetch(scope+'dwelling-with-god-whole-bible.json')).text(),'asset:'+scope+'dwelling-with-god-whole-bible.json');
  assert.equal(workerFetch('https://bible.helloao.org/api/BSB/GEN/1.json'),undefined);
  assert.equal(workerFetch(scope+'unknown'),undefined);
  assert.equal(workerFetch(scope+'index.html','cors','POST'),undefined);
  assert.equal(networkCalls,0);
  // Exact BSB URL cache, invalid data rejection and offline reload.
  let online=true,invalid=false,fetches=0;
  const fetch=async url=>{
    fetches++;
    if(!online)throw new Error('offline');
    const match=url.match(/\/([A-Z0-9]+)\/(\d+)\.json$/);
    assert.ok(match,url);
    const [,id,number]=match;
    return new Response(JSON.stringify({
      translation:{id:'BSB'},book:{id:invalid?'WRONG':id},
      chapter:{number:+number,content:[{type:'verse',number:1,content:['Test verse']}]}
    }));
  };
  function client(){
    const nodes=new Map();
    const element=id=>{
      if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:false});
      return nodes.get(id);
    };
    const ctx=vm.createContext({URL,Request,Response,caches,fetch,console:silent,assert,
      location:{href:scope},navigator:{},document:{addEventListener(){},getElementById:element},revised,ledger,
      setTimeout,clearTimeout
    });
    vm.runInContext(app,ctx);
    vm.runInContext('hideBsbSection=()=>{}; showBsbText=(payload,ref)=>{globalThis.shown={payload,ref}};',ctx);
    return ctx;
  }
  let ctx=client();const run=(code)=>vm.runInContext(code,ctx);
  for(const e of revised.entries){
    ctx.entry=e;
    const parsed=run('parseReference(entry.reference)');
    const b=run('BSB_CANONICAL_BOOKS[normalizeBookKey(parseReference(entry.reference).bookName)]');
    assert.ok(b && parsed.chapter<=b.chapters && !parsed.hasVerse,e.reference);
  }
  assert.equal(run('Object.keys(BSB_CANONICAL_BOOKS).length'),69);
  assert.equal(await run('findBookId("Song of Solomon")'),'SNG');
  assert.equal(await run('findBookId("Psalms")'),'PSA');
  const first=await run('callBsbApi("Genesis 1")');assert.ok(first.html);
  invalid=true;assert.equal(await run('callBsbApi("Genesis 2")'),null);invalid=false;
  const n=fetches;online=false;ctx=client();
  assert.ok((await run('callBsbApi("Genesis 1")')).html);assert.equal(fetches,n);
  assert.equal(await run('callBsbApi("Genesis 2")'),null);
  run('renderBsbText("Genesis 2")');await new Promise(r=>setTimeout(r,10));
  assert.match(run('document.getElementById("scriptureStatus").textContent'),/not available/);
  run('renderBsbText("Genesis 1")');await new Promise(r=>setTimeout(r,10));
  assert.equal(run('document.getElementById("scriptureStatus").hidden'),true);
  assert.equal(run('shown.ref'),'Genesis 1');
  // Pending prior navigation cannot overwrite the displayed chapter or no-reading state.
  run('callBsbApi=(ref)=>new Promise(resolve=>setTimeout(()=>resolve({html:ref}),10));renderBsbText("Genesis 3");renderBsbText(null);');
  await new Promise(r=>setTimeout(r,25));
  assert.equal(run('shown.ref'),'Genesis 1');
  assert.equal(run('document.getElementById("scriptureStatus").hidden'),true);
  console.log('PASS: ledger/bundle 1,134 unique chapter refs, 55 omission bridges, 117 meditations; coherent shell cache, scope isolation, BSB identity validation, saved/unsaved offline chapter, stale request protection');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
