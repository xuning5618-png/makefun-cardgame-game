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

  function noise(dur, gain, filterFreq, delay, slideTo, filterType) {
    var t0 = ctx.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    var src = ctx.createBufferSource(); src.buffer = buf;
    var f = ctx.createBiquadFilter(); f.type = filterType || 'lowpass';
    f.frequency.setValueAtTime(filterFreq || 1200, t0);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
    if (filterType === 'bandpass') f.Q.value = 1.4;
    var g = ctx.createGain();
    g.gain.setValueAtTime(gain || 0.2, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0);
  }

  // Layered-cue helpers: a sub thump under a bright transient reads as
  // "impact" far better than either alone; chords give win/heal warmth.
  function thump(freq, dur, gain, delay) {
    tone(freq, dur, 'sine', gain, Math.max(34, freq * 0.42), delay || 0);
    tone(freq * 2.02, dur * 0.5, 'triangle', gain * 0.28, freq, delay || 0);
  }
  function chord(freqs, dur, gain, delay, type) {
    freqs.forEach(function (f, i) { tone(f, dur, type || 'triangle', gain, null, (delay || 0) + i * 0.012); });
  }
  function sparkle(base, count, delay) {
    for (var i = 0; i < count; i++) {
      tone(base * Math.pow(1.335, i), 0.16, 'sine', 0.055, null, (delay || 0) + i * 0.045);
    }
  }
  var H = { tone: tone, noise: noise, thump: thump, chord: chord, sparkle: sparkle };
  var CUES = {
    click: function () { tone(660, 0.07, 'triangle', 0.12, 520); },
    hover: function () { tone(880, 0.04, 'sine', 0.04); },
    draw: function () { noise(0.12, 0.10, 2600, 0, 4200, 'bandpass'); tone(520, 0.09, 'triangle', 0.06, 760); },
    // Card leaves the hand: paper whoosh + soft landing thump + shimmer.
    play: function () {
      noise(0.20, 0.15, 700, 0, 3200, 'bandpass');
      thump(210, 0.16, 0.13, 0.07);
      tone(392, 0.16, 'triangle', 0.12, 587, 0.03);
      sparkle(1175, 2, 0.10);
    },
    summon: function (h, level) {
      thump(98, 0.42, 0.24);
      tone(262, 0.32, 'sawtooth', 0.06, 523);
      chord([523, 659, 784], 0.34, 0.085, 0.07);
      noise(0.34, 0.07, 500, 0, 2400, 'bandpass');
      if (level > 0) sparkle(880 * Math.pow(1.122, level), 3, 0.12);
    },
    // Swing: rising whoosh only — the impact lands in `hit`.
    attack: function () {
      noise(0.16, 0.22, 600, 0, 3800, 'bandpass');
      tone(320, 0.13, 'sawtooth', 0.035, 140);
    },
    hit: function (h, level) {
      var big = Math.min(4, level || 0);
      thump(135 - big * 9, 0.24 + big * 0.03, 0.30);
      noise(0.16, 0.22, 1500, 0, 320);
      tone(740, 0.07, 'square', 0.045, 420); // metallic edge
      if (big >= 3) chord([196, 294], 0.3, 0.09, 0.02, 'sawtooth');
    },
    shield: function () {
      tone(1180, 0.24, 'sine', 0.14, 1560); tone(1760, 0.2, 'sine', 0.08, null, 0.03);
      tone(2349, 0.16, 'sine', 0.05, null, 0.06); thump(392, 0.14, 0.08);
    },
    death: function () {
      tone(330, 0.45, 'sawtooth', 0.09, 66);
      noise(0.5, 0.13, 2600, 0, 240, 'bandpass'); // dissolving upward sweep, reversed feel
      thump(82, 0.4, 0.16, 0.05);
      sparkle(1568, 2, 0.16);
    },
    heal: function () {
      chord([523, 659, 784], 0.4, 0.075);
      [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.3, 'sine', 0.09, null, i * 0.09); });
      noise(0.4, 0.03, 3400, 0, 5200, 'bandpass');
    },
    freeze: function () {
      tone(1560, 0.32, 'sine', 0.10, 2090); tone(2093, 0.26, 'sine', 0.06, 2637, 0.05);
      noise(0.28, 0.06, 5200, 0, 7000, 'highpass');
    },
    poison: function () {
      tone(220, 0.32, 'sine', 0.12, 147); tone(233, 0.32, 'sine', 0.08, 156, 0.05);
      noise(0.3, 0.05, 900, 0, 420, 'bandpass');
    },
    // Chain pitch climbs a whole tone per link and gains a note, so a
    // x4 chain literally sounds higher and denser than a x2.
    chain: function (h, level) {
      var link = Math.max(2, Math.min(6, level || 2));
      var lift = Math.pow(1.122, link - 2);
      var steps = [784, 988, 1319, 1568, 2093];
      for (var i = 0; i < Math.min(steps.length, link + 1); i++) {
        tone(steps[i] * lift, 0.20, 'triangle', 0.15, null, i * 0.065);
        tone(steps[i] * lift * 2, 0.12, 'sine', 0.05, null, i * 0.065);
      }
      thump(196 * lift, 0.22, 0.10);
      noise(0.24, 0.06, 1200, 0, 4200, 'bandpass');
    },
    energy: function () { tone(440, 0.18, 'sine', 0.10, 880); },
    turn: function () { tone(494, 0.16, 'triangle', 0.12); tone(740, 0.22, 'triangle', 0.12, null, 0.1); },
    error: function () { tone(196, 0.18, 'square', 0.07, 147); },
    win: function () {
      [523, 659, 784, 1047].forEach(function (f, i) {
        tone(f, 0.46, 'triangle', 0.16, null, i * 0.13);
        tone(f / 2, 0.46, 'sine', 0.10, null, i * 0.13); // octave floor
      });
      chord([1047, 1319, 1568], 0.7, 0.10, 0.55);
      sparkle(2093, 4, 0.6);
      noise(0.6, 0.04, 1800, 0.4, 5200, 'bandpass');
    },
    lose: function () {
      [392, 330, 262, 196].forEach(function (f, i) {
        tone(f, 0.5, 'triangle', 0.14, f * 0.97, i * 0.17);
        tone(f / 2, 0.5, 'sine', 0.09, null, i * 0.17);
      });
    },
    draft: function () {
      tone(587, 0.2, 'triangle', 0.12); tone(880, 0.32, 'triangle', 0.12, null, 0.09);
      sparkle(1319, 2, 0.16);
    },
    power: function () {
      tone(349, 0.28, 'sawtooth', 0.06, 698); tone(698, 0.28, 'triangle', 0.12, 1047, 0.08);
      thump(175, 0.24, 0.12); noise(0.26, 0.05, 900, 0, 3000, 'bandpass');
    }
  };

  AB.Audio = {
    unlock: function () { ensure(); },
    // level: chain link count / hit size / chain bonus — cues that care
    // use it for pitch and weight, the rest ignore it.
    play: function (name, level) {
      if (muted) return;
      if (!ensure()) return;
      var cue = CUES[name];
      if (cue) { try { cue(H, level || 0); } catch (e) { /* audio must never break the game */ } }
    },
    setMuted: function (m) {
      muted = !!m;
      if (master) master.gain.value = muted ? 0 : 0.5;
    },
    isMuted: function () { return muted; }
  };
})();
