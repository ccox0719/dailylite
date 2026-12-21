// Run from repository root: node restoration-tests.cjs
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const load = name => JSON.parse(fs.readFileSync(name, 'utf8'));
const old = load('dwelling-with-god.json');
const revised = load('dwelling-with-god-whole-bible.json');
const med = load('meditations-whole-bible.json');
const legacy = {...old, startDate:'2099-01-01'};
const nodes = new Map();
function node(id) {
  if (!nodes.has(id)) nodes.set(id, {
    textContent:'', hidden:false, open:false, children:[], value:'',
    classList:{toggle(){},add(){},remove(){}}, setAttribute(){},
    appendChild(v){this.children.push(v)}, replaceChildren(){this.children=[]}
  });
  return nodes.get(id);
}
const values = new Map();
const context = vm.createContext({
  console, old, legacy, revised, med, assert,
  localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},
  navigator:{}, document:{getElementById:node,createElement:()=>({}),addEventListener(){}},
  Date, Map, Set
});
vm.runInContext(fs.readFileSync('app.js','utf8'),context);
const run = script => vm.runInContext(script,context);
run(`
  const eq = (a,b)=>assert.equal(JSON.stringify(a), JSON.stringify(b));
  const p = { [legacy.id]: legacy.entries.findIndex(e=>e.reference==='John 10') };
  const correct = prepareWholeBibleMigration([legacy],legacy.id,p,revised,old);
  eq(correct.activeId,revised.id);
  eq(correct.plans[1],legacy);
  eq(correct.progress[legacy.id],p[legacy.id]);
  eq(correct.progress[revised.id],{reference:'John 10'});
  assert.equal(findTodayEntryIndex(correct.plans[0]),revised.entries.findIndex(e=>e.reference==='John 10'));
  eq(prepareWholeBibleMigration(correct.plans,correct.activeId,correct.progress,revised,old),correct);
  // Verify migration for every actual legacy entry including duplicates and omitted chapters.
  for(let i=0;i<legacy.entries.length;i++){
    const from=legacy.entries[i].reference;
    const r=migrationCursor(legacy,revised,{[legacy.id]:i});
    assert.ok(r,from);
    assert.equal(r.reference,revised.entries.some(e=>e.reference===from)?from:LEGACY_BRIDGE_TARGETS[from]);
    assert.equal(revised.entries[r.index].reference,r.reference);
  }
  const edited=clonePlan(legacy);edited.entries[p[legacy.id]].body='Custom note';
  const kept=prepareWholeBibleMigration([edited],legacy.id,p,revised,old);
  eq(kept.activeId,legacy.id);eq(kept.plans[1],edited);
  const former=clonePlan(legacy);
  if(former.entries[p[legacy.id]].previousBody){
    former.entries[p[legacy.id]].body=former.entries[p[legacy.id]].previousBody;
    assert.ok(isUneditedLegacyPlan(former,old));
  }
  const omit=legacy.entries.findIndex(e=>e.reference==='Exodus 36');
  const atOmit=prepareWholeBibleMigration([legacy],legacy.id,{[legacy.id]:omit},revised,old);
  eq(atOmit.activeId,legacy.id);eq(atOmit.progress[revised.id],{reference:'Exodus 40'});
  eq(prepareWholeBibleMigration([legacy],legacy.id,p,null,old),{plans:[legacy],activeId:legacy.id,progress:p});
  eq(prepareWholeBibleMigration([legacy],legacy.id,p,revised,null),{plans:[legacy],activeId:legacy.id,progress:p});
  const fresh=prepareWholeBibleMigration([],null,{},revised,old);
  eq(fresh.activeId,revised.id);
  const custom={id:'custom',entries:[{reference:'John 3'}]};
  eq(prepareWholeBibleMigration([custom],custom.id,{custom:0},revised,old).activeId,custom.id);
  state.plans=correct.plans;state.activePlanId=revised.id;state.planProgress=correct.progress;
  assert.equal(getSavedEntryIndex(revised.id),revised.entries.findIndex(e=>e.reference==='John 10'));
  state.currentEntryIndex=1133;persistPlanProgress();
  eq(state.planProgress[revised.id],{reference:'Revelation 22'});
  assert.equal(getSavedEntryIndex(revised.id),1133);
  assert.equal(findTodayEntryIndex({...revised,startDate:'2000-01-01'}),1133);
  navigationControls.prev=document.getElementById('prevEntry');
  navigationControls.next=document.getElementById('nextEntry');
  navigationControls.jump=document.getElementById('jumpToDay');
  updateNavigationButtons(1134);
  assert.equal(navigationControls.next.disabled,true);
  state.currentEntryIndex=0;updateNavigationButtons(1134);
  assert.equal(navigationControls.prev.disabled,true);
  // Context is separate and removed for the following reading.
  const bridge=revised.entries.find(e=>e.contextNote);
  renderBodyText(bridge.body,bridge.contextNote);
  assert.equal(document.getElementById('readingBody').textContent,bridge.body);
  assert.equal(document.getElementById('readingContextText').textContent,bridge.contextNote);
  assert.equal(document.getElementById('readingContextNote').hidden,false);
  renderBodyText('next');
  assert.equal(document.getElementById('readingContextNote').hidden,true);
  // Every meditation is accessible when multiple anchors share a week.
  wholeBibleMeditationWeeks=med.weeks;
  for(const [key,group] of Object.entries(med.weeks)){
    renderMeditation(revised,revised.entries[Number(key)-1]);
    if(group.length>1){
      const select=document.getElementById('meditationChoice');
      assert.equal(select.children.length,group.length);
      for(let i=0;i<group.length;i++){
        select.value=String(i);select.onchange();
        assert.equal(document.getElementById('meditationReference').textContent,group[i].reference);
      }
    }
  }
  // Full-chapter syntax for all selected readings.
  for(const entry of revised.entries){
    const parsed=parseReference(entry.reference);
    assert.ok(parsed,entry.reference);assert.equal(parsed.hasVerse,false);
  }
`);
console.log('PASS: 816 legacy cursor mappings, exact-reference migration, local edits and omissions preserved, idempotence, stable progress, navigation boundaries, context rendering, meditation choices, full-chapter parser');
