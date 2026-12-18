// Aetherbound Duels — screens, input, animation, AI turn pacing.
// Layout is rebuilt every frame into `layout`; pointer and keyboard
// handlers hit-test against the last drawn frame, so what you see is
// exactly what you can click. window.__game exposes the same actions
// for headless playtests.
(function () {
  'use strict';
  var AB = window.AB, R = AB.Render, E = AB.Engine;
  var W = 1280, H = 800;
  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  // ---------- persistence ----------
  var SAVE_KEY = 'aetherbound-duels-v1';
  var save = { wins: 0, duels: 0, bestTier: 0, muted: false, lastDeck: 0, tutorialDone: false };
  try {
    var raw = localStorage.getItem(SAVE_KEY);
    if (raw) { var parsed = JSON.parse(raw); for (var k in save) if (parsed[k] !== undefined) save[k] = parsed[k]; }
  } catch (e) { /* private mode: play without saving */ }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
  AB.Audio.setMuted(save.muted);

  // ---------- state ----------
  var screen = 'title';           // title | deck | draft | battle | reward | result
  var overlay = null;             // help | pause
  var run = null;                 // {deckIdx, cards:[ids], tier, wins}
  var battle = null;
  var draftChoices = [], draftRound = 0;
  var targeting = null;           // {kind, handIdx, attackerUid, targets, focus}
  var selectedHand = -1;
  var mouse = { x: -99, y: -99 };
  var layout = { buttons: [], hand: [], boardP: [], boardE: [], cards: [] };
  var posCache = {};              // uid -> {x,y} for effects after death
  var particles = [], floaters = [], ghosts = [], flashes = {}, rings = [];
  var lunges = {};                // uid -> {fx,fy,tx,ty,t} attacker dash
  var jitters = {};               // 'side:uid|hero' -> {t} hit shake
  var tutPlayed = false, tutAttacked = false; // first-duel guide steps
  var banner = null;              // {text, sub, t, color}
  var hint = null;                // {text, t}
  var foeTimer = 0, resultTimer = -1, shake = 0;
  var tGlobal = 0, lastTs = 0;
  var resultInfo = null;

  var HERO_P = { x: 148, y: 648, r: 52 };
  var HERO_E = { x: 640, y: 122, r: 45 };
  var POWER = { x: 272, y: 648, r: 36 };

  function deckDef() { return AB.DECKS[run.deckIdx]; }
  function foeDef() { return AB.DECKS[battle.foe.deck]; }

  function showBanner(text, sub, color) { banner = { text: text, sub: sub || '', t: 0, color: color || '#ffe9a8' }; }
  function showHint(text) { hint = { text: text, t: 0 }; }

  // ---------- run flow ----------
  function startRun(deckIdx) {
    run = { deckIdx: deckIdx, cards: AB.DECKS[deckIdx].list.slice(), tier: 1, wins: 0 };
    save.lastDeck = deckIdx; persist();
    draftRound = 1;
    draftChoices = rollChoices();
    screen = 'draft'; overlay = null;
    AB.Audio.play('draft');
  }
  function rollChoices() {
    var pool = AB.DRAFT_POOL.slice(), out = [];
    while (out.length < 3 && pool.length) {
      var idx = Math.floor(Math.random() * pool.length);
      var id = pool.splice(idx, 1)[0];
      // Epics are rarer in the draft: 55% chance to pass one by.
      if (AB.CARDS[id].rarity === 'epic' && Math.random() < 0.55 && pool.length > 3) continue;
      out.push(id);
    }
    return out;
  }
  function draftPick(i) {
    if (screen !== 'draft' && screen !== 'reward') return false;
    var id = draftChoices[i];
    if (!id) return false;
    run.cards.push(id);
    AB.Audio.play('draft');
    if (screen === 'draft') {
      if (draftRound < 3) { draftRound++; draftChoices = rollChoices(); }
      else startBattle();
    } else {
      run.tier++;
      startBattle();
    }
    return true;
  }
  function startBattle() {
    var foe = AB.FOES[(run.tier - 1) % AB.FOES.length];
    var extra = [];
    if (run.tier > AB.FOES.length) extra = ['meteor_call', 'winter_wyrm'];
    battle = E.newBattle({
      tier: run.tier, foe: foe, playerDef: deckDef(),
      playerCards: run.cards, foeDef: AB.DECKS[foe.deck], foeExtra: extra
    });
    targeting = null; selectedHand = -1; foeTimer = 0; resultTimer = -1;
    particles = []; floaters = []; ghosts = []; flashes = {}; posCache = {};
    rings = []; lunges = {}; jitters = {};
    if (run.tier === 1) { tutPlayed = false; tutAttacked = false; }
    screen = 'battle'; overlay = null;
    showBanner('Duel ' + run.tier, foe.name + ', ' + foe.title, AB.ELEMENTS[AB.DECKS[foe.deck].els[0]].glow);
    AB.Audio.play('turn');
  }
  function onBattleEnd() {
    if (battle.winner === 'p') {
      run.wins++; save.wins++;
      save.bestTier = Math.max(save.bestTier, run.tier);
      save.duels++; persist();
      AB.Audio.play('win');
      draftChoices = rollChoices();
      screen = 'reward';
    } else {
      save.duels++;
      save.bestTier = Math.max(save.bestTier, run.tier);
      persist();
      AB.Audio.play('lose');
      resultInfo = { won: false, tier: run.tier, wins: run.wins };
      screen = 'result';
    }
    targeting = null;
  }

  // ---------- effects ----------
  function posOf(side, uid) {
    if (!uid) return side === 'p' ? HERO_P : HERO_E;
    return posCache[uid] || { x: 640, y: side === 'p' ? 448 : 268 };
  }
  var SHAPE_FOR_EL = { ember: 'ember', frost: 'shard', storm: 'spark', verdant: 'leaf', arcane: 'star' };
  function burst(x, y, color, n, speed, shape) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, v = (0.3 + Math.random() * 0.7) * (speed || 160);
      particles.push({
        x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
        life: 0, max: 0.5 + Math.random() * 0.6, r: 2 + Math.random() * 3.5,
        color: color, shape: shape || 'ember',
        rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 9
      });
    }
  }
  function ring(x, y, color, maxR, width) {
    rings.push({ x: x, y: y, color: color, maxR: maxR || 70, width: width || 4, t: 0 });
  }
  function floater(x, y, text, color, size, big) {
    floaters.push({
      x: x + (Math.random() * 24 - 12), y: y, text: text, color: color,
      size: size || 26, t: 0, big: !!big, max: big ? 1.3 : 1.0
    });
  }
  var SOUND_FOR = {
    play: 'play', summon: 'summon', damage: 'hit', death: 'death', heal: 'heal',
    freeze: 'freeze', poison: 'poison', poisontick: 'poison', chain: 'chain',
    shield: 'shield', attack: 'attack', draw: 'draw', energy: 'energy', power: 'power',
    buff: 'heal', armor: 'shield', hex: 'poison', venom: 'poison', bolt: 'chain'
  };
  function processEvents(ev) {
    var played = {};
    ev.forEach(function (e) {
      var snd = SOUND_FOR[e.k];
      if (snd && !played[snd]) {
        // Chain links and hit size feed pitch/weight in the synth.
        var level = e.k === 'chain' ? e.amount : (e.k === 'damage' ? e.amount : (e.bonus || 0));
        AB.Audio.play(snd, level); played[snd] = true;
      }
      var el = e.el ? AB.ELEMENTS[e.el] : null;
      var shape = e.el ? SHAPE_FOR_EL[e.el] : 'ember';
      var p = posOf(e.side, e.uid);
      switch (e.k) {
        case 'play': {
          var from = e.side === 'p' ? { x: 700, y: 700 } : { x: 640, y: 40 };
          ghosts.push({ cardId: e.cardId, x: from.x, y: from.y, tx: 640, ty: e.side === 'p' ? 448 : 268, t: 0, back: e.side !== 'p', el: e.el });
          break;
        }
        case 'summon':
          burst(p.x, p.y, el ? el.main : '#fff', 24, 200, shape);
          ring(p.x, p.y, el ? el.glow : '#fff', 78, 4);
          if (e.bonus > 0) floater(p.x, p.y - 58, 'CHAIN +' + e.bonus + '/+' + e.bonus, el.glow, 30, true);
          break;
        case 'damage': {
          flashes[(e.side) + ':' + (e.uid || 'hero')] = 1;
          jitters[(e.side) + ':' + (e.uid || 'hero')] = { t: 0 };
          var bigHit = e.amount >= 6 || (e.bonus || 0) >= 2;
          burst(p.x, p.y, el ? el.main : '#ff7a3c', bigHit ? 30 : 15, bigHit ? 300 : 215, shape);
          if (bigHit) ring(p.x, p.y, el ? el.glow : '#ffd166', 86, 5);
          if (e.bonus > 0) {
            floater(p.x, p.y - 42, 'CHAIN -' + e.amount, el ? el.glow : '#ffd166', 40, true);
          } else if (bigHit) {
            floater(p.x, p.y - 42, '💥 -' + e.amount, '#ffd166', 42, true);
          } else {
            floater(p.x, p.y - 34, '-' + e.amount, e.absorbed >= e.amount ? '#cfe0ee' : '#ff6b5e', 31);
          }
          if (e.amount >= 4) shake = Math.max(shake, Math.min(10, 3 + e.amount * 0.8));
          break;
        }
        case 'heal':
          floater(p.x, p.y - 38, '+' + e.amount, '#8fe388', 30, e.amount >= 5);
          burst(p.x, p.y, '#5fd06a', 14, 90, 'plus');
          ring(p.x, p.y, 'rgba(143,227,136,0.9)', 66, 4);
          break;
        case 'armor':
          floater(p.x, p.y - 52, '🛡 +' + e.amount, '#cfe0ee', 23);
          ring(p.x, p.y, 'rgba(207,224,238,0.9)', 62, 4);
          break;
        case 'death':
          burst(p.x, p.y, el ? el.glow : '#fff', 34, 250, shape);
          ring(p.x, p.y, el ? el.main : '#fff', 92, 4);
          if (e.cardId) ghosts.push({ dissolve: true, cardId: e.cardId, el: e.el, x: p.x, y: p.y, t: 0 });
          floater(p.x, p.y - 24, '✦', '#ffe9a8', 32, true);
          break;
        case 'freeze':
          floater(p.x, p.y - 48, '❄ Frozen', '#a8e6ff', 22, true);
          burst(p.x, p.y, '#a8e6ff', 16, 130, 'shard');
          ring(p.x, p.y, 'rgba(168,230,255,0.9)', 68, 4);
          break;
        case 'poison':
          floater(p.x, p.y - 44, '☠ Poison ' + e.amount, '#8fe388', 21);
          burst(p.x, p.y, '#5fd06a', 12, 100, 'leaf');
          break;
        case 'poisontick':
          floater(p.x, p.y - 44, '☠ -' + e.amount, '#8fe388', 21);
          jitters[(e.side) + ':' + (e.uid || 'hero')] = { t: 0 };
          break;
        case 'chain':
          showBanner(el.icon + ' CHAIN x' + e.amount, AB.ELEMENTS[e.el].name + ' resonance +' + Math.min(3, e.amount - 1), el.glow);
          burst(640, 372, el.main, 40, 320, shape);
          ring(640, 372, el.glow, 190, 6);
          ring(640, 372, el.main, 130, 4);
          break;
        case 'shield':
          floater(p.x, p.y - 48, '⬡ Aegis!', '#a8e6ff', 23, true);
          ring(p.x, p.y, 'rgba(168,230,255,0.95)', 74, 5);
          burst(p.x, p.y, '#a8e6ff', 14, 160, 'shard');
          break;
        case 'buff':
          floater(p.x, p.y - 48, '+' + e.amount + '/+' + e.amount, '#ffe9a8', 27, true);
          burst(p.x, p.y, '#f2c14e', 18, 150, 'star');
          ring(p.x, p.y, 'rgba(242,193,78,0.9)', 70, 4);
          break;
        case 'hex': floater(p.x, p.y - 44, '-' + e.amount + ' Attack', '#cdbfff', 20); break;
        case 'energy': floater(HERO_P.x + 120, 560, '+' + e.amount + ' energy', '#a8e6ff', 20); break;
        case 'attack': {
          var tp = posOf(e.targetSide, e.targetUid);
          // Attacker dashes a third of the way to its victim and back;
          // a slash arc lands on the target. Neither blocks input.
          if (e.uid) lunges[e.uid] = { fx: p.x, fy: p.y, tx: tp.x, ty: tp.y, t: 0 };
          ghosts.push({ slash: true, x: tp.x, y: tp.y, t: 0, el: e.el, dir: e.side === 'p' ? -1 : 1 });
          burst(tp.x, tp.y, el ? el.glow : '#fff', 10, 240, shape);
          break;
        }
        case 'bolt': {
          burst(p.x, p.y, '#e3c8ff', 16, 260, 'spark');
          ring(p.x, p.y, 'rgba(183,140,255,0.9)', 64, 4);
          break;
        }
        case 'turn':
          if (e.side === 'p' && battle && battle.phase === 'play') showBanner('Your Turn', '', '#ffe9a8');
          break;
        case 'fatigue': floater(p.x, p.y - 60, 'Fatigue!', '#ff6b5e', 22); break;
        case 'burn': showHint('Hand full — a card was burned.'); break;
      }
    });
    if (battle && battle.phase === 'over' && resultTimer < 0 && screen === 'battle') {
      resultTimer = 1.6;
      showBanner(battle.winner === 'p' ? 'VICTORY' : 'DEFEAT', '', battle.winner === 'p' ? '#ffe9a8' : '#ff8a8a');
    }
  }

  // ---------- player actions ----------
  function whyCannotPlay(idx) {
    var s = battle.sides.p, card = AB.CARDS[s.hand[idx]];
    if (!card) return '';
    if (card.cost > s.energy) return 'Not enough energy (' + card.cost + ' needed).';
    if (card.type === 'creature' && s.board.length >= 5) return 'Your board is full (5 creatures).';
    if (card.target !== 'none') return 'No valid target for ' + card.name + '.';
    return 'Cannot play that now.';
  }
  function doPlayCard(idx, target) {
    var ev = [];
    if (E.playCard(battle, 'p', idx, target, ev)) {
      targeting = null; selectedHand = -1; tutPlayed = true;
      processEvents(ev);
      return true;
    }
    AB.Audio.play('error');
    showHint(whyCannotPlay(idx));
    return false;
  }
  function doPower(target) {
    var ev = [];
    if (E.usePower(battle, 'p', target, ev)) { targeting = null; processEvents(ev); return true; }
    AB.Audio.play('error');
    return false;
  }
  function doAttack(uid, target) {
    var ev = [];
    if (E.attack(battle, 'p', uid, target, ev)) { targeting = null; tutAttacked = true; processEvents(ev); return true; }
    AB.Audio.play('error');
    showHint('That creature cannot attack that target (Taunt?).');
    return false;
  }
  function doEndTurn() {
    if (!battle || battle.phase !== 'play' || battle.turn !== 'p') return false;
    targeting = null; selectedHand = -1;
    if (tutPlayed && tutAttacked && !save.tutorialDone) { save.tutorialDone = true; persist(); }
    var ev = [];
    E.endTurn(battle, ev);
    processEvents(ev);
    foeTimer = 0.55;
    AB.Audio.play('turn');
    return true;
  }
  function beginTargeting(kind, data, targets) {
    targeting = { kind: kind, handIdx: data.handIdx, attackerUid: data.attackerUid, targets: targets, focus: 0 };
    AB.Audio.play('click');
  }
  function resolveTarget(target) {
    if (!targeting) return;
    if (targeting.kind === 'card') doPlayCard(targeting.handIdx, target);
    else if (targeting.kind === 'power') doPower(target);
    else if (targeting.kind === 'attack') doAttack(targeting.attackerUid, target);
  }

  // ---------- input ----------
  function inRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  function inCircle(x, y, c) { var dx = x - c.x, dy = y - c.y; return dx * dx + dy * dy <= c.r * c.r; }

  function handleClick(x, y) {
    AB.Audio.unlock();
    // Overlay buttons first.
    for (var i = layout.buttons.length - 1; i >= 0; i--) {
      var b = layout.buttons[i];
      if (b.overlay === !!overlay && inRect(x, y, b)) { pressButton(b.id, b.data); return; }
    }
    if (overlay) return;
    if (screen === 'battle' && battle) battleClick(x, y);
    else if (screen === 'draft' || screen === 'reward') {
      for (var j = 0; j < layout.cards.length; j++) {
        if (inRect(x, y, layout.cards[j])) { draftPick(j); return; }
      }
    }
  }
  function pressButton(id, data) {
    AB.Audio.play('click');
    switch (id) {
      case 'play': screen = 'deck'; break;
      case 'help': overlay = 'help'; break;
      case 'closeOverlay': overlay = null; break;
      case 'pause': if (screen === 'battle') overlay = 'pause'; break;
      case 'resume': overlay = null; break;
      case 'mute':
        save.muted = !save.muted; AB.Audio.setMuted(save.muted); persist();
        if (!save.muted) AB.Audio.play('click');
        break;
      case 'chooseDeck': startRun(data); break;
      case 'closeTutorial': save.tutorialDone = true; persist(); break;
      case 'endTurn': doEndTurn(); break;
      case 'power': {
        if (!battle || battle.turn !== 'p') break;
        var power = battle.sides.p.power;
        if (!E.canPower(battle, 'p')) {
          AB.Audio.play('error');
          showHint(battle.sides.p.powerUsed ? 'Hero power already used this turn.' : 'Hero power needs ' + power.cost + ' energy.');
        } else if (power.target === 'none') doPower(null);
        else beginTargeting('power', {}, E.validTargets(battle, 'p', power.target));
        break;
      }
      case 'restartRun': overlay = null; screen = 'deck'; break;
      case 'quitTitle': overlay = null; screen = 'title'; battle = null; break;
      case 'newRun': screen = 'deck'; break;
      case 'endRun':
        resultInfo = { won: true, tier: run.tier, wins: run.wins };
        screen = 'result';
        break;
    }
  }
  function battleClick(x, y) {
    if (battle.phase !== 'play') return;
    if (battle.turn !== 'p') { showHint('The foe is acting…'); return; }
    if (targeting) {
      var hit = targetAt(x, y);
      if (hit) { resolveTarget(hit); return; }
      targeting = null;
      showHint('Cancelled.');
      return;
    }
    // Hand cards (topmost last drawn = check in reverse).
    for (var i = layout.hand.length - 1; i >= 0; i--) {
      var hc = layout.hand[i];
      if (inRect(x, y, hc)) {
        var card = AB.CARDS[battle.sides.p.hand[hc.idx]];
        if (!E.canPlay(battle, 'p', hc.idx)) {
          AB.Audio.play('error'); showHint(whyCannotPlay(hc.idx)); shake = Math.max(shake, 3);
          return;
        }
        if (card.target !== 'none') {
          selectedHand = hc.idx;
          beginTargeting('card', { handIdx: hc.idx }, E.validTargets(battle, 'p', card.target));
        } else doPlayCard(hc.idx, null);
        return;
      }
    }
    // Friendly creatures: start an attack.
    for (var j = 0; j < layout.boardP.length; j++) {
      var bc = layout.boardP[j];
      if (inRect(x, y, bc)) {
        var c = E.creatureByUid(battle, 'p', bc.uid);
        if (c && !c.sick && !c.frozen && !c.attacked && c.atk > 0) {
          beginTargeting('attack', { attackerUid: bc.uid }, E.validAttackTargets(battle, 'p'));
        } else {
          AB.Audio.play('error');
          showHint(c && c.frozen ? 'Frozen creatures cannot attack.' :
            c && c.sick ? 'Summoning sickness — it can attack next turn.' :
            c && c.attacked ? 'That creature already attacked.' : 'That creature cannot attack.');
        }
        return;
      }
    }
  }
  function targetAt(x, y) {
    if (!targeting) return null;
    for (var i = 0; i < targeting.targets.length; i++) {
      var t = targeting.targets[i];
      if (!t.uid) {
        if (inCircle(x, y, t.side === 'p' ? HERO_P : HERO_E)) return t;
      } else {
        var list = t.side === 'p' ? layout.boardP : layout.boardE;
        for (var j = 0; j < list.length; j++) {
          if (list[j].uid === t.uid && inRect(x, y, list[j])) return t;
        }
      }
    }
    return null;
  }
  function isTarget(side, uid) {
    if (!targeting) return false;
    return targeting.targets.some(function (t) { return t.side === side && t.uid === uid; });
  }

  function handleKey(key) {
    AB.Audio.unlock();
    var k = key.toLowerCase();
    if (k === 'm') { pressButton('mute'); return; }
    if (overlay === 'help') { if (k === 'escape' || k === 'h' || k === 'enter') overlay = null; return; }
    if (overlay === 'pause') { if (k === 'escape' || k === 'p') overlay = null; return; }
    if (k === 'h') { overlay = 'help'; return; }
    if (screen === 'title' && (k === 'enter' || k === ' ')) { screen = 'deck'; return; }
    if (screen === 'deck' && ['1', '2', '3'].indexOf(k) >= 0) { startRun(Number(k) - 1); return; }
    if ((screen === 'draft' || screen === 'reward') && ['1', '2', '3'].indexOf(k) >= 0) { draftPick(Number(k) - 1); return; }
    if (screen !== 'battle' || !battle) return;
    if (k === 'p') { overlay = 'pause'; return; }
    if (k === 'escape') {
      if (targeting) targeting = null;
      else overlay = 'pause';
      return;
    }
    if (battle.turn !== 'p' || battle.phase !== 'play') return;
    if (k === ' ' || k === 'e') { doEndTurn(); return; }
    if (targeting && (k === 'arrowleft' || k === 'arrowright' || k === 'tab')) {
      var dir = k === 'arrowleft' ? -1 : 1;
      targeting.focus = (targeting.focus + dir + targeting.targets.length) % targeting.targets.length;
      AB.Audio.play('hover');
      return;
    }
    if (targeting && k === 'enter') { resolveTarget(targeting.targets[targeting.focus]); return; }
    if (/^[1-8]$/.test(k)) {
      var idx = Number(k) - 1;
      if (idx < battle.sides.p.hand.length) {
        selectedHand = idx;
        var card = AB.CARDS[battle.sides.p.hand[idx]];
        if (!E.canPlay(battle, 'p', idx)) { AB.Audio.play('error'); showHint(whyCannotPlay(idx)); }
        else if (card.target !== 'none') beginTargeting('card', { handIdx: idx }, E.validTargets(battle, 'p', card.target));
        else showHint(card.name + ' selected — press Enter to play.');
      }
      return;
    }
    if (k === 'enter' && selectedHand >= 0 && selectedHand < battle.sides.p.hand.length) {
      var c2 = AB.CARDS[battle.sides.p.hand[selectedHand]];
      if (c2.target === 'none') doPlayCard(selectedHand, null);
    }
  }

  function canvasPos(ev) {
    var rect = canvas.getBoundingClientRect();
    return {
      x: (ev.clientX - rect.left) / rect.width * W,
      y: (ev.clientY - rect.top) / rect.height * H
    };
  }
  canvas.addEventListener('pointerdown', function (ev) {
    var p = canvasPos(ev); mouse = p; handleClick(p.x, p.y);
  });
  canvas.addEventListener('pointermove', function (ev) { mouse = canvasPos(ev); });
  window.addEventListener('keydown', function (ev) {
    if ([' ', 'ArrowLeft', 'ArrowRight', 'Tab'].indexOf(ev.key) >= 0) ev.preventDefault();
    handleKey(ev.key);
  });

  // ---------- drawing helpers ----------
  function button(id, x, y, w, h, label, opts) {
    opts = opts || {};
    var hover = inRect(mouse.x, mouse.y, { x: x, y: y, w: w, h: h });
    R.drawButton(ctx, x, y, w, h, label, { hover: hover, disabled: opts.disabled, size: opts.size, serif: opts.serif, glow: opts.glow });
    if (!opts.disabled) layout.buttons.push({ id: id, x: x, y: y, w: w, h: h, data: opts.data, overlay: !!overlay });
  }
  function iconButton(id, x, y, label) {
    var hover = inCircle(mouse.x, mouse.y, { x: x, y: y, r: 21 });
    ctx.save();
    ctx.fillStyle = hover ? 'rgba(90,74,160,0.95)' : 'rgba(30,26,70,0.88)';
    R.circle(ctx, x, y, 21); ctx.fill();
    ctx.strokeStyle = 'rgba(183,140,255,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    R.text(ctx, label, x, y + 1, 18, '#e8ecff');
    ctx.restore();
    layout.buttons.push({ id: id, x: x - 21, y: y - 21, w: 42, h: 42, overlay: !!overlay });
  }
  function topBar(showPause) {
    iconButton('help', 1188, 34, '?');
    iconButton('mute', 1238, 34, save.muted ? '🔇' : '🔊');
    if (showPause) iconButton('pause', 1138, 34, '⏸');
  }

  function drawTitle(t) {
    R.drawTitleAura(ctx, t);
    // Floating showcase cards
    var showcase = ['winter_wyrm', 'phoenix_herald', 'rune_golem'];
    showcase.forEach(function (id, i) {
      var cx = 640 + (i - 1) * 300, cy = 338 + Math.sin(t * 1.3 + i * 2.1) * 10;
      ctx.save();
      ctx.translate(cx, cy); ctx.rotate((i - 1) * 0.10);
      ctx.globalAlpha = 0.92;
      R.drawCard(ctx, -86, -120, 172, 241, id, { t: t });
      ctx.restore();
    });
    ctx.save();
    ctx.shadowColor = 'rgba(183,140,255,0.85)'; ctx.shadowBlur = 34 + 12 * Math.sin(t * 2.1);
    var titleGrad = R.grad(ctx, 0, 60, 0, 150, [[0, '#fff3cf'], [0.55, '#f2c14e'], [1, '#c07f1e']]);
    ctx.font = '800 84px ' + R.SERIF; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = titleGrad;
    ctx.fillText('AETHERBOUND', 640, 104);
    ctx.restore();
    R.text(ctx, '✦  D U E L S  ✦', 640, 162, 30, '#cdbfff', 'center', R.SERIF, '700');
    R.text(ctx, 'Draft a deck. Chain the elements. Out-duel the archmages.', 640, 198, 19, '#e8ecff');
    button('play', 520, 548, 240, 62, '▶  PLAY', { size: 26, serif: true });
    button('help', 545, 628, 190, 48, 'How to Play', { size: 18 });
    var stats = 'Duels ' + save.duels + '   ·   Victories ' + save.wins + '   ·   Best ladder tier ' + save.bestTier;
    R.text(ctx, stats, 640, 716, 16, '#a9a3d6');
    R.text(ctx, 'Mouse / touch / keys 1–8 · Space ends turn · H help · M mute', 640, 748, 14, '#7d78a8');
    topBar(false);
  }

  function drawDeckSelect(t) {
    R.text(ctx, 'Choose Your Deck', 640, 66, 46, '#ffe9a8', 'center', R.SERIF, '800');
    R.text(ctx, 'Then draft 3 more cards to make it yours. Keys 1–3 also work.', 640, 108, 17, '#cdbfff');
    AB.DECKS.forEach(function (def, i) {
      var x = 85 + i * 390, y = 140, w = 360, h = 560;
      var hover = inRect(mouse.x, mouse.y, { x: x, y: y, w: w, h: h });
      var E1 = AB.ELEMENTS[def.els[0]];
      ctx.save();
      if (hover) { ctx.shadowColor = E1.main; ctx.shadowBlur = 26; }
      R.drawPanel(ctx, x, y, w, h, hover ? 0.96 : 0.90);
      ctx.restore();
      var fakeSide = { hero: { hp: 30, maxHp: 30, armor: 0, poison: 0 } };
      R.drawHero(ctx, x + w / 2, y + 92, 58, fakeSide, def, { t: t });
      R.text(ctx, def.name, x + w / 2, y + 182, 30, '#fff6e0', 'center', R.SERIF, '800');
      R.text(ctx, def.hero + ', ' + def.title, x + w / 2, y + 212, 16, E1.glow, 'center', R.SERIF, 'italic');
      R.text(ctx, def.els.map(function (e) { return AB.ELEMENTS[e].name; }).join(' + '), x + w / 2, y + 238, 14, '#a9a3d6', 'center', R.SANS, '700');
      ctx.font = '15px ' + R.SANS;
      R.wrap(ctx, def.style, w - 56).forEach(function (line, li) {
        R.text(ctx, line, x + w / 2, y + 268 + li * 20, 15, '#e8ecff');
      });
      R.drawPanel(ctx, x + 28, y + 312, w - 56, 62, 0.75);
      R.text(ctx, 'Hero Power — ' + def.power.name + ' (' + def.power.cost + ')', x + w / 2, y + 332, 15, '#ffe9a8', 'center', R.SANS, '700');
      R.text(ctx, def.power.text, x + w / 2, y + 356, 14, '#cdbfff');
      // Signature cards
      var sig = [];
      def.list.forEach(function (id) {
        if (sig.length < 3 && sig.indexOf(id) < 0 && AB.CARDS[id].rarity !== 'common') sig.push(id);
      });
      sig.forEach(function (id, si) {
        R.drawCard(ctx, x + 52 + si * 92, y + 392, 84, 118, id, { t: t });
      });
      button('chooseDeck', x + 70, y + h - 62, w - 140, 48, 'Choose ' + def.hero, { data: i, size: 19 });
    });
    topBar(false);
  }

  function deckSummary() {
    var counts = {};
    run.cards.forEach(function (id) { var el = AB.CARDS[id].el; counts[el] = (counts[el] || 0) + 1; });
    return Object.keys(counts).map(function (el) {
      return AB.ELEMENTS[el].name + ' ' + counts[el];
    }).join('   ·   ');
  }
  function drawDraft(t, isReward) {
    if (isReward) {
      R.text(ctx, '✦ VICTORY ✦', 640, 74, 54, '#ffe9a8', 'center', R.SERIF, '800');
      R.text(ctx, 'Duel ' + run.tier + ' won. Choose a reward card for your deck — the next foe is stronger.', 640, 122, 18, '#e8ecff');
    } else {
      R.text(ctx, 'Draft Your Deck', 640, 74, 48, '#ffe9a8', 'center', R.SERIF, '800');
      R.text(ctx, 'Pick ' + draftRound + ' of 3 — add a card to ' + deckDef().name + '.', 640, 120, 18, '#e8ecff');
    }
    layout.cards = [];
    draftChoices.forEach(function (id, i) {
      var w = 216, h = 302, x = 640 + (i - 1) * 268 - w / 2, y = 196;
      var hover = inRect(mouse.x, mouse.y, { x: x, y: y, w: w, h: h });
      if (hover) y -= 14;
      R.drawCard(ctx, x, y, w, h, id, { t: t, playable: hover });
      layout.cards.push({ x: x, y: y, w: w, h: h });
      R.text(ctx, String(i + 1), x + w / 2, y + h + 24, 16, '#7d78a8', 'center', R.SANS, '700');
    });
    R.drawPanel(ctx, 340, 566, 600, 76, 0.85);
    R.text(ctx, 'Your deck: ' + run.cards.length + ' cards', 640, 592, 18, '#fff6e0', 'center', R.SANS, '700');
    R.text(ctx, deckSummary(), 640, 620, 15, '#cdbfff');
    if (isReward) button('endRun', 545, 676, 190, 46, 'End Run', { size: 17 });
    topBar(false);
  }

  function drawResult(t) {
    var info = resultInfo || { won: false, tier: 1, wins: 0 };
    R.drawPanel(ctx, 390, 170, 500, 430, 0.94);
    R.text(ctx, info.won ? '✦ A Fine Run ✦' : 'The Aether Claims You', 640, 252, 40,
      info.won ? '#ffe9a8' : '#ff8a8a', 'center', R.SERIF, '800');
    var fakeSide = { hero: { hp: info.won ? 30 : 0, maxHp: 30, armor: 0, poison: 0 } };
    if (run) R.drawHero(ctx, 640, 352, 54, fakeSide, deckDef(), { t: t });
    R.text(ctx, 'Reached duel ' + info.tier + '  ·  ' + info.wins + ' victor' + (info.wins === 1 ? 'y' : 'ies') + ' this run', 640, 442, 19, '#e8ecff');
    R.text(ctx, 'Lifetime: ' + save.wins + ' victories in ' + save.duels + ' duels · best tier ' + save.bestTier, 640, 474, 15, '#a9a3d6');
    button('newRun', 500, 508, 280, 54, '▶  New Run', { size: 21, serif: true });
    topBar(false);
  }

  function boardRow(side, cy) {
    var board = battle.sides[side].board;
    var w = 104, h = 138, gap = 14;
    var total = board.length * w + Math.max(0, board.length - 1) * gap;
    var x0 = 640 - total / 2;
    return board.map(function (c, i) {
      var rect = { uid: c.uid, x: x0 + i * (w + gap), y: cy - h / 2, w: w, h: h };
      posCache[c.uid] = { x: rect.x + w / 2, y: cy };
      return rect;
    });
  }

  // Visual-only offset for dashes and hit shake; hit rects never move.
  function fxOffset(side, uid) {
    var ox = 0, oy = 0;
    var lu = uid ? lunges[uid] : null;
    if (lu) {
      var k = Math.sin(Math.PI * Math.min(1, lu.t / 0.38));
      ox += (lu.tx - lu.fx) * 0.30 * k;
      oy += (lu.ty - lu.fy) * 0.30 * k - 14 * k;
    }
    var ji = jitters[side + ':' + (uid || 'hero')];
    if (ji) {
      var amp = 9 * Math.max(0, 1 - ji.t / 0.32);
      ox += (Math.random() - 0.5) * 2 * amp;
      oy += (Math.random() - 0.5) * 2 * amp;
    }
    return { x: ox, y: oy };
  }

  function drawBattle(t) {
    var p = battle.sides.p, e = battle.sides.e;
    // Platforms
    [268, 448].forEach(function (cy, i) {
      ctx.save();
      ctx.fillStyle = i === 0 ? 'rgba(226,72,61,0.07)' : 'rgba(95,208,106,0.07)';
      ctx.beginPath(); ctx.ellipse(640, cy + 62, 360, 34, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(183,140,255,0.25)'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.restore();
    });
    // Header: duel + foe
    R.drawPanel(ctx, 14, 12, 330, 52, 0.82);
    R.text(ctx, 'Duel ' + battle.tier + ' — ' + battle.foe.name + ', ' + battle.foe.title,
      30, 38, 17, '#fff6e0', 'left', R.SERIF, '700');
    // Foe hand backs
    e.hand.forEach(function (_, i) {
      var n = e.hand.length, spacing = Math.min(44, 340 / Math.max(1, n));
      var x = 640 - (spacing * (n - 1)) / 2 + i * spacing - 24;
      ctx.save(); ctx.translate(x + 24, 34); ctx.rotate((i - (n - 1) / 2) * 0.06);
      R.drawCardBack(ctx, -24, -34, 48, 68, t);
      ctx.restore();
    });
    // Heroes
    var heroEOff = fxOffset('e', null);
    R.drawHero(ctx, HERO_E.x + heroEOff.x, HERO_E.y + heroEOff.y, HERO_E.r, e, foeDef(), {
      t: t, targetable: isTarget('e', null), flash: flashes['e:hero'] || 0
    });
    R.text(ctx, battle.foe.name, HERO_E.x, HERO_E.y + HERO_E.r + 16, 15, '#ffb8b0', 'center', R.SERIF, '700');
    R.drawEnergy(ctx, 716, 104, e.energy, e.maxEnergy, t);
    R.text(ctx, e.energy + '/' + e.maxEnergy, 716 + e.maxEnergy * 24 + 16, 104, 15, '#a8e6ff', 'left', R.SANS, '800');
    // Boards
    layout.boardE = boardRow('e', 268);
    layout.boardP = boardRow('p', 448);
    layout.boardE.forEach(function (rect, i) {
      var off = fxOffset('e', rect.uid);
      R.drawCreature(ctx, rect.x + off.x, rect.y + off.y, rect.w, rect.h, e.board[i], {
        t: t, targetable: isTarget('e', rect.uid), flash: flashes['e:' + rect.uid] || 0
      });
    });
    layout.boardP.forEach(function (rect, i) {
      var c = p.board[i];
      var ready = battle.turn === 'p' && !c.sick && !c.frozen && !c.attacked && c.atk > 0;
      var off2 = fxOffset('p', rect.uid);
      R.drawCreature(ctx, rect.x + off2.x, rect.y + off2.y, rect.w, rect.h, c, {
        t: t, ready: ready, targetable: isTarget('p', rect.uid),
        selected: targeting && targeting.attackerUid === rect.uid,
        flash: flashes['p:' + rect.uid] || 0
      });
    });
    if (!e.board.length) R.text(ctx, '— no creatures —', 640, 268, 15, 'rgba(201,191,255,0.45)', 'center', R.SERIF, 'italic');
    if (!p.board.length) R.text(ctx, 'Play a creature card to build your board', 640, 448, 15, 'rgba(201,191,255,0.45)', 'center', R.SERIF, 'italic');
    // Targeting arrow
    if (targeting) {
      var from = targeting.kind === 'attack' ? posOf('p', targeting.attackerUid)
        : targeting.kind === 'power' ? POWER : { x: 700, y: 640 };
      var focusT = targeting.targets[targeting.focus];
      var to = focusT ? posOf(focusT.side, focusT.uid) : mouse;
      var useMouse = inRect(mouse.x, mouse.y, { x: 0, y: 0, w: W, h: 600 });
      var dest = useMouse && mouse.x > 0 ? mouse : to;
      // Pulse ring on every legal target, not just the focused one
      targeting.targets.forEach(function (tg) {
        var tp2 = posOf(tg.side, tg.uid);
        ctx.save();
        ctx.strokeStyle = 'rgba(255,93,93,' + (0.55 + 0.35 * Math.sin(t * 7)) + ')';
        ctx.lineWidth = 2.6;
        R.circle(ctx, tp2.x, tp2.y, (tg.uid ? 64 : 60) + 4 * Math.sin(t * 7)); ctx.stroke();
        ctx.restore();
      });
      ctx.save();
      ctx.strokeStyle = '#ff8a8a'; ctx.lineWidth = 3.6; ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,93,93,0.8)'; ctx.shadowBlur = 8;
      ctx.setLineDash([11, 8]);
      ctx.lineDashOffset = -t * 46;
      var ctrlX = (from.x + dest.x) / 2, ctrlY = Math.min(from.y, dest.y) - 78;
      ctx.beginPath(); ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(ctrlX, ctrlY, dest.x, dest.y);
      ctx.stroke(); ctx.setLineDash([]);
      // Arrowhead aligned to the curve tangent at the destination
      var ang = Math.atan2(dest.y - ctrlY, dest.x - ctrlX);
      ctx.fillStyle = '#ff8a8a';
      ctx.save(); ctx.translate(dest.x, dest.y); ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(14, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      R.circle(ctx, dest.x, dest.y, 6 + 2 * Math.sin(t * 8)); ctx.fill();
      R.circle(ctx, from.x, from.y, 6); ctx.fill();
      ctx.restore();
      R.drawPanel(ctx, 470, 342, 340, 34, 0.92);
      R.text(ctx, (targeting.kind === 'attack' ? 'Choose who to attack' : 'Choose a target') + '  ·  Esc cancels',
        640, 360, 15.5, '#ffd9d4', 'center', R.SANS, '700');
    }
    // Log
    R.drawPanel(ctx, 14, 196, 204, 196, 0.72);
    R.text(ctx, 'DUEL LOG', 116, 214, 12, '#7d78a8', 'center', R.SANS, '800');
    var logY = 236;
    var logLines = battle.log.slice(-7);
    logLines.forEach(function (line, i) {
      ctx.font = '11.5px ' + R.SANS;
      R.wrap(ctx, line, 186).slice(0, 2).forEach(function (l2) {
        if (logY < 384) {
          R.text(ctx, l2, 24, logY, 11.5, i === logLines.length - 1 ? '#e8ecff' : '#a9a3d6', 'left');
        }
        logY += 14;
      });
      logY += 5;
    });
    // Chain meter: element icon + colour follow the live chain, the
    // whole panel pulses harder the longer the chain runs.
    var chainEl = battle.chainEl ? AB.ELEMENTS[battle.chainEl] : null;
    ctx.save();
    if (battle.chain >= 2 && chainEl) {
      ctx.shadowColor = chainEl.main;
      ctx.shadowBlur = 16 + 10 * Math.sin(t * (4 + battle.chain));
    }
    R.drawPanel(ctx, 14, 408, 204, 84, 0.88);
    ctx.restore();
    if (chainEl && battle.chain >= 1) {
      ctx.save();
      ctx.strokeStyle = chainEl.main; ctx.lineWidth = battle.chain >= 2 ? 2.8 : 1.8;
      R.rr(ctx, 14, 408, 204, 84, 16); ctx.stroke();
      ctx.restore();
      var pulse = battle.chain >= 2 ? 1 + 0.10 * Math.sin(t * (5 + battle.chain)) : 1;
      R.text(ctx, chainEl.icon, 52, 440, 34 * pulse, chainEl.glow);
      R.text(ctx, 'CHAIN x' + battle.chain, 140, 432, 23 * pulse, chainEl.glow, 'center', R.SANS, '800');
      // Link pips: one lit dot per card in the chain
      for (var lp = 0; lp < 5; lp++) {
        ctx.fillStyle = lp < battle.chain ? chainEl.main : 'rgba(140,150,200,0.35)';
        R.circle(ctx, 96 + lp * 22, 456, lp < battle.chain ? 6.5 : 4.5); ctx.fill();
      }
      R.text(ctx, 'Next ' + chainEl.name + ' card: +' + Math.min(3, battle.chain) + ' power',
        116, 478, 13, '#e8ecff', 'center', R.SANS, '700');
    } else {
      R.text(ctx, 'ELEMENTAL CHAIN', 116, 428, 15, '#a9a3d6', 'center', R.SANS, '800');
      ['ember', 'frost', 'storm', 'verdant', 'arcane'].forEach(function (elId, idx) {
        ctx.globalAlpha = 0.55 + 0.3 * Math.sin(t * 2.4 + idx * 1.3);
        R.text(ctx, AB.ELEMENTS[elId].icon, 52 + idx * 32, 452, 19, AB.ELEMENTS[elId].glow);
      });
      ctx.globalAlpha = 1;
      R.text(ctx, 'Same element twice = amplified', 116, 478, 12.5, '#cdbfff');
    }
    // Decks / discards
    drawPile(1196, 150, e.deck.length, 'Foe deck');
    drawPile(1196, 430, p.deck.length, 'Your deck');
    R.text(ctx, 'Discard ' + p.discard.length, 1227, 566, 12.5, '#a9a3d6');
    R.text(ctx, 'Foe discard ' + e.discard.length, 1227, 286, 12.5, '#a9a3d6');
    // Player hero + power + energy
    var heroPOff = fxOffset('p', null);
    R.drawHero(ctx, HERO_P.x + heroPOff.x, HERO_P.y + heroPOff.y, HERO_P.r, p, deckDef(), {
      t: t, targetable: isTarget('p', null), flash: flashes['p:hero'] || 0
    });
    R.text(ctx, deckDef().hero + ', ' + deckDef().title, HERO_P.x, HERO_P.y + HERO_P.r + 18, 14.5, '#ffe9a8', 'center', R.SERIF, '700');
    drawPowerButton(t);
    R.text(ctx, 'ENERGY', 372, 536, 12, '#7d78a8', 'left', R.SANS, '800');
    R.drawEnergy(ctx, 384, 562, p.energy, p.maxEnergy, t);
    R.text(ctx, p.energy + ' / ' + p.maxEnergy, 384 + p.maxEnergy * 24 + 14, 562, 17, '#a8e6ff', 'left', R.SANS, '800');
    // End turn
    var myTurn = battle.turn === 'p' && battle.phase === 'play';
    button('endTurn', 1064, 596, 182, 58, myTurn ? 'END TURN ⏭' : 'FOE TURN…',
      { disabled: !myTurn, size: 20, glow: myTurn ? 'rgba(95,208,106,0.7)' : undefined });
    R.text(ctx, 'Space', 1155, 672, 12, '#7d78a8');
    // Hand
    drawHand(t);
    drawTutorial(t);
    topBar(true);
  }
  // First-duel guide strip: three steps, current one lit, closable.
  function drawTutorial(t) {
    if (save.tutorialDone || !run || run.tier !== 1 || battle.phase !== 'play') return;
    var step = !tutPlayed ? 0 : (!tutAttacked ? 1 : 2);
    var x = 806, y = 10, w = 308, h = 44;
    ctx.save();
    ctx.fillStyle = 'rgba(16,13,42,0.92)';
    R.rr(ctx, x, y, w, h, 22); ctx.fill();
    ctx.strokeStyle = 'rgba(255,209,102,0.75)'; ctx.lineWidth = 1.8; ctx.stroke();
    var labels = ['1 Play glowing card', '2 Attack', '3 End turn'];
    var cx = x + 16;
    labels.forEach(function (label, idx) {
      var done = idx < step, current = idx === step;
      var shown = (done ? '✓ ' : '') + label;
      ctx.font = (current ? '800 ' : '600 ') + '12.5px ' + R.SANS;
      var tw = ctx.measureText(shown).width;
      if (current) {
        ctx.fillStyle = 'rgba(255,209,102,' + (0.20 + 0.10 * Math.sin(t * 5)) + ')';
        R.rr(ctx, cx - 5, y + 10, tw + 10, 24, 12); ctx.fill();
      }
      R.text(ctx, shown, cx, y + h / 2 + 1, 12.5,
        done ? '#8fe388' : (current ? '#ffd166' : '#a9a3d6'), 'left', R.SANS, current ? '800' : '600');
      cx += tw + 13;
      if (idx < 2) { R.text(ctx, '›', cx - 10, y + h / 2, 15, '#7d78a8'); }
    });
    R.text(ctx, '✕', x + w - 18, y + h / 2 + 1, 15, '#cdbfff', 'center', R.SANS, '800');
    ctx.restore();
    layout.buttons.push({ id: 'closeTutorial', x: x + w - 36, y: y, w: 36, h: h, overlay: !!overlay });
  }
  function drawPile(x, y, count, label) {
    R.drawCardBack(ctx, x, y, 62, 88, tGlobal);
    R.gem(ctx, x + 56, y + 82, 15, '#4f9be0', '#144a73', String(count), 16);
    R.text(ctx, label, x + 31, y + 108, 12.5, '#a9a3d6');
  }
  function drawPowerButton(t) {
    var p = battle.sides.p, power = p.power;
    var usable = E.canPower(battle, 'p');
    var el = AB.ELEMENTS[deckDef().els[0]];
    var hover = inCircle(mouse.x, mouse.y, POWER);
    ctx.save();
    if (usable) { ctx.shadowColor = el.main; ctx.shadowBlur = 16 + 6 * Math.sin(t * 4); }
    ctx.fillStyle = usable
      ? R.grad(ctx, POWER.x, POWER.y - POWER.r, POWER.x, POWER.y + POWER.r, [[0, el.glow], [1, el.deep]])
      : 'rgba(52,48,92,0.9)';
    R.circle(ctx, POWER.x, POWER.y, POWER.r); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = usable ? '#ffe9a8' : '#55517a'; ctx.lineWidth = 2.4;
    R.circle(ctx, POWER.x, POWER.y, POWER.r - 2); ctx.stroke();
    R.text(ctx, '✦', POWER.x, POWER.y - 4, 30, usable ? '#ffffff' : '#8f8bb3');
    R.gem(ctx, POWER.x + POWER.r * 0.72, POWER.y - POWER.r * 0.72, 13, '#4f9be0', '#144a73', String(power.cost), 15);
    ctx.restore();
    R.text(ctx, power.name, POWER.x, POWER.y + POWER.r + 16, 13.5, usable ? '#ffe9a8' : '#8f8bb3', 'center', R.SANS, '700');
    if (p.powerUsed) R.text(ctx, '(used)', POWER.x, POWER.y + POWER.r + 34, 11.5, '#7d78a8');
    layout.buttons.push({ id: 'power', x: POWER.x - POWER.r, y: POWER.y - POWER.r, w: POWER.r * 2, h: POWER.r * 2, overlay: !!overlay });
    if (hover) {
      R.drawPanel(ctx, POWER.x - 110, POWER.y - POWER.r - 74, 220, 56, 0.95);
      R.text(ctx, power.name + ' — ' + power.cost + ' energy', POWER.x, POWER.y - POWER.r - 56, 14, '#ffe9a8', 'center', R.SANS, '700');
      R.text(ctx, power.text, POWER.x, POWER.y - POWER.r - 34, 13, '#e8ecff');
    }
  }
  function drawHand(t) {
    var p = battle.sides.p, n = p.hand.length;
    layout.hand = [];
    if (!n) {
      R.text(ctx, 'Your hand is empty — end your turn to draw.', 700, 700, 16, '#a9a3d6', 'center', R.SERIF, 'italic');
      return;
    }
    var w = 124, h = 174;
    var spacing = n <= 4 ? 108 : Math.max(66, Math.min(100, 600 / (n - 1)));
    var totalW = spacing * (n - 1) + w;
    var x0 = 712 - totalW / 2;
    // First pass: rects (for hover detection), hovered card drawn last.
    var rects = p.hand.map(function (_, i) {
      var arc = Math.abs(i - (n - 1) / 2) * 5;
      return { idx: i, x: x0 + i * spacing, y: 598 + arc, w: w, h: h, rot: (i - (n - 1) / 2) * 0.04 };
    });
    var hoverIdx = -1;
    for (var i = rects.length - 1; i >= 0; i--) {
      if (inRect(mouse.x, mouse.y, rects[i])) { hoverIdx = i; break; }
    }
    var order = rects.map(function (_, i2) { return i2; });
    if (hoverIdx >= 0) { order.splice(hoverIdx, 1); order.push(hoverIdx); }
    order.forEach(function (i3) {
      var r = rects[i3], id = p.hand[i3], card = AB.CARDS[id];
      var playable = battle.turn === 'p' && E.canPlay(battle, 'p', i3);
      var chainMatch = playable && battle.chain >= 1 && battle.chainEl === card.el;
      // Playable cards hover and bob; chain matches bob higher still.
      var bobLift = playable ? (chainMatch ? 16 : 9) + 3.5 * Math.sin(t * 4.2 + i3 * 0.9) : 0;
      var lift = i3 === hoverIdx ? 52 : (i3 === selectedHand ? 26 : bobLift);
      var scale = i3 === hoverIdx ? 1.14 : 1;
      ctx.save();
      ctx.translate(r.x + w / 2, r.y + h / 2 - lift);
      ctx.rotate(i3 === hoverIdx ? 0 : r.rot);
      ctx.scale(scale, scale);
      R.drawCard(ctx, -w / 2, -h / 2, w, h, id, {
        t: t, playable: playable, dim: battle.turn === 'p' && !playable,
        chainMatch: chainMatch, chainBonus: Math.min(3, battle.chain),
        selected: i3 === selectedHand
      });
      ctx.restore();
      if (playable && i3 !== hoverIdx && !chainMatch) {
        R.text(ctx, '▼', r.x + w / 2, r.y - lift - 13 + 3 * Math.sin(t * 5 + i3),
          15, '#ffd166', 'center', R.SANS, '800');
      }
      layout.hand.push({ idx: i3, x: r.x, y: r.y - lift, w: w, h: h });
    });
    // layout.hand must be indexable by draw order for reverse hit-testing;
    // rects already carry their hand idx.
  }

  function drawHelp() {
    ctx.fillStyle = 'rgba(4,4,18,0.72)'; ctx.fillRect(0, 0, W, H);
    R.drawPanel(ctx, 190, 78, 900, 644, 0.97);
    R.text(ctx, 'How to Play', 640, 124, 38, '#ffe9a8', 'center', R.SERIF, '800');
    var left = [
      ['The duel', 'Reduce the foe hero to 0 Health before they do the same to you. Win, draft a reward card, and face a stronger foe. How far up the ladder can you climb?'],
      ['Your turn', 'Energy refills and grows by 1 each turn (max 9). You draw 2 cards. Click a glowing card to play it; cards that need a target highlight legal targets. Click a ready creature (green glow), then its victim. Space ends your turn.'],
      ['Elemental Chain', 'Play 2+ cards of the SAME element in one turn: each follow-up is amplified (+1, then +2, then +3) — bigger damage, heals, and creatures enter stronger. Sequence your hand around the chain!'],
      ['Deckbuilding', 'Pick 1 of 3 decks, draft 3 cards before the first duel, then draft 1 reward after every victory. Your deck is your run.']
    ];
    var right = [
      ['Keywords', 'Orange gem = Attack, red gem = Health.  Charge: attacks immediately.  Taunt: must be attacked first.  Aegis: negates first damage.  Venom: destroys creatures it damages.  Regeneration: heals each turn.'],
      ['Status effects', '❄ Frozen: cannot attack next turn.  ☠ Poison: takes that much damage at its turn start, fading by 1 each turn.  🛡 Armour: absorbs hero damage first.  Weakened: reduced Attack.'],
      ['Hero power', 'Once per turn for 2 energy — the glowing orb beside your hero.'],
      ['Controls', 'Mouse / touch: click cards, creatures, targets.  Keys 1–8: select a hand card.  Enter: play / confirm target.  ←/→: cycle targets.  Space: end turn.  H: help.  P/Esc: pause.  M: mute.']
    ];
    function column(items, x) {
      var y = 168;
      items.forEach(function (item) {
        R.text(ctx, item[0], x, y, 18, '#ffd166', 'left', R.SERIF, '700');
        y += 24;
        ctx.font = '14.5px ' + R.SANS;
        R.wrap(ctx, item[1], 396).forEach(function (line) {
          R.text(ctx, line, x, y, 14.5, '#e8ecff', 'left');
          y += 20;
        });
        y += 18;
      });
    }
    column(left, 232);
    column(right, 664);
    button('closeOverlay', 540, 650, 200, 50, 'Close', { size: 19 });
  }
  function drawPause() {
    ctx.fillStyle = 'rgba(4,4,18,0.72)'; ctx.fillRect(0, 0, W, H);
    R.drawPanel(ctx, 440, 190, 400, 420, 0.97);
    R.text(ctx, 'Paused', 640, 252, 40, '#ffe9a8', 'center', R.SERIF, '800');
    button('resume', 520, 300, 240, 52, 'Resume', { size: 20 });
    button('help', 520, 366, 240, 52, 'How to Play', { size: 20 });
    button('mute', 520, 432, 240, 52, save.muted ? 'Unmute 🔊' : 'Mute 🔇', { size: 20 });
    button('restartRun', 520, 498, 240, 52, 'Abandon Run', { size: 20 });
    button('quitTitle', 545, 556, 190, 44, 'Title Screen', { size: 16 });
  }

  function drawFx(dt) {
    // Dash / hit-shake clocks (visual only, never gate input)
    Object.keys(lunges).forEach(function (uid) {
      lunges[uid].t += dt;
      if (lunges[uid].t > 0.38) delete lunges[uid];
    });
    Object.keys(jitters).forEach(function (key) {
      jitters[key].t += dt;
      if (jitters[key].t > 0.32) delete jitters[key];
    });
    // Expanding impact rings
    rings = rings.filter(function (r) {
      r.t += dt * 2.6;
      if (r.t >= 1) return false;
      ctx.save();
      ctx.globalAlpha = (1 - r.t) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.width * (1 - r.t * 0.6));
      R.circle(ctx, r.x, r.y, 12 + (r.maxR - 12) * (1 - Math.pow(1 - r.t, 2))); ctx.stroke();
      ctx.restore();
      return true;
    });
    // Ghosts: flying cards, slash arcs, dissolving spirits.
    ghosts = ghosts.filter(function (g) {
      if (g.slash) {
        g.t += dt * 3.4;
        if (g.t >= 1) return false;
        var elc = g.el ? AB.ELEMENTS[g.el] : null;
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.globalAlpha = 1 - g.t;
        ctx.strokeStyle = elc ? elc.glow : '#ffffff';
        ctx.lineCap = 'round';
        for (var si2 = 0; si2 < 3; si2++) {
          ctx.lineWidth = 7 - si2 * 2;
          ctx.beginPath();
          var a0 = -2.2 + g.t * 2.6 + si2 * 0.22;
          ctx.arc(0, 0, 52 - si2 * 9, a0, a0 + 1.15);
          ctx.stroke();
        }
        ctx.restore();
        return true;
      }
      if (g.dissolve) {
        g.t += dt * 1.5;
        if (g.t >= 1) return false;
        var card = AB.CARDS[g.cardId];
        ctx.save();
        ctx.globalAlpha = (1 - g.t) * 0.9;
        R.drawSpirit(ctx, g.x, g.y - g.t * 46, 46 * (1 + g.t * 0.25), card.art, card.el, tGlobal, card.rarity);
        ctx.restore();
        if (Math.random() < 0.75) {
          burst(g.x + (Math.random() - 0.5) * 60, g.y - g.t * 40,
            AB.ELEMENTS[card.el].glow, 2, 55, SHAPE_FOR_EL[card.el]);
        }
        return true;
      }
      g.t += dt * 2.4;
      var k = Math.min(1, g.t), ease = 1 - Math.pow(1 - k, 3);
      var x = g.x + (g.tx - g.x) * ease, y = g.y + (g.ty - g.y) * ease - Math.sin(k * Math.PI) * 60;
      // Element trail behind the flying card
      if (g.el && Math.random() < 0.85) {
        burst(x, y + 40, AB.ELEMENTS[g.el].main, 2, 46, SHAPE_FOR_EL[g.el]);
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.sin(k * Math.PI) * (g.back ? 0.16 : -0.13));
      var gs = 0.82 + 0.30 * Math.sin(k * Math.PI);
      ctx.scale(gs, gs);
      ctx.globalAlpha = 1 - k * 0.30;
      if (g.back) R.drawCardBack(ctx, -31, -44, 62, 88, tGlobal);
      else R.drawCard(ctx, -52, -73, 104, 146, g.cardId, { t: tGlobal, playable: true });
      ctx.restore();
      if (g.t >= 1 && g.el) ring(g.tx, g.ty, AB.ELEMENTS[g.el].glow, 84, 4);
      return g.t < 1;
    });
    particles = particles.filter(function (pt) {
      pt.life += dt;
      pt.x += pt.vx * dt; pt.y += pt.vy * dt;
      pt.vy += (pt.shape === 'plus' || pt.shape === 'leaf' ? -60 : 190) * dt;
      pt.vx *= 0.985; pt.rot += pt.vr * dt;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.strokeStyle = pt.color;
      ctx.translate(pt.x, pt.y);
      if (pt.shape === 'spark') { // electric streak along velocity
        ctx.lineWidth = 2.2; ctx.lineCap = 'round';
        var vl = Math.max(1, Math.hypot(pt.vx, pt.vy));
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(-pt.vx / vl * pt.r * 4.2, -pt.vy / vl * pt.r * 4.2); ctx.stroke();
      } else if (pt.shape === 'shard') { // ice splinter
        ctx.rotate(pt.rot);
        ctx.beginPath();
        ctx.moveTo(0, -pt.r * 2.1); ctx.lineTo(pt.r * 0.8, pt.r * 1.4); ctx.lineTo(-pt.r * 0.8, pt.r * 1.4);
        ctx.closePath(); ctx.fill();
      } else if (pt.shape === 'leaf') {
        ctx.rotate(pt.rot);
        ctx.beginPath(); ctx.ellipse(0, 0, pt.r * 0.75, pt.r * 1.6, 0, 0, Math.PI * 2); ctx.fill();
      } else if (pt.shape === 'star') {
        R.text(ctx, '✦', 0, 0, pt.r * 3.4, pt.color);
      } else if (pt.shape === 'plus') { // healing motes rise
        R.text(ctx, '+', 0, 0, pt.r * 4.4, pt.color, 'center', R.SANS, '800');
      } else { // ember with a hot core
        ctx.shadowColor = pt.color; ctx.shadowBlur = 9;
        R.circle(ctx, 0, 0, pt.r); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        R.circle(ctx, 0, 0, pt.r * 0.42); ctx.fill();
      }
      ctx.restore();
      return pt.life < pt.max;
    });
    floaters = floaters.filter(function (f) {
      f.t += dt; f.y -= dt * (f.big ? 40 : 52);
      if (f.t >= f.max) return false;
      // Pop-in scale, then settle; big (crit/chain) numbers punch harder
      var pop = f.t < 0.14 ? 0.6 + (f.t / 0.14) * (f.big ? 0.62 : 0.48)
        : 1 + Math.max(0, 0.22 - (f.t - 0.14)) * (f.big ? 0.9 : 0.4);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - Math.max(0, f.t - f.max * 0.58) / (f.max * 0.42));
      ctx.font = '800 ' + (f.size * pop) + 'px ' + R.SANS;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = f.big ? 7 : 5;
      ctx.strokeStyle = 'rgba(10,6,26,0.88)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.shadowColor = f.big ? f.color : 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = f.big ? 16 : 6;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
      return true;
    });
    Object.keys(flashes).forEach(function (key) {
      flashes[key] -= dt * 3.2;
      if (flashes[key] <= 0) delete flashes[key];
    });
    if (banner) {
      banner.t += dt;
      var bt = banner.t;
      if (bt > 1.5) banner = null;
      else {
        var alpha = bt < 0.18 ? bt / 0.18 : (bt > 1.15 ? (1.5 - bt) / 0.35 : 1);
        var scale = 1 + Math.max(0, 0.25 - bt) * 0.9;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(640, 360); ctx.scale(scale, scale);
        ctx.shadowColor = 'rgba(0,0,0,0.85)'; ctx.shadowBlur = 18;
        R.text(ctx, banner.text, 0, banner.sub ? -18 : 0, 56, banner.color, 'center', R.SERIF, '800');
        if (banner.sub) R.text(ctx, banner.sub, 0, 26, 21, '#e8ecff', 'center', R.SERIF, 'italic');
        ctx.restore();
      }
    }
    if (hint) {
      hint.t += dt;
      if (hint.t > 2.6) hint = null;
      else {
        ctx.save();
        ctx.globalAlpha = hint.t > 2.1 ? (2.6 - hint.t) / 0.5 : 1;
        R.drawPanel(ctx, 440, 540, 400, 40, 0.92);
        R.text(ctx, hint.text, 640, 560, 15.5, '#ffd9d4', 'center', R.SANS, '600');
        ctx.restore();
      }
    }
  }

  // ---------- main loop ----------
  function frame(ts) {
    var dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    tGlobal += dt;
    // AI pacing
    if (screen === 'battle' && battle && battle.phase === 'play' && battle.turn === 'e' && !overlay) {
      foeTimer -= dt;
      if (foeTimer <= 0) {
        var ev = [];
        if (E.aiStep(battle, ev)) {
          processEvents(ev);
          foeTimer = 0.85;
        } else {
          var ev2 = [];
          E.endTurn(battle, ev2);
          processEvents(ev2);
          AB.Audio.play('turn');
        }
      }
    }
    if (resultTimer > 0) {
      resultTimer -= dt;
      if (resultTimer <= 0) { resultTimer = -1; onBattleEnd(); }
    }
    layout = { buttons: [], hand: [], boardP: layout.boardP || [], boardE: layout.boardE || [], cards: [] };
    ctx.save();
    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake = Math.max(0, shake - dt * 26);
    }
    R.drawBackground(ctx, tGlobal, screen === 'battle');
    if (screen === 'title') drawTitle(tGlobal);
    else if (screen === 'deck') drawDeckSelect(tGlobal);
    else if (screen === 'draft') drawDraft(tGlobal, false);
    else if (screen === 'reward') drawDraft(tGlobal, true);
    else if (screen === 'result') drawResult(tGlobal);
    else if (screen === 'battle' && battle) drawBattle(tGlobal);
    drawFx(dt);
    if (overlay === 'help') drawHelp();
    else if (overlay === 'pause') drawPause();
    ctx.restore();
    requestAnimationFrame(frame);
  }

  // ---------- fit canvas to window ----------
  function fit() {
    var scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = Math.floor(W * scale) + 'px';
    canvas.style.height = Math.floor(H * scale) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();

  // ---------- debug / playtest hooks ----------
  function showcase() {
    // A rich mid-battle tableau (also used for screenshots): real state,
    // reached by playing real cards through the engine.
    E.setSeed(20261218);
    run = { deckIdx: 0, cards: AB.DECKS[0].list.concat(['chain_lightning', 'phoenix_herald', 'meteor_call']), tier: 2, wins: 1 };
    startBattle();
    var ev = [];
    battle.sides.p.hand = ['pyre_golem', 'cinder_wolf', 'ember_imp'];
    battle.sides.p.energy = 9;
    E.playCard(battle, 'p', 0, null, ev); // Pyre Golem (Taunt)
    E.playCard(battle, 'p', 0, null, ev); // Cinder Wolf
    E.endTurn(battle, ev);
    battle.sides.e.hand = ['glacier_knight', 'frost_sprite', 'arcane_adept', 'toxic_bloom'];
    battle.sides.e.energy = 9;
    E.playCard(battle, 'e', 0, null, ev);
    E.playCard(battle, 'e', 0, null, ev);
    E.playCard(battle, 'e', 0, null, ev);
    // Real status plays: poison the golem, then (next turn) freeze the
    // knight and poison the sprite, so badges/shells show true state.
    E.playCard(battle, 'e', 0, { side: 'p', uid: battle.sides.p.board[0].uid }, ev);
    E.endTurn(battle, ev); // poison ticks on the golem here
    battle.sides.p.hand = ['frost_shard', 'toxic_bloom'];
    battle.sides.p.energy = 9;
    E.playCard(battle, 'p', 0, { side: 'e', uid: battle.sides.e.board[0].uid }, ev);
    E.playCard(battle, 'p', 0, { side: 'e', uid: battle.sides.e.board[1].uid }, ev);
    battle.sides.p.hand = ['ember_imp', 'cinder_lance', 'flame_wave', 'chain_lightning', 'surge'];
    battle.sides.p.energy = 6; battle.sides.p.maxEnergy = 6;
    battle.sides.p.hero.armor = 4;
    battle.sides.e.hero.poison = 2;
    battle.chainEl = 'ember'; battle.chain = 2; battle.cardsThisTurn = 2;
    battle.log.push('Elemental Chain x2 (+1)!');
    processEvents(ev);
    ghosts = []; banner = null; floaters = []; particles = []; rings = [];
    // Mid-attack tableau: ready wolf selected, legal targets lit.
    var wolf = battle.sides.p.board[1];
    if (wolf) beginTargeting('attack', { attackerUid: wolf.uid }, E.validAttackTargets(battle, 'p'));
    mouse = { x: HERO_E.x, y: HERO_E.y }; // aim the targeting arrow at the foe hero
    return E.summary(battle);
  }
  window.__game = {
    version: '1.0.0',
    screen: function () { return screen; },
    overlay: function () { return overlay; },
    state: function () { return battle ? E.summary(battle) : null; },
    run: function () { return run ? { deckIdx: run.deckIdx, tier: run.tier, wins: run.wins, cards: run.cards.slice() } : null; },
    save: function () { return JSON.parse(JSON.stringify(save)); },
    click: function (x, y) { mouse = { x: x, y: y }; handleClick(x, y); },
    move: function (x, y) { mouse = { x: x, y: y }; },
    key: function (k) { handleKey(k); },
    layout: function () { return JSON.parse(JSON.stringify(layout)); },
    startRun: startRun,
    draftPick: draftPick,
    draftChoices: function () { return draftChoices.slice(); },
    playHand: function (i, target) { return doPlayCard(i, target || null); },
    attackWith: function (uid, target) { return doAttack(uid, target); },
    usePower: function (target) { return doPower(target || null); },
    endTurn: doEndTurn,
    showcase: showcase,
    forceWin: function () {
      if (!battle) return false;
      battle.sides.e.hero.hp = 0;
      battle.phase = 'over'; battle.winner = 'p';
      processEvents([{ k: 'win', side: 'p' }]);
      return true;
    },
    forceLose: function () {
      if (!battle) return false;
      battle.sides.p.hero.hp = 0;
      battle.phase = 'over'; battle.winner = 'e';
      processEvents([{ k: 'win', side: 'e' }]);
      return true;
    }
  };

  // Optional scene deep-link for screenshots: ?scene=deck|draft|battle|showcase
  try {
    var params = new URLSearchParams(window.location.search);
    var scene = params.get('scene');
    if (params.get('seed')) E.setSeed(Number(params.get('seed')));
    if (scene === 'deck') screen = 'deck';
    else if (scene === 'draft') startRun(0);
    else if (scene === 'battle') { startRun(0); draftPick(0); draftPick(0); draftPick(0); }
    else if (scene === 'showcase') showcase();
    else if (scene === 'help') overlay = 'help';
  } catch (e) { /* deep-link is best-effort */ }

  requestAnimationFrame(frame);
})();
