import React from 'react';
import { Coins, Hammer, Sparkles, Wand2 } from 'lucide-react';
import { ArtStore } from '../game/art';
import { SFX } from '../game/audio';
import {
  HERO_DB,
  MAX_ITEM_TIER,
  ARTIFACTS,
  PLAYABLE_IDS,
  getItemUpgradeCost,
  getItemTier,
  getSquadPower,
  isHeroUnlocked,
} from '../game/data';
import type { GameProgress, ItemId, PlayableHeroId } from '../game/types';

interface RelicForgeViewProps {
  prog: GameProgress;
  onForgeItem: (itemId: ItemId) => void;
  onAutoEquipSquad: () => void;
  onOpenHero: (heroId: PlayableHeroId) => void;
}

const ITEM_FORGE_DETAIL: Record<ItemId, (tier: number) => string> = {
  twilight_edge: (t) => `Атака +${30 + t * 5}%, добивание ниже 50% ОЗ (+${30 + t * 4}%)`,
  bastion_shield: (t) => `Стартовый щит ${22 + t * 4}% ОЗ и защита +${t * 4}%`,
  ember_core: (t) => `Воскрешение в бою с ${40 + t * 5}% ОЗ и +${t * 4}% макс. ОЗ`,
  blood_fangs: (t) => `Вампиризм +${25 + t * 4}% и бонус к атаке +${t * 3}%`,
  astral_prism: (t) => `Урон всех ультимейтов +${30 + t * 6}%`,
  ironhide_cuirass: (t) => `Максимум здоровья +${25 + t * 5}%`,
  gilded_scepter: (t) => `Энергия +25% быстрее и атака +${14 + t * 3}%`,
  sovereign_plume: (t) => `Снижение урона ниже 45% ОЗ (-${Math.min(58, 35 + t * 4)}%) и +${12 + t * 4}% ОЗ`,
};

export const RelicForgeView: React.FC<RelicForgeViewProps> = ({
  prog,
  onForgeItem,
  onAutoEquipSquad,
  onOpenHero,
}) => {
  const totalTiers = ARTIFACTS.reduce((acc, item) => acc + getItemTier(prog, item.id), 0);
  const maxTotalTiers = ARTIFACTS.length * MAX_ITEM_TIER;
  const squadPower = getSquadPower(prog);

  return (
    <div className="space-y-4 sm:space-y-6 animate-screen-in">
      {/* CLEAN FORGE HEADER STRIP */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4 pb-3 sm:pb-5 border-b border-white/10">
        <div className="space-y-1.5">
          <div className="cine-kicker">Горнило Цитадели</div>
          <h1 className="cine-title font-display text-3xl sm:text-5xl font-bold text-[var(--paper)] leading-none">
            Кузница Артефактов
          </h1>
          <div className="text-xs font-semibold text-[var(--brass-soft)]">
            Закалка действует сразу на всех героев отряда
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-[var(--paper-2)] tabular-nums">
            <span>
              Закалка: <strong className="text-[var(--brass-soft)]">+{totalTiers} / {maxTotalTiers}</strong>
            </span>
            <span className="text-white/25">·</span>
            <span>
              БМ отряда: <strong className="text-[var(--jade-3)]">{squadPower.toLocaleString('ru-RU')}</strong>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onAutoEquipSquad}
          className="min-w-[44px] min-h-[44px] px-5 rounded-2xl btn-gold text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
        >
          <Wand2 className="w-4 h-4" /> Авто-экип отряда
        </button>
      </div>

      {/* 8 ARTIFACT FORGE CARDS (Spacious 2-Column Dark Sapphire Grid) */}
      <div className="grid grid-cols-1 min-[370px]:grid-cols-2 gap-2.5 sm:gap-4">
        {ARTIFACTS.map((item) => {
          const tier = getItemTier(prog, item.id);
          const isMax = tier >= MAX_ITEM_TIER;
          const cost = getItemUpgradeCost(tier);
          const canAfford = !isMax && prog.gold >= cost;
          const wearers = PLAYABLE_IDS.filter(
            (hid) => isHeroUnlocked(prog, hid) && prog.owned[hid].item === item.id
          );

          return (
            <div
              key={item.id}
              className="surface-panel relative rounded-[24px] p-3.5 sm:p-5 flex flex-col justify-between gap-2.5 sm:gap-4 hover:border-[var(--brass)]/55 transition-colors overflow-hidden"
            >
              <div className="flex items-start justify-between gap-2 sm:gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-baseline gap-1.5 sm:gap-2.5 flex-wrap">
                    <h2 className="font-display text-base sm:text-xl font-bold text-[var(--paper)] leading-tight">
                      {item.name}
                    </h2>
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        isMax ? 'text-[var(--brass-soft)]' : tier > 0 ? 'text-[var(--jade-pale)]' : 'text-[var(--muted)]'
                      }`}
                    >
                      +{tier} / {MAX_ITEM_TIER}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-sm text-[var(--paper)] leading-snug sm:leading-relaxed">
                    {ITEM_FORGE_DETAIL[item.id](tier)}
                  </p>
                </div>

                {/* Tier progress pips */}
                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0 pt-1 sm:pt-1.5" aria-label={`Закалка ${tier} из ${MAX_ITEM_TIER}`}>
                  {Array.from({ length: MAX_ITEM_TIER }, (_, i) => (
                    <span
                      key={i}
                      className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-xs ${
                        i < tier ? 'bg-[var(--cinnabar-2)]' : 'bg-white/30 ring-1 ring-inset ring-white/20'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="pt-2.5 sm:pt-3.5 border-t border-[var(--brass)]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-wrap">
                  <span className="text-xs text-[var(--muted)] shrink-0">Носят:</span>
                  {wearers.length === 0 ? (
                    <span className="text-xs text-[var(--muted)]">никто</span>
                  ) : (
                    wearers.map((hid) => (
                      <button
                        key={hid}
                        type="button"
                        onClick={() => {
                          SFX.play('click');
                          onOpenHero(hid);
                        }}
                        title={`Открыть ${HERO_DB[hid].name}`}
                        className="w-8 h-8 sm:w-11 sm:h-11 rounded-full overflow-hidden border border-[var(--brass)]/75 hover:scale-110 transition-transform shrink-0"
                      >
                        <img
                          src={ArtStore.getPortraitSrc(hid)}
                          alt={HERO_DB[hid].name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      </button>
                    ))
                  )}
                </div>

                <button
                  type="button"
                  disabled={!canAfford}
                  onClick={() => onForgeItem(item.id)}
                  className={`w-full sm:w-auto min-w-[44px] min-h-[44px] px-3 sm:px-4 rounded-2xl text-[11px] sm:text-sm font-bold flex items-center justify-center gap-1 sm:gap-1.5 shrink-0 tabular-nums whitespace-nowrap ${
                    isMax
                      ? 'bg-white/8 text-[var(--paper)] cursor-default'
                      : canAfford
                        ? 'btn-gold'
                        : 'bg-white/6 text-[var(--muted)] cursor-not-allowed'
                  }`}
                >
                  {isMax ? (
                    <>
                      <Sparkles className="w-4 h-4 text-[var(--brass-soft)]" /> Максимум
                    </>
                  ) : (
                    <>
                      <Hammer className="w-4 h-4" />
                      <span>+{tier + 1}</span>
                      <span className="inline-flex items-center gap-0.5 ml-1">
                        · <Coins className="w-3.5 h-3.5" /> {cost.toLocaleString('ru-RU')}
                      </span>
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
