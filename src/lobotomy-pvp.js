const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;
const FLOOR_Y = 340;
const WORLD_LIMIT = 216;
const MODES = [
  { name: 'Classic duel', detail: 'First knockout wins' },
  { name: 'Deathmatch', detail: '90 seconds · first to 5' },
  { name: 'Boss fight', detail: 'Team up against a boss' },
];

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${url}`));
    image.src = url;
  });
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

function attackStats(character) {
  const data = character.attackData.split('.')[0].padEnd(18, '0');
  const damage = Number(data.slice(0, 2)) || 4;
  const reload = Number(data.slice(2, 4)) / 10 || 1;
  const speed = Number(data.slice(4, 6)) || 0;
  const count = Number(data[6]) || 1;
  const spread = Number(data.slice(7, 9)) || 0;
  return {
    damage: clamp(damage, 3, 40),
    reload: clamp(reload, 0.35, 2.5),
    speed: clamp(7 + speed * 0.3, 7, 15),
    count: clamp(count, 1, 6),
    spread: clamp(5 + spread * 2 + count * 2, 5, 38),
  };
}

function drawCostume(context, costume, x, y) {
  const resolution = costume.bitmapResolution || 1;
  const scale = 1 / resolution;
  const width = costume.image.naturalWidth * scale;
  const height = costume.image.naturalHeight * scale;
  context.drawImage(
    costume.image,
    STAGE_WIDTH / 2 + x - costume.centerX * scale,
    STAGE_HEIGHT / 2 - y - costume.centerY * scale,
    width,
    height,
  );
}

export async function createLobotomyPvp(canvas, manifestUrl, reportStatus, options = {}) {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Game assets returned HTTP ${response.status}`);
  }
  const manifest = await response.json();
  const assetUrl = (asset) => new URL(`assets/${asset}`, manifestUrl).href;
  const loadCostumes = async (costumes) => Promise.all(costumes.map(async (costume) => ({
    ...costume,
    image: await loadImage(assetUrl(costume.asset)),
  })));
  const [characters, attacks, worlds, backdrops, bosses] = await Promise.all([
    loadCostumes(manifest.characters),
    loadCostumes(manifest.attacks),
    loadCostumes(manifest.worlds),
    loadCostumes(manifest.backdrops),
    loadCostumes(manifest.bosses),
  ]);
  for (let index = 0; index < characters.length; index += 1) {
    characters[index].attackImage = attacks[index].image;
    characters[index].attackBitmapResolution = attacks[index].bitmapResolution || 1;
  }
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create the Lobotomy PVP canvas');

  const keys = new Set();
  let npcMode = options.npcMode ?? true;
  let selectedMode = 0;
  let p1Selection = characters.findIndex((character) => character.attackName === 'shield');
  let p2Selection = characters.findIndex((character) => character.attackName === 'robot');
  if (p1Selection < 0) p1Selection = 0;
  if (p2Selection < 0) p2Selection = 0;
  let screen = 'menu';
  let match = null;
  let lastFrame = 0;
  let frameRequest = 0;
  let destroyed = false;

  const characterAt = (index) => characters[index % characters.length];
  const backdropAt = (index) => backdrops.find((backdrop) => backdrop.index === index);

  function makePlayer(index, x, facing, hp) {
    return {
      characterIndex: index,
      x,
      footY: FLOOR_Y,
      vx: 0,
      vy: 0,
      facing,
      hp,
      maxHp: hp,
      attackCooldown: 0.5,
      charge: 0,
      nextDodgeAt: 0.8 + Math.random(),
      invulnerableFor: 0,
    };
  }

  function startMatch() {
    const maxHp = selectedMode === 1 ? 50 : 100;
    match = {
      mode: selectedMode,
      p1: makePlayer(p1Selection, -180, 1, maxHp),
      p2: makePlayer(p2Selection, 180, -1, maxHp),
      p1Score: 0,
      p2Score: 0,
      timer: 90,
      elapsed: 0,
      bossHp: 700,
      bossMaxHp: 700,
      bossAttackAt: 1.4,
      resultMessage: '',
      projectiles: [],
      world: worlds[Math.floor(Math.random() * worlds.length)],
      boss: bosses[Math.random() < 0.5 ? 0 : 1],
    };
    screen = 'playing';
    keys.clear();
    reportStatus(`Playing ${MODES[selectedMode].name}.`);
  }

  function goToMenu() {
    screen = 'menu';
    match = null;
    keys.clear();
    reportStatus('Choose a mode and select Start match.');
  }

  function endMatch(message) {
    if (screen !== 'playing') return;
    screen = 'result';
    keys.clear();
    match.resultMessage = message;
    reportStatus(message);
  }

  function fire(player, playerNumber, target, isBoss = false) {
    const character = characterAt(player.characterIndex);
    const stats = attackStats(character);
    const startX = player.x;
    const startY = STAGE_HEIGHT / 2 - player.footY + 52;
    const targetX = isBoss ? 0 : target.x;
    const targetY = isBoss ? -120 : STAGE_HEIGHT / 2 - target.footY + 48;
    const baseAngle = Math.atan2(targetY - startY, targetX - startX);
    const chargeBonus = Math.min(1.5, player.charge);
    const spread = stats.count > 1 ? stats.spread : Math.min(stats.spread, 12);

    for (let index = 0; index < stats.count; index += 1) {
      const offset = stats.count === 1
        ? 0
        : (index - (stats.count - 1) / 2) * (spread * Math.PI / 180);
      const angle = baseAngle + offset;
      match.projectiles.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * stats.speed * 13,
        vy: Math.sin(angle) * stats.speed * 13,
        damage: Math.round(stats.damage * (1 + chargeBonus * 0.18)),
        radius: 8,
        image: character.attackImage,
        imageResolution: character.attackBitmapResolution,
        owner: playerNumber,
        isBoss: false,
        life: 4,
      });
    }
    player.attackCooldown = stats.reload;
    player.charge = 0;
  }

  function fireBossAttack() {
    const targets = [
      { player: match.p1, number: 1 },
      { player: match.p2, number: 2 },
    ].filter(({ player }) => player.hp > 0);
    for (const { player, number } of targets) {
      const startX = 0;
      const startY = -30;
      const targetX = player.x;
      const targetY = STAGE_HEIGHT / 2 - player.footY + 45;
      const angle = Math.atan2(targetY - startY, targetX - startX);
      match.projectiles.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * 145,
        vy: Math.sin(angle) * 145,
        damage: 9,
        radius: 10,
        image: null,
        owner: 0,
        targetPlayer: number,
        isBoss: true,
        life: 4,
      });
    }
  }

  function movePlayer(player, horizontal, jump, dt) {
    const character = characterAt(player.characterIndex);
    const baseSpeed = character.attackName === 'reindeer' ? 3 : character.attackName === 'lava' ? 1.2 : 2;
    player.vx = horizontal * baseSpeed * 34;
    if (horizontal) player.facing = horizontal;
    player.x = clamp(player.x + player.vx * dt, -WORLD_LIMIT, WORLD_LIMIT);

    if (jump && player.footY >= FLOOR_Y && player.vy >= 0) {
      player.vy = -320;
    }
    player.vy += 840 * dt;
    player.footY += player.vy * dt;
    if (player.footY >= FLOOR_Y) {
      player.footY = FLOOR_Y;
      player.vy = 0;
    }
    player.attackCooldown = Math.max(0, player.attackCooldown - dt);
    player.invulnerableFor = Math.max(0, player.invulnerableFor - dt);
  }

  function updateNpc(dt) {
    const npc = match.p2;
    if (npc.hp <= 0) return;
    const distance = match.p1.x - npc.x;
    let horizontal = 0;
    if (Math.abs(distance) > 160) horizontal = Math.sign(distance);
    else if (Math.abs(distance) < 82) horizontal = -Math.sign(distance);

    const bulletNear = match.projectiles.some((projectile) =>
      projectile.owner === 1
      && Math.abs(projectile.x - npc.x) < 48
      && Math.abs(projectile.y - (STAGE_HEIGHT / 2 - npc.footY + 45)) < 60,
    );
    const jump = (bulletNear && npc.footY >= FLOOR_Y) || match.elapsed >= npc.nextDodgeAt;
    if (jump && npc.footY >= FLOOR_Y) npc.nextDodgeAt = match.elapsed + 1.3 + Math.random() * 1.1;
    movePlayer(npc, horizontal, jump, dt);

    if (npc.attackCooldown <= 0) {
      if (match.mode === 2) fire(npc, 2, null, true);
      else if (match.p1.hp > 0) fire(npc, 2, match.p1);
    }
  }

  function updateProjectiles(dt) {
    for (let index = match.projectiles.length - 1; index >= 0; index -= 1) {
      const projectile = match.projectiles[index];
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      projectile.life -= dt;
      if (projectile.life <= 0 || Math.abs(projectile.x) > 255 || projectile.y < -230 || projectile.y > 210) {
        match.projectiles.splice(index, 1);
        continue;
      }

      if (projectile.isBoss) {
        const target = projectile.targetPlayer === 1 ? match.p1 : match.p2;
        if (target.hp > 0 && target.invulnerableFor <= 0
          && Math.abs(projectile.x - target.x) < 23
          && Math.abs(projectile.y - (STAGE_HEIGHT / 2 - target.footY + 48)) < 47) {
          target.hp = Math.max(0, target.hp - projectile.damage);
          target.invulnerableFor = 0.45;
          match.projectiles.splice(index, 1);
        }
        continue;
      }

      if (match.mode === 2) {
        if (Math.abs(projectile.x) < 70 && projectile.y < 6 && projectile.y > -190) {
          match.bossHp = Math.max(0, match.bossHp - projectile.damage);
          match.projectiles.splice(index, 1);
        }
        continue;
      }

      const target = projectile.owner === 1 ? match.p2 : match.p1;
      if (target.hp > 0 && target.invulnerableFor <= 0
        && Math.abs(projectile.x - target.x) < 22
        && Math.abs(projectile.y - (STAGE_HEIGHT / 2 - target.footY + 48)) < 48) {
        target.hp = Math.max(0, target.hp - projectile.damage);
        target.invulnerableFor = 0.35;
        match.projectiles.splice(index, 1);
      }
    }
  }

  function update(dt) {
    if (screen !== 'playing') return;
    match.elapsed += dt;
    if (match.mode === 1) match.timer = Math.max(0, match.timer - dt);

    const p1Direction = Number(keys.has('d')) - Number(keys.has('a'));
    movePlayer(match.p1, p1Direction, keys.has('w'), dt);
    if (keys.has('s') && match.p1.attackCooldown <= 0) {
      match.p1.charge = Math.min(1.5, match.p1.charge + dt);
    }

    if (npcMode) {
      updateNpc(dt);
    } else if (match.p2.hp > 0) {
      const p2Direction = Number(keys.has('arrowright')) - Number(keys.has('arrowleft'));
      movePlayer(match.p2, p2Direction, keys.has('arrowup'), dt);
      if (keys.has('arrowdown') && match.p2.attackCooldown <= 0) {
        match.p2.charge = Math.min(1.5, match.p2.charge + dt);
      }
    } else {
      match.p2.attackCooldown = Math.max(0, match.p2.attackCooldown - dt);
    }

    if (match.mode === 2 && match.elapsed >= match.bossAttackAt) {
      match.bossAttackAt = match.elapsed + 1.45;
      fireBossAttack();
    }
    updateProjectiles(dt);

    if (match.mode === 0) {
      if (match.p1.hp <= 0 && match.p2.hp <= 0) endMatch('Draw — both players are out.');
      else if (match.p1.hp <= 0) endMatch(`${characterAt(match.p2.characterIndex).name} wins.`);
      else if (match.p2.hp <= 0) endMatch(`${characterAt(match.p1.characterIndex).name} wins.`);
    } else if (match.mode === 2) {
      if (match.bossHp <= 0) endMatch('The team defeated the boss!');
      else if (match.p1.hp <= 0 && match.p2.hp <= 0) endMatch('The boss wins this round.');
    } else if (match.mode === 1) {
      if (match.p1.hp <= 0) {
        match.p2Score += 1;
        match.p1 = makePlayer(match.p1.characterIndex, -180, 1, match.p1.maxHp);
      }
      if (match.p2.hp <= 0) {
        match.p1Score += 1;
        match.p2 = makePlayer(match.p2.characterIndex, 180, -1, match.p2.maxHp);
      }
      if (match.timer <= 0 || match.p1Score >= 5 || match.p2Score >= 5) {
        const result = match.p1Score === match.p2Score
          ? 'Deathmatch ends in a draw.'
          : `${characterAt(match.p1Score > match.p2Score ? match.p1.characterIndex : match.p2.characterIndex).name} wins the deathmatch.`;
        endMatch(result);
      }
    }
  }

  function drawText(text, x, y, size, color = '#f2f2f2', align = 'left', weight = '400') {
    context.fillStyle = color;
    context.font = `${weight} ${size}px Arial, sans-serif`;
    context.textAlign = align;
    context.textBaseline = 'middle';
    context.fillText(text, x, y);
  }

  function drawMenuCard(playerNumber, x, index) {
    const width = 206;
    const character = characterAt(index);
    context.fillStyle = '#202127';
    context.fillRect(x, 143, width, 134);
    context.strokeStyle = '#42444c';
    context.strokeRect(x + 0.5, 143.5, width - 1, 133);
    drawText(`PLAYER ${playerNumber}`, x + 12, 160, 10, '#b8bac2', 'left', '700');
    drawText(playerNumber === 2 && npcMode ? 'NPC' : 'LOCAL', x + width - 12, 160, 10, '#b8bac2', 'right');
    const image = character.image;
    const scale = Math.min(70 / image.naturalWidth, 76 / image.naturalHeight);
    const imageWidth = image.naturalWidth * scale;
    const imageHeight = image.naturalHeight * scale;
    context.drawImage(image, x + width / 2 - imageWidth / 2, 171, imageWidth, imageHeight);
    drawText(character.name, x + width / 2, 252, 12, '#fff', 'center', '700');
    drawText(`${attackStats(character).damage} damage`, x + width / 2, 268, 10, '#b8bac2', 'center');
    drawText('‹', x + 18, 211, 27, '#e8e8ea', 'center');
    drawText('›', x + width - 18, 211, 27, '#e8e8ea', 'center');
  }

  function drawMenu() {
    context.fillStyle = '#15161a';
    context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.fillStyle = '#1c1e23';
    context.fillRect(0, 0, STAGE_WIDTH, 54);
    drawText('LOBOTOMY PVP', 20, 26, 19, '#f4f4f5', 'left', '700');
    drawText('Choose a mode and fighters', STAGE_WIDTH - 18, 27, 11, '#aeb0b8', 'right');

    for (let index = 0; index < MODES.length; index += 1) {
      const x = 14 + index * 152;
      const active = selectedMode === index;
      context.fillStyle = active ? '#e5e5e8' : '#24262c';
      context.fillRect(x, 69, 144, 54);
      drawText(MODES[index].name, x + 72, 88, 12, active ? '#17181b' : '#f2f2f4', 'center', '700');
      drawText(MODES[index].detail, x + 72, 106, 9, active ? '#505158' : '#aeb0b8', 'center');
    }

    drawMenuCard(1, 22, p1Selection);
    drawMenuCard(2, 252, p2Selection);
    context.fillStyle = '#25272d';
    context.fillRect(22, 286, 206, 31);
    context.fillRect(252, 286, 206, 31);
    drawText('A / D  change fighter', 125, 302, 9, '#c2c3ca', 'center');
    drawText(npcMode ? 'Arrows change fighter · NPC' : '← / →  change fighter', 355, 302, 9, '#c2c3ca', 'center');
    context.fillStyle = '#f0f0f2';
    context.fillRect(156, 324, 168, 28);
    drawText('START MATCH', 240, 338, 11, '#18191d', 'center', '700');
  }

  function drawHealthBar(x, y, width, value, max, label, align = 'left') {
    context.fillStyle = '#17181d';
    context.fillRect(x, y, width, 10);
    context.fillStyle = value / max > 0.35 ? '#d9d9dc' : '#c16b6b';
    context.fillRect(x, y, width * clamp(value / max, 0, 1), 10);
    drawText(label, align === 'left' ? x : x + width, y - 10, 10, '#f2f2f4', align);
  }

  function drawArena() {
    const world = match.world;
    const rawIndex = Number(manifest.worldBackdropIndexes[world.index - 1]);
    const backdrop = backdropAt((Number.isFinite(rawIndex) ? rawIndex : 5) + 3) || backdropAt(8);
    if (backdrop) {
      context.drawImage(backdrop.image, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    } else {
      context.fillStyle = '#31343a';
      context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }
    drawCostume(context, world, 0, 0);
    context.fillStyle = 'rgba(0, 0, 0, 0.28)';
    context.fillRect(0, 0, STAGE_WIDTH, 36);
    context.fillStyle = 'rgba(232, 232, 236, 0.78)';
    context.fillRect(0, FLOOR_Y, STAGE_WIDTH, 2);
  }

  function drawPlayer(player, number) {
    if (player.hp <= 0) return;
    const character = characterAt(player.characterIndex);
    const image = character.image;
    const resolution = character.bitmapResolution || 1;
    const width = image.naturalWidth / resolution;
    const height = image.naturalHeight / resolution;
    const scale = Math.min(1, 92 / height);
    const drawWidth = width * scale;
    const drawHeight = height * scale;
    context.save();
    if (player.invulnerableFor > 0 && Math.floor(player.invulnerableFor * 20) % 2 === 0) {
      context.globalAlpha = 0.45;
    }
    context.translate(STAGE_WIDTH / 2 + player.x, player.footY);
    context.scale(player.facing, 1);
    context.drawImage(image, -drawWidth / 2, -drawHeight, drawWidth, drawHeight);
    context.restore();

    if (player.charge > 0.1) {
      context.strokeStyle = `rgba(255,255,255,${Math.min(0.9, player.charge / 1.7)})`;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(STAGE_WIDTH / 2 + player.x, player.footY - drawHeight * 0.55, 24 + player.charge * 9, 0, Math.PI * 2);
      context.stroke();
    }
    if (number === 2 && npcMode) drawText('NPC', STAGE_WIDTH / 2 + player.x, player.footY - drawHeight - 10, 9, '#f6f6f7', 'center', '700');
  }

  function drawProjectile(projectile) {
    const x = STAGE_WIDTH / 2 + projectile.x;
    const y = STAGE_HEIGHT / 2 - projectile.y;
    if (projectile.image) {
      const image = projectile.image;
      const width = image.naturalWidth / projectile.imageResolution;
      const height = image.naturalHeight / projectile.imageResolution;
      const scale = Math.min(1, 30 / Math.max(width, height));
      context.drawImage(image, x - width * scale / 2, y - height * scale / 2, width * scale, height * scale);
      return;
    }
    context.fillStyle = '#e9e9ee';
    context.beginPath();
    context.arc(x, y, projectile.radius, 0, Math.PI * 2);
    context.fill();
  }

  function drawPlaying() {
    drawArena();
    const p1 = characterAt(match.p1.characterIndex);
    const p2 = characterAt(match.p2.characterIndex);
    drawHealthBar(14, 30, 188, match.p1.hp, match.p1.maxHp, p1.name);
    drawHealthBar(278, 30, 188, match.p2.hp, match.p2.maxHp, npcMode ? `${p2.name} · NPC` : p2.name, 'right');

    if (match.mode === 2) {
      drawHealthBar(150, 55, 180, match.bossHp, match.bossMaxHp, 'BOSS', 'left');
      const bossImage = match.boss.image;
      const scale = Math.min(1, 156 / bossImage.naturalWidth, 130 / bossImage.naturalHeight);
      context.drawImage(
        bossImage,
        STAGE_WIDTH / 2 - bossImage.naturalWidth * scale / 2,
        106,
        bossImage.naturalWidth * scale,
        bossImage.naturalHeight * scale,
      );
    }

    drawPlayer(match.p1, 1);
    drawPlayer(match.p2, 2);
    for (const projectile of match.projectiles) drawProjectile(projectile);

    if (match.mode === 1) {
      drawText(`${Math.ceil(match.timer)}s`, STAGE_WIDTH / 2, 24, 13, '#f3f3f5', 'center', '700');
      drawText(`${match.p1Score} — ${match.p2Score}`, STAGE_WIDTH / 2, 48, 12, '#f3f3f5', 'center', '700');
    }
    drawText('A / D + W + S   ·   P2: arrows + ↓', STAGE_WIDTH / 2, STAGE_HEIGHT - 12, 9, '#f2f2f4', 'center');
  }

  function drawResult() {
    drawPlaying();
    context.fillStyle = 'rgba(14, 15, 18, 0.8)';
    context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    drawText(match.resultMessage, STAGE_WIDTH / 2, 155, 18, '#fff', 'center', '700');
    context.fillStyle = '#efeff1';
    context.fillRect(155, 190, 170, 34);
    drawText('BACK TO MENU', STAGE_WIDTH / 2, 207, 11, '#17181c', 'center', '700');
  }

  function draw() {
    if (screen === 'menu') drawMenu();
    else if (screen === 'playing') drawPlaying();
    else drawResult();
  }

  function pointerPosition(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * STAGE_WIDTH / bounds.width,
      y: (event.clientY - bounds.top) * STAGE_HEIGHT / bounds.height,
    };
  }

  function onPointerDown(event) {
    canvas.focus();
    const { x, y } = pointerPosition(event);
    if (screen === 'menu') {
      if (y >= 69 && y <= 123) {
        selectedMode = clamp(Math.floor((x - 14) / 152), 0, MODES.length - 1);
      } else if (y >= 143 && y <= 277) {
        if (x < 228) {
          if (x < 55) p1Selection = (p1Selection + characters.length - 1) % characters.length;
          else if (x > 195) p1Selection = (p1Selection + 1) % characters.length;
        } else if (x > 252) {
          if (x < 285) p2Selection = (p2Selection + characters.length - 1) % characters.length;
          else if (x > 425) p2Selection = (p2Selection + 1) % characters.length;
        }
      } else if (y >= 324 && x >= 156 && x <= 324) {
        startMatch();
      }
    } else if (screen === 'result' && y >= 185 && y <= 232) {
      goToMenu();
    }
  }

  function onKeyDown(event) {
    if (event.target?.tagName === 'SELECT' || event.target?.tagName === 'INPUT') return;
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' '].includes(key)) event.preventDefault();
    if (screen === 'menu') {
      if (key === '1' || key === '2' || key === '3') selectedMode = Number(key) - 1;
      else if (key === 'a') p1Selection = (p1Selection + characters.length - 1) % characters.length;
      else if (key === 'd') p1Selection = (p1Selection + 1) % characters.length;
      else if (key === 'arrowleft') p2Selection = (p2Selection + characters.length - 1) % characters.length;
      else if (key === 'arrowright') p2Selection = (p2Selection + 1) % characters.length;
      else if (key === 'enter') startMatch();
    } else if (screen === 'playing') {
      if (!event.repeat && key === 'r') goToMenu();
      keys.add(key);
    } else if (key === 'enter') {
      goToMenu();
    }
  }

  function onKeyUp(event) {
    const key = event.key.toLowerCase();
    if (screen === 'playing' && key === 's' && keys.has('s') && match.p1.attackCooldown <= 0) {
      fire(match.p1, 1, match.mode === 2 ? null : match.p2, match.mode === 2);
    }
    if (screen === 'playing' && key === 'arrowdown' && keys.has('arrowdown')
      && !npcMode && match.p2.attackCooldown <= 0) {
      fire(match.p2, 2, match.mode === 2 ? null : match.p1, match.mode === 2);
    }
    keys.delete(key);
  }

  function frame(timestamp) {
    if (destroyed) return;
    const dt = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 1 / 60;
    lastFrame = timestamp;
    update(dt);
    draw();
    frameRequest = window.requestAnimationFrame(frame);
  }

  function restart() {
    screen = 'menu';
    match = null;
    keys.clear();
    lastFrame = 0;
    reportStatus('Choose a mode and select Start match.');
    draw();
  }

  function setNpcMode(enabled) {
    npcMode = Boolean(enabled);
    keys.delete('arrowdown');
    draw();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  const onBlur = () => keys.clear();
  canvas.addEventListener('blur', onBlur);
  reportStatus('Choose a mode and select Start match.');
  draw();
  frameRequest = window.requestAnimationFrame(frame);

  return {
    start: startMatch,
    restart,
    setNpcMode,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameRequest);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('blur', onBlur);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      keys.clear();
    },
  };
}
