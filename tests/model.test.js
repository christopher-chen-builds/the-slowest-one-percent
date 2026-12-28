import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {probability, simulate, trace} from '../web/model.js';
const base = JSON.parse(readFileSync('example.json'));
test('all subsets of a small call set give the same exact probabilities', () => {
  for (let n=1; n<=8; n++) for (let k=1; k<=n; k++) {
    for (const p of [0, .01, .38, 1]) for (const rho of [0, .5, 1]) {
      let total = 0;
      for (let mask=0; mask<2**n; mask++) {
        const slow = mask.toString(2).replaceAll('0','').length;
        if (n-slow<k) total += p**slow*(1-p)**(n-slow);
      }
      const actual = probability({...base, calls:n, quorum:k, p, rho});
      assert.ok(Math.abs(actual-(rho*p+(1-rho)*total))<1e-12);
    }
  }
});
test('Go and worker match on seeded counts, nearest ranks, uncertainty and random access', () => {
  const dir=mkdtempSync('./.tmp-test-');
  try {
    execFileSync('go',['build','-o',dir+'/tail','./cmd/tail']);
    for (const [overrides,page] of [[{},1],[{quorum:99},1],[{rho:1,quorum:1},11],[{rho:1},9999],[{rho:.48,p:.4,quorum:61,seed:4294967295},1234],
      [{calls:1,quorum:1,seed:0},10],[{p:1,quorum:1},51],[{p:0},1],[{quorum:1,p:.999},999],[{pages:173,calls:200,quorum:199},173]]) {
      const c={...base,...overrides};
      writeFileSync(dir+'/config.json',JSON.stringify(c));
      const go=JSON.parse(execFileSync(dir+'/tail',['-config',dir+'/config.json','-page',String(page)]));
      const js=simulate(c);
      for (const k of ['config','breaches','slowCalls','partialPages','p50Ms','p95Ms','p99Ms']) assert.deepEqual(js[k],go[k]);
      assert.ok(Math.abs(js.probability-go.probability)<1e-12);
      js.wilson95.forEach((x,i)=>assert.ok(Math.abs(x-go.wilson95[i])<1e-12));
      assert.deepEqual(trace(c,page),go.traceMs);
      assert.equal(js.counts[page-1],go.traceMs.filter(x=>x>100).length);
      const sorted=Array.from(js.counts,x=>c.calls-x<c.quorum ? c.slowMs : 20).sort((a,b)=>a-b);
      for (const k of [50,95,99]) assert.equal(js['p'+k+'Ms'],sorted[Math.ceil(k*c.pages/100)-1]);
    }
  } finally {rmSync(dir,{recursive:true,force:true})}
});
test('reject invalid worker inputs',()=>{
  for (const bad of [{calls:0},{calls:201},{p:NaN},{rho:-.01},{seed:2**32},{quorum:101},{slowMs:100},{pages:100001},{version:2}]) {
    assert.throws(()=>simulate({...base,...bad}));
  }
  assert.throws(()=>trace(base,10001));
});
test('late results use strict completion time and replay the same calls at each quorum',()=>{
  for (const rho of [0, .5, 1]) for (const p of [0, .3, 1]) {
    const c={...base, calls:7, pages:130, rho, p, slowMs:101, quorum:7};
    const all=simulate(c);
    for (let k=1;k<=c.calls;k++) {
      const run=simulate({...c,quorum:k});
      assert.deepEqual(run.counts,all.counts);
      let partial=0, stalled=0;
      for (let page=1;page<=c.pages;page++) {
        const times=trace(c,page).sort((a,b)=>a-b);
        const finish=times[k-1];
        if (finish>100) stalled++;
        if (times.some(t=>t>finish)) partial++;
        if (rho===1) assert.equal(times[0],times.at(-1));
      }
      assert.equal(run.breaches,stalled);
      assert.equal(run.partialPages,partial);
      assert.equal(partial+stalled,all.breaches);
    }
  }
});
test('changing slow duration changes the trace length in time, not the stall count',()=>{
  const ref=simulate(base);
  for (const slowMs of [101,110,1000]) {
    const c={...base,slowMs};
    assert.equal(simulate(c).breaches,ref.breaches);
    assert.equal(trace(c,1)[27],slowMs);
  }
  for (const slowMs of [99,100,1001]) assert.throws(()=>simulate({...base,slowMs}));
});
