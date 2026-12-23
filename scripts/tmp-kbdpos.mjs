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
const page=await browser.newPage(); await page.setViewport({width:1280,height:860});
await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle2',timeout:60000});
await page.evaluate(()=>localStorage.clear()); await page.reload({waitUntil:'networkidle2'}).catch(()=>{}); await sleep(2400);
await page.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Старт/i.test(x.textContent||'')&&x.getBoundingClientRect().width>60);b&&b.click();});
await sleep(1000);
const res=await page.evaluate(()=>{
  const btn=[...document.querySelectorAll('button')].find(b=>/НАЧАТЬ БОЙ/.test(b.textContent||''));
  const hint=[...document.querySelectorAll('span')].find(s=>/начать бой/.test(s.textContent||'')&&s.querySelector('kbd'));
  const r=(e)=>{const b=e.getBoundingClientRect();return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height),cy:Math.round(b.y+b.height/2)};};
  return {btn:r(btn),hint:r(hint)};
});
console.log(JSON.stringify(res));
await browser.close(); server.close();
