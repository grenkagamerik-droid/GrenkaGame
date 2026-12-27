import puppeteer from 'puppeteer-core';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const CHROME='/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const root=path.resolve('dist');
const server=http.createServer((req,res)=>{let rel;try{rel=decodeURIComponent(new URL(req.url,'http://x').pathname)}catch{rel='/'};let fp=path.join(root,rel==='/'?'index.html':rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())fp=path.join(root,'index.html');res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res)});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await browser.newPage(); await page.setViewport({width:390,height:844});
await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle2'});
await sleep(3000);
const out=await page.evaluate(async()=>{
  const res={local:Object.keys(localStorage)};
  const db=await new Promise(r=>{const q=indexedDB.open('grenka_save');q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)});
  if(db){ res.stores=[...db.objectStoreNames];
    for(const st of res.stores){ res[st]=await new Promise(r=>{const tx=db.transaction(st,'readonly');const g=tx.objectStore(st).getAllKeys();g.onsuccess=()=>r(g.result)}); }
  }
  return res;
});
console.log('before',JSON.stringify(out).slice(0,300));
const clickText=async(src,settle=800)=>{const ok=await page.evaluate((s)=>{const rx=new RegExp(s);const b=[...document.querySelectorAll('button')].find(x=>rx.test((x.innerText||'').trim()));if(!b)return false;b.click();return true},src);if(ok)await sleep(settle);return ok;};
console.log('start',await clickText('^Старт',1200));
for(let i=0;i<4;i++) console.log('skip',await clickText('Пропустить',600));
await sleep(1500);
const out2=await page.evaluate(async()=>{
  const res={local:Object.keys(localStorage)};
  const db=await new Promise(r=>{const q=indexedDB.open('grenka_save');q.onsuccess=()=>r(q.result);q.onerror=()=>r(null)});
  if(db){ res.stores=[...db.objectStoreNames];
    for(const st of res.stores){ res[st]=await new Promise(r=>{const tx=db.transaction(st,'readonly');const g=tx.objectStore(st).getAllKeys();g.onsuccess=()=>r(g.result)}); }
  }
  return res;
});
console.log('after',JSON.stringify(out2).slice(0,300));
await page.screenshot({path:'/root/screenshots/after_skip.png'});
await browser.close(); server.close();
