/* NEON VOID — 100% synthesized audio via WebAudio. No audio files, no downloads. */
(function () {
  'use strict';

  var AudioSys = {
    ctx: null, master: null, musicBus: null, sfxBus: null,
    muted: false, musicOn: true, started: false,
    noiseBuf: null, musicTimer: null, step: 0, nextStepTime: 0,
    bpm: 132, intensity: 0, // 0 menu, 1 normal, 2 boss/high wave

    init: function () {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.master = this.ctx.createGain(); this.master.gain.value = 0.55;
        this.master.connect(this.ctx.destination);
        this.musicBus = this.ctx.createGain(); this.musicBus.gain.value = 0.5;
        this.musicBus.connect(this.master);
        this.sfxBus = this.ctx.createGain(); this.sfxBus.gain.value = 0.9;
        this.sfxBus.connect(this.master);
        // white-noise buffer for explosions / hats
        var len = this.ctx.sampleRate * 1;
        this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        var d = this.noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        this.started = true;
        this.startMusic();
      } catch (e) { /* audio unavailable: game still plays silently */ }
    },

    setMuted: function (m) {
      this.muted = m;
      if (this.master) this.master.gain.value = m ? 0 : 0.55;
    },
    toggleMute: function () { this.setMuted(!this.muted); return this.muted; },

    /* ---------- tiny synth helpers ---------- */
    osc: function (type, freq, t0, dur, vol, dest, slideTo) {
      if (!this.ctx) return;
      var o = this.ctx.createOscillator(), g = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(dest || this.sfxBus);
      o.start(t0); o.stop(t0 + dur + 0.02);
    },
    noise: function (t0, dur, vol, filterFreq, type, dest) {
      if (!this.ctx) return;
      var src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
      var f = this.ctx.createBiquadFilter(); f.type = type || 'lowpass';
      f.frequency.setValueAtTime(filterFreq || 1200, t0);
      f.frequency.exponentialRampToValueAtTime(120, t0 + dur);
      var g = this.ctx.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(dest || this.sfxBus);
      src.start(t0); src.stop(t0 + dur + 0.02);
    },

    /* ---------- SFX ---------- */
    shoot: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime;
      this.osc('square', 880, t, 0.07, 0.10, this.sfxBus, 320);
    },
    enemyShoot: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime;
      this.osc('sawtooth', 300, t, 0.12, 0.05, this.sfxBus, 140);
    },
    explosion: function (big) {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime;
      this.noise(t, big ? 0.7 : 0.35, big ? 0.5 : 0.28, big ? 900 : 1600);
      this.osc('sine', big ? 160 : 220, t, big ? 0.5 : 0.25, 0.4, this.sfxBus, 40);
    },
    hit: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime;
      this.noise(t, 0.25, 0.35, 700);
      this.osc('sawtooth', 180, t, 0.3, 0.3, this.sfxBus, 50);
    },
    powerup: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime, notes = [523, 659, 784, 1047];
      for (var i = 0; i < notes.length; i++)
        this.osc('triangle', notes[i], t + i * 0.06, 0.16, 0.18, this.sfxBus);
    },
    bomb: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime;
      this.noise(t, 1.0, 0.5, 2400, 'lowpass');
      this.osc('sine', 90, t, 0.9, 0.5, this.sfxBus, 28);
      this.osc('square', 1200, t, 0.3, 0.08, this.sfxBus, 100);
    },
    waveClear: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime, notes = [392, 523, 659, 784];
      for (var i = 0; i < notes.length; i++)
        this.osc('triangle', notes[i], t + i * 0.09, 0.22, 0.2, this.sfxBus);
    },
    bossAlarm: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime;
      for (var i = 0; i < 3; i++) {
        this.osc('sawtooth', 440, t + i * 0.28, 0.22, 0.14, this.sfxBus, 440);
        this.osc('sawtooth', 466, t + i * 0.28, 0.22, 0.14, this.sfxBus, 466);
      }
    },
    gameOver: function () {
      if (!this.ctx || this.muted) return;
      var t = this.ctx.currentTime, notes = [392, 311, 262, 196];
      for (var i = 0; i < notes.length; i++)
        this.osc('triangle', notes[i], t + i * 0.22, 0.4, 0.22, this.sfxBus);
    },
    click: function () {
      if (!this.ctx || this.muted) return;
      this.osc('sine', 660, this.ctx.currentTime, 0.06, 0.15, this.sfxBus, 990);
    },

    /* ---------- MUSIC: 16-step sequencer, A-minor synthwave ---------- */
    startMusic: function () {
      if (!this.ctx || this.musicTimer) return;
      this.step = 0;
      this.nextStepTime = this.ctx.currentTime + 0.1;
      var self = this;
      this.musicTimer = setInterval(function () { self.scheduleMusic(); }, 25);
    },
    scheduleMusic: function () {
      if (!this.ctx) return;
      var stepDur = 60 / this.bpm / 4; // 16th notes
      while (this.nextStepTime < this.ctx.currentTime + 0.15) {
        this.playStep(this.step, this.nextStepTime, stepDur);
        this.nextStepTime += stepDur;
        this.step = (this.step + 1) % 64; // 4 bars of 16
      }
    },
    playStep: function (s, t, stepDur) {
      if (this.muted) return;
      var bar = Math.floor(s / 16), st = s % 16;
      // Bassline (A minor): roots A1, F1, C2, G1 across 4 bars
      var roots = [55, 43.65, 65.41, 49];
      var bassPat = [0, -1, 0, -1, 0, -1, 12, -1, 0, -1, 0, -1, 7, -1, 10, -1];
      var b = bassPat[st];
      if (b >= 0) {
        var f = roots[bar] * Math.pow(2, b / 12);
        this.osc('sawtooth', f, t, stepDur * 1.8, 0.16, this.musicBus);
        this.osc('square', f / 2, t, stepDur * 1.8, 0.10, this.musicBus);
      }
      // Kick on quarters, hat on off-8ths
      if (st % 4 === 0) this.osc('sine', 150, t, 0.12, 0.5, this.musicBus, 40);
      if (st % 4 === 2) this.noise(t, 0.04, 0.06, 8000, 'highpass', this.musicBus);
      // Lead arp (bars 3-4, and always when intensity 2)
      if (this.intensity >= 1 && (bar >= 2 || this.intensity >= 2)) {
        var arp = [220, 261.63, 329.63, 440, 523.25, 440, 329.63, 261.63];
        var n = arp[(st * 2 + bar) % arp.length];
        if (st % 2 === 0) this.osc('triangle', n * 2, t, stepDur * 1.4, 0.05, this.musicBus);
      }
      // Pad at bar starts
      if (st === 0) {
        var chord = [220, 261.63, 329.63];
        for (var i = 0; i < chord.length; i++)
          this.osc('sine', chord[i], t, stepDur * 16, 0.03, this.musicBus);
      }
    }
  };

  window.NV_Audio = AudioSys;
})();
