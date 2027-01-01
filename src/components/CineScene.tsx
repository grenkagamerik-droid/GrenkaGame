import React from 'react';

interface CineSceneProps {
  /** URL сцены (ArtStore-арт или ассет). Без src — градиент-заглушка. */
  src?: string;
  alt?: string;
  /** Кадрирование object-position, по умолчанию центр чуть выше. */
  position?: string;
  /** Класс для img (например, animate-drift при выключенном lite). */
  imgClassName?: string;
  /** Радиальное затемнение краёв. */
  vignette?: boolean;
  /** Доп. размытие/притемнение сцены (фокус на панели). */
  blur?: boolean;
  className?: string;
}

/**
 * День 5, «Кинематограф»: полноэкранная арт-сцена с кинематографичным
 * затемнением верха/низа, виньеткой и лёгким цветовым грейдом.
 * Используется как задник всех экранов меню.
 */
export const CineScene: React.FC<CineSceneProps> = ({
  src,
  alt,
  position = 'center 36%',
  imgClassName = '',
  vignette = true,
  blur = false,
  className = '',
}) => (
  <div className={`cine-scene ${className}`.trim()} aria-hidden={alt ? undefined : true}>
    {src ? (
      <img
        src={src}
        alt={alt || ''}
        referrerPolicy="no-referrer"
        draggable={false}
        className={`cine-scene-img ${imgClassName}`.trim()}
        style={{ objectPosition: position }}
      />
    ) : (
      <div className="absolute inset-0 bg-[linear-gradient(150deg,var(--ink-400),var(--ink-800)_55%,var(--ink-950))]" />
    )}
    <div className="cine-scrim cine-scrim-top" />
    <div className="cine-scrim cine-scrim-bottom" />
    {vignette && <div className="cine-scrim cine-vignette" />}
    <div className="cine-scrim cine-dim" />
    <div className="cine-scrim cine-grade" />
    {blur && <div className="cine-scrim cine-blur" />}
  </div>
);
