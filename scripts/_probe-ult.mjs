import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { unlockKaede } from './_kaede-qa.mjs';
const CHROME='/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const root=path.resolve('dist');
const server=http.createServer((req,res)=>{let rel;try{rel=decodeURIComponent(new URL(req.url,'http://x').pathname)}catch{rel='/'};let fp=path.join(root,rel==='/'?'index.html':rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())fp=path.join(root,'index.html');res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/`;
const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage();
await page.setViewport({width:390,height:844});
const errs=[];page.on('pageerror',e=>errs.push(e.message));
await page.goto(url,{waitUntil:'networkidle2',timeout:60000});
await page.evaluate(()=>localStorage.clear());
await page.reload({waitUntil:'networkidle2',timeout:60000}).catch(()=>{});
await sleep(2500);
console.log('kaede unlock', await unlockKaede(page, sleep));
const clickText=async(src,settle=900)=>{const ok=await page.evaluate((s)=>{const rx=new RegExp(s);const b=[...document.querySelectorAll('button')].find(x=>rx.test((x.innerText||'').trim()));if(!b)return false;b.click();return true},src);if(ok)await sleep(settle);return ok;};
await clickText('^Старт');
for(let i=0;i<4;i++){ await clickText('Пропустить',500); }
await clickText('НАЧАТЬ БОЙ',1200);
for(let i=0;i<2;i++){ await clickText('Пропустить',400); }
// speed 3x if exists
await clickText('^3x$',300);
let shots=0;
for(let t=0;t<90 && shots<4;t++){
  await sleep(500);
  const clicked=await page.evaluate(()=>{
    const b=[...document.querySelectorAll('button')].find(x=>/^Ульта/.test((x.innerText||'').trim()));
    if(b && /\d/.test(b.innerText) && !b.disabled){ b.click(); return b.innerText; }
    return null;
  });
  if(clicked){
    await sleep(250);
    await page.screenshot({path:`/root/screenshots/ult_${shots}.png`});
    console.log('ult', shots, clicked);
    shots++;
  }
}
console.log('done shots', shots, 'errs', errs.slice(0,5));
await browser.close();server.close();
