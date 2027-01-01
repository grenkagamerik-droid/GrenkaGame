import React from 'react';
import {
  Award,
  Check,
  Clock,
  Coins,
  Crown,
  Download,
  Flag,
  Gem,
  Hammer,
  HardDrive,
  HeartPulse,
  ImagePlus,
  Lightbulb,
  Lock,
  Music,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldCheck,
  ShoppingBag,
  Skull,
  Sparkles,
  Star,
  Swords,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { ArtStore } from '../../game/art';
import { SFX } from '../../game/audio';
import { getEffectiveSpeed } from '../../game/data';
import { EmptyState } from '../EmptyState';
import { SaveCodeBox } from '../SaveCodeBox';
import {
  AFK_CAP_SEC,
  AI_ORDERS,
  ASSET_SLOTS,
  BATTLE_SPELLS,
  COMBO_PAIRS,
  FACTIONS,
  FACTION_TOWER_MAX_FLOOR,
  FACTION_TOWER_META,
  HERO_DB,
  HERO_TACTICS,
  LABYRINTH_MAX_ROOMS,
  LEGEND_BOSSES,
  isLegendBossCleared,
  isLegendBossUnlocked,
  MARKET_MAX_REFRESHES,
  MARKET_REFRESH_COST,
  MAX_CAMPAIGN_STAGE,
  MAX_ITEM_TIER,
  MISSIONS,
  ARTIFACTS,
  PLAYABLE_IDS,
  PRESET_SQUADS,
  RIVALS,
  ROAD_OF_EMBERS_MILESTONES,
  TACTICAL_PLANS,
  TOWER_MAX_FLOOR,
  TRIALS,
  WORLDS,
  getAfkRewards,
  getBattleAdvice,
  getCampfireQuote,
  getChapterIndex,
  getDailyMarket,
  getHeroStat,
  getItemTier,
  getItemUpgradeCost,
  getLeagueBook,
  getRoadMilestoneProgress,
  getStageEnemyIds,
  getStageEnemyLevel,
  getStageLabel,
  getStageName,
  getUnlockedHeroIds,
  getWeeklyTrialHero,
  WEEKLY_TRIAL_BONUS,
  WEEKLY_TRIAL_REWARD,
  getWeekNumber,
  isHeroUnlocked,
  validateImportedProgress,
} from '../../game/data';
import type { GameModalsProps, PendingImport } from './types';

type Props = GameModalsProps & {
  stripWhite: boolean; setStripWhite: (v: boolean) => void;
  singleSlotRef: { current: string | null }; singleInputRef: { current: HTMLInputElement | null };
  pendingImport: PendingImport | null; setPendingImport: (p: PendingImport | null) => void;
  confirmReset: boolean; setConfirmReset: (v: boolean) => void;
  confirmRestoreId: string | null; setConfirmRestoreId: (v: string | null) => void;
  handleImportFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
};

export const SaveModals: React.FC<Props> = ({ modal, prog, musicEnabled, backups, onClose, onSetModal, onToast, onGoScreen, onToggleSound, onToggleMusic, onToggleLite, onChangeSfxVolume, onToggleQuietHub, onCycleSpeed, onCreateBackup, onRestoreBackup, onExportJson, onImportProgress, onResetProgress, stripWhite, setStripWhite, singleSlotRef, singleInputRef, pendingImport, setPendingImport, confirmReset, setConfirmReset, confirmRestoreId, setConfirmRestoreId, handleImportFile }) => {
  if (!modal) return null;
  return (
    <>
        {/* ASSETS */}
        {modal.type === 'assets' && (
          <>
            <div className="flex items-center justify-between px-5 py-4 bg-[var(--ink-800)] border-b border-[var(--brass)]/22">
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--paper)]">
                  Менеджер ассетов ({ArtStore.getCustomCount()}/20)
                </h2>
                <div className="text-xs text-[var(--paper-2)] mt-0.5">
                  Локальная подмена портретов, спрайтов и арены в IndexedDB
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto custom-scroll space-y-3">
              <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 p-3.5 space-y-2.5">
                <div className="flex flex-wrap gap-2">
                  <label className="flex-1 min-h-[42px] px-3 rounded-2xl btn-gold text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer">
                    <ImagePlus className="w-4 h-4" /> Загрузить несколько файлов
                    <input
                      type="file"
                      multiple
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        if (!e.target.files?.length) return;
                        const n = await ArtStore.massUpload(e.target.files, stripWhite);
                        e.target.value = '';
                        onToast(
                          n > 0
                            ? `Загружено ассетов: ${n}`
                            : 'Имена не распознаны — выберите нужный слот ниже'
                        );
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={async () => {
                      await ArtStore.resetCustomAssets();
                      onToast('Пользовательские ассеты сброшены');
                    }}
                    className="min-w-[44px] min-h-[44px] px-3.5 rounded-2xl bg-[var(--ink-crimson)]/70 hover:bg-[var(--danger-wine)]/80 border border-[var(--cinnabar-3)]/30 text-[var(--cinnabar-mist)] text-xs font-bold flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Сброс
                  </button>
                </div>
                <label className="flex items-center gap-2 text-xs text-[var(--paper-2)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stripWhite}
                    onChange={(e) => setStripWhite(e.target.checked)}
                    className="accent-[var(--brass-soft)]"
                  />
                  Умная очистка белого фона (flood-fill от углов)
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {ASSET_SLOTS.map((slot) => {
                  const url = ArtStore.customDataUrls[slot.key];
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      onClick={() => {
                        singleSlotRef.current = slot.key;
                        singleInputRef.current?.click();
                      }}
                      className={`min-w-[44px] min-h-[44px] p-2.5 rounded-2xl flex items-center gap-2.5 text-left border transition-colors ${
                        url
                          ? 'bg-[var(--ink-teal)]/45 border-[var(--jade-2)]/45'
                          : 'bg-white/[0.04] border-[var(--brass)]/22 hover:bg-white/[0.08]'
                      }`}
                    >
                      <div className="w-10 h-10 rounded-xl bg-[var(--ink-800)] border border-[var(--brass)]/28 flex items-center justify-center shrink-0 overflow-hidden">
                        {url ? (
                          <img src={url} alt={slot.label} className="w-full h-full object-contain" />
                        ) : (
                          <span className="text-[var(--paper-2)] text-lg">+</span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--paper)] truncate">{slot.label}</div>
                        <div className="text-[11px] text-[var(--paper-2)] truncate">{slot.file}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                ref={singleInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  const key = singleSlotRef.current;
                  if (!f || !key) return;
                  const slot = ASSET_SLOTS.find((s) => s.key === key);
                  if (slot) {
                    await ArtStore.uploadFileToSlot(f, slot, stripWhite);
                    onToast(`Слот «${slot.label}» обновлён`);
                  }
                }}
              />
            </div>
          </>
        )}

        {/* SETTINGS & SAVE VAULT */}
        {modal.type === 'settings' && (
          <div className="p-5 space-y-4 overflow-y-auto custom-scroll">
            <div className="sticky top-0 z-10 -mx-5 -mt-5 px-5 pt-4 pb-3 bg-gradient-to-b from-[var(--ink-500)] via-[var(--ink-500)] to-[var(--ink-500)] flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[var(--paper)]">Настройки и Сейв-Хранилище</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="Закрыть"
                className="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-white/[0.06] hover:bg-white/[0.12] text-[var(--paper)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pendingImport ? (
              <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/45 p-4 space-y-3">
                <div className="font-bold text-sm text-[var(--paper)]">Заменить текущий прогресс?</div>
                <p className="text-xs text-[var(--paper-2)] leading-relaxed">
                  {pendingImport.source === 'code' ? 'Из кода сохранения' : 'Из файла'}: Этап{' '}
                  {getStageLabel(pendingImport.prog.stage)} · {pendingImport.date}. Текущий
                  прогресс будет предварительно сохранён в Сейв-Хранилище.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onImportProgress(pendingImport.prog);
                      setPendingImport(null);
                    }}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-gold text-xs font-bold"
                  >
                    Заменить
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingImport(null)}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold"
                  >
                    Отмена
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Audio & Performance Switches */}
                <div className="space-y-2">
                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Звуковые эффекты и вибрация</span>
                    <button
                      type="button"
                      onClick={onToggleSound}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        !prog.muted
                          ? 'bg-[var(--jade-mid)]/20 text-[var(--jade-mist)] border border-[var(--jade-2)]/40'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {!prog.muted ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  {/* 5.3 Громкость эффектов: общий усилитель SFX, слышно сразу */}
                  <div className="rounded-2xl bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--paper)] flex items-center gap-2">
                        <Volume2 className="w-4 h-4 text-[var(--brass-soft)]" /> Громкость эффектов
                      </span>
                      <span className="text-xs font-bold text-[var(--brass-soft)] tabular-nums">
                        {Math.round((prog.sfxVolume ?? 1) * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={Math.round((prog.sfxVolume ?? 1) * 100)}
                        aria-label="Громкость звуковых эффектов"
                        onChange={(e) => onChangeSfxVolume(Number(e.target.value) / 100)}
                        className="flex-1 h-11 min-w-[44px] accent-[var(--brass-soft)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          SFX.unlock();
                          SFX.play('coin');
                        }}
                        className="min-w-[44px] min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold"
                      >
                        Звук
                      </button>
                    </div>
                  </div>

                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)] flex items-center gap-2">
                      <Music className="w-4 h-4 text-[var(--brass-soft)]" /> Фоновая музыка глав
                    </span>
                    <button
                      type="button"
                      onClick={onToggleMusic}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        musicEnabled
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {musicEnabled ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Лёгкие эффекты (экономия батареи)</span>
                    <button
                      type="button"
                      onClick={onToggleLite}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        prog.lite
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {prog.lite ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  {/* 5.3 Тихий хаб: клики/экипировка в меню молчат, бой не затрагивается */}
                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Тихий хаб (без кликов в меню)</span>
                    <button
                      type="button"
                      onClick={onToggleQuietHub}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        prog.quietHub
                          ? 'bg-[var(--jade-mid)]/20 text-[var(--jade-mist)] border border-[var(--jade-2)]/40'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {prog.quietHub ? 'Вкл' : 'Выкл'}
                    </button>
                  </div>

                  {/* 5.3 Скорость боя и вид — те же переключатели, что в бою, но по умолчанию */}
                  <div className="rounded-2xl flex items-center justify-between bg-white/[0.04] border border-[var(--brass)]/22 px-4 py-2.5">
                    <span className="text-sm font-medium text-[var(--paper)]">Скорость боя по умолчанию</span>
                    <button
                      type="button"
                      onClick={onCycleSpeed}
                      className={`min-w-[44px] min-h-[44px] px-4 rounded-xl text-xs font-bold transition-colors ${
                        getEffectiveSpeed(prog) > 1
                          ? 'bg-[var(--cinnabar-2)] text-[var(--ink-maroon)]'
                          : 'bg-white/[0.06] text-[var(--paper-2)]'
                      }`}
                    >
                      {getEffectiveSpeed(prog)}x
                    </button>
                  </div>
                </div>

                {/* SAVE VAULT */}
                <div className="rounded-2xl bg-white/[0.035] border border-[var(--brass)]/22 p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-bold text-[var(--brass-soft)] flex items-center gap-1.5">
                      <HardDrive className="w-4 h-4" /> Сейв-Хранилище ({backups.length}/4)
                    </div>
                    <button
                      type="button"
                      onClick={onCreateBackup}
                      className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-emerald text-xs font-bold"
                    >
                      + Создать сейв
                    </button>
                  </div>

                  <p className="text-xs text-[var(--paper-2)]">
                    Авто-сейвы создаются автоматически после боссов, крупных призывов и важных вех.
                  </p>

                  {backups.length === 0 ? (
                    /* U7/E6: бэкапов нет — единый EmptyState */
                    <EmptyState
                      icon={<HardDrive className="w-5 h-5" />}
                      title="Резервных копий пока нет"
                      hint="Нажми «Создать сейв» — авто-сейвы создаются после боссов, крупных призывов и важных вех."
                    />
                  ) : (
                    <div className="space-y-2">
                      {backups.map((b) => (
                        <div
                          key={b.id}
                          className="rounded-2xl bg-[var(--ink-800)] border border-[var(--brass)]/22 px-3.5 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[var(--paper)] leading-snug break-words">{b.reason}</div>
                            <div className="text-[11px] text-[var(--paper-2)] tabular-nums">
                              Этап {b.stageLabel} · Ярус {b.towerFloor} · БМ {b.power.toLocaleString('ru-RU')} ·{' '}
                              {new Date(b.ts).toLocaleTimeString('ru-RU', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </div>
                          </div>

                          {confirmRestoreId === b.id ? (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  onRestoreBackup(b.id);
                                  setConfirmRestoreId(null);
                                }}
                                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-[var(--cinnabar-2)] text-[var(--ink-maroon)] text-xs font-extrabold"
                              >
                                Да
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRestoreId(null)}
                                className="min-w-[44px] min-h-[44px] px-2.5 rounded-xl bg-white/10 text-[var(--paper)] text-xs font-bold"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRestoreId(b.id)}
                              className="min-w-[44px] min-h-[44px] px-3 rounded-xl btn-teal text-xs font-bold shrink-0"
                            >
                              Откатить
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5.2 Код сохранения: одна строка вместо файла */}
                <SaveCodeBox
                  prog={prog}
                  onPendingImport={(p, when) => setPendingImport({ prog: p, date: when, source: 'code' })}
                  onToast={onToast}
                />

                {/* JSON Export / Import */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="min-w-[44px] min-h-[44px] rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> Экспорт JSON
                  </button>
                  <label className="min-h-[42px] rounded-2xl btn-teal text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" /> Импорт JSON
                    <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile} />
                  </label>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => onGoScreen('more')}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-[var(--cinnabar-2)]/12 hover:bg-[var(--cinnabar-2)]/20 border border-[var(--brass)]/35 text-[var(--paper)] text-xs font-bold transition-colors"
                  >
                    Арсенал
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetModal({ type: 'assets' })}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold transition-colors"
                  >
                    Ассеты ({ArtStore.getCustomCount()}/20)
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetModal({ type: 'combos' })}
                    className="min-w-[44px] min-h-[44px] rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--brass)]/22 text-[var(--paper)] text-xs font-semibold transition-colors"
                  >
                    Связки ({COMBO_PAIRS.length})
                  </button>
                </div>

                <div className="pt-3 border-t border-[var(--brass)]/22">
                  {!confirmReset ? (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="min-w-[44px] w-full min-h-[44px] rounded-2xl bg-[var(--ink-wine)]/60 hover:bg-[var(--ink-crimson)]/70 border border-[var(--cinnabar-3)]/30 text-[var(--cinnabar-pale)] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Сбросить прогресс кампании
                    </button>
                  ) : (
                    <div className="rounded-2xl bg-[var(--ink-wine)]/60 border border-[var(--cinnabar-3)]/40 p-3.5 space-y-2.5">
                      <p className="text-xs font-medium text-[var(--cinnabar-mist)] leading-relaxed">
                        Начать игру заново? Перед сбросом мы сохраним резервную копию в Сейв-Хранилище.
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={onResetProgress}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-[var(--danger-deep)] hover:bg-[var(--danger)] text-white text-xs font-bold"
                        >
                          Да, сбросить
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-[var(--paper)] text-xs font-semibold"
                        >
                          Отмена
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}
    </>
  );
};
