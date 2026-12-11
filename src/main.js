import './style.css';
import { createFumoFumo } from './fumo-fumo.js';
import { createLobotomyPvp } from './lobotomy-pvp.js';
import { createPlatformer } from './platformer.js';
import { createRngEngine } from './rng-engine.js';
import { createTouhouRipoff } from './touhou-ripoff.js';
import { createWebdriverTorso } from './webdriver-torso.js';

const games = [
  {
    id: 'eucerian-platformer',
    title: 'Eucerin Platformer',
    genre: 'Platformer',
    description: 'A Scratch platformer, now playable right here in the archive.',
    project: './games/eucerian-platformer.sb3',
    assets: './games/eucerian-platformer/assets.json',
    runtime: 'platformer',
  },
  {
    id: 'scene-s-rng-engine',
    title: "scene's RNG engine",
    genre: 'RNG',
    description: 'Click the cat to roll.',
    project: './games/scene-s-rng-engine.sb3',
    assets: './games/scene-s-rng-engine/assets.json',
    runtime: 'rng-engine',
  },
  {
    id: 'touhou-ripoff',
    title: 'Touhou ripoff',
    genre: 'Bullet hell',
    description: 'Choose a character, then defeat the boss.',
    project: './games/touhou-ripoff.sb3',
    assets: './games/touhou-ripoff/assets.json',
    runtime: 'touhou-ripoff',
  },
  {
    id: 'fumo-fumo',
    title: 'fumo fumo [ Touhou ]',
    genre: 'Sandbox',
    description: 'A chaotic Touhou fumo swarm that starts cloning after 10 seconds.',
    project: './games/fumo-fumo.sb3',
    assets: './games/fumo-fumo/assets.json',
    runtime: 'fumo-fumo',
  },
  {
    id: 'lobotomy-pvp',
    title: 'Lobotomy PVP',
    genre: 'Fighting',
    description: 'Choose a fighter and battle locally, against an NPC, or as a team against a boss.',
    tag: 'INACCURATE',
    project: './games/lobotomy-pvp.sb3',
    assets: './games/lobotomy-pvp/assets.json',
    runtime: 'lobotomy-pvp',
  },
  {
    id: 'webdriver-torso',
    title: 'Webdriver Torso',
    genre: 'Animation',
    description: 'A quick Scratch animation with shifting squares and randomized sound.',
    project: './games/webdriver-torso.sb3',
    assets: './games/webdriver-torso/assets.json',
    runtime: 'webdriver-torso',
  },
];

const app = document.querySelector('#app');
let renderId = 0;
let gameController;

function iconArrow() {
  return '<span aria-hidden="true">→</span>';
}

function escapeAttribute(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function shell(content) {
  return `
    <div class="site-shell">
      <header class="site-header">
        <a class="site-name" href="#/">Scene archive</a>
      </header>
      <main>${content}</main>
    </div>`;
}

function renderLibrary(query = '') {
  const searchTerm = query.trim().toLowerCase();
  const filteredGames = games.filter((game) =>
    `${game.title} ${game.genre} ${game.description}`
      .toLowerCase()
      .includes(searchTerm),
  );
  const cards = filteredGames.map((game) => `
    <a class="game-row" href="#/game/${game.id}">
      <span class="game-row__number">${String(games.indexOf(game) + 1).padStart(2, '0')}</span>
      <span class="game-row__title">${game.title}${game.tag ? `<span class="game-tag">${escapeAttribute(game.tag)}</span>` : ''}</span>
      <span class="game-row__genre">${game.genre}</span>
      <span class="game-row__open">PLAY ${iconArrow()}</span>
    </a>
  `).join('');

  app.innerHTML = shell(`
    <section class="library-page" id="top">
      <h1>Scene archive</h1>
      <section class="game-list" aria-labelledby="games-heading">
        <div class="list-heading">
          <h2 id="games-heading">Games <span>${filteredGames.length}</span></h2>
          <label class="search">
            <span class="visually-hidden">Search games</span>
            <input id="game-search" type="search" placeholder="Search games…" value="${escapeAttribute(query)}" autocomplete="off" />
          </label>
        </div>
        <div class="game-rows" aria-live="polite">
          ${cards || '<p class="empty-state">No games match that search.</p>'}
        </div>
      </section>
    </section>
  `);

  const search = document.querySelector('#game-search');
  search.addEventListener('input', () => {
    const position = search.selectionStart;
    renderLibrary(search.value);
    const nextSearch = document.querySelector('#game-search');
    nextSearch.focus();
    nextSearch.setSelectionRange(position, position);
    history.replaceState(null, '', search.value
      ? `?q=${encodeURIComponent(search.value)}#/`
      : '#/');
  });
}

function renderGame(game) {
  const thisRender = renderId;
  app.innerHTML = shell(`
    <section class="game-page" id="top">
      <a class="back-link" href="#/">← All games</a>
      <div class="game-heading">
        <div>
          <p class="eyebrow">${game.genre.toUpperCase()}</p>
          <div class="game-title-line">
            <h1>${game.title}</h1>
            ${game.tag ? `<span class="game-tag">${escapeAttribute(game.tag)}</span>` : ''}
          </div>
          <p class="page-intro">${game.description}</p>
        </div>
        <a class="download-link" href="${game.project}" download>Download .sb3</a>
      </div>
      ${game.runtime === 'lobotomy-pvp' ? `
        <div class="game-settings">
          <label for="player-two-control">Player 2</label>
          <select id="player-two-control">
            <option value="npc" selected>NPC (single-player)</option>
            <option value="human">Human (arrow keys)</option>
          </select>
        </div>
      ` : ''}
      <div class="game-box">
        <canvas id="game-canvas" width="480" height="360" tabindex="0" aria-label="${game.runtime === 'touhou-ripoff'
          ? 'Touhou ripoff. Choose settings with the mouse, then move with arrow keys, WASD, or mouse; hold Control to focus, Z shoots, X uses a charged attack, and C uses a graze ability. For Youmu, press X again when the timing marker reaches the bright zone.'
          : game.runtime === 'fumo-fumo'
            ? 'Fumo Fumo Touhou sandbox. Click fumos to squish them, drag them after the swarm starts, use the left and right arrow keys to change their costumes, and press E to randomize clone costumes.'
            : game.runtime === 'lobotomy-pvp'
              ? 'Lobotomy PVP. Choose a mode and fighters, then start the match. Player 1 uses A, D, W, and S. Player 2 uses the arrow keys when set to Human.'
              : game.runtime === 'webdriver-torso'
                ? 'Webdriver Torso. Watch the squares move and change.'
                : `${game.title}. Use the arrow keys to play.`}"></canvas>
      </div>
      <div class="game-controls">
        <p id="game-status" role="status">Loading game…</p>
        <div class="game-buttons">
          ${game.runtime === 'platformer' ? '<button id="start-game" type="button" disabled>Start game</button>' : ''}
          <button id="restart-game" type="button" disabled>Restart</button>
        </div>
      </div>
      <p class="controls-note"><strong>Controls:</strong> ${game.runtime === 'rng-engine'
        ? 'Click the cat to roll. Press Space for the title screen.'
        : game.runtime === 'touhou-ripoff'
          ? 'Choose settings with the mouse. Move with arrows, WASD, or mouse; hold Control to focus (slow movement, show hitbox, and straighten shots); Z shoots, X uses a charged attack, C uses a graze ability.'
            + ' Youmu locks in place for X and presses X again in the timing zone; her C slash clears half the enemy shots and boosts her speed.'
          : game.runtime === 'fumo-fumo'
            ? 'Click a fumo to squish it. Drag fumos once they become draggable, after 10 seconds. Left/right arrows change every fumo’s costume; press E to make clones shuffle costumes and squeak. The swarm begins automatically after 10 seconds.'
            : game.runtime === 'lobotomy-pvp'
              ? 'Choose a mode and fighters with the mouse, then select Start Match. Player 1: A/D move, W jump, hold/release S to attack. Player 2: ←/→ move, ↑ jump, hold/release ↓ to attack. Choose NPC or Human above the game; press R to return to the menu.'
              : game.runtime === 'webdriver-torso'
                ? 'No controls. The animation runs automatically.'
                : '← / → move, ↑ jump, ↓ crouch, H show/hide hitbox, R restart.'}</p>
    </section>
  `);
  document.title = `${game.title} — Scene archive`;

  const canvas = document.querySelector('#game-canvas');
  const status = document.querySelector('#game-status');
  const startButton = document.querySelector('#start-game');
  const restartButton = document.querySelector('#restart-game');
  const playerTwoControl = document.querySelector('#player-two-control');
  const manifestUrl = new URL(game.assets, window.location.href);
  const createGame = game.runtime === 'rng-engine'
    ? createRngEngine
    : game.runtime === 'touhou-ripoff'
      ? createTouhouRipoff
      : game.runtime === 'fumo-fumo'
        ? createFumoFumo
        : game.runtime === 'lobotomy-pvp'
          ? createLobotomyPvp
          : game.runtime === 'webdriver-torso'
            ? createWebdriverTorso
            : createPlatformer;

  const runtimeOptions = game.runtime === 'lobotomy-pvp'
    ? { npcMode: playerTwoControl.value === 'npc' }
    : undefined;
  createGame(canvas, manifestUrl, (message) => {
    if (thisRender !== renderId) return;
    status.textContent = message;
    if (!startButton) return;
    if (message.startsWith('Playing')) {
      startButton.textContent = 'Started';
      startButton.disabled = true;
    } else if (message.startsWith('Ready')) {
      startButton.textContent = 'Start game';
      startButton.disabled = false;
    }
  }, runtimeOptions).then((controller) => {
    if (thisRender !== renderId || !canvas.isConnected) {
      controller.destroy();
      return;
    }
    gameController = controller;
    status.textContent = game.runtime === 'rng-engine'
      ? 'Click the cat to roll.'
      : game.runtime === 'touhou-ripoff'
        ? 'Choose settings and click Start.'
        : game.runtime === 'fumo-fumo'
          ? 'Click a fumo to squish it. The clone swarm starts after 10 seconds.'
          : game.runtime === 'lobotomy-pvp'
            ? 'Choose a mode and fighters, then select Start Match.'
            : game.runtime === 'webdriver-torso'
              ? 'The animation is running.'
              : 'Ready. Start when you’re ready.';
    if (startButton) startButton.disabled = false;
    restartButton.disabled = false;
    if (playerTwoControl) {
      playerTwoControl.addEventListener('change', () => {
        controller.setNpcMode(playerTwoControl.value === 'npc');
      });
    }
    if (startButton) {
      startButton.addEventListener('click', () => {
        controller.start();
        startButton.textContent = 'Started';
        startButton.disabled = true;
        canvas.focus();
      });
    }
    restartButton.addEventListener('click', () => {
      controller.restart();
      if (startButton) {
        startButton.textContent = 'Start game';
        startButton.disabled = false;
      }
      canvas.focus();
    });
  }).catch((error) => {
    if (thisRender !== renderId) return;
    status.textContent = `Could not load this game: ${error.message}`;
  });
}

function disposeCurrentGame() {
  renderId += 1;
  gameController?.destroy();
  gameController = undefined;
}

function renderRoute() {
  disposeCurrentGame();
  const route = window.location.hash.slice(1).split('?')[0] || '/';
  const match = route.match(/^\/game\/([^/]+)$/);
  if (match) {
    const game = games.find((item) => item.id === match[1]);
    if (game) {
      renderGame(game);
      return;
    }
  }
  document.title = 'Scene archive';
  renderLibrary(new URLSearchParams(window.location.search).get('q') ?? '');
}

window.addEventListener('hashchange', () => {
  if (window.location.hash.startsWith('#/')) renderRoute();
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && window.location.hash.startsWith('#/game/')) {
    window.location.hash = '#/';
  }
});
renderRoute();
