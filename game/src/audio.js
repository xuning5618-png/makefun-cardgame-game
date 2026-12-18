// Aetherbound Duels — WebAudio synth cues. No audio files, ever.
// Extension point: add a cue = one entry in CUES (a function of the
// helper object H: tone(freq, dur, type, gain, slideTo), noise(dur, gain, filterFreq)).
(function () {
  'use strict';
  var AB = window.AB || (window.AB = {});
  var ctx = null, master = null, muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    return true;
  }

  function tone(freq, dur, type, gain, slideTo, delay) {
    var t0 = ctx.currentTime + (delay || 0);
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.2, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function noise(dur, gain, filterFreq, delay) {
    var t0 = ctx.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq || 1200;
    var g = ctx.createGain();
    g.gain.setValueAtTime(gain || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  var H = { tone: tone, noise: noise };
  var CUES = {
    click: function () { tone(660, 0.07, 'triangle', 0.12, 520); },
    hover: function () { tone(880, 0.04, 'sine', 0.04); },
    draw: function () { noise(0.12, 0.10, 2600); tone(520, 0.09, 'triangle', 0.06, 760); },
    play: function () { noise(0.16, 0.16, 1800); tone(392, 0.16, 'triangle', 0.14, 587); },
    summon: function () { tone(262, 0.28, 'sawtooth', 0.07, 523); tone(523, 0.3, 'triangle', 0.12, 784, 0.06); noise(0.3, 0.06, 900); },
    attack: function () { noise(0.14, 0.2, 3000); tone(180, 0.14, 'square', 0.08, 90); },
    hit: function () { noise(0.18, 0.24, 900); tone(120, 0.2, 'sine', 0.26, 55); },
    shield: function () { tone(1180, 0.22, 'sine', 0.14, 1560); tone(1760, 0.18, 'sine', 0.08, null, 0.03); },
    death: function () { tone(330, 0.4, 'sawtooth', 0.09, 66); noise(0.4, 0.12, 600); },
    heal: function () { tone(523, 0.25, 'sine', 0.12); tone(659, 0.25, 'sine', 0.12, null, 0.09); tone(784, 0.35, 'sine', 0.12, null, 0.18); },
    freeze: function () { tone(1560, 0.3, 'sine', 0.10, 2090); noise(0.25, 0.05, 5200); },
    poison: function () { tone(220, 0.3, 'sine', 0.12, 147); tone(233, 0.3, 'sine', 0.08, 156, 0.05); },
    chain: function () { tone(784, 0.12, 'triangle', 0.14); tone(988, 0.12, 'triangle', 0.14, null, 0.07); tone(1319, 0.22, 'triangle', 0.16, null, 0.14); },
    energy: function () { tone(440, 0.18, 'sine', 0.10, 880); },
    turn: function () { tone(494, 0.16, 'triangle', 0.12); tone(740, 0.22, 'triangle', 0.12, null, 0.1); },
    error: function () { tone(196, 0.18, 'square', 0.07, 147); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.42, 'triangle', 0.16, null, i * 0.13); }); },
    lose: function () { [392, 330, 262, 196].forEach(function (f, i) { tone(f, 0.45, 'triangle', 0.14, null, i * 0.16); }); },
    draft: function () { tone(587, 0.2, 'triangle', 0.12); tone(880, 0.3, 'triangle', 0.12, null, 0.09); },
    power: function () { tone(349, 0.25, 'sawtooth', 0.06, 698); tone(698, 0.25, 'triangle', 0.12, 1047, 0.08); }
  };

  AB.Audio = {
    unlock: function () { ensure(); },
    play: function (name) {
      if (muted) return;
      if (!ensure()) return;
      var cue = CUES[name];
      if (cue) { try { cue(H); } catch (e) { /* audio must never break the game */ } }
    },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted: function () { return muted; }
  };
})();
