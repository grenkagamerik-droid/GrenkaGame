// QA-хук для скриншотов: разблокировать Каэдэ и поставить её в отряд.
// Прогресс игры живёт в IndexedDB ('grenka_save' → store 'kv' → key 'progress').
export async function unlockKaede(page, sleep = (ms) => new Promise((r) => setTimeout(r, ms))) {
  const ok = await page.evaluate(async () => {
    const p = await new Promise((res) => {
      const r = indexedDB.open('grenka_save');
      r.onsuccess = () => {
        const db = r.result;
        try {
          const tx = db.transaction('kv', 'readonly');
          const g = tx.objectStore('kv').get('progress');
          g.onsuccess = () => res(g.result || null);
          g.onerror = () => res(null);
        } catch { res(null); }
      };
      r.onerror = () => res(null);
    });
    if (!p) return false;
    if (p.owned?.kaede) { p.owned.kaede.unlocked = true; p.owned.kaede.shards = 30; }
    if (Array.isArray(p.squad)) p.squad = ['kaede', ...p.squad.filter((x) => x !== 'kaede')].slice(0, 5);
    await new Promise((res) => {
      const r = indexedDB.open('grenka_save');
      r.onsuccess = () => {
        const db = r.result;
        const tx = db.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(p, 'progress');
        tx.oncomplete = () => res(true);
        tx.onerror = () => res(false);
      };
      r.onerror = () => res(false);
    });
    return true;
  });
  if (ok) {
    await page.reload({ waitUntil: 'networkidle2', timeout: 60000 }).catch(() => {});
    await sleep(2000);
  }
  return ok;
}
