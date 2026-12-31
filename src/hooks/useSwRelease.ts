// 5.6 «Что нового»: service worker обновился (controllerchange из main.tsx) —
// хук слушает событие и возвращает релиз новой версии (сутки №3, блок 1, шаг 1h).
import { useEffect, useState } from 'react';
import { FALLBACK_RELEASE, parseRelease, type Release } from '../game/changelog';

export function useSwRelease(): { swRelease: Release | null; closeSwRelease: () => void } {
  const [swRelease, setSwRelease] = useState<Release | null>(null);
  useEffect(() => {
    const onSwUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent).detail;
      setSwRelease(parseRelease(detail) ?? FALLBACK_RELEASE);
    };
    window.addEventListener('grenka:sw-updated', onSwUpdated);
    return () => window.removeEventListener('grenka:sw-updated', onSwUpdated);
  }, []);
  return { swRelease, closeSwRelease: () => setSwRelease(null) };
}