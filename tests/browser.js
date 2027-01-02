import {browser} from './chrome.js';
import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

await browser(async({send,evaluate:ev,wait,size,navigate})=>{
  const click=async css=>{
    const point=await ev(`(()=>{const b=document.querySelector('${css}');b.scrollIntoView({block:"nearest"});const r=b.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
    await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point});
    await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point});
  };
  async function shot(name){
    if(!process.argv.includes('--capture'))return;
    await ev('window.scrollTo(0,0)');
    await new Promise(resolve=>setTimeout(resolve,100));
    const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});
    writeFileSync('docs/'+name+'.png',Buffer.from(data,'base64'));
  }
  const fit=async()=>{
    const metrics=await ev(`[innerWidth,document.documentElement.scrollWidth,...Array.from(document.querySelectorAll("body *")).filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>e.id||e.localName)]`);
    console.log('Layout',metrics);
    assert.equal(metrics[0],metrics[1]);
    assert.equal(metrics.length,2);
  };
  await size(1440,900);
  await navigate();
  await fit();
  await click('#reveal');
  await wait('document.getElementById("perPage").textContent==="63.4%"');
  for(const [w,h,name] of [[1440,900,'desktop'],[390,844,'mobile'],[768,1024],[320,800],[1200,630,'share']]){
    await size(w,h);await fit();
    if(name)await shot(name);
  }
  const read=css=>ev(`document.querySelector('${css}').textContent`);
  const ready=()=>wait('!document.querySelector("[aria-busy]")');
  async function change(css,value,type='input'){
    await ev(`(()=>{const el=document.querySelector('${css}');el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('${type}',{bubbles:true}))})()`);
    await ready();
  }
  const tap=async css=>{await click(css);await ready()};
  const key=async key=>{
    const enter=key==='Enter'?{windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r'}:{};
    await send('Input.dispatchKeyEvent',{type:'keyDown',key,code:key,...enter});
    await send('Input.dispatchKeyEvent',{type:'keyUp',key,code:key,...(key==='Enter'?{windowsVirtualKeyCode:13,nativeVirtualKeyCode:13}:{})});
  };
  const expect=async(css,value)=>assert.equal(await read(css),value,css);
  await size(390,844);
  await tap('#reset');
  await tap('#guesses button:first-child');
  assert.ok((await read('#reason')).startsWith('You guessed 1%.'));
  await expect('#perPage','63.4%');
  await expect('#slowCount','1 slow');
  await expect('#finish','250 ms');
  await tap('#next');await expect('#finish','20 ms');
  await tap('#prev');await expect('#finish','250 ms');
  await change('#page',9999);
  await ev("document.getElementById('next').focus()");
  await key('Enter');await expect('#pageNo','10,000');
  assert.equal(await ev('document.activeElement.id'),'prev');
  await change('#page',2);
  await ev("document.getElementById('prev').focus()");
  await key('Enter');await expect('#pageNo','1');
  assert.equal(await ev('document.activeElement.id'),'next');
  await change('#page',10000);await expect('#pageNo','10,000');
  await tap('#bins button:first-child');await expect('#finish','20 ms');
  await tap('#bins button:last-child');await expect('#pageNo','1');
  await tap('#cells button:nth-child(5)');
  assert.ok((await read('#insight')).startsWith('Call 5 '));
  await key('ArrowDown');
  assert.ok((await read('#insight')).startsWith('Call 15 '));
  await tap('#lastCall');
  assert.ok((await read('#insight')).startsWith('Call 28 '));
  assert.equal(await ev('document.activeElement.getAttribute("aria-pressed")'),'true');
  await change('#jump',99,'change');
  await ev("document.getElementById('laterCall').focus()");
  await key('Enter');await expect('#callPosition','Call 100 of 100');
  assert.equal(await ev('document.activeElement.id'),'earlierCall');
  await change('#jump',2,'change');
  await ev("document.getElementById('earlierCall').focus()");
  await key('Enter');await expect('#callPosition','Call 1 of 100');
  assert.equal(await ev('document.activeElement.id'),'laterCall');
  await change('#jump',84,'change');
  assert.ok((await read('#insight')).startsWith('Call 84 '));
  await tap('#laterCall');await expect('#callPosition','Call 85 of 100');
  await tap('#earlierCall');await expect('#callPosition','Call 84 of 100');
  await change('#jump',203,'change');
  assert.equal(await ev('document.getElementById("jump").value'),'84');
  await tap('#toTrace');
  assert.equal(await ev('document.activeElement.id'),'inspect');
  await tap('#learn');
  assert.equal(await ev('document.querySelector("dialog").open'),true);
  assert.deepEqual(await ev('Array.from(document.links,a=>a.href)'),[
    'https://research.google/pubs/the-tail-at-scale/',
    'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/'
  ]);
  assert.match(await read('#workedExample'),/Store 28 replies at 250 ms/);
  await tap('#close');
  await tap('#pin');
  assert.match(await read('#insight'),/^Call 84 /);
  const pinnedValues=()=>ev('Array.from(document.querySelectorAll("tbody .baseline"),el=>el.textContent)');
  const before=await pinnedValues();
  await tap('#policy button:last-child');
  await expect('tbody tr:nth-last-child(2) td','3,818');
  await expect('tbody tr:nth-last-child(2) .baseline','0');
  await expect('tbody tr:nth-child(4) td','2,537');
  await expect('#finish','20 ms');
  await expect('#perPage','26.4%');
  await expect('#localRisk','26.4% page risk');
  assert.match(await read('#insight'),/^Call 84 .*1 result was still missing/);
  // Follow the same call as it changes from a finishing response to a late one.
  await tap('#policy button:first-child');
  await change('#jump',28,'change');
  await expect('#finish','250 ms');
  await tap('#policy button:last-child');
  await expect('#finish','20 ms');
  for(const [w,h] of [[320,700],[844,390],[375,812],[390,844]]){
    await size(w,h);await fit();
    await expect('#window','Calls 23–33');
    assert.equal(await ev('document.getElementById("jump").value'),'28');
    assert.match(await read('#insight'),/^Call 28 was still pending at 20 ms and arrived at 250 ms.*99 of 100 results/);
    assert.equal(await ev('document.querySelector("#cells [aria-pressed=true]").title'),'Call 28, 250 milliseconds, pending at page completion');
    assert.match(await ev('document.getElementById("waterfall").getAttribute("aria-label")'),/selected call was still pending/);
    assert.ok(await ev(`(()=>{
      const chart=document.getElementById('waterfall'),box=chart.getBoundingClientRect();
      return [...chart.children].every(n=>n.getBoundingClientRect().right<=box.right+1)
        && chart.querySelector('text.selected:not([text-anchor="middle"])')?.textContent==='#28';
    })()`));
  }
  // Focus a call during the pending worker run, before the grid is rebuilt.
  await ev(`(()=>{
    const field=document.getElementById('slowMs');
    field.value=310;field.dispatchEvent(new Event('input',{bubbles:true}));
    document.querySelector('#cells [aria-pressed=true]').focus();
  })()`);
  await ready();
  assert.match(await read('#insight'),/^Call 28 .*arrived at 310 ms/);
  assert.ok(await ev('document.activeElement.matches("#cells [aria-pressed=true]")'));
  await key('ArrowRight');
  assert.match(await read('#insight'),/^Call 29 /);
  await change('#jump',28,'change');
  // Editing while focus remains outside the grid must not steal it.
  await ev(`(()=>{
    const field=document.getElementById('slowMs');
    field.focus();field.value=250;
    field.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await ready();
  assert.equal(await ev('document.activeElement.id'),'slowMs');
  await change('#quorum',100);
  await expect('#finish','250 ms');
  assert.equal(await ev('document.querySelector("#cells [aria-pressed=true]").title'),'Call 28, 250 milliseconds, at page completion');
  assert.doesNotMatch(await read('#insight'),/pending|missing/);
  await change('#quorum',1);await expect('#perPage','<0.1%');
  await change('#quorum',100);await expect('#perPage','63.4%');
  await tap('#policy button:first-child');
  await tap('#mode button:last-child');await expect('#perPage','1%');
  await expect('tbody tr:last-child .baseline','63.397%');
  assert.match(await read('#cluster'),/100.00 calls were slow/);
  await tap('#bins button:last-child');
  await expect('#slowCount','100 slow');
  await tap('#policy button:last-child');
  await change('#quorum',1);
  await expect('#finish','250 ms');
  await expect('tbody tr:nth-last-child(2) td','0');
  assert.match(await read('#cost'),/saves no time/);
  await tap('#policy button:first-child');
  await change('#rho',50);await expect('#perPage','32.2%');
  await tap('#mode button:first-child');
  await change('#calls',200);
  await change('#p',1);
  await tap('#policy button:last-child');
  await change('#quorum',1);
  await expect('#perPage','<0.1%');
  await expect('tbody tr:last-child td','<0.001%');
  await tap('#policy button:first-child');
  await change('#p',500);
  await expect('#perPage','>99.9%');
  await change('#p',1000);await expect('#perPage','100%');
  await change('#slowMs',110);await expect('#finish','110 ms');
  await expect('#state','Stalled');
  await change('#slowMs',1000);await expect('#finish','1000 ms');
  await size(320,844);await fit();
  await change('#p',0);await expect('#finish','20 ms');
  await expect('#perPage','0%');
  await expect('#state','On time');
  await expect('tbody tr:nth-last-child(2) td','0');
  assert.deepEqual(await pinnedValues(),before);
  await change('#seed','4294967296');
  assert.equal(await ev('document.querySelector("#seedError").hidden'),false);
  await change('#seed','-1');
  assert.equal(await ev('document.querySelector("#pin").disabled'),true);
  await change('#seed','0');
  await tap('#shuffle');
  assert.match(await ev('document.querySelector("#seed").value'),/^\d+$/);
  await change('#preset','one','change');await expect('#fieldTitle','1 call');
  await expect('#perPage','1%');
  await change('#preset','shared','change');await expect('#perPage','1%');
  await change('#preset','wide','change');await expect('#perPage','63.4%');
  await change('#page',731);
  const traceLabels=()=>ev('Array.from(document.querySelectorAll("#cells button"),b=>b.title)');
  const replay=await traceLabels();
  await change('#seed','123');
  assert.notDeepEqual(await traceLabels(),replay);
  await change('#seed','42');
  assert.deepEqual(await traceLabels(),replay);
  assert.deepEqual(await pinnedValues(),before);
  await ev(`document.getElementById('calls').value=3;document.getElementById('calls').dispatchEvent(new Event('input'));document.getElementById('cancel').click()`);
  await ready();
  assert.equal(await ev('document.getElementById("calls").value'),'100');
  await change('#jump',84,'change');
  const inspected=await read('#insight');
  // Cancel synchronously so the worker cannot race the test on fast machines.
  const pendingPage=await ev(`(()=>{
    const el=id=>document.getElementById(id);
    el('preset').value='one';
    el('preset').dispatchEvent(new Event('change'));
    const pending=[el('page').value,el('pageNo').textContent,el('jump').value,el('pin').disabled];
    el('cancel').click();
    return pending;
  })()`);
  assert.deepEqual(pendingPage,['731','731','84',true]);
  await ready();
  await expect('#pageNo','731');
  await expect('#insight',inspected);
  assert.deepEqual(await traceLabels(),replay);
  assert.deepEqual(await pinnedValues(),before);
  await change('#preset','one','change');
  await expect('#pageNo','1');
  await expect('#fieldTitle','1 call');
  await tap('#pin');await tap('#clear');
  assert.equal(await ev('document.querySelector(".pinned")'),null);
  await size(1440,900);
  await tap('#reset');
  await tap('#guesses button:nth-child(3)');
  assert.match(await read('#reason'),/^You got it/);
  await tap('#pin');
  await size(720,450); // Layout viewport for a 1440px screen at 200% zoom.
  await fit();
  await send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
  assert.equal(await ev('visualViewport.scale'),2);
  await fit();await send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  assert.equal(await ev('document.getAnimations().length'),0);
  const {nodes}=await send('Accessibility.getFullAXTree');
  const controls=nodes.filter(n=>['button','slider','combobox','textbox'].includes(n.role.value));
  assert.ok(controls.length>=115);
  for(const n of controls)assert.ok(n.name?.value,'Unnamed '+n.role.value);
  console.log(controls.length,'named controls, keyboard navigation, dialog, guess, page scrub, presets, seed, cancel, histogram, quorum, sharing, pin and reset passed.');
  await navigate('?calls=-1#ignored');
  await wait('!document.getElementById("notice").hidden');
  await expect('#fieldTitle','100 calls');
  assert.equal(await ev('location.search+location.hash'),'');
});
