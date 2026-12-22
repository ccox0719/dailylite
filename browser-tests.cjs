// Browser integration test; run with Node and Playwright installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');
const root = __dirname;
const load = n => JSON.parse(fs.readFileSync(path.join(root,n),'utf8'));
const legacy = load('dwelling-with-god.json');
const revised = load('dwelling-with-god-whole-bible.json');
const med = load('meditations-whole-bible.json');
const ledger = load('restoration/chapter-selection.json');
const keys = {plans:'devotional_plans_v1',active:'devotional_active_plan_v1',progress:'devotional_plan_progress_v1'};
const mime = {'.html':'text/html','.js':'application/javascript','.json':'application/json','.css':'text/css','.png':'image/png','.csv':'text/csv'};
const server = http.createServer((req,res)=>{
  const name = new URL(req.url,'http://localhost').pathname.replace(/^\/dailylite\//,'') || 'index.html';
  const file = path.resolve(root,name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);return res.end();}
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  res.end(fs.readFileSync(file));
});
async function main(){
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const url='http://127.0.0.1:'+server.address().port+'/dailylite/';
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try {
    const problems=[];
    async function open(seed){
      const context=await browser.newContext();
      let scriptureOffline=false;
      const offline=async()=>{scriptureOffline=true;await context.setOffline(true);};
      const page=await context.newPage();
      page.on('pageerror',e=>{problems.push(e.message);console.error('PAGE ERROR',e.message);});
      await page.route('https://bible.helloao.org/api/BSB/**',async route=>{
        if(scriptureOffline)return route.abort('internetdisconnected');
        const match=route.request().url().match(/\/([A-Z0-9]+)\/(\d+)\.json$/);
        if(!match)return route.abort();
        const [,id,num]=match;
        await route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify({
          translation:{id:'BSB'},book:{id},chapter:{number:+num,content:[{type:'verse',number:1,content:['Test Scripture '+id+' '+num]}]}
        })});
      });
      await page.route('https://cdn.jsdelivr.net/**',r=>r.abort());
      await page.route('https://fonts.googleapis.com/**',r=>r.abort());
      if(seed)await page.addInitScript(({seed,keys})=>{
        if(sessionStorage.getItem('seeded'))return;
        localStorage.setItem(keys.plans,JSON.stringify(seed.plans));
        localStorage.setItem(keys.active,seed.active);
        localStorage.setItem(keys.progress,JSON.stringify(seed.progress));
        sessionStorage.setItem('seeded','yes');
      },{seed,keys});
      await page.goto(url);
      await page.waitForFunction(()=>document.getElementById('progressLabel')?.textContent.includes(' of '));
      return {page,context,offline};
    }
    const state=p=>p.evaluate(keys=>({plans:JSON.parse(localStorage.getItem(keys.plans)),active:localStorage.getItem(keys.active),progress:JSON.parse(localStorage.getItem(keys.progress))}),keys);
    const jump=async(p,day)=>{
      await p.locator('#jumpToDay').click();
      await p.locator('#jumpDayInput').fill(String(day));
      await p.locator('#jumpDayForm').evaluate(form=>form.requestSubmit());
      await p.waitForFunction(day=>document.getElementById('progressLabel').textContent==='Day '+day+' of 1134',day);
    };
    let {page:p,context:c,offline}=await open();
    assert.equal((await state(p)).active,revised.id);
    await p.waitForFunction(()=>document.getElementById('readingBsb').textContent.includes('Test Scripture GEN 1'));
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await p.waitForFunction(async()=>{const cache=await caches.open('dailylite-bsb-v1:/dailylite/');return !!(await cache.match('https://bible.helloao.org/api/BSB/GEN/1.json'));});
    await offline();
    await p.reload({waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.getElementById('readingBsb').textContent.includes('Test Scripture GEN 1'));
    console.log('PASS: offline reload with saved Scripture');
    await jump(p,2);
    await p.waitForFunction(()=>document.getElementById('scriptureStatus').textContent.includes('not available'));
    assert.equal(await p.locator('#readingBsb').isVisible(),false);
    assert.ok((await p.locator('#readingBody').textContent()).length>20);
    await jump(p,5);
    assert.equal(await p.locator('#readingContextNote').isVisible(),true);
    await jump(p,120);
    assert.equal(await p.locator('#readingContextNote').isVisible(),false);
    if(!await p.locator('#walkDetail').isVisible())await p.locator('#walkStrip').click();
    assert.equal(await p.locator('#meditationChoice option').count(),med.weeks[120].length);
    await p.locator('#meditationChoice').selectOption('1');
    assert.equal(await p.locator('#meditationReference').textContent(),med.weeks[120][1].reference);
    await jump(p,1134);
    assert.equal(await p.locator('#nextEntry').isDisabled(),true);
    assert.deepEqual((await state(p)).progress[revised.id],{reference:'Revelation 22'});
    await p.reload({waitUntil:'domcontentloaded'});
    await p.waitForFunction(()=>document.getElementById('progressLabel').textContent==='Day 1134 of 1134');
    await c.close();
    const old={...legacy,startDate:'2099-01-01'};
    const pos=old.entries.findIndex(e=>e.reference==='John 10');
    ({page:p,context:c}=await open({plans:[old],active:old.id,progress:{[old.id]:pos}}));
    let s=await state(p);
    assert.equal(s.active,revised.id);assert.deepEqual(s.plans.find(x=>x.id===old.id),old);
    assert.deepEqual(s.progress[revised.id],{reference:'John 10'});
    assert.equal(s.progress[old.id],pos);
    await c.close();
    const edited=structuredClone(old);edited.entries[pos].body='My own note';
    ({page:p,context:c}=await open({plans:[edited],active:old.id,progress:{[old.id]:pos}}));
    s=await state(p);assert.equal(s.active,old.id);assert.deepEqual(s.plans.find(x=>x.id===old.id),edited);
    await c.close();
    const omit=old.entries.findIndex(e=>e.reference==='Exodus 36');
    ({page:p,context:c}=await open({plans:[old],active:old.id,progress:{[old.id]:omit}}));
    s=await state(p);assert.equal(s.active,old.id);assert.deepEqual(s.progress[revised.id],{reference:'Exodus 40'});
    await c.close();
    assert.deepEqual(problems,[]);
    console.log('PASS: real browser shell installation, offline reload, cached/uncached Scripture, navigation, context, all choices at a shared week, stable cursor, legacy/edited/omitted migration.');
    // Verify canonical IDs and chapter counts against the actual public BSB book index.
    const res=await fetch('https://bible.helloao.org/api/BSB/books.json',{signal:AbortSignal.timeout(20000)});
    assert.ok(res.ok,'BSB book list unavailable');
    const data=await res.json();
    assert.equal(data.translation.id,'BSB');assert.equal(data.books.length,66);
    const source=fs.readFileSync(path.join(root,'app.js'),'utf8');
    const map=JSON.parse(source.match(/const BSB_CANONICAL_BOOKS = (\{[\s\S]*?\n\});/)[1]);
    for(const b of ledger.bookReview){
      const entry=map[b.book.replace(/[^a-z0-9]/gi,'').toUpperCase()];
      const actual=data.books.find(x=>x.id===entry.id);
      assert.equal(actual?.numberOfChapters,b.total,b.book);
      assert.equal(actual.firstChapterNumber,1,b.book);
      assert.equal(actual.lastChapterNumber,b.total,b.book);
    }
    console.log('PASS: all 66 BSB book IDs and chapter bounds verified against the live book index.');
  } finally { await browser.close(); }
}
main().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
