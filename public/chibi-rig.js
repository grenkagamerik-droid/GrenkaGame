/* Астрея — скелетная 2D-анимация чиби для боя (art_source: "code", код-арт).
 *
 * Покадровый риг: кости (таз→торс→голова, плечо→предплечье→кисть, бедро→голень),
 * позы — авторские кейфреймы по состояниям (idle/run/attack/hit/death/cast/
 * stun/poly), отрисовка canvas 2D в стиле «наклейки»: тёмный тонированный
 * контур (не чёрный), cel-тени, блики, командный акцент на отделке.
 * Детерминировано: без Math.random, сид — индекс юнита; одно и то же время
 * даёт одну и ту же позу (реплеи и покадровые проверки устойчивы).
 *
 * Подключение: blood-battle.html грузит файл как classic script (window.ChibiRig);
 * в Node — module.exports (тесты tests/chibirig.test.ts).
 * Локальные координаты: (0,0) — ступни, +x — «вперёд» по взгляду, +y — вниз;
 * зеркалирование и общие трансформы (наклон, squash, падение) делает drawUnit.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ChibiRig = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null, function () {
  'use strict';

  var VERSION = 1;
  var STATES = ['idle', 'run', 'attack', 'hit', 'cast', 'stun', 'poly', 'death'];

  // ── цвет ───
  function hex2rgb(h) {
    var s = String(h || '#888888').replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    var n = parseInt(s, 16);
    if (!isFinite(n)) n = 0x888888;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function rgb2hex(r, g, b) {
    function c(v) { var x = Math.max(0, Math.min(255, Math.round(v))); return (x < 16 ? '0' : '') + x.toString(16); }
    return '#' + c(r) + c(g) + c(b);
  }
  function mix(a, b, t) {
    var A = hex2rgb(a), B = hex2rgb(b);
    return rgb2hex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  function shade(hex, t) { return t >= 0 ? mix(hex, '#ffffff', t) : mix(hex, '#0a1024', -t); }
  function rgba(hex, a) {
    var c = hex2rgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  // Осветление к белому при хит-флэше / «wash» при полиформии.
  function flashCol(hex, f) { return f > 0 ? mix(hex, '#ffffff', Math.min(0.85, f)) : hex; }

  // ── стили: прически, оружие, глаза ───
  var HAIR_COLORS = ['#2b2233', '#4a3050', '#6b3a2a', '#c9a24a', '#8a8f98', '#3a4a6b', '#5a2a3a', '#2a4a44'];
  var HAIRS = ['spike', 'tail', 'bob', 'hood', 'bun', 'helm', 'twin', 'mohawk',
    'long', 'ponytail', 'curly', 'braids'];
  var HAIR_BY_ROLE = [
    ['helm', 'spike', 'bun', 'curly'],   // 0 танк
    ['spike', 'mohawk', 'tail', 'ponytail'], // 1 боец
    ['hood', 'twin', 'bob'],             // 2 убийца (капюшон перекрывает)
    ['hood', 'tail', 'bob', 'long'],     // 3 маг
    ['bob', 'bun', 'tail', 'ponytail'],  // 4 стрелок
    ['bob', 'tail', 'bun', 'braids'],    // 5 поддержка
  ];
  // Причёски по имени: узнаваемость героев сверх общих пулов роли.
  var HAIR_BY_ID = {
    mirel: 'ponytail', talia: 'ponytail', zaria: 'long', lumen: 'long',
    isolda: 'braids', erida: 'braids', mirlo: 'braids', torn: 'curly',
    bramor: 'helm', dorgal: 'spike', vespera: 'hood', aevira: 'hood',
    kairo: 'hood', ferren: 'hood', kaede: 'hood', morveyn: 'bob',
    aurel: 'bun', garvin: 'bun', karsten: 'mohawk', kaine: 'ponytail',
  };
  var EYES_BY_FACTION = {
    light: 'calm', dark: 'sharp', tech: 'visor', nature: 'round', chaos: 'slit', order: 'calm',
  };
  var WEAPON_BY_ROLE = {
    0: 'sword+shield', 1: 'greatsword', 2: 'daggers', 3: 'staff', 4: 'rifle', 5: 'scepter',
  };
  var WEAPON_BY_ID = { mirel: 'rifle', kaine: 'rifle', talia: 'bow', isolda: 'greatsword', maltheon: 'greatsword' };
  var BOSS_WEAPON = { guardian: 'greatsword', tide: 'trident', owl: 'scythe' };
  var BOSS_HEAD = { guardian: 'crown', tide: 'horns', owl: 'beak' };

  /** Стиль юнита: палитра из meta, причёска/оружие/глаза по роли и фракции. */
  function styleFor(meta, roleId, isBoss, idx) {
    var i = Math.abs(Math.round(idx || 0));
    var color = (meta && meta.color) || '#2d6cff';
    var accent = (meta && meta.accent) || '#f6c453';
    var role = Math.max(0, Math.min(5, Math.round(roleId || 0)));
    // Тёмные палитры ( Ferren #0f172a ) поднимаем, иначе силуэт тонет в фоне арены.
    var rgbv = hex2rgb(color);
    var lum = (0.299 * rgbv[0] + 0.587 * rgbv[1] + 0.114 * rgbv[2]) / 255;
    if (lum < 0.22) color = mix(color, '#e8ecf8', 0.16);
    var faction = (meta && meta.faction) || 'light';
    var id = (meta && meta.id) || '';
    var hairList = HAIR_BY_ROLE[role];
    var hair = isBoss ? 'helm' : (HAIR_BY_ID[id] || hairList[i % hairList.length]);
    var weapon = isBoss
      ? (BOSS_WEAPON[(meta && meta.id) || ''] || 'greatsword')
      : (WEAPON_BY_ID[(meta && meta.id) || ''] || WEAPON_BY_ROLE[role]);
    var eyes = isBoss ? 'sharp' : (EYES_BY_FACTION[(meta && meta.faction) || 'light'] || 'calm');
    // Костюм: слои одежды/снаряжения по роли, фракции и герою — силуэт читается
    // с одного взгляда: танк в латах, маг в мантии, убийца в капюшоне и маске.
    var cape = isBoss || role === 3 || role === 5 || faction === 'dark';
    var skirt = role === 3 || role === 5;
    var pauldrons = isBoss || role === 0 || role === 1;
    var hood = role === 2 || (role === 3 && (id === 'vespera' || id === 'aevira'));
    var scarf = role === 1 && !isBoss;
    var mask = role === 2;
    var headgear = isBoss ? 'none'
      : faction === 'chaos' ? 'horns'
      : faction === 'tech' ? 'goggles'
      : faction === 'nature' ? 'leaf'
      : faction === 'order' ? 'halo'
      : 'none';
    var scar = id === 'kaede' || id === 'morveyn';
    return {
      color: color,
      accent: accent,
      skin: mix('#ffd9b8', color, 0.06),
      hair: hair,
      hairColor: isBoss ? mix(color, '#0a1024', 0.55) : HAIR_COLORS[i % HAIR_COLORS.length],
      weapon: weapon,
      eyes: eyes,
      boss: !!isBoss,
      build: role === 0 || isBoss ? 1.12 : (role === 2 ? 0.94 : 1),
      cape: cape,
      skirt: skirt,
      pauldrons: pauldrons,
      hood: hood,
      scarf: scarf,
      mask: mask,
      headgear: headgear,
      scar: scar,
      faction: faction,
    };
  }

  // ── кейфрейм-математика ───
  function clamp01(x) { return x < 0 ? 0 : (x > 1 ? 1 : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function easeIn(t) { t = clamp01(t); return t * t; }
  function easeOut(t) { t = clamp01(t); return 1 - (1 - t) * (1 - t); }
  function seg(t, a, b) { return clamp01((t - a) / (b - a)); }
  function TAU() { return Math.PI * 2; }
  // ── поза ───
  // Углы: 0 — конечность вдоль тела вниз; + — замах «вперёд» (+x), − — назад.
  // Смещения — доли роста H; dy < 0 — подъём.
  function restPose() {
    return {
      root: { dx: 0, dy: 0, rot: 0, sx: 1, sy: 1 },
      torso: { rot: 0, dy: 0 },
      head: { rot: 0, dx: 0, dy: 0 },
      armR: { sh: 0.18, el: 0.30 },
      armL: { sh: -0.12, el: 0.34 },
      legL: { hip: 0.07, knee: 0.08 },
      legR: { hip: -0.07, knee: 0.12 },
      weapon: { rot: -0.35, glow: 0 },
      face: { blink: 0, brow: 0, mouth: 0 },
      hair: { sway: 0 },
    };
  }

  // Стойка покоя по spec.stance (guard/aim/crouch/hover/cast/ready).
  function applyStance(p, stance) {
    if (stance === 'guard') {
      p.armR.sh = 0.42; p.armR.el = 0.95; p.armL.sh = 0.18; p.armL.el = 0.75;
      p.legL.knee = 0.16; p.legR.knee = 0.20; p.torso.rot = 0.05; p.weapon.rot = -0.55;
    } else if (stance === 'aim') {
      p.armR.sh = 1.42; p.armR.el = 0.50; p.armL.sh = 1.48; p.armL.el = 0.30;
      p.torso.rot = -0.03; p.head.rot = 0.02; p.weapon.rot = 0.10;
    } else if (stance === 'crouch') {
      p.root.dy = 0.035; p.legL.knee = 0.46; p.legR.knee = 0.52; p.legL.hip = 0.16; p.legR.hip = -0.14;
      p.torso.rot = 0.13; p.armR.sh = 0.30; p.armR.el = 0.85; p.armL.sh = 0.24; p.armL.el = 0.80;
    } else if (stance === 'hover') {
      p.root.dy = -0.055; p.legL.hip = 0.16; p.legR.hip = -0.10; p.legL.knee = 0.30; p.legR.knee = 0.55;
      p.armR.sh = 0.28; p.armR.el = 0.55; p.armL.sh = 0.20; p.armL.el = 0.50; p.weapon.rot = -0.20;
    } else if (stance === 'cast') {
      p.armR.sh = 0.95; p.armR.el = 0.85; p.armL.sh = 0.85; p.armL.el = 0.90;
      p.torso.rot = 0.02; p.weapon.rot = -0.15;
    } else { // ready
      p.armR.sh = 0.30; p.armR.el = 0.70; p.armL.sh = 0.20; p.armL.el = 0.60;
    }
  }

  function blinkAt(time, seed) {
    var ph = ((time * 0.23 + seed * 0.137) % 1 + 1) % 1;
    if (ph < 0.05) return 1 - Math.abs(ph - 0.025) / 0.025;
    return 0;
  }

  /**
   * Поза юнита по снимку состояния. input: {state, tp, stepPhase, time, seed,
   * dead, deadT, stun, poly, cast, ult, glow, hit, reduced, spec, moving}.
   */
  function pose(input) {
    var inp = input || {};
    var p = restPose();
    var spec = inp.spec || {};
    var time = inp.reduced ? 0 : (inp.time || 0);
    var seed = inp.seed || 0;
    var state = inp.state || 'idle';
    if (inp.reduced) state = state === 'run' ? 'idle' : state;
    applyStance(p, spec.stance || 'ready');

    if (state === 'idle') {
      var w = spec.idleFreq || 2.0;
      var br = Math.sin(time * w * 2.1 + seed);
      var sw = Math.sin(time * w * 0.55 + seed * 1.7);
      p.torso.dy = 0.006 * br;
      p.head.dy = 0.008 * br;
      p.head.rot = 0.02 * sw;
      p.root.dx = 0.006 * sw;
      p.armL.sh += 0.04 * br; p.armR.sh += 0.04 * br;
      p.legL.hip += 0.02 * Math.sin(time * 0.5 + seed * 2.1);
      p.hair.sway = 0.06 * sw;
      p.face.blink = blinkAt(time, seed);
    } else if (state === 'run') {
      var ph = ((((inp.stepPhase || 0) % TAU()) + TAU()) % TAU()) / TAU();
      var w = ph * TAU();
      var s1 = Math.sin(w), s2 = Math.sin(w + Math.PI);
      var A = 0.52;
      p.legL.hip = A * s1; p.legR.hip = A * s2;
      p.legL.knee = 0.95 * Math.max(0, Math.sin(w + 1.9));
      p.legR.knee = 0.95 * Math.max(0, Math.sin(w + Math.PI + 1.9));
      p.armR.sh = -0.65 * s1 + 0.15; p.armL.sh = -0.65 * s2 + 0.15;
      p.armR.el = 0.55; p.armL.el = 0.55;
      p.torso.rot = (spec.moveLean || 0.12);
      p.head.rot = -0.08;
      p.root.dy = -0.022 * Math.abs(Math.sin(w));
      p.hair.sway = 0.22 * s1;
      p.face.blink = 0;
    } else if (state === 'attack') {
      var tp = clamp01(inp.tp || 0);
      var wind = seg(tp, 0, 0.30), hit = seg(tp, 0.30, 0.50), rec = seg(tp, 0.50, 1);
      var wE = easeOut(wind), hE = easeIn(hit), rE = smooth(rec);
      var role = inp.role || 0;
      var glow = 0;
      if (role === 4) {
        // Стрелок: прицел → отдача → возврат.
        p.armR.sh = lerp(p.armR.sh, 1.45, wE) - 0.25 * hE * (1 - rE);
        p.armR.el = lerp(p.armR.el, 0.85, wE) - 0.45 * hE * (1 - rE);
        p.armL.sh = lerp(p.armL.sh, 1.50, wE) - 0.20 * hE * (1 - rE);
        p.torso.rot = lerp(p.torso.rot, -0.08, wE) + 0.14 * hE * (1 - rE);
        p.head.rot = -0.05 * wE + 0.08 * hE * (1 - rE);
        p.legR.knee += 0.10 * wE * (1 - rE);
      } else if (role === 3 || role === 5) {
        // Маг/поддержка: подъём рук → выброс вперёд.
        var up = wE * (1 - hE * 0.5);
        p.armR.sh = lerp(p.armR.sh, 2.45, wE) - 0.75 * hE;
        p.armL.sh = lerp(p.armL.sh, 2.25, wE) - 0.60 * hE;
        p.armR.el = lerp(p.armR.el, 0.55, up); p.armL.el = lerp(p.armL.el, 0.55, up);
        p.head.rot = -0.26 * wE + 0.16 * hE;
        p.root.dy = -0.035 * wE + 0.015 * hE;
        p.torso.rot = -0.08 * wE + 0.16 * hE;
        p.weapon.rot = lerp(-0.3, -1.5, wE) + 1.1 * hE;
        glow = wE * (1 - rE * 0.6);
      } else {
        // Ближний: замах из-за головы → рубящий удар с фиксацией.
        var hold = hit > 0.55 && hit < 0.85 ? 1 : 0;
        p.armR.sh = lerp(lerp(p.armR.sh, -2.70, wE), 1.95, hE) - 0.9 * rE;
        p.armR.el = lerp(lerp(p.armR.el, 1.25, wE), 0.12, hE) + 0.5 * rE;
        p.armL.sh = lerp(lerp(p.armL.sh, -0.55, wE), 0.55, hE);
        p.armL.el = lerp(0.5, 0.9, wE * (1 - hE));
        p.torso.rot = lerp(lerp(-0.24, 0.34, hE), 0.05, rE);
        p.head.rot = -0.10 * wE + 0.14 * hE - 0.06 * rE;
        p.legL.hip = lerp(p.legL.hip, 0.42, hE * (1 - rE * 0.6));
        p.legL.knee = lerp(p.legL.knee, 0.10, hE);
        p.legR.hip = lerp(p.legR.hip, -0.30, wE) + 0.12 * rE;
        p.legR.knee = lerp(p.legR.knee, 0.42, wE * (1 - hE));
        p.root.dx = 0.05 * hE * (1 - rE * 0.7);
        p.weapon.rot = lerp(lerp(-0.6, -2.5, wE), 0.85, hE) - 0.7 * rE;
        if (hold) { p.armR.sh += 0.035 * Math.sin(time * 55); p.torso.rot += 0.02; }
        glow = 0.25 * hE * (1 - rE);
      }
      p.weapon.glow = Math.max(p.weapon.glow, glow, (inp.glow || 0) * 0.5);
      p.face.brow = wE * (1 - rE);
      p.face.mouth = tp > 0.28 && tp < 0.62 ? 1 : 0;
    } else if (state === 'hit') {
      var hh = clamp01(inp.hit != null ? inp.hit : 1);
      p.torso.rot = -0.30 * hh;
      p.head.rot = -0.34 * hh;
      p.head.dx = -0.03 * hh;
      p.armL.sh = -0.60 * hh - 0.1; p.armL.el = 0.5;
      p.armR.sh = -0.45 * hh; p.armR.el = 0.6;
      p.legL.knee += 0.28 * hh; p.legR.knee += 0.32 * hh;
      p.root.dx = -0.035 * hh;
      p.weapon.rot = -0.35 - 0.5 * hh;
      p.face.brow = hh;
      p.face.mouth = 2;
    } else if (state === 'cast') {
      var cw = 0.6 + 0.4 * Math.sin(time * 5 + seed);
      p.armR.sh = 2.45 + 0.08 * cw; p.armL.sh = 2.20 + 0.08 * cw;
      p.armR.el = 0.45; p.armL.el = 0.50;
      p.head.rot = -0.30;
      p.root.dy = -0.045 - 0.012 * cw;
      p.torso.rot = inp.ult ? 0.14 : -0.06;
      p.weapon.rot = inp.ult ? -2.2 : -1.4;
      p.weapon.glow = 1;
      p.face.mouth = 1;
      p.hair.sway = 0.15 * cw;
      p.face.brow = inp.ult ? 1 : 0.4;
    } else if (state === 'stun') {
      var st = clamp01(inp.stun != null ? inp.stun : 1);
      p.torso.rot = 0.20 * Math.sin(time * 7 + seed) * st;
      p.head.rot = 0.26 * Math.sin(time * 7 + seed + 1.2) * st;
      p.armR.sh = -0.05; p.armR.el = 0.15; p.armL.sh = -0.05; p.armL.el = 0.15;
      p.root.dx = 0.02 * Math.sin(time * 9 + seed) * st;
      p.face.brow = 0;
      p.face.mouth = 2;
    } else if (state === 'poly') {
      p.root.sx = 1.10; p.root.sy = 0.88;
      p.armR.sh = 0.5; p.armL.sh = 0.5; p.armR.el = 0.9; p.armL.el = 0.9;
      p.head.rot = 0.1;
    } else if (state === 'death') {
      var d = inp.deadT || 0;
      var k1 = smooth(seg(d, 0, 0.25));
      var k2 = smooth(seg(d, 0.25, 0.60));
      var k3 = smooth(seg(d, 0.60, 1.10));
      p.legL.knee = 0.10 + 0.75 * k1 + 0.15 * k2;
      p.legR.knee = 0.14 + 0.85 * k1 + 0.10 * k2;
      p.legL.hip = 0.07 - 0.20 * k1; p.legR.hip = -0.07 - 0.16 * k1;
      p.torso.rot = 0.30 * k1 + 0.62 * k2 + 0.30 * k3;
      p.root.dy = 0.02 * k1 + 0.10 * k2 + 0.06 * k3;
      p.head.rot = -0.45 * k1 - 0.25 * k2;
      p.head.dx = -0.02 * k2;
      p.armR.sh = 0.15 - 0.75 * k1 - 0.30 * k2; p.armR.el = 0.30 + 0.35 * k1;
      p.armL.sh = -0.10 - 0.60 * k1 - 0.35 * k2; p.armL.el = 0.30 + 0.30 * k1;
      p.weapon.rot = -0.35 - 0.9 * k1;
      p.face.blink = 1;
      p.face.mouth = 1;
    }
    if (inp.reduced) {
      p.root.dx = 0; p.root.dy = p.root.dy * 0; p.torso.dy = 0;
      p.face.blink = 0; p.hair.sway = 0;
    }
    return p;
  }

  // ── отрисовка ───
  // Кости-«капсулы»: скруглённый прямоугольник вдоль +y длины len ширины w.
  function capsule(g, len, w) {
    var r = w * 0.5;
    g.beginPath();
    g.moveTo(-r, 0);
    g.lineTo(-r, len - r);
    g.arc(0, len - r, r, Math.PI, 0, true);
    g.lineTo(r, 0);
    g.arc(0, 0, r, 0, Math.PI, true);
    g.closePath();
  }
  function part(g, fill, stroke, lw) {
    g.fillStyle = fill;
    g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
  }

  function drawLeg(g, H, st, leg, xHip, pelvisY, back, C, ink, lw) {
    var cloth = back ? shade(st.color, -0.5) : shade(st.color, -0.18);
    var boot = back ? shade(st.color, -0.62) : shade(st.color, -0.3);
    g.save();
    g.translate(xHip, pelvisY);
    g.rotate(-leg.hip);
    capsule(g, 0.15 * H, 0.07 * H * st.build);
    part(g, C(cloth), back ? null : ink, lw);
    g.translate(0, 0.15 * H);
    g.rotate(-leg.knee);
    capsule(g, 0.14 * H, 0.06 * H * st.build);
    part(g, C(cloth), back ? null : ink, lw);
    g.translate(0, 0.14 * H);
    g.beginPath();
    g.ellipse(0.022 * H, 0.012 * H, 0.048 * H, 0.024 * H, 0, 0, Math.PI * 2);
    part(g, C(boot), back ? null : ink, lw);
    g.restore();
  }

  function drawWeapon(g, H, st, kind, glow, C, ink, lw, q) {
    var steel = C(mix('#d7dee8', st.accent, 0.12));
    var wood = C(mix('#7a5230', st.color, 0.25));
    var acc = C(st.accent);
    g.lineJoin = 'round';
    if (kind === 'sword' || kind === 'greatsword') {
      var L = kind === 'greatsword' ? 0.46 : 0.32, W = kind === 'greatsword' ? 0.045 : 0.026;
      g.fillStyle = C('#3a3140');
      g.fillRect(-0.014 * H, -0.075 * H, 0.028 * H, 0.075 * H);
      g.fillStyle = acc;
      g.fillRect(-0.045 * H, -0.012 * H, 0.09 * H, 0.024 * H);
      g.beginPath();
      g.moveTo(-W * H, 0.012 * H); g.lineTo(W * H, 0.012 * H);
      g.lineTo(W * 0.55 * H, (L - 0.05) * H); g.lineTo(0, L * H);
      g.lineTo(-W * 0.55 * H, (L - 0.05) * H);
      g.closePath();
      part(g, steel, ink, lw);
      if (q >= 0.8) {
        g.strokeStyle = 'rgba(255,255,255,0.5)';
        g.lineWidth = lw * 0.8;
        g.beginPath(); g.moveTo(-W * 0.4 * H, 0.03 * H); g.lineTo(-W * 0.25 * H, (L - 0.07) * H); g.stroke();
      }
    } else if (kind === 'daggers') {
      g.fillStyle = C('#3a3140');
      g.fillRect(-0.011 * H, -0.055 * H, 0.022 * H, 0.055 * H);
      g.beginPath();
      g.moveTo(-0.02 * H, 0); g.lineTo(0.02 * H, 0); g.lineTo(0, 0.2 * H);
      g.closePath();
      part(g, steel, ink, lw);
    } else if (kind === 'staff' || kind === 'scepter') {
      // Штат вверх от кисти: навершие/сфера — над рукой, grip — под ней.
      var SL = kind === 'staff' ? 0.44 : 0.36;
      g.fillStyle = wood;
      g.fillRect(-0.013 * H, -SL * H, 0.026 * H, (SL + 0.1) * H);
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.strokeRect(-0.013 * H, -SL * H, 0.026 * H, (SL + 0.1) * H); }
      if (kind === 'scepter') {
        g.fillStyle = acc;
        g.fillRect(-0.05 * H, -SL * H + 0.04 * H, 0.1 * H, 0.02 * H);
      }
      g.beginPath();
      g.arc(0, -(SL + 0.045) * H, 0.048 * H, 0, Math.PI * 2);
      part(g, acc, ink, lw);
      if (glow > 0.02) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 0.55 * glow;
        g.fillStyle = C(mix(st.accent, '#ffffff', 0.4));
        g.beginPath();
        g.arc(0, -(SL + 0.045) * H, 0.1 * H * (0.6 + 0.4 * glow), 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      if (q >= 0.8) {
        g.fillStyle = 'rgba(255,255,255,0.65)';
        g.beginPath();
        g.arc(-0.016 * H, -(SL + 0.03) * H, 0.014 * H, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === 'rifle') {
      g.fillStyle = C('#4a4453');
      g.fillRect(-0.02 * H, -0.06 * H, 0.04 * H, 0.1 * H);
      g.fillStyle = C('#2e2a38');
      g.fillRect(-0.015 * H, 0.02 * H, 0.03 * H, 0.34 * H);
      g.fillStyle = steel;
      g.fillRect(-0.008 * H, 0.3 * H, 0.016 * H, 0.06 * H);
      g.fillStyle = C(mix('#20242e', st.color, 0.3));
      g.fillRect(0.02 * H, 0.08 * H, 0.024 * H, 0.09 * H);
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.strokeRect(-0.015 * H, 0.02 * H, 0.03 * H, 0.34 * H); }
    } else if (kind === 'bow') {
      g.strokeStyle = wood;
      g.lineWidth = Math.max(1.4, 0.018 * H);
      g.beginPath();
      g.moveTo(0, -0.17 * H);
      g.quadraticCurveTo(0.13 * H, 0.02 * H, 0, 0.21 * H);
      g.stroke();
      g.strokeStyle = 'rgba(240,244,250,0.8)';
      g.lineWidth = Math.max(1, 0.007 * H);
      g.beginPath();
      g.moveTo(0, -0.17 * H); g.lineTo(0, 0.21 * H);
      g.stroke();
    } else if (kind === 'trident') {
      g.fillStyle = steel;
      g.fillRect(-0.012 * H, -0.5 * H, 0.024 * H, 0.6 * H);
      g.beginPath();
      g.moveTo(-0.05 * H, -0.44 * H); g.lineTo(-0.05 * H, -0.56 * H); g.lineTo(-0.032 * H, -0.64 * H); g.lineTo(-0.016 * H, -0.5 * H);
      g.moveTo(0.05 * H, -0.44 * H); g.lineTo(0.05 * H, -0.56 * H); g.lineTo(0.032 * H, -0.64 * H); g.lineTo(0.016 * H, -0.5 * H);
      g.moveTo(-0.008 * H, -0.46 * H); g.lineTo(0, -0.66 * H); g.lineTo(0.008 * H, -0.46 * H);
      g.closePath();
      part(g, steel, ink, lw);
    } else if (kind === 'scythe') {
      g.fillStyle = wood;
      g.fillRect(-0.012 * H, -0.46 * H, 0.024 * H, 0.56 * H);
      g.strokeStyle = steel;
      g.lineWidth = Math.max(1.6, 0.03 * H);
      g.beginPath();
      g.moveTo(0, -0.42 * H);
      g.quadraticCurveTo(0.22 * H, -0.52 * H, 0.3 * H, -0.32 * H);
      g.stroke();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.7; g.stroke(); }
    }
  }

  function drawHead(g, H, st, pose, C, ink, lw, q) {
    var r = 0.205 * H;
    var skin = C(st.skin);
    var hairC = C(st.hairColor);
    // Волосы сзади (хвост/капюшон/двойные) — за черепом.
    if (st.hair === 'tail' || st.hair === 'twin') {
      var sway = pose.hair.sway;
      g.save();
      g.fillStyle = hairC;
      if (st.hair === 'tail') {
        g.beginPath();
        g.moveTo(-0.06 * H, -0.04 * H);
        g.quadraticCurveTo(-0.2 * H + sway * H * 0.1, 0.06 * H, -0.13 * H + sway * H * 0.16, 0.2 * H);
        g.quadraticCurveTo(-0.09 * H, 0.1 * H, -0.02 * H, 0.0 * H);
        g.closePath();
        g.fill();
        if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
      } else {
        g.beginPath();
        g.ellipse(-0.13 * H + sway * H * 0.05, 0.05 * H, 0.045 * H, 0.09 * H, 0.35, 0, Math.PI * 2);
        g.ellipse(0.1 * H - sway * H * 0.05, 0.06 * H, 0.04 * H, 0.08 * H, -0.3, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    } else if (st.hair === 'hood' || st.hood) {
      drawHood(g, H, st, r, C, ink, lw);
    } else if (st.hair === 'long') {
      // Длинные волосы: панель до середины спины за черепом.
      g.save();
      g.fillStyle = hairC;
      g.beginPath();
      g.moveTo(-r * 0.9, -r * 0.2);
      g.quadraticCurveTo(-r * 1.18, r * 0.9, -r * 0.78, r * 1.85);
      g.quadraticCurveTo(0, r * 2.15, r * 0.78, r * 1.85);
      g.quadraticCurveTo(r * 1.18, r * 0.9, r * 0.9, -r * 0.2);
      g.closePath();
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
      g.restore();
    } else if (st.hair === 'ponytail') {
      // Высокий хвост: старт у темени, конь назад с sway.
      var psw = pose.hair.sway || 0;
      g.save();
      g.fillStyle = hairC;
      g.beginPath();
      g.moveTo(-r * 0.15, -r * 1.05);
      g.quadraticCurveTo(-r * 1.05 - psw * r * 0.35, -r * 1.45, -r * 1.4 - psw * r * 0.5, -r * 0.5 + psw * r * 0.25);
      g.quadraticCurveTo(-r * 1.0 - psw * r * 0.3, -r * 0.6, -r * 0.35, -r * 0.78);
      g.closePath();
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
      g.restore();
    } else if (st.hair === 'braids') {
      // Две косы по бокам до плеч + резинки.
      g.save();
      g.fillStyle = hairC;
      for (var bs = -1; bs <= 1; bs += 2) {
        g.beginPath();
        g.moveTo(bs * r * 0.72, -r * 0.35);
        g.quadraticCurveTo(bs * r * 1.18, r * 0.5, bs * r * 0.98, r * 1.5);
        g.quadraticCurveTo(bs * r * 0.72, r * 1.58, bs * r * 0.6, r * 1.45);
        g.quadraticCurveTo(bs * r * 0.78, r * 0.5, bs * r * 0.48, -r * 0.4);
        g.closePath();
        g.fill();
        if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.7; g.stroke(); }
        g.fillStyle = C(st.accent);
        g.beginPath();
        g.arc(bs * r * 0.86, r * 1.3, 0.022 * H, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = hairC;
      }
      g.restore();
    }
    // Череп.
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    part(g, skin, ink, lw);
    if (q >= 0.8) {
      g.save();
      g.globalAlpha = 0.28;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(0.05 * H, -0.06 * H, r * 0.55, -1.9, -0.5);
      g.lineTo(0.02 * H, -0.02 * H);
      g.closePath();
      g.fill();
      g.restore();
      g.save();
      g.globalAlpha = 0.22;
      g.fillStyle = shade(st.skin, -0.5);
      g.beginPath();
      g.arc(0, 0, r * 0.98, Math.PI * 0.55, Math.PI * 1.15);
      g.fill();
      g.restore();
    }
    // Волосы сверху.
    g.fillStyle = hairC;
    if (st.hair === 'helm') {
      g.beginPath();
      g.arc(0, -0.015 * H, r * 1.04, Math.PI, Math.PI * 2);
      g.closePath();
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
      g.fillStyle = C(st.accent);
      g.fillRect(-r * 1.02, -0.03 * H, r * 2.04, 0.028 * H);
      g.fillStyle = C(shade(st.hairColor, -0.2));
      g.beginPath();
      g.ellipse(-r * 0.86, 0.03 * H, 0.03 * H, 0.05 * H, 0.2, 0, Math.PI * 2);
      g.ellipse(r * 0.86, 0.03 * H, 0.03 * H, 0.05 * H, -0.2, 0, Math.PI * 2);
      g.fill();
    } else if (st.hair === 'spike' || st.hair === 'mohawk') {
      g.beginPath();
      g.arc(0, -0.02 * H, r * 1.02, Math.PI * 0.95, Math.PI * 2.05);
      g.closePath();
      g.fill();
      var n = st.hair === 'mohawk' ? 4 : 5;
      for (var i = 0; i < n; i++) {
        var a = Math.PI * (1.05 + 0.9 * (i / (n - 1)));
        var bx = Math.cos(a) * r * 0.95, by = -0.02 * H + Math.sin(a) * r * 0.95;
        g.beginPath();
        g.moveTo(bx - 0.028 * H, by);
        g.lineTo(bx + Math.cos(a) * 0.07 * H, by + Math.sin(a) * 0.08 * H - 0.03 * H);
        g.lineTo(bx + 0.028 * H, by);
        g.closePath();
        g.fill();
      }
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
    } else if (st.hair === 'curly') {
      // Кудри: венец из кругов над черепом.
      g.beginPath();
      g.arc(0, -0.02 * H, r * 1.0, Math.PI * 0.95, Math.PI * 2.05);
      g.closePath();
      g.fill();
      for (var ci = 0; ci < 7; ci++) {
        var ca = Math.PI * (1.02 + 0.92 * (ci / 6));
        g.beginPath();
        g.arc(Math.cos(ca) * r * 0.9, -0.02 * H + Math.sin(ca) * r * 0.9, r * 0.34, 0, Math.PI * 2);
        g.fill();
      }
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.6; g.stroke(); }
    } else if (st.hair === 'ponytail') {
      // Кап + резинка у темени (хвост нарисован сзади).
      g.beginPath();
      g.arc(0, -0.02 * H, r * 1.02, Math.PI * 0.95, Math.PI * 2.05);
      g.closePath();
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
      g.fillStyle = C(st.accent);
      g.beginPath();
      g.arc(-r * 0.3, -r * 1.02, 0.026 * H, 0, Math.PI * 2);
      g.fill();
    } else if (st.hair === 'braids') {
      // Кап с пробором; косы свисают сзади-сбоку.
      g.beginPath();
      g.arc(0, -0.02 * H, r * 1.02, Math.PI * 0.95, Math.PI * 2.05);
      g.closePath();
      g.fill();
      if (ink) {
        g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke();
        g.beginPath();
        g.moveTo(0, -r * 1.0); g.lineTo(0, -r * 0.55);
        g.lineWidth = lw * 0.6;
        g.stroke();
      }
    } else {
      g.beginPath();
      g.arc(0, -0.02 * H, r * 1.03, Math.PI * 0.9, Math.PI * 2.1);
      g.quadraticCurveTo(r * 0.7, -0.02 * H, r * 0.55, 0.01 * H);
      g.quadraticCurveTo(r * 0.2, -0.06 * H, -r * 0.2, -0.01 * H);
      g.quadraticCurveTo(-r * 0.6, 0.02 * H, -r * 0.98, 0.03 * H);
      g.closePath();
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
      if (st.hair === 'bun') {
        g.beginPath();
        g.arc(-0.02 * H, -r * 1.12, 0.05 * H, 0, Math.PI * 2);
        g.fill();
        if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
      }
    }
    // Rim-light по кромке волос/черепа — объём как у MLA-чизи.
    if (q >= 0.8) {
      g.save();
      g.globalAlpha = 0.4;
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = Math.max(1.1, lw * 0.8);
      g.beginPath();
      g.arc(0, -0.02 * H, r * 0.9, Math.PI * 1.05, Math.PI * 1.55);
      g.stroke();
      g.restore();
    }
    // Босс: корона / рога / клюв.
    if (st.boss) {
      g.fillStyle = C(st.accent);
      if (st.hair === 'helm' && st.weapon === 'greatsword') {
        g.beginPath();
        g.moveTo(-r * 0.7, -r * 0.85);
        g.lineTo(-r * 0.7, -r * 1.25); g.lineTo(-r * 0.35, -r * 1.0);
        g.lineTo(0, -r * 1.35); g.lineTo(r * 0.35, -r * 1.0);
        g.lineTo(r * 0.7, -r * 1.25); g.lineTo(r * 0.7, -r * 0.85);
        g.closePath();
        g.fill();
        if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
      } else if (st.weapon === 'trident') {
        g.beginPath();
        g.moveTo(-r * 0.6, -r * 0.7); g.quadraticCurveTo(-r * 1.25, -r * 1.1, -r * 1.15, -r * 1.5);
        g.quadraticCurveTo(-r * 0.8, -r * 1.15, -r * 0.45, -r * 0.9);
        g.moveTo(r * 0.6, -r * 0.7); g.quadraticCurveTo(r * 1.25, -r * 1.1, r * 1.15, -r * 1.5);
        g.quadraticCurveTo(r * 0.8, -r * 1.15, r * 0.45, -r * 0.9);
        g.closePath();
        g.fill();
        if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
      } else {
        g.beginPath();
        g.moveTo(r * 0.55, r * 0.05); g.lineTo(r * 1.15, r * 0.16); g.lineTo(r * 0.55, r * 0.3);
        g.closePath();
        g.fill();
        if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
        g.fillStyle = C(shade(st.hairColor, -0.3));
        g.beginPath();
        g.arc(0, -r * 0.35, r * 1.02, Math.PI * 1.1, Math.PI * 1.9);
        g.closePath();
        g.fill();
      }
    }
    if (st.headgear !== 'none') drawHeadgear(g, H, st, r, C, ink, lw);
    // Лицо.
    var blink = pose.face.blink;
    var eyeH = (1 - blink) * 0.058 * H;
    g.fillStyle = C('#20242e');
    g.strokeStyle = C('#20242e');
    g.lineWidth = Math.max(1, 0.011 * H);
    if (st.eyes === 'visor') {
      g.save();
      g.globalAlpha = 0.9;
      g.fillStyle = C(mix(st.accent, '#20242e', 0.45));
      g.fillRect(-r * 0.62, -0.02 * H, r * 1.5, 0.03 * H * (1 - blink * 0.8));
      g.restore();
    } else if (st.eyes === 'sharp') {
      g.beginPath();
      g.moveTo(r * 0.16, -0.03 * H); g.lineTo(r * 0.52, -0.012 * H);
      g.moveTo(-r * 0.5, -0.012 * H); g.lineTo(-r * 0.14, -0.03 * H);
      g.stroke();
      if (eyeH > 0.004) {
        g.beginPath();
        g.ellipse(r * 0.34, 0.012 * H, 0.016 * H, eyeH * 0.55, -0.25, 0, Math.PI * 2);
        g.ellipse(-r * 0.3, 0.012 * H, 0.014 * H, eyeH * 0.55, 0.25, 0, Math.PI * 2);
        g.fill();
      }
    } else if (st.eyes === 'slit') {
      g.beginPath();
      g.ellipse(r * 0.32, 0, 0.008 * H, eyeH * 0.7, 0, 0, Math.PI * 2);
      g.ellipse(-r * 0.28, 0, 0.008 * H, eyeH * 0.7, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      var exR = r * 0.34, exL = -r * 0.3;
      // Румянец.
      if (q >= 0.8) {
        g.save();
        g.globalAlpha = 0.32;
        g.fillStyle = C(mix(st.skin, '#ff8fa3', 0.6));
        g.beginPath();
        g.ellipse(r * 0.66, r * 0.42, 0.038 * H, 0.02 * H, 0, 0, Math.PI * 2);
        g.ellipse(-r * 0.58, r * 0.42, 0.034 * H, 0.018 * H, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      // Белок.
      g.fillStyle = 'rgba(250,252,255,0.95)';
      g.beginPath();
      g.ellipse(exR, 0, 0.042 * H, eyeH * 1.2, 0, 0, Math.PI * 2);
      g.ellipse(exL, 0, 0.042 * H, eyeH * 1.2, 0, 0, Math.PI * 2);
      g.fill();
      // Радужка с вертикальным градиентом (блик сверху, тень снизу).
      var ig = g.createLinearGradient(0, -eyeH, 0, eyeH);
      ig.addColorStop(0, C(mix(st.accent, '#ffffff', 0.45)));
      ig.addColorStop(1, C(mix(st.accent, '#181c26', 0.6)));
      g.fillStyle = ig;
      g.beginPath();
      g.ellipse(exR + 0.003 * H, 0.002 * H, 0.029 * H, eyeH * 1.02, 0, 0, Math.PI * 2);
      g.ellipse(exL + 0.003 * H, 0.002 * H, 0.029 * H, eyeH * 1.02, 0, 0, Math.PI * 2);
      g.fill();
      // Зрачок.
      g.fillStyle = C('#141821');
      g.beginPath();
      g.ellipse(exR + 0.004 * H, 0.003 * H, 0.013 * H, eyeH * 0.55, 0, 0, Math.PI * 2);
      g.ellipse(exL + 0.004 * H, 0.003 * H, 0.013 * H, eyeH * 0.55, 0, 0, Math.PI * 2);
      g.fill();
      // Блик-«звезда» сверху и малый снизу.
      if (blink < 0.5) {
        g.fillStyle = 'rgba(255,255,255,0.95)';
        g.beginPath();
        g.arc(exR - 0.012 * H, -eyeH * 0.45, 0.011 * H, 0, Math.PI * 2);
        g.arc(exL - 0.012 * H, -eyeH * 0.45, 0.011 * H, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 0.75;
        g.beginPath();
        g.arc(exR + 0.014 * H, eyeH * 0.4, 0.005 * H, 0, Math.PI * 2);
        g.arc(exL + 0.014 * H, eyeH * 0.4, 0.005 * H, 0, Math.PI * 2);
        g.fill();
        g.globalAlpha = 1;
      }
      // Ресницы: дуга над каждым глазом.
      g.strokeStyle = C('#241d2b');
      g.lineWidth = Math.max(1.2, lw * 1.1);
      g.beginPath();
      g.moveTo(exR - 0.044 * H, -eyeH * 0.75);
      g.quadraticCurveTo(exR, -eyeH * 1.5, exR + 0.044 * H, -eyeH * 0.7);
      g.moveTo(exL - 0.044 * H, -eyeH * 0.75);
      g.quadraticCurveTo(exL, -eyeH * 1.5, exL + 0.044 * H, -eyeH * 0.7);
      g.stroke();
    }
    if (pose.face.brow > 0.05) {
      g.strokeStyle = C(shade(st.hairColor, -0.25));
      g.lineWidth = Math.max(1, 0.012 * H);
      g.beginPath();
      g.moveTo(r * 0.16, -0.075 * H); g.lineTo(r * 0.52, -0.05 * H + 0.02 * H * pose.face.brow);
      g.moveTo(-r * 0.5, -0.05 * H + 0.02 * H * pose.face.brow); g.lineTo(-r * 0.14, -0.075 * H);
      g.stroke();
    }
    if (st.scar) {
      g.strokeStyle = C(shade(st.skin, -0.45));
      g.lineWidth = Math.max(1, 0.008 * H);
      g.beginPath();
      g.moveTo(-r * 0.5, -r * 0.35); g.lineTo(-r * 0.22, r * 0.3);
      g.moveTo(-r * 0.42, -r * 0.05); g.lineTo(-r * 0.18, -r * 0.12);
      g.stroke();
    }
    if (st.mask) {
      drawMask(g, H, st, r, C, ink, lw);
    } else {
      var mo = pose.face.mouth || 0;
      if (mo === 1) {
        g.fillStyle = C('#3a1620');
        g.beginPath();
        g.ellipse(r * 0.24, 0.06 * H, 0.02 * H, 0.026 * H, 0, 0, Math.PI * 2);
        g.fill();
      } else if (mo === 2) {
        g.fillStyle = C('#3a1620');
        g.fillRect(-0.034 * H, 0.045 * H, 0.145 * H, 0.028 * H);
        g.fillStyle = 'rgba(255,255,255,0.85)';
        g.fillRect(-0.03 * H, 0.048 * H, 0.125 * H, 0.01 * H);
      } else {
        g.strokeStyle = C(shade(st.skin, -0.55));
        g.lineWidth = Math.max(1, 0.009 * H);
        g.beginPath();
        g.arc(r * 0.24, 0.05 * H, 0.026 * H, 0.25, Math.PI - 0.6);
        g.stroke();
      }
    }
  }

  // ── костюм: плащ, мантия, шарф, убор, маска ───
  // Плащ — за спиной, низ качается от sway (скорость/состояние юнита).
  function drawCape(g, H, st, shL, shR, chest, sway, C, ink, lw) {
    var len = (st.boss ? 0.62 : st.skirt ? 0.5 : 0.42) * H;
    var wv = Math.max(-1, Math.min(1, sway || 0));
    g.beginPath();
    g.moveTo(shL[0], shL[1]);
    g.quadraticCurveTo(chest[0], chest[1] - 0.06 * H, shR[0], shR[1]);
    g.quadraticCurveTo(shR[0] - 0.05 * H, shR[1] + len * 0.5, shR[0] - 0.13 * H - wv * 0.09 * H, shR[1] + len);
    g.quadraticCurveTo((shR[0] + shL[0]) / 2 - 0.1 * H - wv * 0.12 * H, shL[1] + len + 0.06 * H, shL[0] - 0.11 * H - wv * 0.07 * H, shL[1] + len * 0.94);
    g.quadraticCurveTo(shL[0] - 0.04 * H, shL[1] + len * 0.4, shL[0], shL[1]);
    g.closePath();
    var cg = g.createLinearGradient(0, shL[1], 0, shL[1] + len);
    cg.addColorStop(0, C(mix(st.color, '#0a1024', 0.3)));
    cg.addColorStop(1, C(mix(st.color, '#0a1024', 0.62)));
    part(g, cg, ink, lw);
    // Складки ткани.
    g.save();
    g.globalAlpha = 0.22;
    g.strokeStyle = C('#0a1024');
    g.lineWidth = lw * 0.9;
    g.beginPath();
    g.moveTo(shL[0] + 0.03 * H, shL[1] + len * 0.3);
    g.quadraticCurveTo((shL[0] + shR[0]) / 2, shL[1] + len * 0.75, shR[0] - 0.05 * H - wv * 0.08 * H, shR[1] + len * 0.9);
    g.moveTo(shL[0] + 0.06 * H, shL[1] + len * 0.5);
    g.quadraticCurveTo((shL[0] + shR[0]) / 2 - 0.02 * H, shL[1] + len * 0.8, shL[0] + 0.02 * H - wv * 0.06 * H, shL[1] + len * 0.92);
    g.stroke();
    g.restore();
    g.save();
    g.globalAlpha = 0.3;
    g.fillStyle = C(st.accent);
    g.beginPath();
    g.moveTo(shL[0] + 0.02 * H, shL[1] + len * 0.25);
    g.quadraticCurveTo((shL[0] + shR[0]) / 2, shL[1] + len * 0.8, shR[0] - 0.06 * H, shR[1] + len * 0.3);
    g.quadraticCurveTo((shL[0] + shR[0]) / 2, shL[1] + len * 0.62, shL[0] + 0.02 * H, shL[1] + len * 0.25);
    g.closePath();
    g.fill();
    g.restore();
  }
  // Мантия: трапеция от таза до колена с accent-подгибом — маг/поддержка не
  // сливаются с «ногами в штанах» остальных ролей.
  function drawSkirt(g, H, st, pelvisY, C, ink, lw) {
    g.beginPath();
    g.moveTo(-0.1 * H, pelvisY - 0.03 * H);
    g.lineTo(0.1 * H, pelvisY - 0.03 * H);
    g.quadraticCurveTo(0.16 * H, pelvisY + 0.12 * H, 0.15 * H, pelvisY + 0.21 * H);
    g.quadraticCurveTo(0.05 * H, pelvisY + 0.18 * H, 0, pelvisY + 0.21 * H);
    g.quadraticCurveTo(-0.05 * H, pelvisY + 0.18 * H, -0.15 * H, pelvisY + 0.21 * H);
    g.quadraticCurveTo(-0.16 * H, pelvisY + 0.12 * H, -0.1 * H, pelvisY - 0.03 * H);
    g.closePath();
    var sg = g.createLinearGradient(0, pelvisY - 0.03 * H, 0, pelvisY + 0.21 * H);
    sg.addColorStop(0, C(mix(st.color, '#ffffff', 0.12)));
    sg.addColorStop(1, C(shade(st.color, -0.35)));
    part(g, sg, ink, lw);
    g.strokeStyle = C(st.accent);
    g.lineWidth = lw;
    g.beginPath();
    g.moveTo(-0.145 * H, pelvisY + 0.2 * H);
    g.quadraticCurveTo(0, pelvisY + 0.16 * H, 0.145 * H, pelvisY + 0.2 * H);
    g.stroke();
  }
  // Шарф: обмотка на шее + хвост, развевающийся назад.
  function drawScarf(g, H, st, chest, sway, C, ink, lw) {
    var wv = Math.max(-1, Math.min(1, sway || 0));
    g.fillStyle = C(st.accent);
    g.beginPath();
    g.moveTo(chest[0] - 0.07 * H, chest[1] + 0.01 * H);
    g.quadraticCurveTo(chest[0], chest[1] + 0.05 * H, chest[0] + 0.07 * H, chest[1] + 0.01 * H);
    g.quadraticCurveTo(chest[0], chest[1] - 0.02 * H, chest[0] - 0.07 * H, chest[1] + 0.01 * H);
    g.closePath();
    g.fill();
    if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.8; g.stroke(); }
    g.fillStyle = C(shade(st.accent, -0.15));
    g.beginPath();
    g.moveTo(chest[0] - 0.05 * H, chest[1] + 0.02 * H);
    g.quadraticCurveTo(chest[0] - 0.16 * H - wv * 0.06 * H, chest[1] + 0.06 * H, chest[0] - 0.19 * H - wv * 0.1 * H, chest[1] + 0.16 * H);
    g.lineTo(chest[0] - 0.13 * H - wv * 0.08 * H, chest[1] + 0.17 * H);
    g.quadraticCurveTo(chest[0] - 0.1 * H - wv * 0.04 * H, chest[1] + 0.08 * H, chest[0] - 0.02 * H, chest[1] + 0.04 * H);
    g.closePath();
    g.fill();
  }
  // Убор по фракции: рога/оклюисты-очки/leaf-ветка/нимб — над волосами.
  function drawHeadgear(g, H, st, r, C, ink, lw) {
    if (st.headgear === 'horns') {
      g.fillStyle = C(mix('#d8cfc0', st.accent, 0.15));
      g.beginPath();
      g.moveTo(-r * 0.5, -r * 0.75);
      g.quadraticCurveTo(-r * 1.05, -r * 1.0, -r * 0.95, -r * 1.5);
      g.quadraticCurveTo(-r * 0.62, -r * 1.1, -r * 0.28, -r * 0.92);
      g.closePath();
      g.moveTo(r * 0.5, -r * 0.75);
      g.quadraticCurveTo(r * 1.05, -r * 1.0, r * 0.95, -r * 1.5);
      g.quadraticCurveTo(r * 0.62, -r * 1.1, r * 0.28, -r * 0.92);
      g.closePath();
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
    } else if (st.headgear === 'goggles') {
      g.fillStyle = C('#2a2f3a');
      g.fillRect(-r * 0.85, -r * 0.52, r * 1.7, r * 0.26);
      for (var s = -1; s <= 1; s += 2) {
        g.beginPath();
        g.arc(s * r * 0.38, -r * 0.39, r * 0.24, 0, Math.PI * 2);
        part(g, C(mix(st.accent, '#ffffff', 0.25)), ink, lw);
      }
    } else if (st.headgear === 'halo') {
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = 0.85;
      g.strokeStyle = C(st.accent);
      g.lineWidth = Math.max(1.2, r * 0.12);
      g.beginPath();
      g.ellipse(0, -r * 1.45, r * 0.72, r * 0.2, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    } else if (st.headgear === 'leaf') {
      g.fillStyle = C('#4fae62');
      g.beginPath();
      g.ellipse(r * 0.55, -r * 0.95, r * 0.22, r * 0.1, -0.6, 0, Math.PI * 2);
      g.ellipse(r * 0.75, -r * 0.8, r * 0.18, r * 0.08, 0.4, 0, Math.PI * 2);
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw * 0.7; g.stroke(); }
    }
  }
  // Маска убийцы: ткань на нижней половине лица + ремешок.
  function drawMask(g, H, st, r, C, ink, lw) {
    g.beginPath();
    g.moveTo(-r * 0.72, r * 0.08);
    g.quadraticCurveTo(0, r * 0.34, r * 0.72, r * 0.08);
    g.quadraticCurveTo(r * 0.6, r * 0.78, 0, r * 0.92);
    g.quadraticCurveTo(-r * 0.6, r * 0.78, -r * 0.72, r * 0.08);
    g.closePath();
    part(g, C(shade(st.color, -0.35)), ink, lw);
    g.strokeStyle = C(st.accent);
    g.lineWidth = lw * 0.8;
    g.beginPath();
    g.moveTo(-r * 0.7, r * 0.1); g.lineTo(-r * 1.0, -r * 0.05);
    g.moveTo(r * 0.7, r * 0.1); g.lineTo(r * 1.0, -r * 0.05);
    g.stroke();
  }
  // Капюшон: оболочка над и за головой + подплечья-накидка.
  function drawHood(g, H, st, r, C, ink, lw) {
    g.fillStyle = C(shade(st.color, -0.28));
    g.beginPath();
    g.arc(-r * 0.12, -r * 0.18, r * 1.26, Math.PI * 0.66, Math.PI * 2.34);
    g.quadraticCurveTo(r * 1.05, r * 0.5, r * 0.66, r * 0.82);
    g.lineTo(-r * 0.8, r * 0.82);
    g.quadraticCurveTo(-r * 1.35, r * 0.3, -r * 1.18, -r * 0.3);
    g.closePath();
    g.fill();
    if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
  }

  function drawTorso(g, H, st, pose, C, ink, lw, q) {
    var w = 0.20 * H * st.build;
    var len = 0.17 * H;
    g.save();
    capsule(g, len, w);
    var tg = g.createLinearGradient(0, -len, 0, 0.02 * H);
    tg.addColorStop(0, C(mix(st.color, '#ffffff', 0.22)));
    tg.addColorStop(0.55, C(st.color));
    tg.addColorStop(1, C(shade(st.color, -0.32)));
    part(g, tg, ink, lw);
    if (q >= 0.8) {
      g.save();
      g.globalAlpha = 0.3;
      g.fillStyle = C(shade(st.color, -0.45));
      g.beginPath();
      g.moveTo(-w * 0.5, 0);
      g.lineTo(-w * 0.5, -len + w * 0.5);
      g.arc(0, -len + w * 0.5, w * 0.5, Math.PI, Math.PI * 1.5);
      g.closePath();
      g.fill();
      g.restore();
    }
    g.fillStyle = C(st.accent);
    g.fillRect(-w * 0.5, -0.032 * H, w, 0.026 * H);
    g.beginPath();
    g.arc(w * 0.14, -len * 0.62, 0.02 * H, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawArm(g, H, st, arm, side, hasWeapon, glow, C, ink, lw, q, w2) {
    var sleeve = side < 0 ? shade(st.color, -0.4) : shade(st.color, -0.18);
    g.save();
    g.rotate(-arm.sh);
    capsule(g, 0.125 * H, 0.056 * H * st.build);
    part(g, C(sleeve), side < 0 ? null : ink, lw);
    if (st.pauldrons) {
      g.fillStyle = C(shade(st.accent, -0.25));
      g.beginPath();
      g.arc(0, 0.005 * H, 0.045 * H * st.build, Math.PI, Math.PI * 2);
      g.fill();
      if (ink) { g.strokeStyle = ink; g.lineWidth = lw; g.stroke(); }
    }
    g.translate(0, 0.125 * H);
    g.rotate(-arm.el);
    capsule(g, 0.115 * H, 0.048 * H * st.build);
    part(g, C(st.skin), side < 0 ? null : ink, lw);
    g.translate(0, 0.115 * H);
    g.beginPath();
    g.arc(0, 0.008 * H, 0.026 * H, 0, Math.PI * 2);
    part(g, C(st.skin), side < 0 ? null : ink, lw);
    if (hasWeapon) {
      g.translate(0, 0.012 * H);
      g.rotate(-(w2 == null ? 0 : w2));
      drawWeapon(g, H, st, st.weapon, glow, C, ink, lw, q);
    } else if (side < 0 && st.weapon === 'sword+shield') {
      g.translate(0, 0.012 * H);
      // Щит в левой руке.
      g.beginPath();
      g.moveTo(-0.062 * H, -0.08 * H);
      g.lineTo(0.062 * H, -0.08 * H);
      g.lineTo(0.052 * H, 0.07 * H);
      g.lineTo(0, 0.15 * H);
      g.lineTo(-0.052 * H, 0.07 * H);
      g.closePath();
      part(g, C(mix('#cfd6df', st.color, 0.3)), ink, lw);
      g.fillStyle = C(st.accent);
      g.beginPath();
      g.arc(0, 0.0, 0.02 * H, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  /**
   * Рисует чиби-юнита. o: {style, input|pose, hpx, flash, wash, ghost, q}.
   * ghost: {color, alpha, dx} — силуэт-«послесвечение» (blink убийцы).
   */
  function drawBody(g, o) {
    var H = o.hpx;
    var st = o.style;
    var inp = o.input || {};
    var p = o.pose || pose(inp);
    var q = o.q == null ? 1 : o.q;
    var f = Math.max(o.flash || 0, o.wash || 0);
    function C(hex) { return flashCol(hex, f); }
    var capeSway = (p.hair.sway || 0) * 3 + (inp.state === 'run' ? -0.35 : inp.state === 'attack' ? 0.25 * (inp.tp || 0) : 0);
    var ghost = o.ghost;
    var ink = ghost ? null : C(mix(st.color, '#0c1226', 0.78));
    var lw = Math.max(1, 0.012 * H);
    var pelvisY = -0.44 * H;
    var aT = p.torso.rot;
    var sT = Math.sin(aT), cT = Math.cos(aT);
    function torsoPt(x, y) {
      return [x * cT - y * sT, pelvisY + p.torso.dy * H + x * sT + y * cT];
    }
    var chest = torsoPt(0, -0.17 * H);
    var shR = torsoPt(0.115 * H * st.build, -0.14 * H);
    var shL = torsoPt(-0.115 * H * st.build, -0.14 * H);
    var headB = torsoPt(0.012 * H, -0.225 * H);

    function silhouette(o2) {
      g.save();
      g.globalAlpha = o2.alpha;
      g.translate(o2.dx * H, 0);
      var keep = ink;
      ink = null;
      var keepC = C;
      C = function () { return o2.color; };
      drawAll();
      C = keepC;
      ink = keep;
      g.restore();
    }
    function drawAll() {
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.save();
      g.translate(p.root.dx * H, p.root.dy * H);
      g.scale(p.root.sx, p.root.sy);
      if (st.cape) drawCape(g, H, st, shL, shR, chest, capeSway, C, ink, lw);
      // Задняя рука и нога.
      g.save();
      g.translate(shL[0], shL[1]);
      drawArm(g, H, st, p.armL, -1, false, 0, C, ink, lw, q, 0);
      g.restore();
      drawLeg(g, H, st, p.legR, -0.062 * H * st.build, pelvisY + p.torso.dy * H, true, C, ink, lw);
      // Торс.
      g.save();
      g.translate(0, pelvisY + p.torso.dy * H);
      g.rotate(aT);
      drawTorso(g, H, st, p, C, ink, lw, q);
      g.restore();
      drawLeg(g, H, st, p.legL, 0.062 * H * st.build, pelvisY + p.torso.dy * H, false, C, ink, lw);
      if (st.skirt) drawSkirt(g, H, st, pelvisY + p.torso.dy * H, C, ink, lw);
      if (st.scarf) drawScarf(g, H, st, chest, capeSway, C, ink, lw);
      // Голова.
      g.save();
      g.translate(headB[0], headB[1]);
      g.rotate(aT * 0.35 + p.head.rot);
      g.translate(p.head.dx * H, p.head.dy * H);
      drawHead(g, H, st, p, C, ink, lw, q);
      g.restore();
      // Передняя рука с оружием.
      g.save();
      g.translate(shR[0], shR[1]);
      drawArm(g, H, st, p.armR, 1, st.weapon !== 'bow' || true, p.weapon.glow, C, ink, lw, q, p.weapon.rot);
      g.restore();
      g.restore();
    }
    if (ghost) silhouette(ghost);
    drawAll();
    // Шлейф-свош на ударе: две дуги по траектории клинка, как у MLA.
    if (!inp.reduced && q >= 0.8 && inp.state === 'attack') {
      var tpr = inp.tp || 0;
      if (tpr > 0.26 && tpr < 0.66) {
        var sw = smooth(seg(tpr, 0.26, 0.66));
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.translate(p.root.dx * H, p.root.dy * H);
        g.strokeStyle = C(mix(st.accent, '#ffffff', 0.3));
        g.lineCap = 'round';
        for (var ti = 0; ti < 2; ti++) {
          g.globalAlpha = (0.4 - ti * 0.16) * Math.sin(sw * Math.PI);
          g.lineWidth = (0.05 - ti * 0.018) * H;
          g.beginPath();
          g.arc(0.02 * H, -0.5 * H, (0.42 + ti * 0.07) * H, -1.5 + sw * 1.6, -0.2 + sw * 1.6);
          g.stroke();
        }
        g.restore();
      }
    }
  }

  return {
    VERSION: VERSION,
    STATES: STATES,
    HAIRS: HAIRS,
    styleFor: styleFor,
    pose: pose,
    drawBody: drawBody,
  };
});
