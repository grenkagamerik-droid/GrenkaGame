#!/usr/bin/env node
// 5.3: слайдер громкости, «Звук», тихий хаб, скорость и вид боя в настройках (390×844).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
const DIST='/root/projects/GrenkaGame/dist'; const OUT='/root/.hermes/cache/scratch/audioset';
const CHROME='/root/.cache/chrome/chrome/linux-159.0.8154.112/chrome-linux64/chrome';
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.json':'application/json'};
const root=path.resolve(DIST);
const server=http.createServer((req,res)=>{let rel;try{rel=decodeURIComponent(new URL(req.url,'http://x').pathname);}catch{rel='/';}let fp=path.join(root,rel==='/'?'index.html':rel);if(!fp.startsWith(root)||!fs.existsSync(fp)||fs.statSync(fp).isDirectory())fp=path.join(root,'index.html');res.writeHead(200,{'Content-Type':MIME[path.extname(fp)]||'application/octet-stream'});fs.createReadStream(fp).pipe(res);});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',args:['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
const page=await b.newPage(); await page.setViewport({width:390,height:844});
const errs=[]; page.on('pageerror',e=>errs.push('PAGEERROR: '+e.message)); page.on('console',m=>{if(m.type()==='error')errs.push('CONSOLE: '+m.text());});
await page.goto(`http://127.0.0.1:${server.address().port}/`,{waitUntil:'networkidle2',timeout:60000}); await sleep(2400);
const skip=()=>page.evaluate(()=>{const x=document.querySelector('button[aria-label="Пропустить обучение"]'); if(x)x.click();});
await skip(); await sleep(400);
await page.evaluate(()=>{const x=document.querySelector('button[aria-label="Настройки и сохранения"]'); if(x)x.click();}); await sleep(800);
const out={};
const save=()=>page.evaluate(()=>{const p=JSON.parse(localStorage.getItem('astraea_save_v1')||'{}'); return {vol:p.sfxVolume, quiet:p.quietHub, speed:p.speedMode, view:p.battleView};});
const sliderBox=await page.evaluate(()=>{const el=document.querySelector('input[aria-label="Громкость звуковых эффектов"]'); if(!el) return null; const r=el.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height),v:el.value};});
out.sliderBox=sliderBox;
await page.evaluate(()=>{const el=document.querySelector('input[aria-label="Громкость звуковых эффектов"]'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(el,'45'); el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));});
await sleep(400);
out.pctAfterDrag=await page.evaluate(()=>{const el=document.querySelector('input[aria-label="Громкость звуковых эффектов"]'); const box=el.closest('div.rounded-2xl'); return (box.textContent||'').match(/\d+%/)?.[0]||null;});
out.afterSlider=await save();
const clickText=(rx)=>page.evaluate((src)=>{const r=new RegExp(src); const btn=[...document.querySelectorAll('button')].find(x=>r.test((x.textContent||'').trim())&&x.getBoundingClientRect().width>0); if(!btn) return false; btn.click(); return true;}, rx.source);
out.soundBtn=await clickText(/^Звук$/);
await sleep(300);
out.quietBtn=await clickText(/^(Вкл|Выкл)$/); // первый Вкл/Выкл в блоке после верхних переключателей — ищем конкретно
// надёжнее: клик по кнопке в строке «Тихий хаб»
out.quietRow=await page.evaluate(()=>{const row=[...document.querySelectorAll('div.rounded-2xl')].find(d=>/Тихий хаб/.test(d.textContent||'')); if(!row) return null; const btn=row.querySelector('button'); const before=(btn.textContent||'').trim(); btn.click(); return before;});
await sleep(400);
out.afterQuiet=await save();
// скорость
out.speedRow=await page.evaluate(()=>{const row=[...document.querySelectorAll('div.rounded-2xl')].find(d=>/Скорость боя по умолчанию/.test(d.textContent||'')); if(!row) return null; const btn=row.querySelector('button'); const before=(btn.textContent||'').trim(); btn.click(); return {before};});
await sleep(400);
out.afterSpeed=await save();
out.speedLabel=await page.evaluate(()=>{const row=[...document.querySelectorAll('div.rounded-2xl')].find(d=>/Скорость боя по умолчанию/.test(d.textContent||'')); return row?row.querySelector('button').textContent.trim():null;});
// вид боя
out.viewRow=await page.evaluate(()=>{const row=[...document.querySelectorAll('div.rounded-2xl')].find(d=>/^Вид боя/.test((d.textContent||'').trim())); if(!row) return null; const btn=row.querySelector('button'); const before=(btn.textContent||'').trim(); btn.click(); return before;});
await sleep(400);
out.afterView=await save();
out.viewLabel=await page.evaluate(()=>{const row=[...document.querySelectorAll('div.rounded-2xl')].find(d=>/^Вид боя/.test((d.textContent||'').trim())); return row?row.querySelector('button').textContent.trim():null;});
// скролл к блоку и скриншот
await page.evaluate(()=>{const row=[...document.querySelectorAll('div.rounded-2xl')].find(d=>/Громкость эффектов/.test(d.textContent||'')); if(row) row.scrollIntoView({block:'center'});});
await sleep(500);
await page.screenshot({path:`${OUT}-m.png`});
// перезагрузка: значения сохранились
await page.reload({waitUntil:'networkidle2'}); await sleep(2400);
out.afterReload=await save();
console.log(JSON.stringify({...out, errs:errs.slice(0,4)},null,1));
await b.close(); server.close();
