#!/usr/bin/env node
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import puppeteer from 'puppeteer-core';
const DIST='/root/projects/GrenkaGame/dist';
const CHROME='/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const root=path.resolve(DIST);
const server=http.createServer((req,res)=>{let rel;try{rel=decodeURIComponent(new URL(req.url,'http://x').pathname);}catch{rel='/';}let fp=path.join(root,rel==='/'?'index.html':rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())fp=path.join(root,'index.html');res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader']});
for (const [w,h] of [[390,844],[1280,860]]) {
  const page=await browser.newPage(); await page.setViewport({width:w,height:h});
  await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle2',timeout:60000});
  await page.evaluate(()=>localStorage.clear()); await page.reload({waitUntil:'networkidle2'}).catch(()=>{}); await sleep(2400);
  const res=await page.evaluate(()=>{
    const R=(e)=>{const b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)};};
    const findBtn=(re)=>[...document.querySelectorAll('button')].filter(b=>re.test((b.textContent||'')+(b.getAttribute('aria-label')||''))).map(b=>({t:(b.textContent||b.getAttribute('aria-label')||'').trim().slice(0,24),r:R(b)}));
    return {chapters:findBtn(/^Гл\./).slice(0,6), start:findBtn(/Старт/), heroCards:[...document.querySelectorAll('img')].slice(0,3).map(R)};
  });
  console.log(w, JSON.stringify(res));
  await page.close();
}
await browser.close(); server.close();
