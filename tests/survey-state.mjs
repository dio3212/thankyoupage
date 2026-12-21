import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const pages = ['index.html', 'inperson/index.html', 'levelh/index.html', 'consult/index.html', 'vip/index.html'];
const order = 'DIO26101800000000000';
const tick = () => new Promise(resolve => setImmediate(resolve));

function form(html, {saved = {}, beacon = false} = {}) {
  function el(dataset = {}) {
    const classes = new Set();
    return {dataset, style: {}, value: '', disabled: false, handlers: {},
      classList: {add: x => classes.add(x), remove: x => classes.delete(x),
        contains: x => classes.has(x), toggle: (x, on) => on ? classes.add(x) : classes.delete(x)},
      setAttribute() {}, addEventListener(name, fn) {this.handlers[name] = fn;}};
  }
  const buttons = [...html.matchAll(/data-q="(q[123])" data-answer="([^"]+)"/g)].map(m => el({q:m[1],answer:m[2]}));
  const nodes = Object.fromEntries(['surveyBox','surveyForm','aiDetail','aiDetailInput','surveyThanks','surveySend','surveyError','surveyStatus'].map(id => [id,el()]));
  nodes.aiDetail.hidden = true; nodes.aiDetailInput.value = '';
  nodes.surveyBox.querySelectorAll = selector => {
    const group = selector.match(/data-q="(q[123])"/);
    return group ? buttons.filter(b => b.dataset.q === group[1]) : buttons;
  };
  const storage = new Map(Object.entries(saved)), pending = [], requests = [], beacons = [], windowHandlers = {};
  const ctx = {document: {getElementById: id => nodes[id],referrer:''},
    window: {location:{search:'?tradeNo='+order},addEventListener:(name,fn)=>{windowHandlers[name]=fn;}},
    navigator: {userAgent:'isolated-test'}, URLSearchParams, Date, console, AbortController,
    setTimeout, clearTimeout, Blob,
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    SURVEY_ENDPOINT:'https://example.test/exec',
    fetch: async (url, opts) => {
      const payload = JSON.parse(opts.body);requests.push(payload);
      return new Promise(resolve => pending.push({payload,resolve}));
    }};
  if (beacon) ctx.navigator.sendBeacon = (url, blob) => {beacons.push(blob);return true;};
  const start = html.indexOf('function deliverSurvey('), end = html.lastIndexOf('</script>');
  vm.runInNewContext(html.slice(start,end),ctx);
  const choose = (q, answer) => {
    const b=buttons.find(b=>b.dataset.q===q && (!answer || b.dataset.answer===answer));
    assert.ok(b);b.handlers.click();return b;
  };
  const respond = async (predicate, ok=true, type) => {
    const i=pending.findIndex(x=>predicate(x.payload));assert.ok(i>=0,'expected pending request');
    const req=pending.splice(i,1)[0];
    req.resolve({ok:true,status:200,json:async()=>({ok,type:type??(req.payload.kind||'survey')})});
    await tick();
  };
  return {nodes,buttons,storage,requests,beacons,pending,choose,respond,
    send:()=>nodes.surveySend.handlers.click(), leave:()=>windowHandlers.pagehide(),
    restore:()=>windowHandlers.pageshow({persisted:true})};
}

for (const path of pages) {
  const html=await readFile(path,'utf8');
  {
    const f=form(html);assert.equal(f.nodes.surveySend.disabled,true);
    f.choose('q1');f.choose('q2');f.send();assert.equal(f.requests.length,0,'two answers cannot submit a three-question form');
    f.choose('q3','Google 搜尋結果');
    f.send();f.send();assert.equal(f.requests.length,3,'double click must send each question once');
    const q3=f.requests.find(p=>p.kind==='purchase_entry');
    assert.equal(q3.order_ref,order);assert.equal(q3.entry_answer,'Google 搜尋結果');
    assert.equal('entry_detail' in q3,false);
    assert.equal('assist_detail' in f.requests.find(p=>p.kind==='purchase_assist'),false);assert.equal(q3.survey_v,'4');
    assert.equal('trade_no' in q3,false);assert.equal('answer' in q3,false);
    // Q3 can finish first; form must wait for both legacy questions too.
    await f.respond(p=>p.kind==='purchase_entry');
    assert.notEqual(f.nodes.surveyForm.style.display,'none');
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');
    assert.equal(f.nodes.surveyForm.style.display,'none');
    for (const key of ['survey_sent_','assist_sent_','entry_sent_']) assert.equal(f.storage.get(key+order),'1');
  }
  {
    const f=form(html);['q1','q2','q3'].forEach(q=>f.choose(q));f.send();
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');
    // A generic success from an old receiver must not mark Q3 delivered.
    await f.respond(p=>p.kind==='purchase_entry',true,'survey');
    assert.equal(f.nodes.surveyError.classList.contains('show'),true);
    assert.equal(f.storage.has('entry_sent_'+order),false);
    f.send();assert.equal(f.requests.length,4,'retry only Q3 after partial failure');
    await f.respond(p=>p.kind==='purchase_entry');assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    const f=form(html,{saved:{['survey_sent_'+order]:'1',['assist_sent_'+order]:'1'}});
    assert.notEqual(f.nodes.surveyForm.style.display,'none','old two-answer state must still allow Q3');
    assert.equal(f.buttons.find(b=>b.dataset.q==='q1').disabled,true);
    f.choose('q3');f.send();assert.equal(f.requests.length,1);
    await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    // 2026-12-21：只有點到 AI 選項且有填字，Q3 才多送 entry_detail
    const AI3='ChatGPT / AI';
    let f=form(html);
    assert.equal(f.nodes.aiDetail.hidden,true,'AI input starts hidden');
    f.choose('q1');f.choose('q2');f.choose('q3','Google 搜尋結果');
    assert.equal(f.nodes.aiDetail.hidden,true,'no AI answer, no input');
    f.nodes.aiDetailInput.value='should not be sent';f.send();
    assert.equal('entry_detail' in f.requests.find(p=>p.kind==='purchase_entry'),false);
    f=form(html);
    f.choose('q1','ChatGPT / AI 問答');f.choose('q2');f.choose('q3','Google 搜尋結果');
    assert.equal(f.nodes.aiDetail.hidden,false,'AI on Q1 shows the input');
    f.nodes.aiDetailInput.value='  台北有沒有教即興表達的課  ';f.send();
    assert.equal(f.requests.find(p=>p.kind==='purchase_entry').entry_detail,'台北有沒有教即興表達的課');
    assert.equal('entry_detail' in f.requests.find(p=>p.kind==='purchase_assist'),false);
    assert.equal('entry_detail' in f.requests.find(p=>!!p.answer),false);
    f=form(html);
    f.choose('q1');f.choose('q2');f.choose('q3',AI3);
    assert.equal(f.nodes.aiDetail.hidden,false);
    f.send();assert.equal('entry_detail' in f.requests.find(p=>p.kind==='purchase_entry'),false,'empty text sends nothing');
    f=form(html);
    f.choose('q3',AI3);f.nodes.aiDetailInput.value='x'.repeat(500);f.choose('q1');f.choose('q2');f.send();
    assert.equal(f.requests.find(p=>p.kind==='purchase_entry').entry_detail.length,300);
    f=form(html,{saved:{['entry_sent_'+order]:'1'}});
    f.choose('q1','ChatGPT / AI 問答');assert.equal(f.nodes.aiDetail.hidden,true,'Q3 already confirmed, input stays hidden');
  }
  for (const q of ['q1','q2','q3']) {
    const f=form(html,{beacon:true});f.choose(q);f.leave();
    assert.equal(f.beacons.length,1,'each isolated answer must flush on page leave');
    const payload=JSON.parse(await f.beacons[0].text());
    assert.equal(payload.kind,q==='q3'?'purchase_entry':q==='q2'?'purchase_assist':undefined);
    assert.equal(f.storage.size,0,'queued is not confirmed; reload must still allow retry');
    assert.notEqual(f.nodes.surveyForm.style.display,'none');
    f.restore();
    ['q1','q2','q3'].filter(other=>other!==q).forEach(other=>f.choose(other));
    f.send();assert.equal(f.requests.length,3,'after partial queued leave, all unconfirmed questions remain retryable');
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    const f=form(html,{beacon:true});['q1','q2','q3'].forEach(q=>f.choose(q));f.leave();
    assert.equal(f.beacons.length,3);assert.equal(f.storage.size,0);
    assert.notEqual(f.nodes.surveyForm.style.display,'none','queued alone cannot display success');
    f.restore();assert.equal(f.nodes.surveySend.disabled,false);
    f.send();assert.equal(f.requests.length,3,'all queued answers must remain retryable after BFCache return');
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    const f=form(html);['q1','q2','q3'].forEach(q=>f.choose(q));f.send();
    await f.respond(p=>p.kind==='purchase_entry');await f.respond(p=>p.kind==='purchase_assist');
    await f.respond(p=>!!p.answer,false);f.send();
    assert.equal(f.requests.length,4);assert.ok(f.requests[3].answer,'a Q1 failure only retries Q1');
    await f.respond(p=>!!p.answer);assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    // A late no-cors callback from pagehide cannot unlock a new CORS retry.
    const f=form(html);['q1','q2','q3'].forEach(q=>f.choose(q));f.leave();
    assert.equal(f.requests.length,3);f.restore();f.send();assert.equal(f.requests.length,6);
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveySend.disabled,true,'old batch must not unlock current submit');
    f.send();assert.equal(f.requests.length,6,'late queued responses cannot enable duplicate retry');
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    const f=form(html);f.choose('q3');f.leave();f.restore();f.choose('q1');f.choose('q2');f.send();
    assert.equal(f.requests.length,4);await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveySend.disabled,true,'old partial callback must not unlock current submit');
    f.send();assert.equal(f.requests.length,4);
    await f.respond(p=>!!p.answer);await f.respond(p=>p.kind==='purchase_assist');await f.respond(p=>p.kind==='purchase_entry');
    assert.equal(f.nodes.surveyForm.style.display,'none');
  }
  {
    const f=form(html,{saved:Object.fromEntries(['survey_sent_','assist_sent_','entry_sent_'].map(k=>[k+order,'1']))});
    assert.equal(f.nodes.surveyForm.style.display,'none');f.send();assert.equal(f.requests.length,0);
  }
}
console.log('Three-question state, payload, partial retry, legacy reload and pagehide tests passed on 5 pages.');
