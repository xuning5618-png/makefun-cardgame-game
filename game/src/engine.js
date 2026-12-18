// Aetherbound Duels — battle rules and the AI opponent. No DOM, no painting.
// Every action appends cosmetic events ({k, side, uid, amount, el, text})
// that main.js turns into floating numbers, particles and sounds.
// Extension point: a new spell effect = one case in applyFx(); a new
// keyword = a flag on the creature plus its check in damage/attack.
(function () {
  'use strict';
  var AB = window.AB || (window.AB = {});
  var uidSeq = 1;

  // Small seedable RNG so headless playtests can be deterministic.
  var seed = (Date.now() % 2147483647) || 1;
  function rnd() { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function pick(a) { return a[Math.floor(rnd() * a.length)]; }

  function other(side) { return side === 'p' ? 'e' : 'p'; }
  function cardOf(id) { return AB.CARDS[id]; }

  function makeSide(deckDef, cardIds, heroName, heroTitle, hp) {
    return {
      def: deckDef, power: deckDef.power,
      hero: { name: heroName, title: heroTitle, hp: hp, maxHp: hp, armor: 0, poison: 0 },
      deck: shuffle(cardIds.slice()), hand: [], discard: [], board: [],
      energy: 3, maxEnergy: 3, powerUsed: false, turnsTaken: 0, fatigue: 0
    };
  }

  function log(state, text) {
    state.log.push(text);
    if (state.log.length > 40) state.log.shift();
  }

  function newBattle(opts) {
    var foeHp = 24 + (opts.tier - 1) * 4;
    var state = {
      tier: opts.tier, foe: opts.foe,
      sides: {
        p: makeSide(opts.playerDef, opts.playerCards, opts.playerDef.hero, opts.playerDef.title, 30),
        e: makeSide(opts.foeDef, opts.foeDef.list.concat(opts.foeExtra || []), opts.foe.name, opts.foe.title, foeHp)
      },
      turn: 'p', phase: 'play', winner: null,
      chainEl: null, chain: 0, cardsThisTurn: 0, log: []
    };
    var ev = [];
    drawCards(state, 'p', 4, ev, true);
    drawCards(state, 'e', 4, ev, true);
    state.sides.p.turnsTaken = 1;
    log(state, 'Duel ' + opts.tier + ': ' + opts.foe.name + ' ' + opts.foe.title + ' appears!');
    log(state, 'Your turn. Chain same-element cards to amplify them.');
    return state;
  }

  function drawCards(state, side, n, ev, silent) {
    var s = state.sides[side];
    for (var i = 0; i < n; i++) {
      if (s.deck.length === 0) {
        if (s.discard.length === 0) {
          s.fatigue++;
          ev.push({ k: 'fatigue', side: side, amount: s.fatigue });
          damageHero(state, side, s.fatigue, ev, 'arcane');
          continue;
        }
        s.deck = shuffle(s.discard); s.discard = [];
        ev.push({ k: 'reshuffle', side: side });
        log(state, (side === 'p' ? 'You reshuffle' : 'Foe reshuffles') + ' the discard pile.');
      }
      var id = s.deck.pop();
      if (s.hand.length >= 8) {
        s.discard.push(id);
        ev.push({ k: 'burn', side: side, cardId: id });
        log(state, 'Hand full — ' + cardOf(id).name + ' is burned.');
      } else {
        s.hand.push(id);
        if (!silent) ev.push({ k: 'draw', side: side, cardId: id });
      }
    }
  }

  function creatureByUid(state, side, uid) {
    var b = state.sides[side].board;
    for (var i = 0; i < b.length; i++) if (b[i].uid === uid) return b[i];
    return null;
  }

  function checkWinner(state, ev) {
    if (state.phase === 'over') return;
    var pDead = state.sides.p.hero.hp <= 0, eDead = state.sides.e.hero.hp <= 0;
    if (!pDead && !eDead) return;
    state.phase = 'over';
    state.winner = eDead && !pDead ? 'p' : 'e';
    ev.push({ k: 'win', side: state.winner });
    log(state, state.winner === 'p' ? 'Victory!' : 'Defeat…');
  }

  function sweepDeaths(state, ev) {
    ['p', 'e'].forEach(function (side) {
      var s = state.sides[side];
      for (var i = s.board.length - 1; i >= 0; i--) {
        if (s.board[i].hp <= 0) {
          var c = s.board.splice(i, 1)[0];
          s.discard.push(c.id);
          ev.push({ k: 'death', side: side, uid: c.uid, cardId: c.id, el: cardOf(c.id).el });
          log(state, cardOf(c.id).name + ' is destroyed.');
        }
      }
    });
    checkWinner(state, ev);
  }

  function damageHero(state, side, amount, ev, el, bonus) {
    if (amount <= 0) return;
    var h = state.sides[side].hero;
    var absorbed = Math.min(h.armor, amount);
    h.armor -= absorbed;
    h.hp -= (amount - absorbed);
    ev.push({ k: 'damage', side: side, uid: null, amount: amount, absorbed: absorbed, el: el || 'ember', bonus: bonus || 0 });
  }

  // target: {side, uid} with uid null = hero. opts: {venom, el}
  function damageTarget(state, target, amount, ev, opts) {
    opts = opts || {};
    if (amount <= 0 || state.phase === 'over') return;
    if (!target.uid) { damageHero(state, target.side, amount, ev, opts.el, opts.bonus); return; }
    var c = creatureByUid(state, target.side, target.uid);
    if (!c) return;
    if (c.shieldUp) {
      c.shieldUp = false;
      ev.push({ k: 'shield', side: target.side, uid: c.uid, amount: amount, el: opts.el });
      log(state, cardOf(c.id).name + "'s Aegis absorbs the blow.");
      return;
    }
    c.hp -= amount;
    ev.push({ k: 'damage', side: target.side, uid: c.uid, amount: amount, el: opts.el || cardOf(c.id).el, bonus: opts.bonus || 0 });
    if (opts.venom && c.hp > 0) {
      c.hp = 0;
      ev.push({ k: 'venom', side: target.side, uid: c.uid });
      log(state, 'Venom claims ' + cardOf(c.id).name + '.');
    }
  }

  function healHero(state, side, amount, ev) {
    var h = state.sides[side].hero;
    var real = Math.min(amount, h.maxHp - h.hp);
    h.hp += real;
    if (real > 0) ev.push({ k: 'heal', side: side, uid: null, amount: real, el: 'verdant' });
    return real;
  }

  function gainArmor(state, side, amount, ev) {
    state.sides[side].hero.armor += amount;
    ev.push({ k: 'armor', side: side, uid: null, amount: amount, el: 'arcane' });
  }

  function freezeCreature(state, side, c, ev) {
    if (!c) return;
    c.frozen = Math.max(c.frozen, 1);
    ev.push({ k: 'freeze', side: side, uid: c.uid, el: 'frost' });
    log(state, cardOf(c.id).name + ' is Frozen.');
  }

  function allEnemyTargets(state, side) {
    var foe = other(side), out = [{ side: foe, uid: null }];
    state.sides[foe].board.forEach(function (c) { out.push({ side: foe, uid: c.uid }); });
    return out;
  }

  // The one place spell / battlecry / hero-power effects are resolved.
  // bonus is the elemental-chain amplifier (0..3) for spells.
  function applyFx(state, side, fx, n, m, target, bonus, el, ev) {
    var foe = other(side), s = state.sides[side], fs = state.sides[foe];
    switch (fx) {
      case 'dmg':
        damageTarget(state, target, n + bonus, ev, { el: el, bonus: bonus }); break;
      case 'dmgAll':
        fs.board.slice().forEach(function (c) {
          damageTarget(state, { side: foe, uid: c.uid }, n + bonus, ev, { el: el, bonus: bonus });
        }); break;
      case 'dmgAll2':
        fs.board.slice().forEach(function (c) {
          damageTarget(state, { side: foe, uid: c.uid }, 2, ev, { el: el });
        }); break;
      case 'meteor':
        fs.board.slice().forEach(function (c) {
          damageTarget(state, { side: foe, uid: c.uid }, n + bonus, ev, { el: el, bonus: bonus });
        });
        damageHero(state, foe, n + bonus, ev, el, bonus); break;
      case 'chainBolt': {
        damageTarget(state, target, n + bonus, ev, { el: el, bonus: bonus });
        sweepDeaths(state, ev);
        var used = [target.uid || 'hero'], amounts = [2, 1];
        for (var i = 0; i < amounts.length; i++) {
          var pool = allEnemyTargets(state, side).filter(function (t) {
            return used.indexOf(t.uid || 'hero') < 0;
          });
          if (!pool.length) break;
          var t = pick(pool);
          used.push(t.uid || 'hero');
          ev.push({ k: 'bolt', side: t.side, uid: t.uid, el: 'storm' });
          damageTarget(state, t, amounts[i] + (bonus > 0 ? 1 : 0), ev, { el: el, bonus: bonus > 0 ? 1 : 0 });
          sweepDeaths(state, ev);
        }
        break;
      }
      case 'freezeDmg':
        damageTarget(state, target, n + bonus, ev, { el: el, bonus: bonus });
        if (target.uid) freezeCreature(state, target.side, creatureByUid(state, target.side, target.uid), ev);
        break;
      case 'freezeAll':
        fs.board.forEach(function (c) { freezeCreature(state, foe, c, ev); }); break;
      case 'freezeAllDraw':
        fs.board.forEach(function (c) { freezeCreature(state, foe, c, ev); });
        drawCards(state, side, n + (bonus >= 2 ? 1 : 0), ev); break;
      case 'freezeStrong': {
        var best = null;
        fs.board.forEach(function (c) { if (!best || c.atk > best.atk) best = c; });
        freezeCreature(state, foe, best, ev); break;
      }
      case 'poison': {
        var stacks = n + bonus;
        if (target.uid) {
          var c = creatureByUid(state, target.side, target.uid);
          if (c) { c.poison += stacks; ev.push({ k: 'poison', side: target.side, uid: c.uid, amount: stacks, el: 'verdant' }); }
        } else {
          state.sides[target.side].hero.poison += stacks;
          ev.push({ k: 'poison', side: target.side, uid: null, amount: stacks, el: 'verdant' });
        }
        log(state, 'Poison ' + stacks + ' applied.');
        break;
      }
      case 'healArmor':
        healHero(state, side, n + bonus, ev);
        gainArmor(state, side, m + bonus, ev); break;
      case 'healHero4':
        healHero(state, side, 4, ev); break;
      case 'draw':
        drawCards(state, side, n + (bonus >= 2 ? 1 : 0), ev); break;
      case 'draw1':
        drawCards(state, side, 1, ev); break;
      case 'armorDraw':
        gainArmor(state, side, n + bonus, ev);
        drawCards(state, side, m, ev); break;
      case 'hex': {
        var hc = creatureByUid(state, target.side, target.uid);
        if (hc) {
          hc.atk = Math.max(0, hc.atk - n - bonus);
          hc.hexed = (hc.hexed || 0) + n + bonus; // badge only; atk already applied
          ev.push({ k: 'hex', side: target.side, uid: hc.uid, amount: n + bonus, el: 'arcane' });
          log(state, cardOf(hc.id).name + ' is weakened.');
        }
        break;
      }
      case 'buff': {
        var bc = creatureByUid(state, target.side, target.uid);
        if (bc) {
          bc.atk += n + bonus; bc.hp += m + bonus; bc.maxHp += m + bonus;
          ev.push({ k: 'buff', side: target.side, uid: bc.uid, amount: n + bonus, el: el });
          log(state, cardOf(bc.id).name + ' grows mightier.');
        }
        break;
      }
      case 'energy':
        s.energy += n;
        ev.push({ k: 'energy', side: side, amount: n, el: 'storm' }); break;
      case 'energy1draw1':
        s.energy += 1;
        ev.push({ k: 'energy', side: side, amount: 1, el: 'arcane' });
        drawCards(state, side, 1, ev); break;
      case 'dmgHero2':
        damageHero(state, foe, 2, ev, el); break;
    }
    sweepDeaths(state, ev);
  }

  function validTargets(state, side, targetKind) {
    var foe = other(side), out = [];
    if (targetKind === 'any') {
      out.push({ side: foe, uid: null }, { side: side, uid: null });
      state.sides[foe].board.forEach(function (c) { out.push({ side: foe, uid: c.uid }); });
      state.sides[side].board.forEach(function (c) { out.push({ side: side, uid: c.uid }); });
    } else if (targetKind === 'enemyCreature') {
      state.sides[foe].board.forEach(function (c) { out.push({ side: foe, uid: c.uid }); });
    } else if (targetKind === 'friendlyCreature') {
      state.sides[side].board.forEach(function (c) { out.push({ side: side, uid: c.uid }); });
    }
    return out;
  }

  function canPlay(state, side, handIdx) {
    if (state.phase !== 'play' || state.turn !== side) return false;
    var s = state.sides[side], id = s.hand[handIdx];
    if (!id) return false;
    var card = cardOf(id);
    if (card.cost > s.energy) return false;
    if (card.type === 'creature' && s.board.length >= 5) return false;
    if (card.target !== 'none' && validTargets(state, side, card.target).length === 0) return false;
    return true;
  }

  function playCard(state, side, handIdx, target, ev) {
    if (!canPlay(state, side, handIdx)) return false;
    var s = state.sides[side], id = s.hand[handIdx], card = cardOf(id);
    if (card.target !== 'none' && !target) return false;
    s.hand.splice(handIdx, 1);
    s.energy -= card.cost;
    // Elemental chain: same element as the previous card this turn amplifies.
    if (state.chainEl === card.el) state.chain++; else { state.chainEl = card.el; state.chain = 1; }
    state.cardsThisTurn++;
    var bonus = Math.min(3, state.chain - 1);
    ev.push({ k: 'play', side: side, cardId: id, el: card.el, bonus: bonus });
    if (state.chain >= 2) {
      ev.push({ k: 'chain', side: side, amount: state.chain, el: card.el });
      log(state, 'Elemental Chain x' + state.chain + ' (+' + bonus + ')!');
    }
    log(state, (side === 'p' ? 'You play ' : 'Foe plays ') + card.name + '.');
    if (card.type === 'creature') {
      var kw = {};
      card.kw.forEach(function (k) { kw[k] = true; });
      var c = {
        uid: uidSeq++, id: id,
        atk: card.atk + bonus, hp: card.hp + bonus, maxHp: card.hp + bonus,
        kw: kw, sick: !kw.charge, frozen: 0, poison: 0, hexed: 0,
        shieldUp: !!kw.shield, attacked: false
      };
      s.board.push(c);
      ev.push({ k: 'summon', side: side, uid: c.uid, cardId: id, el: card.el, bonus: bonus });
      if (card.cry) applyFx(state, side, card.cry, 0, 0, null, 0, card.el, ev);
    } else {
      applyFx(state, side, card.fx, card.n, card.m, target, bonus, card.el, ev);
      s.discard.push(id);
    }
    sweepDeaths(state, ev);
    return true;
  }

  function canPower(state, side) {
    var s = state.sides[side];
    return state.phase === 'play' && state.turn === side && !s.powerUsed && s.energy >= s.power.cost &&
      (s.power.target === 'none' || validTargets(state, side, s.power.target).length > 0);
  }

  function usePower(state, side, target, ev) {
    if (!canPower(state, side)) return false;
    var s = state.sides[side];
    if (s.power.target !== 'none' && !target) return false;
    s.energy -= s.power.cost;
    s.powerUsed = true;
    ev.push({ k: 'power', side: side, el: s.def.els[0] });
    log(state, (side === 'p' ? 'You use ' : 'Foe uses ') + s.power.name + '.');
    applyFx(state, side, s.power.fx, s.power.n, s.power.m || 0, target, 0, s.def.els[0], ev);
    sweepDeaths(state, ev);
    return true;
  }

  function readyCreatures(state, side) {
    return state.sides[side].board.filter(function (c) {
      return !c.sick && !c.frozen && !c.attacked && c.atk > 0;
    });
  }

  function validAttackTargets(state, side) {
    var foe = other(side);
    var taunts = state.sides[foe].board.filter(function (c) { return c.kw.taunt; });
    if (taunts.length) return taunts.map(function (c) { return { side: foe, uid: c.uid }; });
    var out = [{ side: foe, uid: null }];
    state.sides[foe].board.forEach(function (c) { out.push({ side: foe, uid: c.uid }); });
    return out;
  }

  function attack(state, side, attackerUid, target, ev) {
    if (state.phase !== 'play' || state.turn !== side) return false;
    var atk = creatureByUid(state, side, attackerUid);
    if (!atk || atk.sick || atk.frozen || atk.attacked || atk.atk <= 0) return false;
    var legal = validAttackTargets(state, side).some(function (t) {
      return t.side === target.side && t.uid === target.uid;
    });
    if (!legal) return false;
    atk.attacked = true;
    ev.push({ k: 'attack', side: side, uid: atk.uid, targetSide: target.side, targetUid: target.uid, el: cardOf(atk.id).el });
    log(state, cardOf(atk.id).name + ' attacks ' +
      (target.uid ? cardOf(creatureByUid(state, target.side, target.uid).id).name : 'the hero') + '.');
    var defender = target.uid ? creatureByUid(state, target.side, target.uid) : null;
    var defAtk = defender ? defender.atk : 0;
    var defVenom = defender ? !!defender.kw.venom : false;
    damageTarget(state, target, atk.atk, ev, { venom: !!atk.kw.venom, el: cardOf(atk.id).el });
    if (defAtk > 0) {
      damageTarget(state, { side: side, uid: atk.uid }, defAtk, ev, { venom: defVenom, el: defender ? cardOf(defender.id).el : 'ember' });
    }
    sweepDeaths(state, ev);
    return true;
  }

  function startTurn(state, side, ev) {
    var s = state.sides[side];
    state.turn = side;
    state.chainEl = null; state.chain = 0; state.cardsThisTurn = 0;
    s.turnsTaken++;
    s.maxEnergy = Math.min(9, 3 + (s.turnsTaken - 1));
    s.energy = s.maxEnergy;
    s.powerUsed = false;
    s.board.forEach(function (c) { c.sick = false; c.attacked = false; });
    ev.push({ k: 'turn', side: side });
    log(state, side === 'p' ? '— Your turn —' : '— Foe turn —');
    // Poison ticks, then fades.
    if (s.hero.poison > 0) {
      ev.push({ k: 'poisontick', side: side, uid: null, amount: s.hero.poison, el: 'verdant' });
      damageHero(state, side, s.hero.poison, ev, 'verdant');
      s.hero.poison = Math.max(0, s.hero.poison - 1);
    }
    s.board.slice().forEach(function (c) {
      if (c.poison > 0) {
        ev.push({ k: 'poisontick', side: side, uid: c.uid, amount: c.poison, el: 'verdant' });
        damageTarget(state, { side: side, uid: c.uid }, c.poison, ev, { el: 'verdant' });
        c.poison = Math.max(0, c.poison - 1);
      }
      if (c.kw.regen && c.hp > 0 && c.hp < c.maxHp) {
        c.hp = Math.min(c.maxHp, c.hp + 2);
        ev.push({ k: 'heal', side: side, uid: c.uid, amount: 2, el: 'verdant' });
      }
    });
    sweepDeaths(state, ev);
    if (state.phase === 'play') drawCards(state, side, 2, ev);
    sweepDeaths(state, ev);
  }

  function endTurn(state, ev) {
    if (state.phase !== 'play') return false;
    var ending = state.turn;
    // Frozen creatures thaw after sitting out their owner's turn.
    state.sides[ending].board.forEach(function (c) {
      if (c.frozen > 0) { c.frozen--; ev.push({ k: 'thaw', side: ending, uid: c.uid }); }
    });
    startTurn(state, other(ending), ev);
    return true;
  }

  // ---------------- AI ----------------
  function aiBestPlay(state) {
    var side = 'e', s = state.sides.e, ps = state.sides.p;
    var best = null;
    s.hand.forEach(function (id, idx) {
      if (!canPlay(state, side, idx)) return;
      var card = cardOf(id), score = -1, target = null;
      var chainBonus = state.chainEl === card.el ? Math.min(3, state.chain) : 0;
      if (card.type === 'creature') {
        score = 10 + card.atk * 2 + card.hp + card.kw.length * 3 + chainBonus * 3;
        if (card.cry === 'freezeStrong' && ps.board.length) score += 5;
        if (card.cry === 'dmgAll2') score += ps.board.length * 4;
        if (card.cry === 'freezeAll') score += ps.board.length * 4;
        if (card.cry === 'healHero4' && s.hero.hp < 18) score += 6;
      } else {
        var n = card.n + chainBonus;
        switch (card.fx) {
          case 'dmg': case 'freezeDmg': {
            var kill = null;
            ps.board.forEach(function (c) {
              if (c.hp <= n && !c.shieldUp && (!kill || c.atk > kill.atk)) kill = c;
            });
            var taunt = ps.board.filter(function (c) { return c.kw.taunt; })[0];
            if (kill && kill.atk >= 3) { score = 16 + kill.atk * 2; target = { side: 'p', uid: kill.uid }; }
            else if (taunt) { score = 13; target = { side: 'p', uid: taunt.uid }; }
            else if (ps.hero.hp + ps.hero.armor <= n + 4) { score = 18; target = { side: 'p', uid: null }; }
            else if (card.fx === 'freezeDmg' && ps.board.length) {
              var big = ps.board.slice().sort(function (a, b) { return b.atk - a.atk; })[0];
              score = 12; target = { side: 'p', uid: big.uid };
            } else { score = 6; target = { side: 'p', uid: null }; }
            break;
          }
          case 'dmgAll': case 'meteor': case 'tempest': {
            var hits = ps.board.filter(function (c) { return c.hp <= n; }).length;
            score = ps.board.length ? 8 + hits * 6 + ps.board.length * 2 : (card.fx === 'meteor' ? 12 : 2);
            break;
          }
          case 'chainBolt': {
            var big2 = ps.board.slice().sort(function (a, b) { return b.atk - a.atk; })[0];
            score = 14; target = big2 ? { side: 'p', uid: big2.uid } : { side: 'p', uid: null };
            break;
          }
          case 'freezeAllDraw':
            score = ps.board.length ? 10 + ps.board.length * 4 : 7; break;
          case 'poison':
            score = 11; target = { side: 'p', uid: null }; break;
          case 'healArmor':
            score = s.hero.hp < 16 ? 15 : 5; break;
          case 'draw': score = 12; break;
          case 'armorDraw': score = 11; break;
          case 'energy': score = s.hand.length > 2 ? 13 : 4; break;
          case 'buff': {
            var mine = s.board.slice().sort(function (a, b) { return b.hp - a.hp; })[0];
            if (mine) { score = 13; target = { side: 'e', uid: mine.uid }; }
            break;
          }
          case 'hex': {
            var threat = ps.board.filter(function (c) { return c.atk >= 3; })
              .sort(function (a, b) { return b.atk - a.atk; })[0];
            if (threat) { score = 12; target = { side: 'p', uid: threat.uid }; }
            break;
          }
        }
      }
      // Prefer chaining: a same-element follow-up is worth sequencing for.
      if (state.chainEl === card.el) score += 4;
      // Slight preference for spending more energy.
      score += card.cost * 0.4;
      if (score > 0 && (!best || score > best.score)) best = { idx: idx, score: score, target: target };
    });
    return best;
  }

  function aiAttackOnce(state, ev) {
    var ready = readyCreatures(state, 'e').sort(function (a, b) { return b.atk - a.atk; });
    if (!ready.length) return false;
    var ps = state.sides.p;
    var totalAtk = ready.reduce(function (sum, c) { return sum + c.atk; }, 0);
    var lethal = totalAtk >= ps.hero.hp + ps.hero.armor;
    var atk = ready[0];
    var targets = validAttackTargets(state, 'e');
    var tauntTargets = targets.filter(function (t) { return t.uid; });
    var onlyTaunts = tauntTargets.length && !targets.some(function (t) { return !t.uid; });
    var choice = null;
    if (onlyTaunts) {
      var killable = tauntTargets.filter(function (t) {
        var c = creatureByUid(state, 'p', t.uid);
        return c.hp <= atk.atk && !c.shieldUp;
      });
      choice = killable[0] || tauntTargets.sort(function (a, b) {
        return creatureByUid(state, 'p', a.uid).hp - creatureByUid(state, 'p', b.uid).hp;
      })[0];
    } else if (!lethal) {
      // Favourable trade: kill a real threat and live, or trade up.
      var trades = ps.board.filter(function (c) {
        return c.hp <= atk.atk && !c.shieldUp && c.atk >= 3 &&
          (c.atk < atk.hp || c.atk > atk.atk);
      }).sort(function (a, b) { return b.atk - a.atk; });
      if (trades.length && rnd() < 0.85) choice = { side: 'p', uid: trades[0].uid };
    }
    if (!choice) choice = { side: 'p', uid: null };
    return attack(state, 'e', atk.uid, choice, ev);
  }

  function aiPower(state, ev) {
    var s = state.sides.e, ps = state.sides.p;
    if (!canPower(state, 'e')) return false;
    var power = s.power, target = null, useful = false;
    if (power.fx === 'healArmor') {
      useful = s.hero.hp < 20 || s.energy >= 6;
    } else {
      var kill = ps.board.filter(function (c) { return c.hp <= power.n && c.atk >= 3 && !c.shieldUp; })[0];
      if (kill) { target = { side: 'p', uid: kill.uid }; useful = true; }
      else if (power.fx === 'freezeDmg' && ps.board.length) {
        var big = ps.board.slice().sort(function (a, b) { return b.atk - a.atk; })[0];
        if (big.atk >= 4 && !big.frozen) { target = { side: 'p', uid: big.uid }; useful = true; }
      }
      if (!useful && (ps.hero.hp <= 12 || s.energy >= 7)) { target = { side: 'p', uid: null }; useful = true; }
    }
    if (!useful) return false;
    return usePower(state, 'e', target, ev);
  }

  // One AI action per call so main.js can animate the foe's turn.
  // Returns true if it acted, false when the foe is done.
  function aiStep(state, ev) {
    if (state.phase !== 'play' || state.turn !== 'e') return false;
    var best = aiBestPlay(state);
    if (best && best.score >= 12) return playCard(state, 'e', best.idx, best.target, ev);
    if (aiAttackOnce(state, ev)) return true;
    if (aiPower(state, ev)) return true;
    if (best && best.score >= 5) return playCard(state, 'e', best.idx, best.target, ev);
    // Charge creatures played late still get to swing.
    if (aiAttackOnce(state, ev)) return true;
    return false;
  }

  AB.Engine = {
    setSeed: function (n) { seed = (Math.abs(n) % 2147483646) + 1; },
    newBattle: newBattle, canPlay: canPlay, playCard: playCard,
    canPower: canPower, usePower: usePower, attack: attack,
    readyCreatures: readyCreatures, validTargets: validTargets,
    validAttackTargets: validAttackTargets, endTurn: endTurn,
    aiStep: aiStep, creatureByUid: creatureByUid, other: other,
    drawCards: drawCards,
    summary: function (state) {
      function side(s) {
        return {
          hp: s.hero.hp, armor: s.hero.armor, poison: s.hero.poison,
          energy: s.energy, maxEnergy: s.maxEnergy,
          hand: s.hand.slice(), deck: s.deck.length, discard: s.discard.length,
          board: s.board.map(function (c) {
            return { uid: c.uid, id: c.id, atk: c.atk, hp: c.hp, frozen: c.frozen, poison: c.poison, hexed: c.hexed || 0, shieldUp: !!c.shieldUp, sick: c.sick };
          })
        };
      }
      return {
        tier: state.tier, turn: state.turn, phase: state.phase, winner: state.winner,
        chain: state.chain, chainEl: state.chainEl,
        p: side(state.sides.p), e: side(state.sides.e)
      };
    }
  };
})();
