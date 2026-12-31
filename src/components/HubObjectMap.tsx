/**
 * HubObjectMap — интерактивная «карта объектов» для хабов (Город, Пригород).
 *
 * Вместо сетки карточек-квадратиков рисует сцену, на которой каждый объект
 * (храм, кузница, башня, арена…) стоит на своём месте как отдельная
 * «достопримечательность»: круглый медальон с иконкой на подставке-тени,
 * светящимся ореолом и табличкой-вывеской (имя + статус). Клик по объекту
 * выполняет его действие (переход/модалка). Раскладка задаётся в процентах
 * сцены отдельно для портретного (мобильного) и широкого (sm+) экрана, поэтому
 * объекты всегда внутри вьюпорта и не наезжают друг на друга.
 */
import React from 'react';

export interface HubObjectDef {
  key: string;
  name: string;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: string;
  /** Позиция в % сцены: [x, y] для мобильного (портрет) и для sm+ (ландшафт). */
  pos: { mobile: [number, number]; desktop: [number, number] };
  onClick: () => void;
  /** Красный бейдж «!» (есть готовое действие/награда). */
  alert?: boolean;
  /** Числовой бейдж (например, «Наград: 2»). */
  badgeCount?: number;
  /** Статус-плашка у медальона: «Готово ✓», таймер и т.п. */
  pill?: string;
  pillTone?: 'ready' | 'timer' | 'info';
  /** Дополнительная подсветка (готово к действию). */
  glow?: boolean;
}

interface HubObjectMapProps {
  objects: HubObjectDef[];
  /** Цвет пунктирной тропы между объектами (в порядке массива). */
  trailColor?: string;
  /** Дополнительный класс контейнера сцены. */
  className?: string;
}

const PILL_STYLES: Record<NonNullable<HubObjectDef['pillTone']>, string> = {
  ready: 'bg-[var(--jade-mid)]/95 text-[var(--ink-teal)] border-[var(--jade-mist)]/80',
  timer: 'bg-[var(--ink-700)]/95 text-[var(--paper)] border-[var(--brass)]/40',
  info: 'bg-[var(--cinnabar-2)]/95 text-[var(--ink-maroon)] border-[var(--paper)]/80',
};

function trailPath(points: [number, number][]): string {
  if (points.length < 2) return '';
  // Плавная кривая через точки (Catmull-Rom → кубические Безье).
  let d = `M ${points[0][0]} ${points[0][1]}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

export const HubObjectMap: React.FC<HubObjectMapProps> = ({ objects, trailColor = '#e9b45f', className = '' }) => {
  const mobilePts = objects.map((o) => o.pos.mobile);
  const desktopPts = objects.map((o) => o.pos.desktop);
  const mobileD = trailPath(mobilePts);
  const desktopD = trailPath(desktopPts);
  const trailStyle: React.CSSProperties = {
    fill: 'none',
    stroke: trailColor,
    strokeWidth: 0.7,
    strokeLinecap: 'round',
    strokeDasharray: '2.2 2.6',
    opacity: 0.5,
    vectorEffect: 'non-scaling-stroke',
  };

  return (
    <div className={`relative w-full ${className}`}>
      {/* Сцена: объекты расставлены в процентах; пропорции 4:5 на мобиле, 16:10 на широком экране */}
      <div className="relative w-full aspect-[4/5] sm:aspect-[16/10]">
        {/* Виньетка сцены: края притемнены, медальоны и вывески читаются. */}
        <div className="hub-vignette pointer-events-none absolute inset-0" aria-hidden="true" />
        {/* Пунктирная тропа между объектами (отдельная для портретной и широкой раскладки) */}
        <svg className="absolute inset-0 w-full h-full sm:hidden pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={mobileD} style={trailStyle} />
        </svg>
        <svg className="absolute inset-0 w-full h-full hidden sm:block pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          <path d={desktopD} style={trailStyle} />
        </svg>

        {objects.map((o) => {
          const Icon = o.icon;
          return (
            <button
              key={o.key}
              type="button"
              onClick={o.onClick}
              title={`${o.name} · ${o.sub}`}
              style={
                {
                  '--mx': `${o.pos.mobile[0]}%`,
                  '--my': `${o.pos.mobile[1]}%`,
                  '--dx': `${o.pos.desktop[0]}%`,
                  '--dy': `${o.pos.desktop[1]}%`,
                } as React.CSSProperties
              }
              className="min-w-[44px] group absolute -translate-x-1/2 -translate-y-1/2 left-[var(--mx)] top-[var(--my)] sm:left-[var(--dx)] sm:top-[var(--dy)] flex flex-col items-center gap-1 min-h-[44px] active:scale-95 transition-transform"
            >
              {/* Медальон-«объект» на подставке */}
              <span className="relative inline-flex items-center justify-center">
                {/* тень-подставка */}
                <span
                  className="absolute left-1/2 top-[78%] -translate-x-1/2 w-[128%] h-5 rounded-[50%] bg-black/55 blur-[4px]"
                  aria-hidden="true"
                />
                {/* светящийся ореол для готовых объектов */}
                {o.glow && (
                  <span
                    className="absolute inset-0 rounded-full animate-pulse"
                    style={{ boxShadow: `0 0 22px 6px ${o.accent}66` }}
                    aria-hidden="true"
                  />
                )}
                <span
                  className="relative w-14 h-14 sm:w-[68px] sm:h-[68px] rounded-full flex items-center justify-center border-2 shadow-[0_10px_24px_rgba(0,0,0,0.6),inset_0_2px_0_rgba(255,255,255,0.28),inset_0_-6px_12px_rgba(0,0,0,0.35)] backdrop-blur-md transition-transform group-hover:scale-110"
                  style={{
                    background: `radial-gradient(circle at 34% 28%, ${o.accent}77, ${o.accent}2e 52%, #1a0f11 100%)`,
                    borderColor: `${o.accent}`,
                  }}
                >
                  <Icon className="w-7 h-7 sm:w-8 sm:h-8 text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]" />
                </span>
                {o.alert && (
                  <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[var(--danger-deep)] border-2 border-[var(--paper)] text-white text-[10px] font-black flex items-center justify-center shadow">
                    !
                  </span>
                )}
                {typeof o.badgeCount === 'number' && o.badgeCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-[var(--danger-deep)] border-2 border-[var(--paper)] text-white text-[10px] font-black flex items-center justify-center shadow tabular-nums">
                    {o.badgeCount}
                  </span>
                )}
              </span>

              {/* Табличка-вывеска */}
              <span className="mt-2.5 px-2 py-0.5 rounded-2xl bg-[var(--ink-900)]/85 border border-[var(--brass)]/30 backdrop-blur-md text-center shadow-lg max-w-[112px] sm:max-w-[150px]">
                <span className="block font-display text-[11px] sm:text-xs font-bold text-[var(--paper)] leading-tight">
                  {o.name}
                </span>
                <span className="block text-[9px] sm:text-[10px] text-[var(--paper-2)] leading-[1.15] break-words">{o.sub}</span>
                {o.pill && (
                  <span
                    className={`mt-1 inline-block px-1.5 py-0.5 rounded-full border text-[9px] font-extrabold leading-none whitespace-nowrap ${
                      PILL_STYLES[o.pillTone || 'info']
                    }`}
                  >
                    {o.pill}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
