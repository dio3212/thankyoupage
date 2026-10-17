import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const src=await readFile('backend/purchase-entry.gs','utf8');
const rows=[];let locked=false,releases=0;
const sheet={appendRow:row=>rows.push(row),setFrozenRows(){},getLastRow:()=>rows.length,
  getRange:(r,c,n,w)=>({getValues:()=>rows.slice(r-1,r-1+n).map(row=>row.slice(c-1,c-1+w))})};
let exists=false;
const ctx={SHEET_ID:'isolated-test',jsonOk:x=>x,Date,
  LockService:{getScriptLock:()=>({tryLock:()=>{locked=true;return true;},releaseLock:()=>{locked=false;releases++;}})},
  SpreadsheetApp:{openById:()=>({getSheetByName:name=>{assert.equal(name,'課程頁入口');return exists?sheet:null;},insertSheet:()=>{exists=true;return sheet;}})},
  Utilities:{formatDate:()=> '2026/10/18 00:00:00'}};
vm.runInNewContext(src,ctx);
const valid={kind:'purchase_entry',page:'thank-you-online-course',order_ref:'DIO26101800000000000',survey_v:'4',entry_answer:'Google 搜尋結果',entry_detail:'=IMPORTXML("test")',user_agent:'test'};
assert.equal(ctx.handlePurchaseEntry({...valid,order_ref:'bad'}).ok,false);assert.equal(rows.length,0);
assert.equal(ctx.handlePurchaseEntry({...valid,entry_answer:'unexpected'}).ok,false);assert.equal(rows.length,0);
assert.equal(ctx.handlePurchaseEntry(valid).type,'purchase_entry');assert.equal(rows.length,2);assert.equal(locked,false);
assert.equal(rows[1][3].startsWith("'="),true,'free text must not execute as spreadsheet formula');
assert.equal(ctx.handlePurchaseEntry(valid).duplicate,true);assert.equal(rows.length,2,'same order retry cannot append another row');
assert.equal(releases,2);
assert.equal(ctx.handlePurchaseEntry({...valid,order_ref:'',entry_answer:'忘記／不確定'}).ok,true);assert.equal(rows.length,3);
rows[0][0]='changed';assert.equal(ctx.handlePurchaseEntry({...valid,order_ref:'DIO26101800000000001'}).ok,false);
assert.equal(rows.length,3,'unexpected existing schema cannot be overwritten');
console.log('Isolated Q3 receiver: validation, schema protection, formula safety and retry idempotency passed.');
