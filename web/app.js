import {trace} from './model.js';

const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('en-US');
function pct(x, places=1, interior=false) {
  const value = Number((100*x).toFixed(places));
  if (value===0 && (x>0 || interior)) return '<'+10**-places+'%';
  if (value===100 && (x<1 || interior)) return '>'+ (100-10**-places)+'%';
  return value+'%';
}
// Even when floating-point arithmetic rounds a tail to 0 or 1, either
// outcome is possible for a finite quorum with 0 < p < 1.
const risk = (r, places=1) => pct(r.probability, places, r.config.p>0 && r.config.p<1);
const original = {version:1, calls:100, p:.01, slowMs:250, quorum:100, rho:0, seed:42, pages:10000};
let result, baseline, worker, pending, timer, guessed, revealed=false;
let policy=false, shared=false, snapshot, selected, last, times=[], cols, duration;
const setText=(id, text)=>$(id).textContent=text;
const pressed=(id, on)=>[...$(id).children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===Number(on))));
const config=()=>({
  ...original, calls:+$('calls').value, p:+$('p').value/1000, slowMs:+$('slowMs').value,
  quorum:policy?+$('quorum').value:+$('calls').value, rho:shared?+$('rho').value/100:0, seed:+$('seed').value
});
function track(el) {
  el.style.setProperty('--pct',100*(el.value-el.min)/(el.max-el.min||1)+'%');
}
function labels() {
  $('quorum').max=$('calls').value;
  pressed('mode',shared);
  pressed('policy',policy);
  $('rhoBlock').hidden=!shared;
  $('quorumBlock').hidden=!policy;
  const c=config();
  const units={calls:c.calls,p:pct(c.p),slowMs:c.slowMs+' ms',rho:pct(c.rho),quorum:c.quorum+' of '+c.calls};
  for(const [id,value] of Object.entries(units)){
    const el=$(id);
    el.previousElementSibling.querySelector('output').textContent=value;
    el.setAttribute('aria-valuetext',value);
    track(el);
  }
  const skip=c.calls-c.quorum;
  let cost='All results are required.';
  if(skip) cost=c.rho===1 || c.p===0 || c.p===1
    ? 'Every call finishes at the same time. A smaller quorum saves no time here.'
    : 'Up to '+skip+(skip===1?' result':' results')+' may be missing at completion. Late calls still run.';
  setText('cost',cost);
}
function restore({config:c,mode,rule,preset}) {
  policy=rule; shared=mode;
  $('calls').value=c.calls;
  $('quorum').max=c.calls;
  $('quorum').value=policy?c.quorum:Math.max(1,c.calls-1);
  $('slowMs').value=c.slowMs;
  $('p').value=Math.round(c.p*1000);
  $('rho').value=shared?Math.round(c.rho*100):100;
  $('seed').value=c.seed;
  $('preset').value=preset;
  validSeed();
  labels();
}
function validSeed(){
  const ok=/^(0|[1-9][0-9]{0,9})$/.test($('seed').value) && +$('seed').value<=4294967295;
  $('seedError').hidden=ok;
  $('seed').setAttribute('aria-invalid',String(!ok));
  return ok;
}
function stop(){
  clearTimeout(timer);
  worker?.terminate();
  worker=null;
  $('running').hidden=true;
  $('inspect').removeAttribute('aria-busy');
  $('pin').disabled=!result;
}
function schedule(custom=true) {
  stop();
  labels();
  if(custom) $('preset').value='custom';
  if(!validSeed()){
    $('pin').disabled=true;
    $('notice').hidden=false;
    setText('notice','Showing the previous run. Correct the seed to apply your edits.');
    return;
  }
  $('notice').hidden=true;
  pending={config:config(),mode:shared,rule:policy,preset:$('preset').value};
  $('pin').disabled=true;
  $('running').hidden=false;
  $('cancel').disabled=!result;
  $('inspect').setAttribute('aria-busy','true');
  timer=setTimeout(()=>{
    const active=worker=new Worker('./worker.js',{type:'module'});
    active.onmessage=({data})=>{
      if(worker!==active) return;
      // Policy and duration edits keep the same sampled calls. Preserve the
      // inspected call even if it is no longer the one that finishes the page.
      const sameDraws=custom && result && ['calls','seed','p','rho'].every(
        key=>result.config[key]===data.config[key]
      );
      if(!custom)$('page').value=1;
      result=data;
      snapshot=pending;
      stop();
      render(sameDraws ? selected : undefined);
    };
    active.onerror=()=>{
      if(worker!==active) return;
      stop();
      if(snapshot) restore(snapshot);
      setText('notice','The simulation could not run. Serve the site over HTTP and restart.');
      $('notice').hidden=false;
    };
    active.postMessage(pending.config);
  },custom ? 85 : 0);
}
function preset(name) {
  const one=name==='one', together=name==='shared';
  restore({config:{...original,calls:one?1:100,quorum:one?1:100,rho:together?1:0},mode:together,rule:false,preset:name});
  schedule(false);
}
function reveal(guess) {
  const fromQuiz=$('quiz').contains(document.activeElement);
  guessed=guess;
  revealed=true;
  $('quiz').hidden=true;
  if(result)render(selected);
  if(fromQuiz)$('answer').focus({preventScroll:true});
}
function render(inspected) {
  const {config:c,breaches:b,slowCalls}=result;
  $('answer').hidden=$('hist').hidden=$('compare').hidden=!revealed;
  $('feedback').hidden=!revealed;
  setText('localRisk',risk(result)+' page risk');
  setText('perCall',pct(c.p));
  setText('perPage',risk(result));
  let reason;
  if(c.p===0 || c.p===1) reason='Every call takes '+(c.p===0?20:c.slowMs)+' ms. Changing the quorum cannot move the finish time.';
  else if(c.calls===1) reason='One call decides the page, so the two chances are equal.';
  else if(c.rho===1) reason='All '+c.calls+' calls share one outcome. They slow down together or finish together.';
  else if(c.quorum<c.calls) reason='The page needs '+c.quorum+' of '+c.calls+' responses. It can finish without '+(c.calls-c.quorum)+(c.calls-c.quorum===1?' result.':' results.');
  else reason='Just one slow response among '+c.calls+(c.rho?' calls':' independent calls')+' holds up the entire page.';
  setText('reason',(guessed?(guessed==='63.4%'?'You got it. ':'You guessed '+guessed+'. '):'')+reason);
  const incidentPages=result.counts.reduce((n,x)=>n+(x>0),0);
  setText('cluster',incidentPages?
    'On the '+fmt(incidentPages)+' pages with slow calls, an average of '+(slowCalls/incidentPages).toFixed(2)+' calls were slow.'+(c.rho && c.calls>1?' Shared outcomes group slow calls on the same pages.':''):
    'No calls were slow in this sample.');
  $('bins').replaceChildren();
  for(const [ms,n] of [[20,c.pages-b],[c.slowMs,b]]){
    const bin=document.createElement('button');
    bin.disabled=!n;
    bin.setAttribute('aria-label',ms+' milliseconds, '+fmt(n)+' pages, '+pct(n/c.pages,2)+(n?'. Inspect a matching page.':''));
    for(const val of [ms+' ms',null,fmt(n),pct(n/c.pages,2)]){
      const span=document.createElement(val===null?'i':'span');
      if(val===null)span.style.setProperty('--size',100*n/c.pages+'%');
      else span.textContent=val;
      bin.append(span);
    }
    bin.onclick=()=>{
      $('page').value=1+result.counts.findIndex(x=>(c.calls-x<c.quorum)===(ms>100));
      selectPage();
    };
    $('bins').append(bin);
  }
  selectPage(inspected);
  table();
}
function selectPage(inspected){
  if(!result)return;
  const {config:c,counts}=result;
  const page=+$('page').value;
  track($('page'));
  const pageFocus=document.activeElement;
  $('prev').disabled=page===1;
  $('next').disabled=page===c.pages;
  if(pageFocus===$('prev') && pageFocus.disabled) $('next').focus({preventScroll:true});
  if(pageFocus===$('next') && pageFocus.disabled) $('prev').focus({preventScroll:true});
  setText('pageNo',fmt(page));
  times=trace(c,page);
  const slow=counts[page-1], fast=c.calls-slow;
  duration=fast<c.quorum?c.slowMs:20;
  last=times.indexOf(duration);
  setText('finish',duration+' ms');
  setText('state',duration>100?'Stalled':'On time');
  $('state').classList.toggle('stall',duration>100);
  setText('fieldTitle',c.calls+(c.calls===1?' call':' calls'));
  setText('fastCount',fast+' fast');
  setText('slowCount',slow+' slow');
  [...$('bins').children].forEach((bin,i)=>bin.setAttribute('aria-current',String(i===Number(duration>100))));
  const cells=$('cells');
  const hadCellFocus=cells.contains(document.activeElement);
  cols=Math.ceil(Math.sqrt(c.calls));
  cells.style.setProperty('--cols',cols);
  cells.style.gap=cols>11?'3px':'';
  cells.replaceChildren();
  times.forEach((value,i)=>{
    const btn=document.createElement('button');
    btn.setAttribute('aria-label','Call '+(i+1)+', '+value+' milliseconds'+(value===duration?', at page completion':value>duration?', pending at page completion':''));
    btn.classList.toggle('slow',value>100);
    btn.title=btn.getAttribute('aria-label');
    btn.onclick=()=>choose(i);
    btn.onkeydown=e=>{
      const move={ArrowLeft:-1,ArrowRight:1,ArrowDown:cols,ArrowUp:-cols,Home:-i,End:times.length-1-i}[e.key];
      if(move===undefined)return;
      e.preventDefault();
      choose(Math.max(0,Math.min(i+move,times.length-1)));
      cells.children[selected].focus();
    };
    cells.append(btn);
  });
  choose(inspected ?? last);
  if(hadCellFocus)cells.children[selected]?.focus({preventScroll:true});
}
function choose(i) {
  selected=i;
  $('jump').max=times.length;
  $('jump').value=i+1;
  $('callPosition').textContent='Call '+(i+1)+' of '+times.length;
  const callFocus=document.activeElement;
  $('earlierCall').disabled=i===0;
  $('laterCall').disabled=i===times.length-1;
  const c=result.config;
  const slow=result.counts[+$('page').value-1];
  [...$('cells').children].forEach((cell,j)=>{
    cell.setAttribute('aria-pressed',String(j===i));
    cell.tabIndex=j===i?0:-1;
  });
  $('lastCall').hidden=i===last;
  if(callFocus===$('earlierCall') && callFocus.disabled) {
    ($('laterCall').disabled ? $('cells').children[i] : $('laterCall')).focus({preventScroll:true});
  } else if(callFocus===$('laterCall') && callFocus.disabled) {
    ($('earlierCall').disabled ? $('cells').children[i] : $('earlierCall')).focus({preventScroll:true});
  } else if(callFocus===$('lastCall') && callFocus.hidden) {
    $('cells').children[i].focus();
  }
  const insight=$('insight');
  const name=document.createElement('b');
  name.textContent='Call '+(i+1);
  let detail=' took '+times[i]+' ms. ';
  if(times[i]>duration) {
    detail=' was still pending at '+duration+' ms and arrived at '+times[i]+' ms. '+
      'The page finished with '+(c.calls-slow)+' of '+c.calls+' results.';
  } else if(duration===20 && slow) {
    detail+=slow+(slow===1?' result was':' results were')+' still missing when the page finished.';
  } else if(!slow) detail+='Every call finished on time.';
  else if(slow===1 && times[i]===duration && c.calls>1) detail+='The other '+(c.calls-1)+(c.calls===2?' call finished':' calls finished')+' in 20 ms.';
  else detail+=slow+(slow===1?' call finished':' calls finished')+' at '+duration+' ms, when the page completed.';
  insight.replaceChildren(name,document.createTextNode(detail));
  draw();
}
function draw() {
  if(!times.length)return;
  const svg=$('waterfall');
  const {width:w,height:h}=svg.getBoundingClientRect();
  if(w<100)return;
  const c=result.config, left=w<360?40:51, right=w-10, top=36;
  const count=Math.min(times.length,11);
  const start=Math.max(0,Math.min(times.length-count,selected-Math.floor(count/2)));
  const step=(h-top-5)/11;
  const end=Math.ceil(c.slowMs/50)*50;
  const x=t=>left+(right-left)*t/end;
  setText('window',count===1?'Call 1':'Calls '+(start+1)+'–'+(start+count));
  svg.setAttribute('aria-label','Calls '+(start+1)+' through '+(start+count)+'. Call '+(selected+1)+' took '+times[selected]+' milliseconds. Page completed at '+duration+' milliseconds.'+
    (times[selected]>duration?' The selected call was still pending.':''));
  svg.replaceChildren();
  function add(tag,attrs,value){
    const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,val] of Object.entries(attrs))node.setAttribute(key,val);
    if(value!==undefined)node.textContent=value;
    svg.append(node);
  }
  const text=(at,y,v,cls='',anchor='middle')=>add('text',{x:at,y,'text-anchor':anchor,class:cls},v);
  const line=(x1,y1,x2,y2,color,dash='')=>add('line',{x1,y1,x2,y2,stroke:color,'stroke-dasharray':dash});
  const focusY=top+(selected-start)*step;
  add('rect',{x:0,y:focusY,width:w,height:step,rx:3,fill:times[selected]>100?'#3b2b23':'#233833'});
  let ticks=end<=300?50:end<=600?100:200;
  if((right-left)*ticks/end<37) ticks*=2;
  line(left,top-2,right,top-2,'#647178');
  const marks=new Set([0,100,end]);
  for(let m=ticks;m<end;m+=ticks) if(Math.abs(x(m)-x(100))>36 && x(end)-x(m)>61)marks.add(m);
  for(const m of marks){
    const limit=m===100;
    line(x(m),top-6,x(m),h-4,limit?'#d6dde0':'#3b464c',limit?'4 4':'');
    if(limit && x(m)-left<34)continue;
    if(limit && right-x(m)<61)continue;
    text(x(m),top-13,m+(m===end?' ms':''),limit?'selected':'',m===end?'end':m===0?'start':'middle');
  }
  if(x(100)-left<34 || right-x(100)<61) text(x(100),11,'100','selected');
  for(let j=0;j<count;j++){
    const i=start+j, ms=times[i], y=top+(j+.5)*step;
    const hot=ms>100, color=hot?'#ff894e':'#8de0c7';
    text(left-11,y+4,'#'+String(i+1).padStart(2,'0'),i===selected?'selected':'','end');
    const bar=Math.max(5,Math.min(10,step*.48));
    add('rect',{x:left,y:y-bar/2,width:x(ms)-left,height:bar,rx:2,fill:color});
    if(hot) add('path',{d:'M'+x(ms)+' '+(y-5)+'l5 5-5 5-5-5Z',fill:'#ffbc8d'});
    if(i===selected && ms===20 && right-x(20)>65)text(x(20)+10,y+4,'20 ms','cool','start');
  }
}
new ResizeObserver(draw).observe($('waterfall'));
function table() {
  const body=document.querySelector('tbody');
  body.replaceChildren();
  $('compare').classList.toggle('pinned',Boolean(baseline));
  $('baseInfo').hidden=$('clear').hidden=!baseline;
  $('pin').querySelector('span').textContent=baseline?'Replace baseline':'Pin baseline';
  if(baseline){
    const c=baseline.config;
    setText('baseInfo','Pinned · '+c.calls+' calls · '+pct(c.p)+' slow · '+c.slowMs+' ms · '+c.quorum+' required · '+pct(c.rho)+' shared · seed '+c.seed);
  }
  for(const [label,get] of [
    ['p50',r=>r.p50Ms+' ms'],['p95',r=>r.p95Ms+' ms'],['p99',r=>r.p99Ms+' ms'],
    ['Pages over 100 ms',r=>fmt(r.breaches)],['Slow pages',r=>pct(r.breaches/r.config.pages,2)],
    ['95% interval',r=>r.wilson95.map(x=>pct(x,2)).join(' – ')],
    ['Pages missing results',r=>fmt(r.partialPages)],
    ['Calculated risk',r=>risk(r,3)]]) {
    const row=body.insertRow();
    const title=document.createElement('th');
    title.scope='row';
    title.textContent=label;
    row.append(title);
    row.insertCell().textContent=get(result);
    const cell=row.insertCell();
    cell.className='baseline';
    if(baseline)cell.textContent=get(baseline);
  }
}
$('guesses').onclick=e=>{if(e.target.tagName==='BUTTON')reveal(e.target.textContent)};
$('reveal').onclick=()=>reveal();
$('preset').onchange=e=>{reveal();preset(e.target.value)};
$('reset').onclick=()=>{
  guessed=undefined;
  baseline=null;
  setText('pinned','');
  revealed=false;
  $('quiz').hidden=false;
  $('answer').hidden=$('compare').hidden=$('hist').hidden=true;
  preset('wide');
  window.scrollTo(0,0);
};
$('learn').onclick=()=>document.querySelector('dialog').showModal();
$('close').onclick=()=>document.querySelector('dialog').close();
$('lastCall').onclick=()=>choose(last);
$('earlierCall').onclick=()=>choose(Math.max(0,selected-1));
$('laterCall').onclick=()=>choose(Math.min(times.length-1,selected+1));
$('jump').onchange=()=>{
  const n=+$('jump').value;
  if(Number.isInteger(n) && n>=1 && n<=times.length)choose(n-1);
  else $('jump').value=selected+1;
};
$('jump').onkeydown=e=>{if(e.key==='Enter')$('jump').blur()};
$('toTrace').onclick=()=>{
  $('inspect').focus({preventScroll:true});
  $('inspect').scrollIntoView({block:'start'});
};
$('page').oninput=()=>selectPage();
$('prev').onclick=()=>{$('page').stepDown();selectPage()};
$('next').onclick=()=>{$('page').stepUp();selectPage()};
function edit() {
  if(!revealed)reveal();
  guessed=undefined;
  schedule();
}
for(const id of ['calls','p','rho','slowMs','quorum','seed']) $(id).oninput=edit;
$('shuffle').onclick=()=>{
  $('seed').value=crypto.getRandomValues(new Uint32Array(1))[0];
  edit();
};
$('policy').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return;
  const choice=e.target===$('policy').lastElementChild;
  if(choice && !policy)$('quorum').value=Math.max(1,+$('calls').value-1);
  policy=choice;edit();
};
$('mode').onclick=e=>{
  if(e.target.tagName!=='BUTTON')return;
  shared=e.target===$('mode').lastElementChild;
  if(shared && +$('rho').value===0)$('rho').value=100;
  edit();
};
$('cancel').onclick=()=>{
  stop();
  restore(snapshot);
  $('notice').hidden=false;
  setText('notice','Change canceled. Previous run restored.');
};
$('pin').onclick=()=>{
  baseline=result;
  if(revealed)table();
  else reveal();
  setText('pinned','Baseline pinned in the results table.');
};
$('clear').onclick=()=>{
  baseline=null;
  setText('pinned','');
  table();
};
preset('wide');
if(location.search || location.hash) {
  history.replaceState(null,'',location.pathname);
  setText('notice','This link has unsupported settings. The original example is shown.');
  $('notice').hidden=false;
}
