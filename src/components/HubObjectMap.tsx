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
                  className="relative w-16 h-16 sm:w-[76px] sm:h-[76px] rounded-full flex items-center justify-center border shadow-[0_16px_36px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,246,238,0.35),inset_0_-8px_16px_rgba(0,0,0,0.42)] backdrop-blur-xl transition-transform group-hover:scale-110"
                  style={{
                    background: `radial-gradient(circle at 34% 26%, ${o.accent}88, ${o.accent}30 46%, rgba(10, 8, 16, 0.88) 100%)`,
                    borderColor: `${o.accent}cc`,
                    boxShadow: `0 16px 36px rgba(0,0,0,0.62), inset 0 1px 0 rgba(255,246,238,0.35), 0 0 0 4px rgba(255,246,238,0.06), 0 0 24px ${o.accent}33`,
                  }}
                >
                  <Icon className="w-8 h-8 sm:w-9 sm:h-9 text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.75)]" />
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

              {/* Табличка-вывеска: кинематографичное стекло */}
              <span className="mt-2.5 px-2.5 py-1 rounded-2xl cine-glass text-center max-w-[118px] sm:max-w-[156px]">
                <span className="block font-display text-[12px] sm:text-[13px] font-bold text-[var(--paper-white)] leading-tight drop-shadow">
                  {o.name}
                </span>
                <span className="block text-[9px] sm:text-[10px] text-[var(--paper-2)] leading-[1.15] break-words">{o.sub}</span>
                {o.pill && (
                  <span
                    className={`mt-1 inline-block px-2 py-0.5 rounded-full border text-[9px] font-extrabold leading-none whitespace-nowrap ${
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
