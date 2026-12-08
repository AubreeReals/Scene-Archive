# Scene archive

A simple, searchable home for Scratch games. Each title has its own page, and Eucerin Platformer runs as a native HTML canvas game using its supplied backdrops and costumes. No Scratch or TurboWarp embed, game ID, or remote runtime is needed.

## Run locally

```sh
npm install
npm run dev
```

## Add a game

1. Put the original `.sb3` file in `public/games/`.
2. Add a game record in the `games` array in `src/main.js`.
3. If the game needs a native playable port, add its runtime and local assets under `src/` and `public/games/`.

The Eucerin Platformer port uses arrow keys (left/right to move, up to jump, down to crouch), `H` to show/hide the hitbox, and `R` to restart. An invisible ceiling keeps jumps within the play area. It advances at the right edge, except for the Fakeout stage, which exits at the left edge. The original crouch-release lift is preserved for stages that rely on it.

The scene's RNG engine port uses the original Scratch artwork and sounds. Click the cat to roll, and press Space to show the title screen.

The Fumo Fumo port includes the original 100 overlapping starting fumos and the chaotic clone swarm, using Scratch's 300-clone limit. Click to squish a fumo, drag once fumos become draggable, use the left/right arrows to change all their costumes, and press `E` to make clones shuffle costumes and squeak. The swarm begins after 10 seconds.

The Touhou ripoff port uses arrow keys, WASD, or mouse to move, `Z` to shoot, `X` for a charged attack, and `C` for a graze-powered ability. Hold `Control` to slow down, show your hitbox, and straighten Reimu's and Marisa's shots. Charge builds 50% slower than before. Reimu's hitbox is 1x1 pixel; other characters use a 2x2 hitbox. Sakuya fires fast, spread three-knife shots; her charged attack launches a semicircle of knives, and her C ability slows enemy shots and reduces her hitbox for 3 seconds. Youmu moves more slowly and fires occasional 9-damage shots; her X locks and protects her for 2 seconds while she attempts a 400-damage timing slash, and her C slash removes half the enemy projectiles and boosts her speed for 3 seconds. Marisa's charged X attack fires a rainbow laser for 13 seconds, starting at 5 DPS and gaining 3 DPS each second. Falling power-ups appear every 20-30 seconds and double firing speed for 8 seconds. The menu recreates the Scratch backdrop's brightness pulse and falling snow. Each boss has six named spell cards with distinct attacks. Flandre's cards use her animated crystal wings, crystal spreads/rings, and four-copy crossfire. Enemy aimed shots commit to their launch direction instead of tracking the player.

The Lobotomy PVP port includes all 65 fighters, randomized arenas, classic duels, deathmatches, and a cooperative boss fight. Player 2 defaults to NPC control for solo play; select Human above the game for local two-player controls. Player 1 uses `A`/`D` to move, `W` to jump, and hold/release `S` to attack. Player 2 uses the arrow keys, with `↓` to attack. Press `R` to return to the match menu.

## Build

```sh
npm run build
```

The static site is written to `dist/`.
