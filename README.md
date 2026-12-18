# Aetherbound Duels — Elemental Card Battler
[![make.fun · best-card-game-20261218-0000](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![rank](https://make.fun/badge/best-card-game-20261218-0000/xuning5618-png/makefun-cardgame-game/rank.svg)](https://make.fun/bounty/best-card-game-20261218-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)
[![reward](https://make.fun/badge/best-card-game-20261218-0000/xuning5618-png/makefun-cardgame-game/reward.svg)](https://make.fun/bounty/best-card-game-20261218-0000?utm_source=github&utm_medium=readme&utm_campaign=best-card-game-20261218-0000)

**Draft a deck. Chain the elements. Out-duel the archmages.**
Aetherbound Duels is a complete deckbuilding card battler that runs
offline in a desktop browser. Pick one of three archetype decks, draft
three cards to make it yours, then climb a ladder of AI archmages —
every victory drafts a reward card into your deck, and every foe is
stronger than the last. 31 original cards across five elements, all
painted procedurally with Canvas (elemental spirits, spell sigils,
rarity frames, cost/attack/health gems), all sound synthesized with
WebAudio. No libraries, no network calls, no image or audio files.

![Aetherbound Duels title screen](screenshots/1-title.jpg)
![Drafting a card into your deck](screenshots/2-draft.jpg)
![A chained Ember turn mid-duel](screenshots/3-battle.jpg)

## The signature mechanic: Elemental Chain

Cards belong to five elements — **Ember, Frost, Storm, Verdant,
Arcane**. Play two or more cards of the **same element in one turn**
and each follow-up is amplified: +1, then +2, then +3. Damage spells
hit harder, heals and armour grow, and creatures enter the board
stronger. The chain meter tracks your resonance, chain-ready cards in
hand glow with a `CHAIN +N` tag, and sequencing your hand around the
chain (cheap same-element opener first, finisher last) is the core
skill of the game. The AI chains too — watch the foe's meter.

## How to play

- **Build**: choose Ember Onslaught (aggro), Frost Dominion (control)
  or Verdant Wilds (midrange), then draft 3 cards from 3-card offers.
  Win a duel, draft 1 reward card, face a tougher foe. Lose and the
  run ends; lifetime victories and best tier persist in
  `localStorage`.
- **Turns**: energy refills and grows by 1 each turn (3 → 9). Draw 2
  cards a turn (hand limit 8, discard reshuffles, then fatigue).
  Click a glowing card to play it; targeted cards highlight legal
  targets. Click a ready creature (green glow), then its victim.
- **Board combat**: creatures have Attack (orange gem) and Health
  (red gem), summoning sickness, and keywords — **Charge** (attacks
  immediately), **Taunt** (must be attacked first), **Aegis**
  (negates the first damage), **Venom** (destroys creatures it
  damages), **Regeneration** (heals each turn).
- **Status effects**: **Frozen** creatures skip their attack,
  **Poison** ticks at turn start and fades, **Armour** absorbs hero
  damage, **Weakened** cuts Attack, buffs grow creatures permanently.
- **Hero powers**: once per turn for 2 energy — Cinder Bolt,
  Glacial Touch, or Renewal, depending on your deck.
- **The AI** plays cards for value and chain synergy, removes threats,
  makes favourable trades, respects Taunt, freezes your biggest
  attacker, and goes for lethal when it sees it.

## Controls

- **Mouse / touch** — play cards, pick targets, command attacks
- **1–8** — select a hand card · **Enter** — play / confirm target
- **←/→** — cycle targets · **Space** — end turn
- **H** — help · **P / Esc** — pause · **M** — mute

## Run it

Open `game/index.html` in any modern browser, or serve it locally:

```sh
node serve.ts        # http://localhost:8101/
```

Build the make.fun dossier (copies `game/` + `screenshots/` and writes
`dossier.json`):

```sh
MAKEFUN_OUTPUT_DIR=./out node main.ts
```

## Code layout (for iteration)

Clean one-way dependencies: `data → engine → main`, `render`/`audio`
are leaf layers. Each file header documents its extension points.

- `game/src/data.js` — 31-card pool (cost/type/element/rarity/stats/
  keywords/effect codes), 3 archetype decks, the foe ladder. Add a
  card = one entry + a deck/draft slot.
- `game/src/engine.js` — battle rules and AI. No DOM, no painting;
  every action emits cosmetic events. New spell = one `applyFx` case;
  new keyword = a creature flag plus its check in damage/attack.
  Chain amplification lives in `playCard`.
- `game/src/render.js` — procedural painting: arena background,
  elemental-spirit creatures (feature sets per art key), spell sigils,
  card frames, hero medallions, buttons, energy crystals.
- `game/src/audio.js` — WebAudio cue synth. Add a cue = one entry.
- `game/src/main.js` — screens (title / deck select / draft / battle /
  reward / result), input (mouse/touch/keyboard), animation and
  effects, AI turn pacing, `localStorage` progress. `window.__game`
  exposes the same actions for headless playtests; `?scene=showcase`
  deep-links a rich mid-battle tableau.
- `main.ts` / `serve.ts` — dossier builder (paths resolved via
  `import.meta.url`, safe under `cwd=/`) / local preview server.
- `screenshots/` — 1280×800 captures (title, draft, battle, victory).

Ideas queued for the next iteration: a fourth deck (Storm combo),
relic rewards between duels, daily-seed ladder, card-back cosmetics,
and a two-player hot-seat mode (the engine is already side-agnostic).

## License

MIT — see `LICENSE`.
