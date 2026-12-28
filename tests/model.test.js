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
    for (const [overrides,page] of [[{},1],[{rho:1},9999],[{rho:.48,p:.4,quorum:61,seed:4294967295},1234],
      [{calls:1,quorum:1,seed:0},10],[{p:1,quorum:1},51],[{p:0},1],[{quorum:1,p:.999},999],[{pages:173,calls:200,quorum:199},173]]) {
      const c={...base,...overrides};
      writeFileSync(dir+'/config.json',JSON.stringify(c));
      const go=JSON.parse(execFileSync(dir+'/tail',['-config',dir+'/config.json','-page',String(page)]));
      const js=simulate(c);
      for (const k of ['config','breaches','slowCalls','p50Ms','p95Ms','p99Ms']) assert.deepEqual(js[k],go[k]);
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
