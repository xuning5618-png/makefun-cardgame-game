// Aetherbound Duels — all painting. Procedural Canvas only: gradients,
// sigils, elemental spirits, card frames. No image files.
// Extension point: a new creature look = one entry in FEATURES; a new
// spell picture = one case in drawSpellArt().
(function () {
  'use strict';
  var AB = window.AB || (window.AB = {});
  var SERIF = 'Georgia, "Times New Roman", serif';
  var SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function circle(ctx, x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }
  function grad(ctx, x0, y0, x1, y1, stops) {
    var g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(function (s) { g.addColorStop(s[0], s[1]); });
    return g;
  }
  function text(ctx, str, x, y, size, color, align, font, weight) {
    ctx.font = (weight || '') + ' ' + size + 'px ' + (font || SANS);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }
  function wrap(ctx, str, maxW) {
    var words = str.split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
      else line = test;
    });
    if (line) lines.push(line);
    return lines;
  }
  // Deterministic starfield / dust so frames don't shimmer randomly.
  var STARS = [], DUST = [];
  for (var i = 0; i < 150; i++) {
    var a = Math.sin(i * 127.1) * 43758.5453, b = Math.sin(i * 311.7) * 12543.123;
    STARS.push({ x: (a - Math.floor(a)) * 1280, y: (b - Math.floor(b)) * 560, r: 0.6 + ((i * 7) % 10) / 6, p: i * 0.7 });
  }
  for (var j = 0; j < 42; j++) {
    var c = Math.sin(j * 74.7) * 24634.63, d = Math.sin(j * 191.3) * 9876.54;
    DUST.push({ x: (c - Math.floor(c)) * 1280, y: (d - Math.floor(d)) * 800, r: 1 + (j % 3), s: 4 + (j % 5) * 2, p: j });
  }

  function drawBackground(ctx, t, battle) {
    ctx.fillStyle = grad(ctx, 0, 0, 0, 800, [[0, '#171233'], [0.45, '#1d1750'], [0.75, '#12102e'], [1, '#0a0c20']]);
    ctx.fillRect(0, 0, 1280, 800);
    // Aurora ribbons
    for (var k = 0; k < 3; k++) {
      ctx.save();
      ctx.globalAlpha = 0.10 + 0.04 * Math.sin(t * 0.4 + k * 2);
      ctx.fillStyle = ['#7a5cff', '#2ec4b6', '#ff7a3c'][k];
      ctx.beginPath();
      ctx.moveTo(-50, 120 + k * 55);
      for (var x = 0; x <= 1280; x += 80) {
        ctx.lineTo(x, 90 + k * 55 + Math.sin(x * 0.004 + t * 0.35 + k * 1.7) * 42);
      }
      ctx.lineTo(1330, 0); ctx.lineTo(-50, 0); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    STARS.forEach(function (s) {
      ctx.globalAlpha = 0.35 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.6 + s.p));
      ctx.fillStyle = '#e8ecff';
      circle(ctx, s.x, s.y, s.r); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // Moon
    var moon = ctx.createRadialGradient(1120, 92, 6, 1120, 92, 90);
    moon.addColorStop(0, 'rgba(255,244,214,0.95)');
    moon.addColorStop(0.35, 'rgba(255,232,180,0.35)');
    moon.addColorStop(1, 'rgba(255,232,180,0)');
    ctx.fillStyle = moon; circle(ctx, 1120, 92, 90); ctx.fill();
    ctx.fillStyle = '#fdf3d0'; circle(ctx, 1120, 92, 30); ctx.fill();
    ctx.fillStyle = 'rgba(220,200,150,0.5)';
    circle(ctx, 1110, 84, 6); ctx.fill(); circle(ctx, 1130, 102, 4); ctx.fill();
    // Distant spires
    ctx.fillStyle = '#141233';
    [[60, 300, 46], [150, 240, 34], [1090, 260, 40], [1180, 330, 52], [980, 200, 26], [260, 190, 24]].forEach(function (sp) {
      ctx.beginPath();
      ctx.moveTo(sp[0] - sp[2] / 2, 800); ctx.lineTo(sp[0] - sp[2] / 4, 800 - sp[1]);
      ctx.lineTo(sp[0], 800 - sp[1] - 46); ctx.lineTo(sp[0] + sp[2] / 4, 800 - sp[1]);
      ctx.lineTo(sp[0] + sp[2] / 2, 800); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,209,120,0.85)';
      ctx.fillRect(sp[0] - 2, 800 - sp[1] + 26, 4, 6);
      ctx.fillStyle = '#141233';
    });
    // Arena floor + rune circle
    ctx.fillStyle = grad(ctx, 0, 520, 0, 800, [[0, 'rgba(38,32,86,0)'], [0.35, '#1a1745'], [1, '#0d0b26']]);
    ctx.fillRect(0, 520, 1280, 280);
    ctx.save();
    ctx.translate(640, battle ? 372 : 560);
    ctx.scale(1, 0.34);
    ctx.strokeStyle = 'rgba(168,140,255,0.35)'; ctx.lineWidth = 3;
    circle(ctx, 0, 0, 330); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,209,120,0.28)'; ctx.lineWidth = 2;
    circle(ctx, 0, 0, 292); ctx.stroke();
    ctx.save();
    ctx.rotate(t * 0.05);
    ctx.fillStyle = 'rgba(200,180,255,0.55)';
    ctx.font = '22px ' + SERIF; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var runes = '✦ ☾ ♆ ⚚ ✧ ☉ ♇ ⚶ ✦ ☾ ♆ ⚚';
    for (var rIdx = 0; rIdx < 12; rIdx++) {
      var ang = rIdx / 12 * Math.PI * 2;
      ctx.fillText(runes.split(' ')[rIdx], Math.cos(ang) * 311, Math.sin(ang) * 311);
    }
    ctx.restore();
    ctx.restore();
    // Floating dust
    DUST.forEach(function (p) {
      var y = ((p.y - t * p.s) % 800 + 800) % 800;
      ctx.globalAlpha = 0.25 + 0.3 * (0.5 + 0.5 * Math.sin(t + p.p));
      ctx.fillStyle = '#cdbfff';
      circle(ctx, p.x + Math.sin(t * 0.6 + p.p) * 12, y, p.r); ctx.fill();
    });
    ctx.globalAlpha = 1;
    // Vignette
    var v = ctx.createRadialGradient(640, 400, 380, 640, 400, 860);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(2,2,12,0.55)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, 1280, 800);
  }

  var FEATURES = {
    imp: { ears: 'horn', tail: true, grin: true }, wolf: { ears: 'point', snout: true },
    golem: { blocky: true, cracks: true }, phoenix: { wings: true, crest: true, beak: true },
    sprite: { wings: true, halo: true }, knight: { helm: true, plume: true },
    sentinel: { crown: true, blocky: true }, wyrm: { horns: true, wings: true, snout: true },
    hawk: { wings: true, beak: true }, serpent: { fin: true, coils: true },
    djinn: { turban: true, smoke: true }, cub: { ears: 'round', leaf: true },
    basilisk: { crest: true, fangs: true }, elder: { antlers: true, beard: true },
    adept: { hood: true }, oracle: { halo: true, stars: true },
    runegolem: { blocky: true, runes: true }
  };

  // An elemental spirit: glowing body, feature set per art key.
  function drawSpirit(ctx, cx, cy, size, art, el, t) {
    var E = AB.ELEMENTS[el], f = FEATURES[art] || {};
    var bob = Math.sin(t * 2.2 + cx * 0.01) * size * 0.03;
    cy += bob;
    var s = size;
    ctx.save();
    // Aura
    var aura = ctx.createRadialGradient(cx, cy, s * 0.1, cx, cy, s * 0.95);
    aura.addColorStop(0, E.glow + 'aa'); aura.addColorStop(0.55, E.main + '44'); aura.addColorStop(1, E.main + '00');
    ctx.fillStyle = aura; circle(ctx, cx, cy, s * 0.95); ctx.fill();
    // Wings behind body
    if (f.wings) {
      [-1, 1].forEach(function (dir) {
        ctx.save(); ctx.translate(cx, cy - s * 0.08); ctx.scale(dir, 1);
        ctx.rotate(-0.25 + Math.sin(t * 5 + dir) * 0.10);
        ctx.fillStyle = E.main; ctx.globalAlpha = 0.85;
        for (var wI = 0; wI < 3; wI++) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(s * (0.55 + wI * 0.13), -s * (0.42 - wI * 0.10), s * (0.72 + wI * 0.10), -s * (0.05 - wI * 0.16));
          ctx.quadraticCurveTo(s * 0.35, s * 0.10, 0, s * 0.10);
          ctx.closePath(); ctx.fill();
        }
        ctx.restore();
      });
      ctx.globalAlpha = 1;
    }
    if (f.coils) {
      ctx.strokeStyle = E.main; ctx.lineWidth = s * 0.13; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.42, cy + s * 0.42);
      ctx.quadraticCurveTo(cx, cy + s * 0.62, cx + s * 0.42, cy + s * 0.40);
      ctx.quadraticCurveTo(cx + s * 0.1, cy + s * 0.24, cx - s * 0.3, cy + s * 0.30);
      ctx.stroke();
    }
    if (f.tail) {
      ctx.strokeStyle = E.main; ctx.lineWidth = s * 0.07; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx + s * 0.3, cy + s * 0.3);
      ctx.quadraticCurveTo(cx + s * 0.66, cy + s * 0.42, cx + s * 0.6, cy - s * 0.05); ctx.stroke();
      ctx.fillStyle = E.glow;
      ctx.beginPath(); ctx.moveTo(cx + s * 0.6, cy - s * 0.22);
      ctx.lineTo(cx + s * 0.52, cy - s * 0.02); ctx.lineTo(cx + s * 0.7, cy - s * 0.02);
      ctx.closePath(); ctx.fill();
    }
    if (f.smoke) {
      ctx.fillStyle = E.main; ctx.globalAlpha = 0.55;
      for (var sm = 0; sm < 3; sm++) { circle(ctx, cx + Math.sin(t * 3 + sm * 2) * s * 0.08, cy + s * (0.42 + sm * 0.16), s * (0.20 - sm * 0.045)); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
    // Body
    var bodyGrad = grad(ctx, cx, cy - s * 0.55, cx, cy + s * 0.55,
      [[0, E.soft], [0.35, E.glow], [0.75, E.main], [1, E.deep]]);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    if (f.blocky) {
      rr(ctx, cx - s * 0.40, cy - s * 0.48, s * 0.80, s * 0.96, s * 0.16); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      rr(ctx, cx - s * 0.40, cy - s * 0.48, s * 0.80, s * 0.30, s * 0.16); ctx.fill();
    } else {
      ctx.moveTo(cx, cy - s * 0.56);
      ctx.bezierCurveTo(cx + s * 0.46, cy - s * 0.34, cx + s * 0.44, cy + s * 0.22, cx + s * 0.26, cy + s * 0.46);
      ctx.quadraticCurveTo(cx, cy + s * 0.60, cx - s * 0.26, cy + s * 0.46);
      ctx.bezierCurveTo(cx - s * 0.44, cy + s * 0.22, cx - s * 0.46, cy - s * 0.34, cx, cy - s * 0.56);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(cx - s * 0.16, cy - s * 0.28, s * 0.13, s * 0.22, -0.5, 0, Math.PI * 2); ctx.fill();
    }
    // Belly core
    var core = ctx.createRadialGradient(cx, cy + s * 0.16, 1, cx, cy + s * 0.16, s * 0.24);
    core.addColorStop(0, 'rgba(255,255,255,0.95)'); core.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = core; circle(ctx, cx, cy + s * 0.16, s * 0.24); ctx.fill();
    if (f.cracks || f.runes) {
      ctx.strokeStyle = f.runes ? '#ffe9a8' : E.deep; ctx.lineWidth = Math.max(1.2, s * 0.03);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.28, cy + s * 0.28); ctx.lineTo(cx - s * 0.1, cy + s * 0.1); ctx.lineTo(cx - s * 0.2, cy - s * 0.08);
      ctx.moveTo(cx + s * 0.3, cy + s * 0.34); ctx.lineTo(cx + s * 0.16, cy + s * 0.12);
      ctx.stroke();
      if (f.runes) text(ctx, '✦', cx, cy + s * 0.30, s * 0.30, '#ffe9a8');
    }
    // Head features
    ctx.fillStyle = E.deep;
    if (f.ears === 'horn' || f.horns) {
      [-1, 1].forEach(function (dir) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * s * 0.24, cy - s * 0.42);
        ctx.quadraticCurveTo(cx + dir * s * 0.52, cy - s * 0.62, cx + dir * s * 0.44, cy - s * 0.86);
        ctx.quadraticCurveTo(cx + dir * s * 0.30, cy - s * 0.60, cx + dir * s * 0.12, cy - s * 0.50);
        ctx.closePath(); ctx.fill();
      });
    }
    if (f.ears === 'point') {
      [-1, 1].forEach(function (dir) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * s * 0.30, cy - s * 0.38);
        ctx.lineTo(cx + dir * s * 0.42, cy - s * 0.78);
        ctx.lineTo(cx + dir * s * 0.08, cy - s * 0.52);
        ctx.closePath(); ctx.fill();
      });
    }
    if (f.ears === 'round') {
      [-1, 1].forEach(function (dir) {
        ctx.fillStyle = E.main; circle(ctx, cx + dir * s * 0.34, cy - s * 0.44, s * 0.15); ctx.fill();
        ctx.fillStyle = E.soft; circle(ctx, cx + dir * s * 0.34, cy - s * 0.44, s * 0.08); ctx.fill();
      });
    }
    if (f.antlers) {
      ctx.strokeStyle = '#7a5230'; ctx.lineWidth = s * 0.055; ctx.lineCap = 'round';
      [-1, 1].forEach(function (dir) {
        ctx.beginPath();
        ctx.moveTo(cx + dir * s * 0.22, cy - s * 0.46);
        ctx.quadraticCurveTo(cx + dir * s * 0.44, cy - s * 0.72, cx + dir * s * 0.40, cy - s * 0.98);
        ctx.moveTo(cx + dir * s * 0.34, cy - s * 0.66);
        ctx.lineTo(cx + dir * s * 0.56, cy - s * 0.80);
        ctx.stroke();
      });
    }
    if (f.crest || f.fin) {
      ctx.fillStyle = E.main;
      for (var ci = -2; ci <= 2; ci++) {
        ctx.beginPath();
        ctx.moveTo(cx + ci * s * 0.13 - s * 0.06, cy - s * 0.46);
        ctx.lineTo(cx + ci * s * 0.13, cy - s * (0.78 - Math.abs(ci) * 0.09));
        ctx.lineTo(cx + ci * s * 0.13 + s * 0.06, cy - s * 0.46);
        ctx.closePath(); ctx.fill();
      }
    }
    if (f.crown) {
      ctx.fillStyle = '#f2c14e';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.30, cy - s * 0.44);
      [-0.30, -0.15, 0, 0.15, 0.30].forEach(function (px, idx) {
        ctx.lineTo(cx + px * s, cy - s * (idx % 2 ? 0.58 : 0.76));
      });
      ctx.lineTo(cx + s * 0.30, cy - s * 0.44); ctx.closePath(); ctx.fill();
    }
    if (f.halo) {
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = s * 0.05;
      ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.72, s * 0.30, s * 0.10, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (f.helm || f.hood || f.turban) {
      ctx.fillStyle = f.helm ? '#b9c9d9' : E.deep;
      ctx.beginPath();
      ctx.arc(cx, cy - s * 0.14, s * 0.40, Math.PI * 1.02, Math.PI * 1.98);
      ctx.quadraticCurveTo(cx, cy - s * 0.66, cx - s * 0.40, cy - s * 0.14);
      ctx.closePath(); ctx.fill();
      if (f.plume) {
        ctx.fillStyle = E.main;
        ctx.beginPath();
        ctx.moveTo(cx, cy - s * 0.52);
        ctx.quadraticCurveTo(cx + s * 0.34, cy - s * 0.78, cx + s * 0.40, cy - s * 0.40);
        ctx.quadraticCurveTo(cx + s * 0.16, cy - s * 0.46, cx, cy - s * 0.40);
        ctx.closePath(); ctx.fill();
      }
      if (f.turban) {
        ctx.fillStyle = '#f2c14e'; circle(ctx, cx, cy - s * 0.56, s * 0.10); ctx.fill();
      }
    }
    if (f.leaf) {
      ctx.fillStyle = '#5fd06a';
      ctx.save(); ctx.translate(cx + s * 0.12, cy - s * 0.58); ctx.rotate(0.6);
      ctx.beginPath(); ctx.ellipse(0, 0, s * 0.07, s * 0.18, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (f.beard) {
      ctx.fillStyle = 'rgba(240,248,230,0.92)';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.24, cy + s * 0.02);
      ctx.quadraticCurveTo(cx, cy + s * 0.62, cx + s * 0.24, cy + s * 0.02);
      ctx.quadraticCurveTo(cx, cy + s * 0.20, cx - s * 0.24, cy + s * 0.02);
      ctx.fill();
    }
    // Face
    var eyeY = cy - s * 0.16, eyeDX = s * 0.16;
    [-1, 1].forEach(function (dir) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.ellipse(cx + dir * eyeDX, eyeY, s * 0.085, s * 0.115, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a1430';
      circle(ctx, cx + dir * eyeDX, eyeY + s * 0.01, s * 0.048); ctx.fill();
      ctx.fillStyle = '#ffffff';
      circle(ctx, cx + dir * eyeDX + s * 0.018, eyeY - s * 0.03, s * 0.016); ctx.fill();
      // Determined brow
      ctx.strokeStyle = E.deep; ctx.lineWidth = s * 0.04; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + dir * eyeDX - dir * s * 0.09, eyeY - s * 0.17);
      ctx.lineTo(cx + dir * eyeDX + dir * s * 0.09, eyeY - s * 0.12);
      ctx.stroke();
    });
    if (f.beak) {
      ctx.fillStyle = '#f2a03c';
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.10, cy - s * 0.02); ctx.lineTo(cx + s * 0.10, cy - s * 0.02);
      ctx.lineTo(cx, cy + s * 0.14); ctx.closePath(); ctx.fill();
    } else if (f.snout) {
      ctx.fillStyle = E.soft;
      ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.02, s * 0.17, s * 0.11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#1a1430';
      ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.02, s * 0.055, s * 0.04, 0, 0, Math.PI * 2); ctx.fill();
    } else if (!f.beard) {
      ctx.strokeStyle = '#1a1430'; ctx.lineWidth = s * 0.035; ctx.lineCap = 'round';
      ctx.beginPath();
      if (f.grin) ctx.arc(cx, cy - s * 0.01, s * 0.13, 0.15 * Math.PI, 0.85 * Math.PI);
      else ctx.arc(cx, cy - s * 0.03, s * 0.08, 0.2 * Math.PI, 0.8 * Math.PI);
      ctx.stroke();
      if (f.fangs) {
        ctx.fillStyle = '#ffffff';
        [-1, 1].forEach(function (dir) {
          ctx.beginPath();
          ctx.moveTo(cx + dir * s * 0.09, cy + s * 0.05);
          ctx.lineTo(cx + dir * s * 0.13, cy + s * 0.05);
          ctx.lineTo(cx + dir * s * 0.11, cy + s * 0.16);
          ctx.closePath(); ctx.fill();
        });
      }
    }
    if (f.stars) {
      ctx.fillStyle = '#ffe9a8';
      [[-0.5, -0.5], [0.52, -0.34], [0.44, 0.3], [-0.48, 0.22]].forEach(function (p, idx) {
        var tw = 0.7 + 0.3 * Math.sin(t * 4 + idx * 1.7);
        text(ctx, '✦', cx + p[0] * s, cy + p[1] * s, s * 0.22 * tw, '#ffe9a8');
      });
    }
    ctx.restore();
  }

  function drawSpellArt(ctx, cx, cy, size, art, el, t) {
    var E = AB.ELEMENTS[el], s = size;
    ctx.save();
    var aura = ctx.createRadialGradient(cx, cy, s * 0.05, cx, cy, s * 0.95);
    aura.addColorStop(0, E.glow + 'cc'); aura.addColorStop(0.5, E.main + '55'); aura.addColorStop(1, E.main + '00');
    ctx.fillStyle = aura; circle(ctx, cx, cy, s * 0.95); ctx.fill();
    // Orbiting sparks
    for (var i = 0; i < 7; i++) {
      var ang = t * 1.4 + i / 7 * Math.PI * 2;
      ctx.fillStyle = E.soft;
      circle(ctx, cx + Math.cos(ang) * s * 0.72, cy + Math.sin(ang) * s * 0.72, s * 0.045); ctx.fill();
    }
    ctx.translate(cx, cy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function bolt(scale, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(s * 0.16 * scale, -s * 0.62 * scale);
      ctx.lineTo(-s * 0.30 * scale, s * 0.08 * scale);
      ctx.lineTo(-s * 0.02 * scale, s * 0.08 * scale);
      ctx.lineTo(-s * 0.18 * scale, s * 0.62 * scale);
      ctx.lineTo(s * 0.34 * scale, -s * 0.10 * scale);
      ctx.lineTo(s * 0.04 * scale, -s * 0.10 * scale);
      ctx.closePath(); ctx.fill();
    }
    function snowflake(scale, color) {
      ctx.strokeStyle = color; ctx.lineWidth = s * 0.07 * scale;
      for (var i2 = 0; i2 < 6; i2++) {
        ctx.save(); ctx.rotate(i2 * Math.PI / 3);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -s * 0.55 * scale);
        ctx.moveTo(0, -s * 0.36 * scale); ctx.lineTo(-s * 0.14 * scale, -s * 0.50 * scale);
        ctx.moveTo(0, -s * 0.36 * scale); ctx.lineTo(s * 0.14 * scale, -s * 0.50 * scale);
        ctx.stroke(); ctx.restore();
      }
    }
    function flame(scale, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.66 * scale);
      ctx.bezierCurveTo(s * 0.34 * scale, -s * 0.28 * scale, s * 0.42 * scale, s * 0.05 * scale, s * 0.30 * scale, s * 0.34 * scale);
      ctx.quadraticCurveTo(s * 0.16 * scale, s * 0.58 * scale, 0, s * 0.58 * scale);
      ctx.quadraticCurveTo(-s * 0.16 * scale, s * 0.58 * scale, -s * 0.30 * scale, s * 0.34 * scale);
      ctx.bezierCurveTo(-s * 0.42 * scale, s * 0.02 * scale, -s * 0.22 * scale, -s * 0.22 * scale, 0, -s * 0.66 * scale);
      ctx.fill();
    }
    switch (art) {
      case 'lance':
        ctx.save(); ctx.rotate(0.7);
        ctx.strokeStyle = '#e8ecff'; ctx.lineWidth = s * 0.09;
        ctx.beginPath(); ctx.moveTo(0, s * 0.62); ctx.lineTo(0, -s * 0.34); ctx.stroke();
        ctx.fillStyle = E.main;
        ctx.beginPath(); ctx.moveTo(0, -s * 0.72); ctx.lineTo(s * 0.16, -s * 0.30); ctx.lineTo(-s * 0.16, -s * 0.30);
        ctx.closePath(); ctx.fill(); ctx.restore();
        flame(0.55, E.glow); break;
      case 'wave': case 'tempest':
        for (var wi = 0; wi < 3; wi++) {
          ctx.strokeStyle = wi === 1 ? E.glow : E.main; ctx.lineWidth = s * 0.13;
          ctx.beginPath();
          ctx.arc(-s * 0.1, s * (0.34 - wi * 0.30), s * (0.52 - wi * 0.10), Math.PI * 1.05, Math.PI * 1.95);
          ctx.stroke();
        }
        flame(0.5, '#fff3cf'); break;
      case 'meteor':
        ctx.strokeStyle = E.glow; ctx.lineWidth = s * 0.10;
        [-0.2, 0.05, 0.3].forEach(function (off) {
          ctx.beginPath(); ctx.moveTo(-s * 0.62, -s * 0.62 + off * s); ctx.lineTo(-s * 0.05, -s * 0.05 + off * s * 0.4); ctx.stroke();
        });
        var mg = ctx.createRadialGradient(s * 0.18, s * 0.18, 2, s * 0.18, s * 0.18, s * 0.48);
        mg.addColorStop(0, '#fff3cf'); mg.addColorStop(0.5, E.main); mg.addColorStop(1, E.deep);
        ctx.fillStyle = mg; circle(ctx, s * 0.18, s * 0.18, s * 0.46); ctx.fill(); break;
      case 'shard':
        ctx.fillStyle = E.glow;
        ctx.beginPath(); ctx.moveTo(0, -s * 0.68); ctx.lineTo(s * 0.22, 0); ctx.lineTo(0, s * 0.68); ctx.lineTo(-s * 0.22, 0);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath(); ctx.moveTo(0, -s * 0.68); ctx.lineTo(s * 0.22, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill(); break;
      case 'freeze': snowflake(1.15, E.glow); snowflake(0.6, '#ffffff'); break;
      case 'bolt': bolt(1.15, E.main); bolt(0.8, '#fff3cf'); break;
      case 'surge':
        circle(ctx, 0, 0, s * 0.30); ctx.fillStyle = E.glow; ctx.fill();
        ctx.strokeStyle = E.main; ctx.lineWidth = s * 0.08;
        for (var ri = 0; ri < 8; ri++) {
          var ra = ri / 8 * Math.PI * 2 + t * 0.8;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ra) * s * 0.42, Math.sin(ra) * s * 0.42);
          ctx.lineTo(Math.cos(ra) * s * 0.62, Math.sin(ra) * s * 0.62);
          ctx.stroke();
        }
        bolt(0.55, E.deep); break;
      case 'bloom':
        for (var pi = 0; pi < 6; pi++) {
          ctx.save(); ctx.rotate(pi * Math.PI / 3 + t * 0.15);
          ctx.fillStyle = pi % 2 ? '#c05fe0' : E.main;
          ctx.beginPath(); ctx.ellipse(0, -s * 0.36, s * 0.17, s * 0.34, 0, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = '#f2c14e'; circle(ctx, 0, 0, s * 0.20); ctx.fill();
        ctx.fillStyle = '#7a5210'; circle(ctx, -s * 0.06, -s * 0.04, s * 0.035); ctx.fill();
        circle(ctx, s * 0.07, s * 0.05, s * 0.035); ctx.fill(); break;
      case 'renewal':
        ctx.fillStyle = E.main;
        ctx.save(); ctx.rotate(-0.5);
        ctx.beginPath(); ctx.ellipse(0, 0, s * 0.26, s * 0.56, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-s * 0.09, -s * 0.34, s * 0.18, s * 0.68);
        ctx.fillRect(-s * 0.34, -s * 0.09, s * 0.68, s * 0.18); break;
      case 'might':
        ctx.fillStyle = E.main;
        [-0.34, 0, 0.34].forEach(function (off, idx) {
          ctx.beginPath();
          ctx.moveTo(off * s - s * 0.20, s * (0.30 - idx * 0.05));
          ctx.lineTo(off * s, -s * (0.42 - Math.abs(off)));
          ctx.lineTo(off * s + s * 0.20, s * (0.30 - idx * 0.05));
          ctx.lineTo(off * s + s * 0.08, s * (0.30 - idx * 0.05));
          ctx.lineTo(off * s + s * 0.08, s * 0.58);
          ctx.lineTo(off * s - s * 0.08, s * 0.58);
          ctx.lineTo(off * s - s * 0.08, s * (0.30 - idx * 0.05));
          ctx.closePath(); ctx.fill();
        }); break;
      case 'insight':
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(-s * 0.66, 0); ctx.quadraticCurveTo(0, -s * 0.58, s * 0.66, 0);
        ctx.quadraticCurveTo(0, s * 0.58, -s * 0.66, 0); ctx.fill();
        ctx.fillStyle = E.main; circle(ctx, 0, 0, s * 0.30); ctx.fill();
        ctx.fillStyle = '#1a1430'; circle(ctx, 0, 0, s * 0.15); ctx.fill();
        ctx.fillStyle = '#ffffff'; circle(ctx, s * 0.06, -s * 0.07, s * 0.05); ctx.fill(); break;
      case 'ward':
        ctx.fillStyle = grad(ctx, 0, -s * 0.6, 0, s * 0.65, [[0, E.glow], [1, E.deep]]);
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.62); ctx.lineTo(s * 0.48, -s * 0.42); ctx.lineTo(s * 0.48, s * 0.05);
        ctx.quadraticCurveTo(s * 0.48, s * 0.48, 0, s * 0.66);
        ctx.quadraticCurveTo(-s * 0.48, s * 0.48, -s * 0.48, s * 0.05);
        ctx.lineTo(-s * 0.48, -s * 0.42); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = s * 0.06; ctx.stroke();
        text(ctx, '✦', 0, 0, s * 0.55, '#fff3cf'); break;
      case 'hex':
        ctx.strokeStyle = E.main; ctx.lineWidth = s * 0.10;
        ctx.beginPath();
        for (var hi = 0; hi <= 60; hi++) {
          var ha = hi / 60 * Math.PI * 5, hr = s * 0.06 + hi / 60 * s * 0.52;
          var hx = Math.cos(ha) * hr, hy = Math.sin(ha) * hr;
          if (hi === 0) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
        }
        ctx.stroke();
        ctx.fillStyle = '#1a1430'; circle(ctx, 0, 0, s * 0.12); ctx.fill(); break;
      default:
        flame(1, E.main); flame(0.6, E.glow);
    }
    ctx.restore();
  }

  function gem(ctx, x, y, r, color, deep, label, size) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.15, x, y, r * 1.15);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.35, color); g.addColorStop(1, deep);
    ctx.fillStyle = g; circle(ctx, x, y, r); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.65)'; ctx.lineWidth = 1.6;
    circle(ctx, x, y, r - 1); ctx.stroke();
    text(ctx, label, x, y + 1, size || r * 1.15, '#ffffff', 'center', SANS, '800');
    ctx.restore();
  }

  // Full card face. opts: {playable, dim, chainMatch, t, selected}
  function drawCard(ctx, x, y, w, h, cardId, opts) {
    opts = opts || {};
    var card = AB.CARDS[cardId], E = AB.ELEMENTS[card.el], R = AB.RARITY[card.rarity];
    var u = w / 130, t = opts.t || 0;
    ctx.save();
    if (opts.playable || opts.chainMatch || opts.selected) {
      ctx.shadowColor = opts.chainMatch ? E.main : '#ffd166';
      ctx.shadowBlur = 18 + 8 * Math.sin(t * 5);
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = grad(ctx, x, y, x, y + h, [[0, R.frame], [0.5, '#2a2450'], [1, R.frame]]);
    rr(ctx, x, y, w, h, 12 * u); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.fillStyle = grad(ctx, x, y, x + w, y + h, [[0, E.deep], [0.55, '#1d1a3d'], [1, E.deep]]);
    rr(ctx, x + 4 * u, y + 4 * u, w - 8 * u, h - 8 * u, 9 * u); ctx.fill();
    // Art window
    var ax = x + 9 * u, ay = y + 26 * u, aw = w - 18 * u, ah = h * 0.40;
    ctx.save();
    rr(ctx, ax, ay, aw, ah, 7 * u); ctx.clip();
    ctx.fillStyle = grad(ctx, ax, ay, ax, ay + ah, [[0, '#2b2566'], [0.6, E.deep], [1, '#141233']]);
    ctx.fillRect(ax, ay, aw, ah);
    ctx.fillStyle = 'rgba(253,243,208,0.9)';
    circle(ctx, ax + aw * 0.82, ay + ah * 0.20, 9 * u); ctx.fill();
    ctx.fillStyle = 'rgba(10,8,32,0.55)';
    ctx.beginPath();
    ctx.moveTo(ax, ay + ah); ctx.lineTo(ax + aw * 0.28, ay + ah * 0.55);
    ctx.lineTo(ax + aw * 0.52, ay + ah * 0.82); ctx.lineTo(ax + aw * 0.74, ay + ah * 0.48);
    ctx.lineTo(ax + aw, ay + ah); ctx.closePath(); ctx.fill();
    if (card.type === 'creature') drawSpirit(ctx, x + w / 2, ay + ah * 0.54, ah * 0.52, card.art, card.el, t);
    else drawSpellArt(ctx, x + w / 2, ay + ah * 0.52, ah * 0.52, card.art, card.el, t);
    ctx.restore();
    ctx.strokeStyle = E.main; ctx.lineWidth = 1.6 * u;
    rr(ctx, ax, ay, aw, ah, 7 * u); ctx.stroke();
    // Name plate
    ctx.fillStyle = 'rgba(12,10,34,0.88)';
    rr(ctx, x + 22 * u, y + 5 * u, w - 28 * u, 19 * u, 6 * u); ctx.fill();
    ctx.strokeStyle = R.frame; ctx.lineWidth = 1 * u; ctx.stroke();
    var nameSize = 13.5 * u;
    ctx.font = '700 ' + nameSize + 'px ' + SERIF;
    while (ctx.measureText(card.name).width > w - 40 * u && nameSize > 8 * u) {
      nameSize -= 0.5 * u;
      ctx.font = '700 ' + nameSize + 'px ' + SERIF;
    }
    text(ctx, card.name, x + w / 2 + 5 * u, y + 15 * u, nameSize, '#fff6e0', 'center', SERIF, '700');
    // Cost gem
    gem(ctx, x + 15 * u, y + 15 * u, 13 * u, '#4f9be0', '#144a73', String(card.cost), 16 * u);
    // Type line (shrunk to fit long element/rarity combos)
    var typeLine = E.name + (card.type === 'creature' ? ' Creature' : ' Spell') + ' · ' + R.name;
    var typeSize = 10.5 * u;
    ctx.font = '700 ' + typeSize + 'px ' + SANS;
    while (ctx.measureText(typeLine).width > w - 14 * u && typeSize > 7 * u) {
      typeSize -= 0.5 * u;
      ctx.font = '700 ' + typeSize + 'px ' + SANS;
    }
    text(ctx, typeLine, x + w / 2, ay + ah + 11 * u, typeSize, E.glow, 'center', SANS, '700');
    // Rules text box
    var ty = ay + ah + 20 * u, th = y + h - ty - 16 * u;
    ctx.fillStyle = 'rgba(250,243,222,0.96)';
    rr(ctx, x + 9 * u, ty, w - 18 * u, th, 6 * u); ctx.fill();
    ctx.fillStyle = '#2c2440';
    ctx.font = '600 ' + 11 * u + 'px ' + SANS;
    var lines = card.text ? wrap(ctx, card.text, w - 30 * u) : [];
    lines.slice(0, 4).forEach(function (line, idx) {
      text(ctx, line, x + w / 2, ty + 13 * u + idx * 13.5 * u, 11 * u, '#2c2440', 'center', SANS, '600');
    });
    if (card.flavor && h > 150) {
      ctx.font = 'italic ' + 9 * u + 'px ' + SERIF;
      var fl = wrap(ctx, '“' + card.flavor + '”', w - 34 * u).slice(0, 2);
      var rulesBottom = ty + 13 * u + Math.max(0, lines.length - 1) * 13.5 * u + 8 * u;
      var flavorTop = ty + th - fl.length * 11 * u - 4 * u;
      if (flavorTop > rulesBottom) {
        fl.forEach(function (line, idx) {
          text(ctx, line, x + w / 2, ty + th - (fl.length - idx) * 11 * u + 2 * u, 9 * u, '#7a6f8f', 'center', SERIF, 'italic');
        });
      }
    }
    // Rarity gem + stats
    gem(ctx, x + w / 2, y + h - 9 * u, 6 * u, R.gem, R.frame, '◆', 8 * u);
    if (card.type === 'creature') {
      gem(ctx, x + 15 * u, y + h - 15 * u, 14 * u, '#f2a03c', '#8f4d12', String(card.atk), 17 * u);
      gem(ctx, x + w - 15 * u, y + h - 15 * u, 14 * u, '#e2483d', '#7d1a14', String(card.hp), 17 * u);
    }
    if (opts.dim) {
      ctx.fillStyle = 'rgba(8,8,24,0.55)';
      rr(ctx, x, y, w, h, 12 * u); ctx.fill();
    }
    if (opts.chainMatch) {
      ctx.strokeStyle = E.main; ctx.lineWidth = 2.5 * u;
      rr(ctx, x + 2, y + 2, w - 4, h - 4, 11 * u); ctx.stroke();
      text(ctx, 'CHAIN +' + (opts.chainBonus || 1), x + w / 2, y - 10 * u, 13 * u, E.glow, 'center', SANS, '800');
    }
    ctx.restore();
  }

  function drawCardBack(ctx, x, y, w, h, t) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.fillStyle = grad(ctx, x, y, x + w, y + h, [[0, '#3d2370'], [0.5, '#241a52'], [1, '#3d2370']]);
    rr(ctx, x, y, w, h, w * 0.09); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2;
    rr(ctx, x + 5, y + 5, w - 10, h - 10, w * 0.07); ctx.stroke();
    ctx.strokeStyle = 'rgba(183,140,255,0.7)'; ctx.lineWidth = 1.4;
    circle(ctx, x + w / 2, y + h / 2, w * 0.30); ctx.stroke();
    circle(ctx, x + w / 2, y + h / 2, w * 0.22); ctx.stroke();
    text(ctx, '✦', x + w / 2, y + h / 2, w * 0.34, '#ffe9a8');
    ctx.restore();
  }

  // Board creature token. opts: {ready, selected, targetable, t, flash}
  function drawCreature(ctx, x, y, w, h, c, opts) {
    opts = opts || {};
    var card = AB.CARDS[c.id], E = AB.ELEMENTS[card.el], t = opts.t || 0;
    ctx.save();
    if (opts.targetable) {
      ctx.shadowColor = '#ff5d5d'; ctx.shadowBlur = 16 + 8 * Math.sin(t * 6);
    } else if (opts.selected) {
      ctx.shadowColor = '#ffd166'; ctx.shadowBlur = 18;
    } else if (opts.ready) {
      ctx.shadowColor = 'rgba(95,208,106,0.85)'; ctx.shadowBlur = 12 + 5 * Math.sin(t * 4);
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 4;
    }
    ctx.fillStyle = grad(ctx, x, y, x, y + h, [[0, E.deep], [0.55, '#1d1a3d'], [1, E.deep]]);
    rr(ctx, x, y, w, h, 11); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = opts.targetable ? '#ff8a8a' : (opts.ready ? '#8fe388' : E.main);
    ctx.lineWidth = opts.targetable || opts.selected ? 3 : 2;
    rr(ctx, x, y, w, h, 11); ctx.stroke();
    // Art
    ctx.save();
    rr(ctx, x + 5, y + 5, w - 10, h - 34, 8); ctx.clip();
    ctx.fillStyle = grad(ctx, x, y, x, y + h, [[0, '#2b2566'], [1, E.deep]]);
    ctx.fillRect(x + 5, y + 5, w - 10, h - 34);
    drawSpirit(ctx, x + w / 2, y + (h - 34) * 0.56, (h - 34) * 0.44, card.art, card.el, t);
    ctx.restore();
    var cNameSize = 11.5;
    ctx.font = '700 ' + cNameSize + 'px ' + SERIF;
    while (ctx.measureText(card.name).width > w - 58 && cNameSize > 8) {
      cNameSize -= 0.5;
      ctx.font = '700 ' + cNameSize + 'px ' + SERIF;
    }
    text(ctx, card.name, x + w / 2, y + h - 20, cNameSize, '#fff6e0', 'center', SERIF, '700');
    // Keyword pips
    var pips = [];
    if (c.kw.taunt) pips.push(['🛡', '#ffd166']);
    if (c.kw.venom) pips.push(['☠', '#8fe388']);
    if (c.kw.charge) pips.push(['⚡', '#ffe9a8']);
    if (c.kw.regen) pips.push(['✚', '#8fe388']);
    pips.forEach(function (p, idx) {
      text(ctx, p[0], x + w - 13, y + 15 + idx * 19, 14, p[1]);
    });
    if (c.shieldUp) {
      ctx.strokeStyle = 'rgba(168,230,255,0.9)'; ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 22;
      rr(ctx, x - 4, y - 4, w + 8, h + 8, 14); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (c.frozen > 0) {
      ctx.fillStyle = 'rgba(140,220,255,0.38)';
      rr(ctx, x, y, w, h, 11); ctx.fill();
      ctx.strokeStyle = 'rgba(220,248,255,0.9)'; ctx.lineWidth = 2;
      rr(ctx, x + 3, y + 3, w - 6, h - 6, 9); ctx.stroke();
      text(ctx, '❄ FROZEN', x + w / 2, y + 16, 12, '#eaf9ff', 'center', SANS, '800');
    }
    if (c.sick && !c.frozen) text(ctx, '💤', x + 15, y + 16, 15, '#cdbfff');
    if (c.poison > 0) {
      gem(ctx, x + 15, y + 38, 11, '#5fd06a', '#1d5c2e', '☠' + c.poison, 10);
    }
    if (opts.flash > 0) {
      ctx.fillStyle = 'rgba(255,80,60,' + (opts.flash * 0.55) + ')';
      rr(ctx, x, y, w, h, 11); ctx.fill();
    }
    gem(ctx, x + 14, y + h - 13, 14, '#f2a03c', '#8f4d12', String(c.atk), 16);
    var hurt = c.hp < c.maxHp;
    gem(ctx, x + w - 14, y + h - 13, 14, hurt ? '#ff3b30' : '#e2483d', '#7d1a14', String(c.hp), 16);
    ctx.restore();
  }

  // Hero medallion. sideState is the engine side; def its deck definition.
  function drawHero(ctx, x, y, r, sideState, def, opts) {
    opts = opts || {};
    var E = AB.ELEMENTS[def.els[0]], E2 = AB.ELEMENTS[def.els[1] || def.els[0]], t = opts.t || 0;
    var hero = sideState.hero;
    ctx.save();
    if (opts.targetable) { ctx.shadowColor = '#ff5d5d'; ctx.shadowBlur = 20 + 8 * Math.sin(t * 6); }
    else { ctx.shadowColor = E.main; ctx.shadowBlur = 16; }
    ctx.fillStyle = grad(ctx, x - r, y - r, x + r, y + r, [[0, '#f2c14e'], [0.5, '#8a6420'], [1, '#f2c14e']]);
    circle(ctx, x, y, r); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.save();
    circle(ctx, x, y, r - 5); ctx.clip();
    ctx.fillStyle = grad(ctx, x, y - r, x, y + r, [[0, '#2b2566'], [0.6, E.deep], [1, '#100e2c']]);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    // Cloak
    ctx.fillStyle = E.deep;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.72);
    ctx.bezierCurveTo(x + r * 0.78, y - r * 0.30, x + r * 0.72, y + r * 0.55, x + r * 0.92, y + r);
    ctx.lineTo(x - r * 0.92, y + r);
    ctx.bezierCurveTo(x - r * 0.72, y + r * 0.55, x - r * 0.78, y - r * 0.30, x, y - r * 0.72);
    ctx.fill();
    // Hood trim
    ctx.strokeStyle = E.main; ctx.lineWidth = r * 0.09;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 0.72);
    ctx.bezierCurveTo(x + r * 0.62, y - r * 0.42, x + r * 0.58, y + r * 0.18, x + r * 0.30, y + r * 0.52);
    ctx.moveTo(x, y - r * 0.72);
    ctx.bezierCurveTo(x - r * 0.62, y - r * 0.42, x - r * 0.58, y + r * 0.18, x - r * 0.30, y + r * 0.52);
    ctx.stroke();
    // Face in shadow, glowing eyes
    ctx.fillStyle = '#171233';
    ctx.beginPath(); ctx.ellipse(x, y - r * 0.12, r * 0.40, r * 0.50, 0, 0, Math.PI * 2); ctx.fill();
    [-1, 1].forEach(function (dir) {
      var eg = ctx.createRadialGradient(x + dir * r * 0.17, y - r * 0.18, 1, x + dir * r * 0.17, y - r * 0.18, r * 0.16);
      eg.addColorStop(0, '#ffffff'); eg.addColorStop(0.4, E.glow); eg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = eg; circle(ctx, x + dir * r * 0.17, y - r * 0.18, r * 0.16); ctx.fill();
    });
    // Chest gem (second element)
    gem(ctx, x, y + r * 0.52, r * 0.17, E2.main, E2.deep, '✦', r * 0.22);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,233,168,0.8)'; ctx.lineWidth = 2;
    circle(ctx, x, y, r - 5); ctx.stroke();
    // HP / armour / poison badges
    gem(ctx, x + r * 0.78, y + r * 0.72, r * 0.34, hero.hp <= 8 ? '#ff3b30' : '#e2483d', '#7d1a14', String(hero.hp), r * 0.42);
    if (hero.armor > 0) gem(ctx, x - r * 0.78, y + r * 0.72, r * 0.32, '#9fb4c8', '#3d4c5e', '🛡' + hero.armor, r * 0.30);
    if (hero.poison > 0) gem(ctx, x - r * 0.86, y - r * 0.55, r * 0.30, '#5fd06a', '#1d5c2e', '☠' + hero.poison, r * 0.28);
    if (opts.flash > 0) {
      ctx.fillStyle = 'rgba(255,80,60,' + (opts.flash * 0.5) + ')';
      circle(ctx, x, y, r); ctx.fill();
    }
    ctx.restore();
  }

  function drawButton(ctx, x, y, w, h, label, opts) {
    opts = opts || {};
    ctx.save();
    var hover = opts.hover, disabled = opts.disabled;
    ctx.shadowColor = disabled ? 'rgba(0,0,0,0.4)' : (opts.glow || 'rgba(242,193,78,0.55)');
    ctx.shadowBlur = hover && !disabled ? 20 : 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = disabled
      ? grad(ctx, x, y, x, y + h, [[0, '#3a3757'], [1, '#262342']])
      : grad(ctx, x, y, x, y + h, hover ? [[0, '#ffd166'], [1, '#d9932c']] : [[0, '#f2c14e'], [1, '#b97e1e']]);
    rr(ctx, x, y, w, h, h / 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = disabled ? '#55517a' : '#ffe9a8'; ctx.lineWidth = 2;
    rr(ctx, x + 1.5, y + 1.5, w - 3, h - 3, h / 2 - 1.5); ctx.stroke();
    text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 19,
      disabled ? '#8f8bb3' : '#3a2703', 'center', opts.serif ? SERIF : SANS, '800');
    ctx.restore();
  }

  function drawPanel(ctx, x, y, w, h, alpha) {
    ctx.save();
    ctx.fillStyle = 'rgba(16,13,42,' + (alpha == null ? 0.88 : alpha) + ')';
    rr(ctx, x, y, w, h, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(183,140,255,0.45)'; ctx.lineWidth = 1.6;
    rr(ctx, x, y, w, h, 16); ctx.stroke();
    ctx.restore();
  }

  // Row of energy crystals; filled = available now.
  function drawEnergy(ctx, x, y, energy, maxEnergy, t) {
    for (var i = 0; i < maxEnergy; i++) {
      var cx = x + i * 24, filled = i < energy;
      ctx.save();
      ctx.translate(cx, y);
      ctx.rotate(Math.PI / 4);
      if (filled) { ctx.shadowColor = '#4fc3e8'; ctx.shadowBlur = 10 + 4 * Math.sin(t * 4 + i); }
      ctx.fillStyle = filled
        ? grad(ctx, -8, -8, 8, 8, [[0, '#d8f4ff'], [0.5, '#4fc3e8'], [1, '#144a73']])
        : 'rgba(70,76,120,0.55)';
      rr(ctx, -8, -8, 16, 16, 3); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = filled ? '#a8e6ff' : 'rgba(140,150,200,0.5)';
      ctx.lineWidth = 1.4; rr(ctx, -8, -8, 16, 16, 3); ctx.stroke();
      ctx.restore();
    }
  }

  AB.Render = {
    rr: rr, circle: circle, grad: grad, text: text, wrap: wrap,
    SERIF: SERIF, SANS: SANS,
    drawBackground: drawBackground, drawSpirit: drawSpirit,
    drawSpellArt: drawSpellArt, drawCard: drawCard, drawCardBack: drawCardBack,
    drawCreature: drawCreature, drawHero: drawHero, drawButton: drawButton,
    drawPanel: drawPanel, gem: gem, drawEnergy: drawEnergy
  };
})();
