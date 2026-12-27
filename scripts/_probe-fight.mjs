
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { unlockKaede } from './_kaede-qa.mjs';
const CHROME='/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.json':'application/json','.glb':'model/gltf-binary'};
const root=path.resolve('dist');
const server=http.createServer((req,res)=>{let rel;try{rel=decodeURIComponent(new URL(req.url,'http://x').pathname)}catch{rel='/'};let fp=path.join(root,rel==='/'?'index.html':rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())fp=path.join(root,'index.html');res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url=`http://127.0.0.1:${server.address().port}/`;
const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage();
await page.setViewport({width:390,height:844});
const errs=[];page.on('pageerror',e=>errs.push(e.message));page.on('console',m=>{if(m.type()==='error')errs.push(m.text())});
await page.goto(url,{waitUntil:'networkidle2',timeout:60000});
await page.evaluate(()=>localStorage.clear());
await page.reload({waitUntil:'networkidle2',timeout:60000}).catch(()=>{});
await sleep(2500);
console.log('kaede unlock', await unlockKaede(page, sleep));
const clickText=async(src,settle=1200)=>{const ok=await page.evaluate((s)=>{const rx=new RegExp(s);const b=[...document.querySelectorAll('button')].find(x=>rx.test((x.innerText||'').trim()));if(!b)return false;b.click();return true},src);if(ok)await sleep(settle);return ok;};
const log=[];
log.push(['start',await clickText('^Старт')]);
log.push(['skip',await clickText('Пропустить',600)]);
await sleep(500);
log.push(['skip2',await clickText('Пропустить',600)]);
await sleep(500);
log.push(['skip3',await clickText('Пропустить',600)]);
await sleep(500);
log.push(['skip4',await clickText('Пропустить',600)]);
log.push(['begin',await clickText('НАЧАТЬ БОЙ',1500)]);
// also click "Пропустить" if tutorial appears later
log.push(['skipb',await clickText('Пропустить',600)]);
log.push(['skipc',await clickText('Пропустить',600)]);
// toggle Auto on if present
const auto=await page.evaluate(()=>{const b=[...document.querySelectorAll('button')].find(x=>/Авто/.test(x.innerText||''));if(b){b.click();return b.innerText}return null});
console.log('auto',auto);
for(let i=0;i<8;i++){
  await sleep(1100);
  await page.screenshot({path:`/root/screenshots/fight_${i}.png`});
}
console.log(log, errs.slice(0,10));
await browser.close();server.close();
