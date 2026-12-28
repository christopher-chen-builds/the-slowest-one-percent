// Small local Chrome DevTools Protocol driver. No network services or npm packages.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync,mkdtempSync,rmSync,existsSync} from 'node:fs';
import {extname,join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';

export async function browser(run){
  const files=['index.html','app.js','model.js','worker.js','style.css','mark.svg'];
  const types={'.svg':'image/svg+xml','.css':'text/css','.js':'text/javascript','.html':'text/html'};
  const requests=[], errors=[];
  const server=createServer((req,res)=>{
    const path=req.url.split('?')[0];
    const name=path.slice('/experiment/'.length)||'index.html';
    requests.push(path);
    if(!path.startsWith('/experiment/') || !files.includes(name)) {
      errors.push('Unexpected path '+path);
      res.writeHead(404).end();return;
    }
    res.writeHead(200,{'content-type':types[extname(name)]+'; charset=utf-8','cache-control':'no-store'});
    res.end(readFileSync('dist/'+name));
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const root='http://127.0.0.1:'+server.address().port+'/experiment/';
  const profile=mkdtempSync(process.cwd()+'/.chrome-');
  const binary=process.env.CHROME || (process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome');
  const child=spawn(binary,['--headless','--hide-scrollbars','--disable-background-networking','--disable-extensions','--disable-sync','--no-first-run','--no-default-browser-check','--user-data-dir='+profile,'--remote-debugging-port=0','about:blank'],{stdio:'ignore'});
  let ws;
  try {
    const portFile=join(profile,'DevToolsActivePort');
    for(let i=0;i<150&&!existsSync(portFile);i++)await sleep(100);
    const port=readFileSync(portFile,'utf8').split('\n')[0];
    const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
    ws=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
    await new Promise(resolve=>ws.onopen=resolve);
    const handlers=new Map();
    let id=0;
    function send(method,params={}) {
      return new Promise((resolve,reject)=>{
        const seq=++id;
        const timer=setTimeout(()=>reject(Error('Chrome timed out on '+method)),10000);
        handlers.set(seq,r=>{
          clearTimeout(timer);
          if(r.error)reject(Error(JSON.stringify(r.error)));
          else resolve(r.result);
        });
        ws.send(JSON.stringify({method,params,id:seq}));
      });
    }
    ws.onmessage=({data})=>{
      const m=JSON.parse(data);
      handlers.get(m.id)?.(m);
      handlers.delete(m.id);
      if(m.method==='Network.requestWillBeSent'&&!m.params.request.url.startsWith(root)) errors.push(m.params.request.url);
      if(m.method==='Runtime.exceptionThrown' || (m.method==='Log.entryAdded'&&m.params.entry.level==='error') ||
         (m.method==='Runtime.consoleAPICalled'&&['error','warning'].includes(m.params.type))) errors.push(JSON.stringify(m.params));
    };
    for(const domain of ['Network','Runtime','Page','Log'])await send(domain+'.enable');
    async function evaluate(expression) {
      const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
      if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||expression);
      return r.result.value;
    }
    async function wait(expression) {
      for(let i=0;i<120;i++){if(await evaluate(expression))return;await sleep(35)}
      throw Error('Timed out: '+expression+' '+errors.join('\n'));
    }
    const size=async(width,height)=>{
      await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
      // Let ResizeObserver redraw the waterfall between two painted frames.
      await evaluate('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
    };
    async function navigate(suffix=''){
      await send('Page.navigate',{url:root+suffix});
      await wait('document.readyState==="complete" && !!document.querySelector("#cells button") && !document.querySelector("[aria-busy]")');
    }
    await run({send,evaluate,wait,size,navigate,errors,requests});
    assert.deepEqual(errors,[]);
    assert.ok(files.every(f=>requests.some(u=>u==='/experiment/'+(f==='index.html'?'':f))));
    console.log('No console errors or unexpected requests.',[...new Set(requests)]);
  } finally {
    ws?.close();server.close();
    if(child.exitCode===null){child.kill();await Promise.race([once(child,'exit'),sleep(1200)])}
    rmSync(profile,{recursive:true,force:true,maxRetries:4});
  }
}
