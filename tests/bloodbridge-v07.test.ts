// V07: настройки звука оболочки доходят до Blood-боя (SFX-громкость,
// музыка и mute независимы), а обратная совместимость сохраняется.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProgress } from '../src/game/data.ts';
import { buildBloodStartCfg } from '../src/game/bloodBridge.ts';
import type { BattleStartConfig } from '../src/game/types.ts';

const baseConfig = (over: Partial<BattleStartConfig> = {}): BattleStartConfig => ({
  prog: createDefaultProgress(),
  training: false,
  practice: 1,
  trial: -1,
  leagueMatch: null,
  ...over,
});

test('V07: buildBloodStartCfg передаёт sfxVolume и musicEnabled по умолчанию', () => {
  const cfg = buildBloodStartCfg(baseConfig());
  assert.equal(cfg.sfxVolume, 1);
  assert.equal(cfg.musicEnabled, true);
  assert.equal(cfg.muted, false);
});

test('V07: громкость SFX берётся из прогресса и зажимается в 0..1', () => {
  const prog = { ...createDefaultProgress(), sfxVolume: 0.35 };
  assert.equal(buildBloodStartCfg(baseConfig({ prog })).sfxVolume, 0.35);
  const loud = { ...createDefaultProgress(), sfxVolume: 4 };
  assert.equal(buildBloodStartCfg(baseConfig({ prog: loud })).sfxVolume, 1);
  const quiet = { ...createDefaultProgress(), sfxVolume: -2 };
  assert.equal(buildBloodStartCfg(baseConfig({ prog: quiet })).sfxVolume, 0);
});

test('V07: музыка и mute передаются независимо от громкости SFX', () => {
  const prog = { ...createDefaultProgress(), sfxVolume: 0.5, muted: true };
  const cfg = buildBloodStartCfg(baseConfig({ prog, musicEnabled: false }));
  assert.equal(cfg.muted, true);
  assert.equal(cfg.musicEnabled, false);
  assert.equal(cfg.sfxVolume, 0.5);
});

test('V07: явные поля конфига боя перекрывают прогресс', () => {
  const prog = { ...createDefaultProgress(), sfxVolume: 0.2 };
  const cfg = buildBloodStartCfg(baseConfig({ prog, sfxVolume: 0.9, musicEnabled: false }));
  assert.equal(cfg.sfxVolume, 0.9);
  assert.equal(cfg.musicEnabled, false);
});
