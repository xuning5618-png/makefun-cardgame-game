// Aetherbound Duels — card pool, decks, foes. Pure data, no logic.
// Extension point: add a card = one entry in CARDS (give it an `art` key
// that render.js knows, an `fx` code that engine.js knows), then put its
// id into a deck list or the draft pool. Rarity drives frame colour only.
(function () {
  'use strict';
  var AB = window.AB || (window.AB = {});

  // icon/scene/sky drive the chain meter, card-art backdrop and the
  // shape of impact particles, so an element reads at a glance.
  AB.ELEMENTS = {
    ember:   { name: 'Ember',   icon: '🔥', scene: 'volcano', sky: '#3d1408', main: '#ff7a3c', deep: '#8f2d12', glow: '#ffb37a', soft: '#ffd9b8' },
    frost:   { name: 'Frost',   icon: '❄',  scene: 'icefield', sky: '#0d2c4a', main: '#4fc3e8', deep: '#144a73', glow: '#a8e6ff', soft: '#d8f4ff' },
    storm:   { name: 'Storm',   icon: '⚡', scene: 'tempest',  sky: '#241145', main: '#b78cff', deep: '#3d2370', glow: '#e3c8ff', soft: '#f0e2ff' },
    verdant: { name: 'Verdant', icon: '🌿', scene: 'grove',    sky: '#0e3319', main: '#5fd06a', deep: '#1d5c2e', glow: '#b5f0ae', soft: '#dcffd6' },
    arcane:  { name: 'Arcane',  icon: '✦',  scene: 'starfield', sky: '#2e2008', main: '#f2c14e', deep: '#7a5210', glow: '#ffe9a8', soft: '#fff3cf' }
  };

  // trim = bright metal edge, shade = dark metal edge; sheen/epic auras
  // scale with rarity so frame quality is visible across the table.
  AB.RARITY = {
    common: { name: 'Common', frame: '#9fb4c8', gem: '#cfe0ee', trim: '#e6eef6', shade: '#4c5d70', sheen: 0 },
    rare:   { name: 'Rare',   frame: '#4f9be0', gem: '#a8d4ff', trim: '#d6ecff', shade: '#1d4d7d', sheen: 0.35 },
    epic:   { name: 'Epic',   frame: '#c05fe0', gem: '#edb8ff', trim: '#ffe9a8', shade: '#5e2478', sheen: 0.8 }
  };

  // Status badge vocabulary shared by board tokens and the help page.
  AB.STATUS = {
    frozen: { icon: '❄', label: 'Frozen', color: '#a8e6ff' },
    poison: { icon: '☠', label: 'Poison', color: '#8fe388' },
    hexed:  { icon: '▼', label: 'Weakened', color: '#cdbfff' },
    shield: { icon: '⬡', label: 'Aegis', color: '#a8e6ff' },
    taunt:  { icon: '🛡', label: 'Taunt', color: '#ffd166' },
    regen:  { icon: '✚', label: 'Regeneration', color: '#8fe388' }
  };

  // fx codes (engine.js): dmg, dmgAll, freezeAll, freezeDmg, chainBolt,
  // poison, healArmor, draw, armorDraw, hex, buff, energy, meteor,
  // battlecry codes live in `cry` with the same vocabulary.
  // target: none | any | enemyCreature | friendlyCreature
  var C = {};
  function card(id, name, cost, type, el, rarity, o) {
    o = o || {};
    C[id] = {
      id: id, name: name, cost: cost, type: type, el: el, rarity: rarity,
      atk: o.atk || 0, hp: o.hp || 0, kw: o.kw || [], target: o.target || 'none',
      fx: o.fx || null, n: o.n || 0, m: o.m || 0, cry: o.cry || null,
      art: o.art || el, text: o.text || '', flavor: o.flavor || ''
    };
  }

  // ---- Ember: aggression and burn ----
  card('ember_imp', 'Ember Imp', 1, 'creature', 'ember', 'common',
    { atk: 2, hp: 1, kw: ['charge'], art: 'imp', text: 'Charge', flavor: 'It giggles as it ignites.' });
  card('cinder_wolf', 'Cinder Wolf', 2, 'creature', 'ember', 'common',
    { atk: 3, hp: 2, art: 'wolf', text: '', flavor: 'Its pawprints smoulder for days.' });
  card('pyre_golem', 'Pyre Golem', 4, 'creature', 'ember', 'rare',
    { atk: 4, hp: 6, kw: ['taunt'], art: 'golem', text: 'Taunt', flavor: 'A bonfire that learned to walk.' });
  card('phoenix_herald', 'Phoenix Herald', 6, 'creature', 'ember', 'epic',
    { atk: 5, hp: 5, kw: ['charge'], art: 'phoenix', cry: 'dmgAll2',
      text: 'Charge. Battlecry: deal 2 to each enemy creature.', flavor: 'Dawn, arriving early and angry.' });
  // (Card text stays short enough to never crowd the stat gems.)
  card('cinder_lance', 'Cinder Lance', 3, 'spell', 'ember', 'common',
    { target: 'any', fx: 'dmg', n: 4, art: 'lance', text: 'Deal 4 damage.', flavor: 'Aim for the argument, not the armour.' });
  card('flame_wave', 'Flame Wave', 5, 'spell', 'ember', 'rare',
    { fx: 'dmgAll', n: 3, art: 'wave', text: 'Deal 3 damage to all enemy creatures.', flavor: 'The tide, but on fire.' });
  card('meteor_call', 'Meteor Call', 8, 'spell', 'ember', 'epic',
    { fx: 'meteor', n: 5, art: 'meteor', text: 'Deal 5 damage to all enemies.', flavor: 'The sky keeps its promises.' });

  // ---- Frost: freeze and control ----
  card('frost_sprite', 'Frost Sprite', 1, 'creature', 'frost', 'common',
    { atk: 1, hp: 2, art: 'sprite', cry: 'freezeStrong',
      text: 'Battlecry: Freeze the strongest enemy creature.', flavor: 'She collects held breaths.' });
  card('glacier_knight', 'Glacier Knight', 3, 'creature', 'frost', 'common',
    { atk: 3, hp: 4, kw: ['shield'], art: 'knight', text: 'Aegis', flavor: 'His oath is carved in ice.' });
  card('rime_sentinel', 'Rime Sentinel', 4, 'creature', 'frost', 'rare',
    { atk: 2, hp: 7, kw: ['taunt', 'shield'], art: 'sentinel', text: 'Taunt. Aegis.', flavor: 'It has never blinked. It cannot.' });
  card('winter_wyrm', 'Winter Wyrm', 7, 'creature', 'frost', 'epic',
    { atk: 7, hp: 7, art: 'wyrm', cry: 'freezeAll',
      text: 'Battlecry: Freeze all enemy creatures.', flavor: 'Winter is just it, exhaling.' });
  card('frost_shard', 'Frost Shard', 1, 'spell', 'frost', 'common',
    { target: 'any', fx: 'freezeDmg', n: 2, art: 'shard', text: 'Deal 2 damage. Freeze a creature hit.', flavor: 'Cold enough to stop a sentence.' });
  card('deep_freeze', 'Deep Freeze', 4, 'spell', 'frost', 'rare',
    { fx: 'freezeAllDraw', n: 1, art: 'freeze', text: 'Freeze all enemy creatures. Draw a card.', flavor: 'The whole battlefield holds still.' });

  // ---- Storm: tempo and chains ----
  card('storm_hawk', 'Storm Hawk', 2, 'creature', 'storm', 'common',
    { atk: 2, hp: 2, kw: ['charge'], art: 'hawk', text: 'Charge', flavor: 'Thunder follows it like a pet.' });
  card('sky_serpent', 'Sky Serpent', 4, 'creature', 'storm', 'rare',
    { atk: 4, hp: 3, kw: ['venom'], art: 'serpent', text: 'Venom', flavor: 'Its bite is a weather event.' });
  card('thunder_djinn', 'Thunder Djinn', 5, 'creature', 'storm', 'rare',
    { atk: 5, hp: 4, art: 'djinn', cry: 'dmgHero2',
      text: 'Battlecry: deal 2 damage to the enemy hero.', flavor: 'Three wishes, all of them loud.' });
  card('chain_lightning', 'Chain Lightning', 4, 'spell', 'storm', 'rare',
    { target: 'any', fx: 'chainBolt', n: 3, art: 'bolt', text: 'Deal 3, then 2 to another random enemy, then 1 to another.', flavor: 'It never strikes just once.' });
  card('surge', 'Aether Surge', 1, 'spell', 'storm', 'common',
    { fx: 'energy', n: 2, art: 'surge', text: 'Gain 2 energy this turn.', flavor: 'Borrowed from tomorrow.' });
  card('tempest', 'Tempest', 6, 'spell', 'storm', 'epic',
    { fx: 'dmgAll', n: 4, art: 'tempest', text: 'Deal 4 damage to all enemy creatures.', flavor: 'The sky loses its temper.' });

  // ---- Verdant: growth, poison, healing ----
  card('thorn_cub', 'Thorn Cub', 1, 'creature', 'verdant', 'common',
    { atk: 1, hp: 3, kw: ['taunt'], art: 'cub', text: 'Taunt', flavor: 'Hugs are not advised.' });
  card('venom_basilisk', 'Venom Basilisk', 4, 'creature', 'verdant', 'rare',
    { atk: 3, hp: 4, kw: ['venom'], art: 'basilisk', text: 'Venom', flavor: 'Even its shadow is toxic.' });
  card('grove_elder', 'Grove Elder', 5, 'creature', 'verdant', 'rare',
    { atk: 4, hp: 7, kw: ['regen'], art: 'elder', cry: 'healHero4',
      text: 'Regeneration 2. Battlecry: restore 4 Health.', flavor: 'Older than the argument.' });
  card('toxic_bloom', 'Toxic Bloom', 2, 'spell', 'verdant', 'common',
    { target: 'any', fx: 'poison', n: 3, art: 'bloom', text: 'Poison 3 (ticks at turn start, fading by 1).', flavor: 'Beautiful. Do not inhale.' });
  card('verdant_renewal', 'Verdant Renewal', 2, 'spell', 'verdant', 'common',
    { fx: 'healArmor', n: 6, m: 3, art: 'renewal', text: 'Restore 6 Health. Gain 3 Armour.', flavor: 'Spring, bottled.' });
  card('wild_might', 'Wild Might', 3, 'spell', 'verdant', 'rare',
    { target: 'friendlyCreature', fx: 'buff', n: 3, m: 3, art: 'might', text: 'Give a friendly creature +3/+3.', flavor: 'The forest lends its shoulders.' });

  // ---- Arcane: draw, armour, tricks ----
  card('arcane_adept', 'Arcane Adept', 2, 'creature', 'arcane', 'common',
    { atk: 2, hp: 3, art: 'adept', cry: 'draw1', text: 'Battlecry: draw a card.', flavor: 'She reads ahead in every book.' });
  card('star_oracle', 'Star Oracle', 3, 'creature', 'arcane', 'rare',
    { atk: 2, hp: 4, art: 'oracle', cry: 'energy1draw1',
      text: 'Battlecry: +1 energy this turn, draw a card.', flavor: 'The stars gossip; she listens.' });
  card('rune_golem', 'Rune Golem', 6, 'creature', 'arcane', 'epic',
    { atk: 6, hp: 8, kw: ['taunt', 'shield'], art: 'runegolem', text: 'Taunt. Aegis.', flavor: 'Every rune is a locked door.' });
  card('arcane_insight', 'Arcane Insight', 2, 'spell', 'arcane', 'common',
    { fx: 'draw', n: 2, art: 'insight', text: 'Draw 2 cards.', flavor: 'Knowing is half the duel.' });
  card('mirror_ward', 'Mirror Ward', 2, 'spell', 'arcane', 'rare',
    { fx: 'armorDraw', n: 6, m: 1, art: 'ward', text: 'Gain 6 Armour. Draw a card.', flavor: 'Seven years of bad luck, redirected.' });
  card('weakening_hex', 'Weakening Hex', 1, 'spell', 'arcane', 'common',
    { target: 'enemyCreature', fx: 'hex', n: 3, art: 'hex', text: 'Give an enemy creature -3 Attack.', flavor: 'Suddenly, everything feels heavy.' });

  AB.CARDS = C;
  AB.CARD_IDS = Object.keys(C);

  // Draft / reward pool: everything except the most basic openers.
  AB.DRAFT_POOL = AB.CARD_IDS.slice();

  AB.DECKS = [
    {
      id: 'ember', name: 'Ember Onslaught', hero: 'Kael', title: 'the Ember Sage',
      els: ['ember', 'storm'], style: 'Aggro — charge in, chain burn, end it fast.',
      power: { name: 'Cinder Bolt', cost: 2, target: 'any', fx: 'dmg', n: 2, text: 'Deal 2 damage.' },
      list: ['ember_imp', 'ember_imp', 'cinder_wolf', 'cinder_wolf', 'storm_hawk', 'storm_hawk',
        'cinder_lance', 'cinder_lance', 'surge', 'pyre_golem', 'pyre_golem', 'sky_serpent',
        'chain_lightning', 'flame_wave', 'thunder_djinn', 'phoenix_herald', 'meteor_call', 'arcane_insight']
    },
    {
      id: 'frost', name: 'Frost Dominion', hero: 'Seraphel', title: 'the Frost Oracle',
      els: ['frost', 'arcane'], style: 'Control — freeze their board, out-draw, out-last.',
      power: { name: 'Glacial Touch', cost: 2, target: 'any', fx: 'freezeDmg', n: 1, text: 'Deal 1 damage. Freeze a creature hit.' },
      list: ['frost_sprite', 'frost_sprite', 'frost_shard', 'frost_shard', 'arcane_adept', 'arcane_adept',
        'glacier_knight', 'glacier_knight', 'star_oracle', 'weakening_hex', 'mirror_ward',
        'arcane_insight', 'arcane_insight', 'rime_sentinel', 'deep_freeze', 'cinder_lance',
        'rune_golem', 'winter_wyrm']
    },
    {
      id: 'verdant', name: 'Verdant Wilds', hero: 'Mira', title: 'the Grove Keeper',
      els: ['verdant', 'ember'], style: 'Midrange — sturdy beasts, poison, steady healing.',
      power: { name: 'Renewal', cost: 2, target: 'none', fx: 'healArmor', n: 3, m: 2, text: 'Restore 3 Health. Gain 2 Armour.' },
      list: ['thorn_cub', 'thorn_cub', 'ember_imp', 'toxic_bloom', 'toxic_bloom', 'cinder_wolf',
        'verdant_renewal', 'verdant_renewal', 'venom_basilisk', 'venom_basilisk', 'wild_might',
        'pyre_golem', 'grove_elder', 'grove_elder', 'cinder_lance', 'flame_wave',
        'phoenix_herald', 'arcane_insight']
    }
  ];

  AB.KEYWORDS = {
    charge: 'Charge — can attack the turn it is played.',
    taunt: 'Taunt — enemy creatures must attack this first.',
    shield: 'Aegis — negates the first damage it takes.',
    venom: 'Venom — destroys any creature it damages.',
    regen: 'Regeneration 2 — restores 2 Health at your turn start.'
  };

  // The ladder of foes. Tier cycles decks and grows Health / starting energy.
  AB.FOES = [
    { name: 'Bramble', title: 'the Hedge Witch', deck: 2 },
    { name: 'Vex', title: 'the Cinder Duelist', deck: 0 },
    { name: 'Isolde', title: 'the Pale Oracle', deck: 1 },
    { name: 'Garrick', title: 'the Storm Herald', deck: 0 },
    { name: 'Thessaly', title: 'the Grove Tyrant', deck: 2 },
    { name: 'Morvain', title: 'the Winter Archmage', deck: 1 }
  ];
})();
