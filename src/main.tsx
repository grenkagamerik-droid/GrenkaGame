import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);

// PWA: регистрируем service worker только в production-сборке.
// В dev он мешает HMR и отдаёт устаревший HTML из кэша.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  const sw = navigator.serviceWorker;

  // 5.6 «Что нового»: просим у свежего SW его список изменений (MessageChannel).
  // Не ответил за 1.5 с — страница покажет запасной список из changelog.ts.
  const requestRelease = (worker: ServiceWorker | null): Promise<unknown> => {
    return new Promise((resolve) => {
      if (!worker) {
        resolve(null);
        return;
      }
      const timer = setTimeout(() => resolve(null), 1500);
      try {
        const ch = new MessageChannel();
        ch.port1.onmessage = (ev) => {
          clearTimeout(timer);
          resolve(ev.data);
        };
        worker.postMessage({ type: 'get-release' }, [ch.port2]);
      } catch {
        clearTimeout(timer);
        resolve(null);
      }
    });
  };

  // Первая установка тоже даёт controllerchange (clients.claim) — её не считаем
  // обновлением: показываем «Что нового» только когда контроллер уже был.
  let hadController = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    void requestRelease(sw.controller).then((release) => {
      window.dispatchEvent(new CustomEvent('grenka:sw-updated', { detail: release }));
    });
  });

  window.addEventListener('load', () => {
    sw.register(`${import.meta.env.BASE_URL}sw.js`).catch((err) => {
      console.warn('SW registration failed:', err);
    });
  });
}
