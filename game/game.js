/* NEON VOID — an original endless arcade space shooter.
   100% code-drawn visuals (canvas), 100% synthesized audio (WebAudio).
   No external assets, no network, plays fully offline. */
(function () {
  'use strict';

  /* ============================== setup ============================== */
  var W = 960, H = 640;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');
  var Audio = window.NV_Audio || null;

  /* Seeded RNG (deterministic for ?shot= / ?autotest= modes, random otherwise) */
  var _seed = (Math.random() * 1e9) | 0;
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  var R = mulberry32(_seed);
  function setSeed(s) { R = mulberry32(s >>> 0); }
  function rand(a, b) { return a + R() * (b - a); }
  function randi(a, b) { return Math.floor(rand(a, b + 1)); }
  function pick(arr) { return arr[Math.floor(R() * arr.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist2(ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }

  var params = new URLSearchParams(location.search);
  var SHOT = params.get('shot') || null;       // menu | play | boss | gameover
  var AUTOTEST = params.get('autotest') === '1';
  if (SHOT || AUTOTEST) setSeed(1337);

  /* ============================== storage ============================== */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  /* ============================== config ============================== */
  var DIFFS = {
    easy:   { label: 'EASY',   lives: 5, ehp: 0.8,  espd: 0.85, efire: 0.6,  scoreMul: 1 },
    normal: { label: 'NORMAL', lives: 3, ehp: 1.0,  espd: 1.0,  efire: 1.0,  scoreMul: 1 },
    hard:   { label: 'HARD',   lives: 2, ehp: 1.3,  espd: 1.2,  efire: 1.5,  scoreMul: 1.5 }
  };
  var POWERUP_TYPES = ['shield', 'spread', 'laser', 'rapid', 'bomb', 'magnet', 'life'];
  var POWERUP_INFO = {
    shield: { label: 'SHIELD',  color: '#1de9ff', sym: 'S' },
    spread: { label: 'SPREAD SHOT', color: '#ffd23f', sym: 'W' },
    laser:  { label: 'PIERCING LASER', color: '#ff2d95', sym: 'L' },
    rapid:  { label: 'RAPID FIRE', color: '#7bff5e', sym: 'R' },
    bomb:   { label: '+1 BOMB', color: '#ff9d00', sym: 'B' },
    magnet: { label: 'MAGNET', color: '#b98cff', sym: 'M' },
    life:   { label: '+1 LIFE', color: '#ff3355', sym: '+1' }
  };
  var ENEMY_DEFS = {
    drone:    { hp: 1,  spd: 70,  r: 16, score: 100, color: '#ff5e5e', fire: 0.25 },
    weaver:   { hp: 2,  spd: 95,  r: 17, score: 150, color: '#ffb02e', fire: 0.5 },
    tank:     { hp: 9,  spd: 34,  r: 30, score: 300, color: '#b98cff', fire: 1.0 },
    kamikaze: { hp: 1,  spd: 130, r: 15, score: 200, color: '#ff2d95', fire: 0 },
    boss:     { hp: 130, spd: 26, r: 62, score: 5000, color: '#ff3355', fire: 2.2 }
  };

  /* ============================== state ============================== */
  var G = {
    state: 'menu', // menu | playing | paused | gameover
    diff: 'normal',
    score: 0, hiScore: store.get('neonvoid_highscore', 0),
    topScores: store.get('neonvoid_topscores', []),
    wave: 0, lives: 3, bombs: 1,
    kills: 0, shotsFired: 0, shotsHit: 0, maxCombo: 0,
    combo: 0, comboTimer: 0, comboMul: 1,
    time: 0, playTime: 0, shake: 0, flash: 0,
    spawnQueue: [], spawnTimer: 0, waveState: 'idle', // idle | spawning | fighting | clear
    waveClearTimer: 0, banner: null, bannerTimer: 0,
    boss: null, bossWarn: 0,
    player: null, bullets: [], ebullets: [], enemies: [], parts: [], powerups: [], popups: [],
    stars: [], nebulae: [],
    keys: {}, mouse: { x: W / 2, y: H - 120, active: false, down: false, lastMove: -99 },
    touch: { active: false, x: W / 2, y: H - 120 },
    newRecord: false, muted: false
  };

  function newPlayer() {
    return {
      x: W / 2, y: H - 110, vx: 0, vy: 0, r: 14, speed: 360,
      fireTimer: 0, invuln: 0, shield: false, shieldHp: 0,
      spread: 0, laserTimer: 0, rapidTimer: 0, magnetTimer: 0,
      alive: true, engineT: 0, tilt: 0
    };
  }

  /* starfield + nebulae, generated with code */
  function initBackground() {
    G.stars = [];
    for (var i = 0; i < 150; i++) {
      G.stars.push({ x: rand(0, W), y: rand(0, H), z: pick([0.25, 0.5, 1]), s: rand(0.6, 2.2), tw: rand(0, 6.28) });
    }
    G.nebulae = [];
    var cols = ['#7b2fff', '#ff2d95', '#1de9ff', '#0d5bff'];
    for (var j = 0; j < 5; j++) {
      G.nebulae.push({ x: rand(0, W), y: rand(0, H), r: rand(140, 260), c: pick(cols), a: rand(0.05, 0.10) });
    }
  }
  initBackground();

  /* ============================== DOM helpers ============================== */
  function $(id) { return document.getElementById(id); }
  var menuEl = $('menu'), pauseEl = $('pause'), overEl = $('gameover'), toastEl = $('toast');
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
  }
  function showOnly(el) {
    menuEl.classList.add('hidden'); pauseEl.classList.add('hidden'); overEl.classList.add('hidden');
    if (el) el.classList.remove('hidden');
  }
  function refreshMenuScores() {
    $('highscore-line').textContent = G.hiScore > 0 ? 'HIGH SCORE: ' + G.hiScore.toLocaleString() : 'NO HIGH SCORE YET — BE THE FIRST';
    var ts = G.topScores.slice(0, 5);
    $('topscores').innerHTML = ts.length
      ? 'TOP RUNS &nbsp;·&nbsp; ' + ts.map(function (s, i) { return (i + 1) + '. ' + s.score.toLocaleString() + ' (W' + s.wave + ')'; }).join(' &nbsp;·&nbsp; ')
      : '';
  }

  /* ============================== audio glue ============================== */
  function sfx(name) { if (Audio && !G.muted) { try { Audio[name] && Audio[name](); } catch (e) {} } }
  function setMusicIntensity(v) { if (Audio) Audio.intensity = v; }

  /* ============================== game flow ============================== */
  function startGame(diff) {
    G.diff = diff || G.diff;
    var d = DIFFS[G.diff];
    G.state = 'playing';
    G.score = 0; G.wave = 0; G.lives = d.lives; G.bombs = 1;
    G.kills = 0; G.shotsFired = 0; G.shotsHit = 0; G.maxCombo = 0;
    G.combo = 0; G.comboTimer = 0; G.comboMul = 1;
    G.playTime = 0; G.shake = 0; G.flash = 0;
    G.bullets = []; G.ebullets = []; G.enemies = []; G.parts = []; G.powerups = []; G.popups = [];
    G.boss = null; G.bossWarn = 0; G.newRecord = false;
    G.player = newPlayer();
    G.waveState = 'idle'; G.spawnQueue = []; G.waveClearTimer = 0;
    showOnly(null);
    setMusicIntensity(1);
    nextWave();
  }

  function nextWave() {
    G.wave++;
    var d = DIFFS[G.diff];
    var q = [];
    if (G.wave % 5 === 0) {
      // BOSS WAVE: boss + escort drones
      q.push({ type: 'boss', delay: 1.2 });
      var escorts = 4 + Math.floor(G.wave / 5);
      for (var e = 0; e < escorts; e++) q.push({ type: pick(['drone', 'weaver']), delay: 2 + e * 1.6 });
      setBanner('WARNING — CAPITAL SHIP INBOUND', '#ff3355', 2.6);
      G.bossWarn = 2.6;
      sfx('bossAlarm');
    } else {
      var count = 6 + G.wave * 2;
      for (var i = 0; i < count; i++) {
        var roll = R();
        var type = 'drone';
        if (G.wave >= 2 && roll < 0.30) type = 'weaver';
        else if (G.wave >= 3 && roll < 0.45) type = 'kamikaze';
        else if (G.wave >= 4 && roll < 0.62) type = 'tank';
        q.push({ type: type, delay: 0.4 + i * Math.max(0.35, 1.1 - G.wave * 0.05) });
      }
      setBanner('WAVE ' + G.wave + waveSubtitle(), '#1de9ff', 2.0);
    }
    G.spawnQueue = q; G.spawnTimer = 0; G.waveState = 'spawning';
  }
  function waveSubtitle() {
    if (G.wave % 5 === 0) return ' — BOSS';
    if (G.wave === 1) return ' — DRONES INBOUND';
    if (G.wave === 2) return ' — WEAVERS INBOUND';
    if (G.wave === 3) return ' — KAMIKAZES INBOUND';
    if (G.wave === 4) return ' — TANKS INBOUND';
    return ' — THE VOID DEEPENS';
  }
  function setBanner(text, color, dur) { G.banner = { text: text, color: color || '#fff' }; G.bannerTimer = dur || 2; }

  function gameOver() {
    G.state = 'gameover';
    G.banner = null; G.bannerTimer = 0; // never bleed a wave banner through the overlay
    setMusicIntensity(0);
    sfx('gameOver');
    explode(G.player.x, G.player.y, '#1de9ff', 60);
    G.player.alive = false;
    var acc = G.shotsFired > 0 ? Math.round(100 * G.shotsHit / G.shotsFired) : 0;
    G.newRecord = G.score > G.hiScore && G.score > 0;
    if (G.newRecord) {
      G.hiScore = G.score;
      store.set('neonvoid_highscore', G.hiScore);
    }
    var entry = { score: G.score, wave: G.wave, date: new Date().toISOString().slice(0, 10) };
    G.topScores.push(entry);
    G.topScores.sort(function (a, b) { return b.score - a.score; });
    G.topScores = G.topScores.slice(0, 5);
    store.set('neonvoid_topscores', G.topScores);
    $('final-stats').innerHTML =
      'FINAL SCORE &nbsp;<b>' + G.score.toLocaleString() + '</b><br>' +
      'WAVE REACHED &nbsp;<b>' + G.wave + '</b> &nbsp;·&nbsp; KILLS &nbsp;<b>' + G.kills + '</b><br>' +
      'MAX COMBO &nbsp;<b>x' + G.maxCombo + '</b> &nbsp;·&nbsp; ACCURACY &nbsp;<b>' + acc + '%</b><br>' +
      'TIME SURVIVED &nbsp;<b>' + fmtTime(G.playTime) + '</b> &nbsp;·&nbsp; HIGH SCORE &nbsp;<b>' + G.hiScore.toLocaleString() + '</b>';
    $('new-record').classList.toggle('hidden', !G.newRecord);
    showOnly(overEl);
  }
  function fmtTime(s) {
    var m = Math.floor(s / 60), ss = Math.floor(s % 60);
    return m + ':' + (ss < 10 ? '0' : '') + ss;
  }
  function quitToMenu() {
    G.state = 'menu';
    setMusicIntensity(0);
    refreshMenuScores();
    showOnly(menuEl);
  }

  /* ============================== spawning ============================== */
  function spawnEnemy(type, x) {
    var d = DIFFS[G.diff], def = ENEMY_DEFS[type];
    var hp = Math.round(def.hp * d.ehp * (1 + (G.wave - 1) * 0.06));
    var e = {
      type: type, x: x !== undefined ? x : rand(40, W - 40), y: -40,
      vx: 0, vy: def.spd * d.espd * rand(0.9, 1.15), r: def.r,
      hp: hp, maxHp: hp, score: def.score, color: def.color,
      fireRate: def.fire * d.efire, fireTimer: rand(1, 2.5),
      t: rand(0, 6.28), baseX: 0, flash: 0, entered: false
    };
    e.baseX = e.x;
    if (type === 'boss') {
      e.y = -90; e.vy = 30; e.x = W / 2; e.baseX = W / 2;
      G.boss = e;
    }
    G.enemies.push(e);
    return e;
  }

  function dropPowerup(x, y, forceType) {
    var type = forceType;
    if (!type) {
      var roll = R();
      if (roll < 0.02) type = 'life';
      else type = pick(['shield', 'spread', 'laser', 'rapid', 'bomb', 'magnet', 'spread', 'rapid']);
    }
    G.powerups.push({ x: x, y: y, type: type, vy: 55, t: rand(0, 6.28), r: 15 });
  }

  /* ============================== combat ============================== */
  function firePlayer() {
    var p = G.player;
    if (!p || !p.alive) return;
    var n = 1 + p.spread * 2; // spread 0->1, 1->3, 2->5 shots
    var dmg = p.laserTimer > 0 ? 2 : 1;
    var speed = -680;
    for (var i = 0; i < n; i++) {
      var off = (i - (n - 1) / 2) * 0.14;
      G.bullets.push({
        x: p.x, y: p.y - 20, vx: Math.sin(off) * 620, vy: Math.cos(off) * speed,
        r: p.laserTimer > 0 ? 5 : 3, dmg: dmg, pierce: p.laserTimer > 0, laser: p.laserTimer > 0
      });
    }
    G.shotsFired += n;
    sfx('shoot');
  }

  function fireEnemy(e) {
    var p = G.player;
    var spd = 200 + G.wave * 6;
    function shot(vx, vy) {
      G.ebullets.push({ x: e.x, y: e.y + e.r * 0.6, vx: vx, vy: vy, r: 5, dmg: 1 });
    }
    if (e.type === 'tank') {
      shot(-90, spd * 0.9); shot(0, spd); shot(90, spd * 0.9);
    } else if (e.type === 'boss') {
      var mode = Math.floor(e.t) % 3;
      if (mode === 0) { // radial burst
        for (var k = 0; k < 10; k++) {
          var a = (k / 10) * Math.PI * 2;
          shot(Math.cos(a) * spd * 0.7, Math.abs(Math.sin(a)) * spd * 0.7 + 60);
        }
      } else if (mode === 1) { // aimed spread at player
        var dx = p.x - e.x, dy = p.y - e.y, dl = Math.hypot(dx, dy) || 1;
        for (var j = -1; j <= 1; j++) {
          var base = Math.atan2(dy, dx) + j * 0.18;
          shot(Math.cos(base) * spd, Math.sin(base) * spd);
        }
      } else { // side fans
        shot(-160, spd * 0.8); shot(160, spd * 0.8); shot(0, spd * 1.1);
      }
    } else {
      var dx2 = p.x - e.x, dy2 = p.y - e.y, dl2 = Math.hypot(dx2, dy2) || 1;
      shot(dx2 / dl2 * spd, dy2 / dl2 * spd);
    }
    sfx('enemyShoot');
  }

  function explode(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = rand(0, Math.PI * 2), sp = rand(40, 320);
      G.parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: rand(0.3, 0.9), maxLife: 0.9, size: rand(1.5, 4.5), color: color,
        drag: 0.92, spark: R() < 0.4
      });
    }
    G.shake = Math.min(14, G.shake + (n > 30 ? 7 : 3));
  }

  function addPopup(x, y, text, color) {
    G.popups.push({ x: x, y: y, text: text, color: color || '#fff', life: 1, maxLife: 1 });
  }

  function killEnemy(e, idx) {
    var mult = G.comboMul;
    var pts = Math.round(e.score * mult * DIFFS[G.diff].scoreMul);
    G.score += pts;
    G.kills++;
    G.combo++; G.comboTimer = 2.5;
    G.comboMul = Math.min(8, 1 + Math.floor(G.combo / 5));
    if (G.comboMul > G.maxCombo) G.maxCombo = G.comboMul;
    addPopup(e.x, e.y, '+' + pts.toLocaleString(), '#ffd23f');
    if (G.combo > 0 && G.combo % 10 === 0) {
      setBanner(comboName() + ' — x' + G.comboMul + ' MULTIPLIER', '#ffd23f', 1.6);
      toast(comboName() + '! Combo x' + G.comboMul);
    }
    explode(e.x, e.y, e.color, e.type === 'boss' ? 90 : e.type === 'tank' ? 40 : 22);
    sfx('explosion');
    if (e.type === 'boss') {
      G.boss = null;
      G.score += 1000 * G.wave;
      setBanner('CAPITAL SHIP DESTROYED! +' + (1000 * G.wave).toLocaleString() + ' BONUS', '#ffd23f', 2.5);
      G.flash = 0.5;
      dropPowerup(e.x - 60, e.y, 'life');
      dropPowerup(e.x, e.y, 'bomb');
      dropPowerup(e.x + 60, e.y, 'shield');
      setMusicIntensity(1);
    } else {
      var chance = e.type === 'tank' ? 0.45 : 0.12;
      if (R() < chance) dropPowerup(e.x, e.y);
    }
    G.enemies.splice(idx, 1);
  }
  function comboName() {
    if (G.combo >= 40) return 'VOID LEGEND';
    if (G.combo >= 25) return 'UNSTOPPABLE';
    if (G.combo >= 15) return 'RAMPAGE';
    return 'HOT STREAK';
  }

  function damagePlayer() {
    var p = G.player;
    if (!p || !p.alive || p.invuln > 0) return;
    if (p.shield) {
      p.shield = false; p.shieldHp = 0; p.invuln = 1.2;
      explode(p.x, p.y, '#1de9ff', 26);
      sfx('hit');
      toast('SHIELD DOWN!');
      return;
    }
    G.lives--;
    G.combo = 0; G.comboMul = 1; G.comboTimer = 0;
    p.spread = Math.max(0, p.spread - 1);
    p.laserTimer = 0; p.rapidTimer = 0;
    explode(p.x, p.y, '#ff5e5e', 46);
    G.shake = 14; G.flash = 0.35;
    sfx('hit');
    if (G.lives <= 0) { gameOver(); return; }
    p.invuln = 2.2;
    toast('SHIP HIT! ' + G.lives + (G.lives === 1 ? ' LIFE' : ' LIVES') + ' LEFT');
  }

  function useBomb() {
    var p = G.player;
    if (G.state !== 'playing' || !p || !p.alive || G.bombs <= 0) return;
    G.bombs--;
    G.flash = 0.7; G.shake = 16;
    sfx('bomb');
    // damage all enemies heavily, clear bullets
    for (var i = G.enemies.length - 1; i >= 0; i--) {
      var e = G.enemies[i];
      if (e.type === 'boss') { e.hp -= 60; e.flash = 0.3; }
      else killEnemy(e, i);
    }
    G.ebullets = [];
    for (var j = 0; j < 40; j++) {
      var a = rand(0, Math.PI * 2);
      G.parts.push({ x: p.x, y: p.y, vx: Math.cos(a) * rand(200, 500), vy: Math.sin(a) * rand(200, 500), life: 0.8, maxLife: 0.8, size: rand(2, 5), color: pick(['#ffd23f', '#ff9d00', '#fff']), drag: 0.94, spark: true });
    }
    toast('VOID BOMB!');
  }

  function applyPowerup(type) {
    var p = G.player;
    var info = POWERUP_INFO[type];
    if (type === 'shield') { p.shield = true; p.shieldHp = 1; }
    else if (type === 'spread') { p.spread = Math.min(2, p.spread + 1); }
    else if (type === 'laser') { p.laserTimer = 12; }
    else if (type === 'rapid') { p.rapidTimer = 12; }
    else if (type === 'bomb') { G.bombs = Math.min(5, G.bombs + 1); }
    else if (type === 'magnet') { p.magnetTimer = 12; }
    else if (type === 'life') { G.lives = Math.min(9, G.lives + 1); }
    toast('POWER-UP: ' + info.label);
    addPopup(p.x, p.y - 30, info.label, info.color);
    sfx('powerup');
  }

  /* ============================== update ============================== */
  function step(dt) {
    G.time += dt;
    // background always animates
    for (var s = 0; s < G.stars.length; s++) {
      var st = G.stars[s];
      st.y += st.z * 26 * dt;
      st.tw += dt * 2;
      if (st.y > H) { st.y = -2; st.x = rand(0, W); }
    }
    if (G.bannerTimer > 0) G.bannerTimer -= dt;
    if (G.flash > 0) G.flash -= dt * 1.4;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 26);
    if (G.state !== 'playing') return;

    G.playTime += dt;
    var p = G.player;
    if (!p) return;

    /* --- timers --- */
    if (p.invuln > 0) p.invuln -= dt;
    if (p.laserTimer > 0) p.laserTimer -= dt;
    if (p.rapidTimer > 0) p.rapidTimer -= dt;
    if (p.magnetTimer > 0) p.magnetTimer -= dt;
    if (G.comboTimer > 0) { G.comboTimer -= dt; if (G.comboTimer <= 0) { G.combo = 0; G.comboMul = 1; } }
    if (G.bossWarn > 0) G.bossWarn -= dt;

    /* --- player movement: keyboard, mouse-follow, touch-drag --- */
    var kx = 0, ky = 0;
    if (G.keys['arrowleft'] || G.keys['a']) kx -= 1;
    if (G.keys['arrowright'] || G.keys['d']) kx += 1;
    if (G.keys['arrowup'] || G.keys['w']) ky -= 1;
    if (G.keys['arrowdown'] || G.keys['s']) ky += 1;
    if (kx || ky) {
      var kl = Math.hypot(kx, ky) || 1;
      p.x = clamp(p.x + (kx / kl) * p.speed * dt, 20, W - 20);
      p.y = clamp(p.y + (ky / kl) * p.speed * dt, 20, H - 20);
      p.tilt = clamp((kx / kl) * 0.35, -0.35, 0.35);
      G.mouse.active = false;
    } else if (G.touch.active) {
      p.x = clamp(p.x + (G.touch.x - p.x) * Math.min(1, dt * 14), 20, W - 20);
      p.y = clamp(p.y + (G.touch.y - p.y) * Math.min(1, dt * 14), 20, H - 20);
      p.tilt = clamp((G.touch.x - p.x) * 0.002, -0.35, 0.35);
    } else if (G.mouse.active && G.time - G.mouse.lastMove < 3) {
      p.x = clamp(p.x + (G.mouse.x - p.x) * Math.min(1, dt * 12), 20, W - 20);
      p.y = clamp(p.y + (G.mouse.y - p.y) * Math.min(1, dt * 12), 20, H - 20);
      p.tilt = clamp((G.mouse.x - p.x) * 0.002, -0.35, 0.35);
    } else {
      p.tilt *= 0.9;
    }
    p.engineT += dt;

    /* --- auto-fire --- */
    p.fireTimer -= dt;
    var rate = p.rapidTimer > 0 ? 0.07 : 0.13;
    if (p.fireTimer <= 0 && p.alive) { firePlayer(); p.fireTimer = rate; }

    /* --- wave spawning --- */
    if (G.waveState === 'spawning') {
      G.spawnTimer += dt;
      while (G.spawnQueue.length && G.spawnQueue[0].delay <= G.spawnTimer) {
        var item = G.spawnQueue.shift();
        spawnEnemy(item.type);
      }
      if (!G.spawnQueue.length) G.waveState = 'fighting';
    } else if (G.waveState === 'fighting') {
      if (!G.enemies.length) {
        G.waveState = 'clear';
        G.waveClearTimer = 2.4;
        var bonus = 250 * G.wave;
        G.score += bonus;
        setBanner('WAVE ' + G.wave + ' CLEAR!  +' + bonus.toLocaleString() + ' BONUS', '#7bff5e', 2.2);
        sfx('waveClear');
      }
    } else if (G.waveState === 'clear') {
      G.waveClearTimer -= dt;
      if (G.waveClearTimer <= 0) nextWave();
    }

    /* --- enemies --- */
    for (var i = G.enemies.length - 1; i >= 0; i--) {
      var e = G.enemies[i];
      e.t += dt;
      if (e.flash > 0) e.flash -= dt;
      if (e.type === 'drone') {
        e.y += e.vy * dt;
        e.x += Math.sin(e.t * 1.5) * 22 * dt;
      } else if (e.type === 'weaver') {
        e.y += e.vy * dt;
        e.x = e.baseX + Math.sin(e.t * 2.6) * 110;
      } else if (e.type === 'tank') {
        e.y += e.vy * dt;
        if (e.y > 130) e.y = 130 + Math.sin(e.t * 0.7) * 14;
        e.x += Math.sin(e.t * 0.9) * 18 * dt;
      } else if (e.type === 'kamikaze') {
        var dx = p.x - e.x, dy = p.y - e.y, dl = Math.hypot(dx, dy) || 1;
        var sp = e.vy * (1 + e.t * 0.25);
        e.x += (dx / dl) * sp * dt;
        e.y += (dy / dl) * sp * dt;
        if (R() < dt * 6) G.parts.push({ x: e.x, y: e.y, vx: rand(-20, 20), vy: rand(20, 60), life: 0.3, maxLife: 0.3, size: 2, color: '#ff2d95', drag: 1, spark: true });
      } else if (e.type === 'boss') {
        if (e.y < 110) { e.y += e.vy * dt; }
        else {
          e.x = W / 2 + Math.sin(e.t * 0.55) * 300;
          e.y = 110 + Math.sin(e.t * 1.1) * 22;
        }
        // spawn escort drones occasionally
        if (e.t % 7 < dt && G.enemies.length < 10) spawnEnemy('drone');
      }
      e.x = clamp(e.x, e.r, W - e.r);
      // enemy fire
      e.fireTimer -= dt;
      if (e.fireTimer <= 0 && e.y > 0 && e.y < H * 0.75 && p.alive) {
        fireEnemy(e);
        e.fireTimer = rand(1.2, 2.6) / Math.max(0.4, e.fireRate);
      }
      // off-screen cleanup (non-boss)
      if (e.type !== 'boss' && e.y > H + 60) { G.enemies.splice(i, 1); continue; }
      // collision with player
      if (p.alive && p.invuln <= 0 && dist2(e.x, e.y, p.x, p.y) < (e.r + p.r) * (e.r + p.r) * 0.8) {
        if (e.type === 'kamikaze') { killEnemy(e, i); damagePlayer(); }
        else if (e.type === 'boss') { damagePlayer(); }
        else { killEnemy(e, i); damagePlayer(); }
        continue;
      }
    }

    /* --- player bullets --- */
    for (var b = G.bullets.length - 1; b >= 0; b--) {
      var bl = G.bullets[b];
      bl.x += bl.vx * dt; bl.y += bl.vy * dt;
      if (bl.y < -20 || bl.x < -20 || bl.x > W + 20) { G.bullets.splice(b, 1); continue; }
      var hitSomething = false;
      for (var ei = G.enemies.length - 1; ei >= 0; ei--) {
        var en = G.enemies[ei];
        var rr = en.r + bl.r;
        if (dist2(bl.x, bl.y, en.x, en.y) < rr * rr) {
          en.hp -= bl.dmg; en.flash = 0.09;
          G.shotsHit++;
          explode(bl.x, bl.y, '#ffd23f', 3);
          if (en.hp <= 0) killEnemy(en, ei);
          if (!bl.pierce) { hitSomething = true; }
          break;
        }
      }
      if (hitSomething) G.bullets.splice(b, 1);
    }

    /* --- enemy bullets --- */
    for (var eb = G.ebullets.length - 1; eb >= 0; eb--) {
      var ebl = G.ebullets[eb];
      ebl.x += ebl.vx * dt; ebl.y += ebl.vy * dt;
      if (ebl.y > H + 20 || ebl.y < -20 || ebl.x < -20 || ebl.x > W + 20) { G.ebullets.splice(eb, 1); continue; }
      if (p.alive && p.invuln <= 0 && dist2(ebl.x, ebl.y, p.x, p.y) < (ebl.r + p.r * 0.8) * (ebl.r + p.r * 0.8)) {
        G.ebullets.splice(eb, 1);
        damagePlayer();
      }
    }

    /* --- power-ups --- */
    for (var pu = G.powerups.length - 1; pu >= 0; pu--) {
      var pw = G.powerups[pu];
      pw.t += dt;
      if (p.magnetTimer > 0 && p.alive) {
        var mdx = p.x - pw.x, mdy = p.y - pw.y, mdl = Math.hypot(mdx, mdy) || 1;
        if (mdl < 280) { pw.x += (mdx / mdl) * 420 * dt; pw.y += (mdy / mdl) * 420 * dt; }
      }
      pw.y += pw.vy * dt;
      pw.x += Math.sin(pw.t * 3) * 20 * dt;
      if (pw.y > H + 20) { G.powerups.splice(pu, 1); continue; }
      if (p.alive && dist2(pw.x, pw.y, p.x, p.y) < (pw.r + p.r + 6) * (pw.r + p.r + 6)) {
        applyPowerup(pw.type);
        explode(pw.x, pw.y, POWERUP_INFO[pw.type].color, 14);
        G.powerups.splice(pu, 1);
      }
    }

    /* --- particles & popups --- */
    for (var pt = G.parts.length - 1; pt >= 0; pt--) {
      var pa = G.parts[pt];
      pa.life -= dt;
      if (pa.life <= 0) { G.parts.splice(pt, 1); continue; }
      pa.x += pa.vx * dt; pa.y += pa.vy * dt;
      pa.vx *= pa.drag; pa.vy *= pa.drag;
    }
    for (var pp = G.popups.length - 1; pp >= 0; pp--) {
      var po = G.popups[pp];
      po.life -= dt * 0.9; po.y -= 42 * dt;
      if (po.life <= 0) G.popups.splice(pp, 1);
    }
    // engine trail
    if (p.alive && R() < dt * 40) {
      G.parts.push({ x: p.x + rand(-3, 3), y: p.y + 16, vx: rand(-12, 12), vy: rand(90, 160), life: 0.35, maxLife: 0.35, size: rand(1.5, 3), color: pick(['#1de9ff', '#ff9d00', '#7bff5e']), drag: 0.98, spark: false });
    }
    if (Audio) Audio.intensity = G.boss ? 2 : 1;
  }

  /* ============================== render ============================== */
  function drawShip(x, y, scale, tilt, color, glow) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(tilt || 0); ctx.scale(scale, scale);
    ctx.shadowColor = glow || color; ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(6, 8); ctx.lineTo(0, 13); ctx.lineTo(-6, 8); ctx.lineTo(-13, 12);
    ctx.closePath();
    ctx.fillStyle = '#0a1030'; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = color; ctx.stroke();
    // cockpit
    ctx.beginPath(); ctx.arc(0, -4, 4, 0, Math.PI * 2);
    ctx.fillStyle = color; ctx.fill();
    // wings
    ctx.beginPath(); ctx.moveTo(-13, 12); ctx.lineTo(-20, 18); ctx.lineTo(-8, 14); ctx.closePath();
    ctx.moveTo(13, 12); ctx.lineTo(20, 18); ctx.lineTo(8, 14); ctx.closePath();
    ctx.fillStyle = color; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    var c = e.flash > 0 ? '#ffffff' : e.color;
    ctx.shadowColor = e.color; ctx.shadowBlur = 12;
    ctx.lineWidth = 2; ctx.strokeStyle = c; ctx.fillStyle = '#0a0a20';
    if (e.type === 'drone') {
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-11, -11, 22, 22); ctx.strokeRect(-11, -11, 22, 22);
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath(); ctx.arc(0, 0, 5, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill();
    } else if (e.type === 'weaver') {
      ctx.beginPath();
      ctx.moveTo(0, 16); ctx.lineTo(18, -10); ctx.lineTo(0, -4); ctx.lineTo(-18, -10);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 2, 4, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill();
    } else if (e.type === 'tank') {
      ctx.beginPath();
      for (var k = 0; k < 6; k++) {
        var a = (k / 6) * Math.PI * 2 + Math.PI / 6;
        var px = Math.cos(a) * 28, py = Math.sin(a) * 28;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, Math.PI * 2); ctx.fillStyle = '#1a1030'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fillStyle = c; ctx.fill();
      // hp arc
      ctx.beginPath(); ctx.arc(0, 0, 34, -Math.PI / 2, -Math.PI / 2 + (e.hp / e.maxHp) * Math.PI * 2);
      ctx.strokeStyle = c; ctx.lineWidth = 3; ctx.stroke();
    } else if (e.type === 'kamikaze') {
      var blink = (Math.floor(e.t * 12) % 2 === 0);
      ctx.rotate(Math.atan2(G.player ? G.player.y - e.y : 1, G.player ? G.player.x - e.x : 0) + Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, -18); ctx.lineTo(12, 10); ctx.lineTo(4, 6); ctx.lineTo(0, 14); ctx.lineTo(-4, 6); ctx.lineTo(-12, 10);
      ctx.closePath();
      ctx.fillStyle = blink ? '#ff2d95' : '#3a0a20'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    } else if (e.type === 'boss') {
      // capital ship: wide hull, twin wings, core
      ctx.beginPath();
      ctx.moveTo(0, 34); ctx.lineTo(58, 10); ctx.lineTo(72, -22); ctx.lineTo(30, -30);
      ctx.lineTo(0, -44); ctx.lineTo(-30, -30); ctx.lineTo(-72, -22); ctx.lineTo(-58, 10);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -6, 18, 0, Math.PI * 2);
      ctx.fillStyle = '#1a0a20'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, -6, 9 + Math.sin(e.t * 4) * 2, 0, Math.PI * 2);
      ctx.fillStyle = c; ctx.fill();
      // turrets
      ctx.fillStyle = c;
      ctx.fillRect(-52, -8, 10, 10); ctx.fillRect(42, -8, 10, 10);
      ctx.fillRect(-14, 22, 8, 8); ctx.fillRect(6, 22, 8, 8);
    }
    ctx.restore();
  }

  function render() {
    ctx.save();
    // screen shake
    if (G.shake > 0) ctx.translate(rand(-G.shake, G.shake) * 0.5, rand(-G.shake, G.shake) * 0.5);
    // background
    ctx.fillStyle = '#050514'; ctx.fillRect(-20, -20, W + 40, H + 40);
    for (var n = 0; n < G.nebulae.length; n++) {
      var nb = G.nebulae[n];
      var grad = ctx.createRadialGradient(nb.x, nb.y, 0, nb.x, nb.y, nb.r);
      grad.addColorStop(0, nb.c + '22'); grad.addColorStop(1, 'transparent');
      ctx.globalAlpha = nb.a * 10;
      ctx.fillStyle = grad;
      ctx.fillRect(nb.x - nb.r, nb.y - nb.r, nb.r * 2, nb.r * 2);
      ctx.globalAlpha = 1;
    }
    for (var s = 0; s < G.stars.length; s++) {
      var st = G.stars[s];
      ctx.globalAlpha = 0.35 + 0.65 * Math.abs(Math.sin(st.tw));
      ctx.fillStyle = st.z > 0.7 ? '#ffffff' : '#9fd8ff';
      ctx.fillRect(st.x, st.y, st.s, st.s * (st.z > 0.7 ? 3 : 1.4));
    }
    ctx.globalAlpha = 1;

    if (G.state === 'menu') {
      // attract mode: drifting enemies behind the menu overlay
      renderAttract();
      ctx.restore();
      drawVignette();
      return;
    }

    // power-ups
    for (var pu = 0; pu < G.powerups.length; pu++) {
      var pw = G.powerups[pu], info = POWERUP_INFO[pw.type];
      ctx.save();
      ctx.translate(pw.x, pw.y);
      ctx.shadowColor = info.color; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(8,10,34,0.9)'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = info.color; ctx.stroke();
      ctx.fillStyle = info.color;
      ctx.font = 'bold 13px Consolas, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(info.sym, 0, 1);
      ctx.restore();
    }

    // enemies
    for (var ei = 0; ei < G.enemies.length; ei++) drawEnemy(G.enemies[ei]);

    // enemy bullets (glowing orbs)
    for (var eb = 0; eb < G.ebullets.length; eb++) {
      var ebl = G.ebullets[eb];
      ctx.save();
      ctx.shadowColor = '#ff3355'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(ebl.x, ebl.y, ebl.r, 0, Math.PI * 2);
      ctx.fillStyle = '#ff5e7a'; ctx.fill();
      ctx.beginPath(); ctx.arc(ebl.x, ebl.y, 2.4, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.restore();
    }

    // player bullets
    for (var b = 0; b < G.bullets.length; b++) {
      var bl = G.bullets[b];
      ctx.save();
      if (bl.laser) {
        ctx.shadowColor = '#ff2d95'; ctx.shadowBlur = 12;
        ctx.strokeStyle = '#ff2d95'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(bl.x, bl.y + 12); ctx.lineTo(bl.x, bl.y - 12); ctx.stroke();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(bl.x, bl.y + 12); ctx.lineTo(bl.x, bl.y - 12); ctx.stroke();
      } else {
        ctx.shadowColor = '#1de9ff'; ctx.shadowBlur = 10;
        ctx.fillStyle = '#aef6ff';
        ctx.beginPath(); ctx.arc(bl.x, bl.y, bl.r + 1, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#1de9ff';
        ctx.fillRect(bl.x - 1, bl.y, 2, 10);
      }
      ctx.restore();
    }

    // player
    var p = G.player;
    if (p && p.alive && G.state !== 'gameover') {
      var flicker = p.invuln > 0 && Math.floor(G.time * 14) % 2 === 0;
      if (!flicker) {
        // engine flame
        var fl = 12 + Math.sin(p.engineT * 30) * 5;
        ctx.save();
        ctx.translate(p.x, p.y + 14);
        ctx.shadowColor = '#ff9d00'; ctx.shadowBlur = 12;
        ctx.beginPath(); ctx.moveTo(-5, 0); ctx.lineTo(0, fl); ctx.lineTo(5, 0); ctx.closePath();
        ctx.fillStyle = '#ff9d00'; ctx.fill();
        ctx.restore();
        drawShip(p.x, p.y, 1, p.tilt, '#1de9ff');
        if (p.shield) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.globalAlpha = 0.55 + Math.sin(G.time * 5) * 0.15;
          ctx.shadowColor = '#1de9ff'; ctx.shadowBlur = 16;
          ctx.beginPath(); ctx.arc(0, 0, 30, 0, Math.PI * 2);
          ctx.strokeStyle = '#1de9ff'; ctx.lineWidth = 2; ctx.stroke();
          ctx.restore();
        }
        // weapon timers ring
        if (p.laserTimer > 0 || p.rapidTimer > 0 || p.magnetTimer > 0) {
          ctx.save();
          ctx.font = 'bold 10px Consolas, monospace'; ctx.textAlign = 'center';
          var labels = [];
          if (p.laserTimer > 0) labels.push('LASER ' + Math.ceil(p.laserTimer) + 's');
          if (p.rapidTimer > 0) labels.push('RAPID ' + Math.ceil(p.rapidTimer) + 's');
          if (p.magnetTimer > 0) labels.push('MAGNET ' + Math.ceil(p.magnetTimer) + 's');
          ctx.fillStyle = '#ffd23f';
          ctx.fillText(labels.join('  '), p.x, p.y + 46);
          ctx.restore();
        }
      }
    }

    // particles
    for (var pt = 0; pt < G.parts.length; pt++) {
      var pa = G.parts[pt];
      ctx.save();
      ctx.globalAlpha = Math.max(0, pa.life / pa.maxLife);
      if (pa.spark) {
        ctx.strokeStyle = pa.color; ctx.lineWidth = 1.5; ctx.shadowColor = pa.color; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pa.x - pa.vx * 0.03, pa.y - pa.vy * 0.03); ctx.stroke();
      } else {
        ctx.fillStyle = pa.color; ctx.shadowColor = pa.color; ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.arc(pa.x, pa.y, pa.size, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // score popups
    ctx.save();
    ctx.font = 'bold 14px Consolas, monospace'; ctx.textAlign = 'center';
    for (var pp = 0; pp < G.popups.length; pp++) {
      var po = G.popups[pp];
      ctx.globalAlpha = Math.max(0, po.life / po.maxLife);
      ctx.fillStyle = po.color;
      ctx.fillText(po.text, po.x, po.y);
    }
    ctx.restore();

    // flash
    if (G.flash > 0) {
      ctx.fillStyle = 'rgba(255,255,255,' + Math.min(0.55, G.flash) + ')';
      ctx.fillRect(-20, -20, W + 40, H + 40);
    }

    drawHUD();
    if (G.banner && G.bannerTimer > 0) drawBanner();
    ctx.restore();
    drawVignette();
  }

  function renderAttract() {
    // slow-drifting demo ships behind the menu
    var t = G.time;
    drawShip(W * 0.22 + Math.sin(t * 0.4) * 30, H * 0.72, 1.1, Math.sin(t * 0.4) * 0.2, '#1de9ff');
    var demo = [
      { type: 'drone', x: W * 0.78, y: 150 + Math.sin(t * 0.8) * 20, t: t, flash: 0, color: '#ff5e5e', r: 16, hp: 1, maxHp: 1 },
      { type: 'weaver', x: W * 0.62, y: 210 + Math.sin(t * 1.1) * 26, t: t, flash: 0, color: '#ffb02e', r: 17, hp: 2, maxHp: 2 },
      { type: 'tank', x: W * 0.85, y: 300 + Math.sin(t * 0.5) * 12, t: t, flash: 0, color: '#b98cff', r: 30, hp: 9, maxHp: 9 }
    ];
    for (var i = 0; i < demo.length; i++) drawEnemy(demo[i]);
  }

  function drawVignette() {
    var g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, H * 0.85);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }

  function drawHUD() {
    ctx.save();
    ctx.textBaseline = 'top';
    // top bar background
    ctx.fillStyle = 'rgba(3,3,16,0.55)';
    ctx.fillRect(0, 0, W, 56);
    ctx.strokeStyle = 'rgba(29,233,255,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, 56); ctx.lineTo(W, 56); ctx.stroke();

    // lives (top-left) as mini ships
    ctx.fillStyle = '#8fb7ff'; ctx.font = 'bold 11px Consolas, monospace'; ctx.textAlign = 'left';
    ctx.fillText('LIVES', 14, 8);
    for (var i = 0; i < Math.max(0, G.lives); i++) drawShip(30 + i * 26, 34, 0.62, 0, '#1de9ff');
    // shield indicator
    if (G.player && G.player.shield) {
      ctx.fillStyle = '#1de9ff'; ctx.font = 'bold 12px Consolas, monospace';
      ctx.fillText('SHIELD ON', 14, 44);
    }

    // score (top-center)
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd23f'; ctx.font = 'bold 24px Consolas, monospace';
    ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = 10;
    ctx.fillText(G.score.toLocaleString(), W / 2, 6);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#8fb7ff'; ctx.font = '11px Consolas, monospace';
    ctx.fillText('HI ' + Math.max(G.hiScore, G.score).toLocaleString() + '   ·   ' + DIFFS[G.diff].label, W / 2, 36);

    // wave + bombs (top-right)
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1de9ff'; ctx.font = 'bold 18px Consolas, monospace';
    ctx.fillText('WAVE ' + G.wave, W - 14, 6);
    ctx.fillStyle = '#ff9d00'; ctx.font = 'bold 13px Consolas, monospace';
    ctx.fillText('BOMBS ' + '●'.repeat(Math.max(0, G.bombs)) + '○'.repeat(Math.max(0, 5 - G.bombs)) + '  [SPACE]', W - 14, 30);

    // combo meter (below top bar, right side)
    if (G.combo >= 3) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ff2d95'; ctx.font = 'bold 16px Consolas, monospace';
      ctx.shadowColor = '#ff2d95'; ctx.shadowBlur = 8;
      ctx.fillText('COMBO x' + G.comboMul + '  (' + G.combo + ' KILLS)', W - 14, 66);
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,45,149,0.4)';
      ctx.fillRect(W - 214, 88, 200 * (G.comboTimer / 2.5), 5);
    }

    // boss health bar
    if (G.boss && G.boss.hp > 0) {
      var bw = 420, bx = (W - bw) / 2, by = 62;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ff3355'; ctx.font = 'bold 13px Consolas, monospace';
      ctx.fillText('⚠ CAPITAL SHIP ⚠', W / 2, by - 2);
      ctx.fillStyle = 'rgba(255,51,85,0.25)';
      ctx.fillRect(bx, by + 16, bw, 12);
      ctx.fillStyle = '#ff3355';
      ctx.fillRect(bx, by + 16, bw * Math.max(0, G.boss.hp / G.boss.maxHp), 12);
      ctx.strokeStyle = '#ff8ba0'; ctx.lineWidth = 1;
      ctx.strokeRect(bx, by + 16, bw, 12);
    }

    // weapon level (bottom-left)
    if (G.player) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#8fb7ff'; ctx.font = 'bold 12px Consolas, monospace';
      var wname = G.player.laserTimer > 0 ? 'LASER' : (G.player.spread === 2 ? 'SPREAD MAX' : G.player.spread === 1 ? 'SPREAD II' : 'BLASTER');
      ctx.fillText('WEAPON: ' + wname + (G.player.rapidTimer > 0 ? ' + RAPID' : ''), 14, H - 22);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#5f7fb8';
      ctx.fillText('P pause · M mute · SPACE bomb', W - 14, H - 22);
    }
    ctx.restore();
  }

  function drawBanner() {
    ctx.save();
    ctx.globalAlpha = Math.min(1, G.bannerTimer * 2);
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px Consolas, monospace';
    ctx.shadowColor = G.banner.color; ctx.shadowBlur = 18;
    ctx.fillStyle = G.banner.color;
    ctx.fillText(G.banner.text, W / 2, H * 0.32);
    ctx.restore();
  }

  /* ============================== input ============================== */
  function canvasPos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
  }
  window.addEventListener('keydown', function (e) {
    var k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].indexOf(k) >= 0) e.preventDefault();
    G.keys[k] = true;
    if (Audio) Audio.init();
    if (k === 'p' || k === 'escape') togglePause();
    else if (k === 'm') { G.muted = Audio ? Audio.toggleMute() : !G.muted; toast(G.muted ? 'SOUND OFF' : 'SOUND ON'); }
    else if (k === ' ' || k === 'b') useBomb();
    else if (k === 'r') {
      if (G.state === 'playing' || G.state === 'paused' || G.state === 'gameover') startGame();
    } else if (k === 'enter') {
      if (G.state === 'menu') startGame();
      else if (G.state === 'gameover') startGame();
    } else if (k === '1' || k === '2' || k === '3') {
      if (G.state === 'menu') {
        G.diff = k === '1' ? 'easy' : k === '2' ? 'normal' : 'hard';
        syncDiffButtons();
      }
    }
  });
  window.addEventListener('keyup', function (e) { G.keys[e.key.toLowerCase()] = false; });
  canvas.addEventListener('mousemove', function (e) {
    var pos = canvasPos(e);
    G.mouse.x = pos.x; G.mouse.y = pos.y; G.mouse.active = true; G.mouse.lastMove = G.time;
  });
  canvas.addEventListener('mousedown', function (e) {
    if (Audio) Audio.init();
    G.mouse.down = true;
    var pos = canvasPos(e);
    G.mouse.x = pos.x; G.mouse.y = pos.y; G.mouse.active = true; G.mouse.lastMove = G.time;
  });
  window.addEventListener('mouseup', function () { G.mouse.down = false; });
  canvas.addEventListener('touchstart', function (e) {
    e.preventDefault();
    if (Audio) Audio.init();
    var t = e.touches[0], pos = canvasPos(t);
    G.touch.active = true; G.touch.x = pos.x; G.touch.y = pos.y;
  }, { passive: false });
  canvas.addEventListener('touchmove', function (e) {
    e.preventDefault();
    var t = e.touches[0], pos = canvasPos(t);
    G.touch.x = pos.x; G.touch.y = pos.y;
  }, { passive: false });
  canvas.addEventListener('touchend', function (e) { e.preventDefault(); G.touch.active = false; }, { passive: false });

  function togglePause() {
    if (G.state === 'playing') {
      G.state = 'paused';
      var acc = G.shotsFired > 0 ? Math.round(100 * G.shotsHit / G.shotsFired) : 0;
      $('pause-stats').innerHTML =
        'SCORE &nbsp;<b>' + G.score.toLocaleString() + '</b> &nbsp;·&nbsp; WAVE &nbsp;<b>' + G.wave + '</b><br>' +
        'KILLS &nbsp;<b>' + G.kills + '</b> &nbsp;·&nbsp; ACCURACY &nbsp;<b>' + acc + '%</b> &nbsp;·&nbsp; TIME &nbsp;<b>' + fmtTime(G.playTime) + '</b>';
      showOnly(pauseEl);
    } else if (G.state === 'paused') {
      G.state = 'playing';
      showOnly(null);
    }
  }

  /* menu buttons */
  function syncDiffButtons() {
    var btns = document.querySelectorAll('.diff-btn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('selected', btns[i].getAttribute('data-diff') === G.diff);
  }
  var diffBtns = document.querySelectorAll('.diff-btn');
  for (var i = 0; i < diffBtns.length; i++) {
    diffBtns[i].addEventListener('click', function () {
      G.diff = this.getAttribute('data-diff');
      syncDiffButtons();
      if (Audio) { Audio.init(); Audio.click(); }
    });
  }
  $('btn-start').addEventListener('click', function () { if (Audio) Audio.init(); sfx('click'); startGame(); });
  $('btn-resume').addEventListener('click', function () { sfx('click'); togglePause(); });
  $('btn-restart-pause').addEventListener('click', function () { sfx('click'); startGame(); });
  $('btn-quit-pause').addEventListener('click', function () { sfx('click'); quitToMenu(); });
  $('btn-again').addEventListener('click', function () { sfx('click'); startGame(); });
  $('btn-menu').addEventListener('click', function () { sfx('click'); quitToMenu(); });

  /* ============================== main loop ============================== */
  var lastT = 0;
  function loop(ts) {
    var dt = Math.min(0.033, (ts - lastT) / 1000 || 0.016);
    lastT = ts;
    step(dt);
    render();
    requestAnimationFrame(loop);
  }

  /* ============================== shot / autotest hooks ============================== */
  function setupShot(mode) {
    if (mode === 'menu') {
      // attract mode: stay on the title screen, do NOT start a game
      quitToMenu();
      G.hiScore = 48200; // show a populated leaderboard line in the shot
      G.topScores = [
        { score: 48200, wave: 5, date: '2026-12-02' },
        { score: 27450, wave: 7, date: '2026-12-01' },
        { score: 12900, wave: 3, date: '2026-12-01' }
      ];
      refreshMenuScores();
      step(0.5);
      render();
      return;
    }
    startGame('normal');
    if (mode === 'play') {
      G.score = 12500; G.wave = 3; G.kills = 87; G.combo = 12; G.comboMul = 3; G.comboTimer = 2.0; G.maxCombo = 4;
      G.bombs = 3; G.lives = 3;
      G.player.shield = true;
      G.player.spread = 1; G.player.laserTimer = 6; G.player.rapidTimer = 4;
      G.player.x = W / 2; G.player.y = H - 130;
      G.spawnQueue = []; G.waveState = 'fighting';
      G.enemies = [];
      spawnEnemy('drone', 200); spawnEnemy('weaver', 420); spawnEnemy('tank', 620); spawnEnemy('kamikaze', 780); spawnEnemy('drone', 90);
      G.enemies.forEach(function (e) { e.y = rand(90, 260); });
      for (var i = 0; i < 6; i++) G.bullets.push({ x: W / 2 + (i - 2.5) * 26, y: H - 200 - i * 40, vx: 0, vy: -620, r: 3, dmg: 1, pierce: false, laser: false });
      G.bullets.push({ x: W / 2 - 40, y: H - 320, vx: 0, vy: -620, r: 5, dmg: 2, pierce: true, laser: true });
      G.ebullets.push({ x: 300, y: 300, vx: 40, vy: 200, r: 5, dmg: 1 });
      G.ebullets.push({ x: 660, y: 260, vx: -30, vy: 220, r: 5, dmg: 1 });
      dropPowerup(520, 330, 'spread'); dropPowerup(300, 420, 'shield');
      explode(700, 180, '#ff5e5e', 26); explode(180, 300, '#ffb02e', 18);
      addPopup(700, 150, '+300', '#ffd23f');
      setBanner('WAVE 3 — KAMIKAZES INBOUND', '#1de9ff', 2.0);
    } else if (mode === 'boss') {
      G.score = 48200; G.wave = 5; G.kills = 214; G.combo = 8; G.comboMul = 2; G.comboTimer = 1.8;
      G.bombs = 2; G.lives = 2;
      G.player.spread = 2; G.player.x = W / 2 - 60; G.player.y = H - 120;
      G.spawnQueue = []; G.waveState = 'fighting';
      G.enemies = [];
      var boss = spawnEnemy('boss');
      boss.y = 110; boss.hp = Math.round(boss.maxHp * 0.58);
      spawnEnemy('drone', 220); spawnEnemy('drone', 740);
      G.enemies.forEach(function (e) { if (e.type !== 'boss') e.y = rand(80, 180); });
      for (var j = 0; j < 9; j++) G.bullets.push({ x: W / 2 - 60 + (j - 4) * 18, y: H - 200 - j * 26, vx: 0, vy: -620, r: 3, dmg: 1, pierce: false, laser: false });
      for (var k = 0; k < 8; k++) {
        var a = (k / 8) * Math.PI * 2;
        G.ebullets.push({ x: W / 2 + Math.cos(a) * 90, y: 200 + Math.sin(a) * 60, vx: Math.cos(a) * 140, vy: Math.abs(Math.sin(a)) * 180 + 60, r: 5, dmg: 1 });
      }
      explode(W / 2 + 120, 240, '#ff3355', 20);
      setBanner('WARNING — CAPITAL SHIP INBOUND', '#ff3355', 2.0);
      setMusicIntensity(2);
    } else if (mode === 'gameover') {
      G.score = 27450; G.wave = 7; G.kills = 163; G.maxCombo = 6;
      G.shotsFired = 1200; G.shotsHit = 780; G.playTime = 342;
      G.lives = 0;
      gameOver();
    }
    // one immediate render so headless screenshots capture the scene
    step(0.016);
    render();
  }

  function runAutotest() {
    var res = { version: 1, ok: false, phases: [] };
    try {
      // Phase 1: scripted 60s playthrough, ship follows a moving target
      startGame('normal');
      var frames = 0, died = false;
      for (var i = 0; i < 3600; i++) {
        var t = i / 60;
        G.mouse.active = true;
        G.mouse.x = W / 2 + Math.sin(t * 1.1) * 300;
        G.mouse.y = H - 120 + Math.sin(t * 0.7) * 120;
        G.mouse.lastMove = G.time;
        step(1 / 60);
        frames++;
        if (G.state === 'gameover') { died = true; break; }
      }
      res.phases.push({ name: 'play60s', frames: frames, state: G.state, score: G.score, kills: G.kills, wave: G.wave, lives: G.lives, shotsFired: G.shotsFired, shotsHit: G.shotsHit, died: died, enemiesAlive: G.enemies.length, bullets: G.bullets.length });
      var playOk = G.score > 0 && G.kills > 0 && G.shotsFired > 0 && G.shotsHit > 0 && G.wave >= 1;
      res.phases.push({ name: 'play_asserts', scorePositive: G.score > 0, killsPositive: G.kills > 0, hitsPositive: G.shotsHit > 0, waveAdvanced: G.wave >= 1, pass: playOk });

      // Phase 2: force damage until game over is reachable
      if (G.state !== 'gameover') {
        G.lives = 1; G.player.invuln = 0; G.player.shield = false;
        damagePlayer();
      }
      res.phases.push({ name: 'gameover', state: G.state, finalScore: G.score, pass: G.state === 'gameover' });

      // Phase 3: restart works
      startGame('normal');
      step(1 / 60);
      res.phases.push({ name: 'restart', state: G.state, score: G.score, lives: G.lives, wave: G.wave, pass: G.state === 'playing' && G.score === 0 && G.wave === 1 });

      // Phase 4: bomb works
      G.bombs = 2;
      spawnEnemy('drone', 300); spawnEnemy('drone', 500);
      var before = G.enemies.length;
      useBomb();
      step(1 / 60);
      res.phases.push({ name: 'bomb', enemiesBefore: before, enemiesAfter: G.enemies.length, bombsLeft: G.bombs, pass: G.bombs === 1 && G.enemies.length < before });

      // Phase 5: power-up pickup works (reset spread first: phase 1 may have picked one up;
      // also neutralise phase-1 mouse-follow so the ship stays on the drop)
      G.mouse.active = false; G.touch.active = false;
      G.player.x = W / 2; G.player.y = H - 120;
      G.player.spread = 0;
      var puBefore = G.player.spread;
      dropPowerup(G.player.x, G.player.y - 5, 'spread');
      var puCount = G.powerups.length;
      step(1 / 60);
      res.phases.push({ name: 'powerup', spreadBefore: puBefore, spreadAfter: G.player.spread, consumed: G.powerups.length < puCount, pass: G.player.spread === puBefore + 1 && G.powerups.length < puCount });

      // Phase 6: pause / resume
      togglePause();
      var pausedState = G.state;
      togglePause();
      res.phases.push({ name: 'pause', pausedState: pausedState, resumedState: G.state, pass: pausedState === 'paused' && G.state === 'playing' });

      res.ok = res.phases.every(function (ph) { return ph.pass !== false; });
    } catch (err) {
      res.error = String(err && err.stack || err);
    }
    var div = document.createElement('div');
    div.id = 'autotest';
    div.textContent = JSON.stringify(res);
    document.body.appendChild(div);
    document.title = 'AUTOTEST ' + (res.ok ? 'PASS' : 'FAIL');
    return res;
  }

  /* ============================== boot ============================== */
  refreshMenuScores();
  showOnly(menuEl);
  if (AUTOTEST) {
    runAutotest();
    render();
  } else if (SHOT) {
    setupShot(SHOT);
  }
  requestAnimationFrame(loop);

  // expose for debugging / testing
  window.NV = { G: G, startGame: startGame, runAutotest: runAutotest, setupShot: setupShot };
})();
