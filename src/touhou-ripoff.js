const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;
const FIELD = { left: -205, right: 35, bottom: -155, top: 155 };
const DIFFICULTIES = ['Easy', 'Normal', 'Hard', 'Lunatic'];
const MOVEMENT_MODES = ['ArrowKeys', 'WASD', 'Mouse'];
const CHARACTERS = ['Reimu', 'Marisa', 'Sakuya', 'Youmu'];
const SAKUYA_KNIFE_COUNT = 9;
const POWER_UP_DURATION = 8;
const BOSS_POSITIONS = [-175, -85, -15];
const FLANDRE_CLONE_POSITIONS = [-175, -120, -65, -10];
const CRYSTAL_COLORS = ['#ff4f76', '#ffbc42', '#8eeaef', '#bd79ff', '#fff1a8'];
const SPELL_CARD_NAMES = {
  TutorialBoss: [
    'Ruby Needle Stream',
    'Orbiting Starburst',
    'Falling Scarlet Curtain',
    'Twin Comet Crossfire',
    'Shattered Orbit',
    'Last Light',
  ],
  FlandreScarlet: [
    'Seven-Color Crystal Fan',
    'Fourfold Afterimage',
    'Prismatic Ripples',
    'Scarlet Crossfire',
    'Broken Halo',
    'Forbidden Finale',
  ],
};
const DIFFICULTY_SETTINGS = {
  Easy: { health: 3000, lives: 3, moveDelay: 5, attackDelay: 4, bulletSpeed: 80 },
  Normal: { health: 4500, lives: 3, moveDelay: 4, attackDelay: 3.8, bulletSpeed: 90 },
  Hard: { health: 6000, lives: 3, moveDelay: 3, attackDelay: 3.5, bulletSpeed: 100 },
  Lunatic: { health: 7500, lives: 2, moveDelay: 2, attackDelay: 3.2, bulletSpeed: 110 },
};

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${url}`));
    image.src = url;
  });
}

function drawMarisaLaser(specialVolley, player, context) {
  if (specialVolley?.type !== 'marisa-laser') return;
  const x = STAGE_WIDTH / 2 + player.x;
  const startY = STAGE_HEIGHT / 2 - player.y;
  const endY = STAGE_HEIGHT / 2 - FIELD.top;
  const gradient = context.createLinearGradient(x - 9, 0, x + 9, 0);
  gradient.addColorStop(0, '#ff315d');
  gradient.addColorStop(0.2, '#ffb52e');
  gradient.addColorStop(0.4, '#fff35c');
  gradient.addColorStop(0.6, '#45f4a1');
  gradient.addColorStop(0.8, '#48a9ff');
  gradient.addColorStop(1, '#c34bff');
  context.save();
  context.globalAlpha = 0.88;
  context.strokeStyle = gradient;
  context.lineWidth = 18;
  context.lineCap = 'round';
  context.shadowColor = '#fff';
  context.shadowBlur = 12;
  context.beginPath();
  context.moveTo(x, startY);
  context.lineTo(x, endY);
  context.stroke();
  context.strokeStyle = 'rgba(255,255,255,.9)';
  context.lineWidth = 3;
  context.shadowBlur = 4;
  context.beginPath();
  context.moveTo(x, startY);
  context.lineTo(x, endY);
  context.stroke();
  context.restore();
}

function drawYoumuSlash(time, youmuSlashStartedAt, youmuSlashType, context) {
  const age = time - youmuSlashStartedAt;
  if (age < 0 || age > 0.4) return;
  const progress = age / 0.4;
  context.save();
  context.globalAlpha = 1 - progress;
  context.strokeStyle = youmuSlashType === 'clear' ? '#b9f4ff' : '#fff';
  context.lineCap = 'round';
  context.shadowColor = '#b9f4ff';
  context.shadowBlur = 14;
  context.lineWidth = 9;
  context.beginPath();
  if (youmuSlashType === 'clear') {
    const y = STAGE_HEIGHT / 2 - FIELD.top + progress * (FIELD.top - FIELD.bottom);
    context.moveTo(STAGE_WIDTH / 2 + FIELD.left, y);
    context.lineTo(STAGE_WIDTH / 2 + FIELD.right, y);
  } else {
    const offset = progress * 24;
    context.moveTo(STAGE_WIDTH / 2 + FIELD.left + offset, STAGE_HEIGHT / 2 - FIELD.top);
    context.lineTo(STAGE_WIDTH / 2 + FIELD.right + offset, STAGE_HEIGHT / 2 - FIELD.bottom);
  }
  context.stroke();
  context.strokeStyle = '#fff';
  context.shadowBlur = 0;
  context.lineWidth = 2;
  context.stroke();
  context.restore();
}

function drawYoumuTimingPrompt(specialVolley, time, context) {
  if (specialVolley?.type !== 'youmu-timing') return;
  const progress = clamp((time - specialVolley.startedAt - 0.3) / 1.4, 0, 1);
  const width = 224;
  const height = 16;
  const x = (STAGE_WIDTH - width) / 2;
  const y = (STAGE_HEIGHT - height) / 2;
  context.save();
  context.fillStyle = 'rgba(10,12,20,.88)';
  context.fillRect(x - 24, y - 34, width + 48, 80);
  context.fillStyle = '#fff';
  context.font = 'bold 13px Arial, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(
    specialVolley.attempted
      ? specialVolley.hit ? 'SLASH!' : 'MISSED'
      : 'Press X in the bright zone!',
    STAGE_WIDTH / 2,
    y - 19,
  );
  context.fillStyle = '#3d414d';
  context.fillRect(x, y, width, height);
  context.fillStyle = '#fff';
  context.fillRect(x + width * 0.58, y, width * 0.1, height);
  context.fillStyle = '#f04f61';
  context.fillRect(x + width * progress - 2, y - 4, 4, height + 8);
  context.strokeStyle = '#fff';
  context.lineWidth = 1;
  context.strokeRect(x, y, width, height);
  context.restore();
}

function clamp(value, minimum, maximum) {
  return Math.max(minimum, Math.min(maximum, value));
}

export async function createTouhouRipoff(canvas, manifestUrl, reportStatus) {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Game assets returned HTTP ${response.status}`);
  }
  const manifest = await response.json();
  const assetUrl = (asset) => new URL(`assets/${asset}`, manifestUrl).href;
  const loadCostume = async (costume) => ({
    ...costume,
    image: await loadImage(assetUrl(costume.asset)),
  });
  const [backdrops, targets] = await Promise.all([
    Promise.all(manifest.backdrops.map(loadCostume)),
    Promise.all(manifest.targets.map(async (target) => [
      target.name,
      {
        ...target,
        costumes: new Map(await Promise.all(target.costumes.map(async (costume) => [
          costume.name,
          await loadCostume(costume),
        ]))),
      },
    ])),
  ]);
  const targetByName = new Map(targets);
  const backdropByName = new Map(backdrops.map((backdrop) => [backdrop.name, backdrop]));
  const deathSound = new Audio(assetUrl(manifest.sounds[0].asset));
  deathSound.preload = 'auto';
  const context = canvas.getContext('2d');
  context.imageSmoothingEnabled = false;

  let screen = 'menu';
  let character = 'Reimu';
  let difficulty = 'Easy';
  let movementMode = 'ArrowKeys';
  let bossChoice = 'TutorialBoss';
  let bossHealth = Number(manifest.variables.BossHealth) || 0;
  let bossMaxHealth = bossHealth;
  let lives = Number(manifest.variables.Lives) || 3;
  let charge = 0;
  let graze = Number(manifest.variables.Graze) || 0;
  let bossPhase = 1;
  let spellCardIndex = 0;
  let spellCardAttackCount = 0;
  let spellCardStartedAt = 0;
  let bossX = -85;
  let bossMoveFromX = -85;
  let bossTargetX = -85;
  let bossMoveStarted = 0;
  let bossClones = [];
  let nextBossMove = 0;
  let nextBossAttack = 0;
  let time = 0;
  let lastFrame = 0;
  let lastShot = 0;
  let lastCharge = 0;
  let lastAbility = 0;
  let phaseFlashStartedAt = -10;
  let invulnerableUntil = 0;
  let cleanseUntil = 0;
  let specialVolley = null;
  let timeStopUntil = 0;
  let youmuSpeedBoostUntil = 0;
  let youmuSlashStartedAt = -10;
  let youmuSlashType = null;
  let powerPickup = null;
  let nextPowerDrop = 0;
  let powerBoostUntil = 0;
  let frameRequest = 0;
  let destroyed = false;
  let mousePosition = null;
  const keys = new Set();
  const snowflakes = [];
  const shots = [];
  const bossShots = [];
  const scheduledShots = [];
  const effects = [];
  const player = { x: -85, y: -130 };
  const bossY = 135;
  let nextSnow = 0;

  function getTarget(name) {
    const target = targetByName.get(name);
    if (!target) throw new Error(`Missing target "${name}" in the Touhou project`);
    return target;
  }

  function getCostume(targetName, costumeName) {
    const costume = getTarget(targetName).costumes.get(costumeName);
    if (!costume) throw new Error(`Missing costume "${costumeName}" for ${targetName}`);
    return costume;
  }

  function drawCostume(costume, x, y, size = 100, alpha = 1, rotation = 0) {
    const resolution = costume.bitmapResolution || 1;
    const scale = size / 100;
    const width = costume.image.naturalWidth / resolution * scale;
    const height = costume.image.naturalHeight / resolution * scale;
    const centerX = costume.centerX / resolution * scale;
    const centerY = costume.centerY / resolution * scale;
    context.save();
    context.globalAlpha = alpha;
    context.translate(STAGE_WIDTH / 2 + x, STAGE_HEIGHT / 2 - y);
    context.rotate(rotation);
    context.drawImage(costume.image, -centerX, -centerY, width, height);
    context.restore();
  }

  function drawTarget(name, costumeName, x, y, size, alpha = 1, rotation = 0) {
    drawCostume(getCostume(name, costumeName), x, y, size, alpha, rotation);
  }

  function drawCostumeAtMaxDimension(costume, x, y, maxDimension, alpha = 1, rotation = 0) {
    const resolution = costume.bitmapResolution || 1;
    const nativeSize = Math.max(costume.image.naturalWidth, costume.image.naturalHeight) / resolution;
    drawCostume(costume, x, y, 100 * maxDimension / nativeSize, alpha, rotation);
  }

  function sakuyaKnifeAngle(index) {
    return Math.PI * 0.1 + index * Math.PI * 0.8 / (SAKUYA_KNIFE_COUNT - 1);
  }

  function drawCrystalShot(shot) {
    context.save();
    context.translate(STAGE_WIDTH / 2 + shot.x, STAGE_HEIGHT / 2 - shot.y);
    context.rotate(shot.rotation);
    context.fillStyle = shot.color;
    context.strokeStyle = '#fff4dc';
    context.lineWidth = 1;
    context.globalAlpha = 0.95;
    context.beginPath();
    context.moveTo(0, -8);
    context.lineTo(5, 0);
    context.lineTo(0, 8);
    context.lineTo(-5, 0);
    context.closePath();
    context.fill();
    context.stroke();
    context.restore();
  }

  function drawBackdrop(name) {
    const backdrop = backdropByName.get(name);
    const resolution = backdrop.bitmapResolution || 1;
    const width = backdrop.image.naturalWidth / resolution;
    const height = backdrop.image.naturalHeight / resolution;
    context.drawImage(
      backdrop.image,
      STAGE_WIDTH / 2 - backdrop.centerX / resolution,
      STAGE_HEIGHT / 2 - backdrop.centerY / resolution,
      width,
      height,
    );
  }

  function drawMonitor(name, value, x, y) {
    const label = `${name} ${value}`;
    context.font = '12px Arial, sans-serif';
    const width = context.measureText(label).width + 16;
    context.fillStyle = '#ffab19';
    context.beginPath();
    context.roundRect(x, y, width, 22, 6);
    context.fill();
    context.fillStyle = '#171717';
    context.textAlign = 'left';
    context.textBaseline = 'middle';
    context.fillText(label, x + 8, y + 11);
  }

  function currentSpellCardName() {
    return SPELL_CARD_NAMES[bossChoice][spellCardIndex];
  }

  function updateSnow(dt) {
    while (time >= nextSnow) {
      snowflakes.push({ x: Math.random() * 600 - 300, y: 177 });
      nextSnow += 1;
    }
    for (const flake of snowflakes) flake.y -= 100 * dt;
    for (let index = snowflakes.length - 1; index >= 0; index -= 1) {
      if (snowflakes[index].y < -190) snowflakes.splice(index, 1);
    }
  }

  function playerHitboxSize() {
    return character === 'Reimu' || (character === 'Sakuya' && time < timeStopUntil) ? 1 : 2;
  }

  function projectileHitsPlayer(x, y, radius) {
    const halfSize = playerHitboxSize() / 2;
    const closestX = clamp(x, player.x - halfSize, player.x + halfSize);
    const closestY = clamp(y, player.y - halfSize, player.y + halfSize);
    return Math.hypot(x - closestX, y - closestY) <= radius;
  }

  function drawMenu() {
    drawBackdrop('backdrop1');
    const flashStep = Math.floor((time % 1.92) / 0.16);
    const brightness = flashStep < 6 ? -5 * (flashStep + 1) : -5 * (11 - flashStep);
    context.fillStyle = `rgba(0,0,0,${-brightness / 100})`;
    context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    for (const flake of snowflakes) {
      drawTarget('FestiveSnow', 'snow', flake.x, flake.y, 100, 0.8);
    }
    const menuTargets = [
      ['MovementButton', movementMode],
      ['CharacterButton', character],
      ['DifficultyButton', difficulty],
      ['BossButton', bossChoice === 'TutorialBoss' ? 'Tutorial Boss' : 'Flandre Scarlet'],
      ['Start', 'Start'],
    ];
    for (const [targetName, costumeName] of menuTargets) {
      const target = getTarget(targetName);
      drawTarget(targetName, costumeName, target.x, target.y, target.size);
    }
    drawMonitor('BossHealth', Math.round(bossHealth), 0, 0);
    drawMonitor('Character', character, 5, 29);
  }

  function drawGame(timestamp) {
    context.save();
    if (time < timeStopUntil) context.filter = 'grayscale(1)';
    drawBackdrop('backdrop2');
    const gui = getTarget('GUI');
    drawTarget('GUI', 'GUI', gui.x, gui.y, gui.size);
    context.save();
    context.beginPath();
    context.rect(
      STAGE_WIDTH / 2 + FIELD.left,
      STAGE_HEIGHT / 2 - FIELD.top,
      FIELD.right - FIELD.left,
      FIELD.top - FIELD.bottom,
    );
    context.clip();

    for (const flake of snowflakes) {
      drawTarget('FestiveSnow', 'snow', flake.x, flake.y, 100, 0.8);
    }
    if (powerPickup) {
      drawCostumeAtMaxDimension(getCostume('PowerPickup', 'Power'), powerPickup.x, powerPickup.y, 20);
    }
    drawMarisaLaser(specialVolley, player, context);
    if (bossChoice === 'FlandreScarlet') {
      const wings = getTarget('ScarletWings');
      const wingCostume = String(Math.floor(time * 6) % 4 + 1);
      for (const clone of bossClones) {
        const alpha = 0.45 * clamp((clone.expiresAt - time) / 1.6, 0, 1);
        drawTarget('ScarletWings', wingCostume, clone.x, bossY + 5, wings.size, alpha);
        drawTarget('Boss', 'ScarletIdle', clone.x, bossY, 100, alpha);
      }
      drawTarget('ScarletWings', wingCostume, bossX, bossY + 5, wings.size);
    }
    drawTarget('Boss', bossChoice === 'TutorialBoss' ? 'Tutorial' : 'ScarletIdle', bossX, bossY, 100);
    for (const shot of bossShots) {
      if (shot.type === 'crystal') {
        drawCrystalShot(shot);
        continue;
      }
      const costume = shot.type === 'laser'
        ? 'TBoss-Projectile'
        : shot.type === 'aimed' ? 'Tboss-Homing' : 'Tboss-Strike';
      const size = shot.type === 'aimed' ? 120 : shot.type === 'strike' ? 180 : 100;
      drawTarget('Boss Projectiles', costume, shot.x, shot.y, size, 1, shot.rotation || 0);
    }
    if (specialVolley?.type === 'sakuya') {
      for (let index = 0; index < SAKUYA_KNIFE_COUNT; index += 1) {
        const angle = sakuyaKnifeAngle(index);
        drawTarget(
          'PlayerAbilties',
          'KnifeProjectile',
          player.x + Math.cos(angle) * 16,
          player.y + Math.sin(angle) * 16,
          70,
          1,
          -angle,
        );
      }
    }
    for (const shot of shots) {
      drawTarget('PlayerAbilties', shot.costume, shot.x, shot.y, 100, 1, shot.rotation || 0);
    }
    const invulnerable = time < invulnerableUntil;
    drawTarget(
      'Player',
      character,
      player.x,
      player.y,
      70,
      invulnerable && Math.floor(timestamp / 100) % 2 ? 0.4 : 1,
    );
    if (keys.has('control') || time < timeStopUntil) {
      const hitboxCostume = getCostume('PlayerHitbox', character === 'Reimu' ? 'Reimu' : 'Every1Else');
      const hitboxResolution = hitboxCostume.bitmapResolution || 1;
      const nativeHitboxSize = Math.max(hitboxCostume.image.naturalWidth, hitboxCostume.image.naturalHeight) / hitboxResolution;
      drawCostume(
        hitboxCostume,
        player.x,
        player.y,
        100 * playerHitboxSize() / nativeHitboxSize,
        invulnerable && Math.floor(timestamp / 100) % 2 ? 0.2 : 1,
      );
    }
    for (const effect of effects) {
      const age = time - effect.startedAt;
      const alpha = clamp(1 - age / effect.duration, 0, 1);
      context.save();
      context.strokeStyle = effect.color;
      context.lineWidth = 2;
      context.globalAlpha = alpha;
      context.beginPath();
      context.arc(STAGE_WIDTH / 2 + effect.x, STAGE_HEIGHT / 2 - effect.y, 8 + age * 45, 0, Math.PI * 2);
      context.stroke();
      context.restore();
    }
    drawYoumuSlash(time, youmuSlashStartedAt, youmuSlashType, context);
    context.restore();

    const healthCostume = livesCostume();
    const health = getTarget('PlayerHealth');
    drawTarget('PlayerHealth', healthCostume, health.x, health.y, health.size);
    const portraitCostume = character === 'Reimu'
      ? 'Hakurei Reimu'
      : character === 'Marisa' ? 'Marisa Kirisame' : character;
    const portrait = getTarget('Portrait');
    drawCostumeAtMaxDimension(
      getCostume('Portrait', portraitCostume),
      portrait.x,
      portrait.y,
      216,
    );
    drawMonitor('BossHealth', Math.max(0, Math.ceil(bossHealth)), 0, 0);
    drawMonitor('Character', character, 5, 29);
    drawMonitor('Charge', Math.floor(charge), 289, 54);
    drawMonitor('Graze', graze, 288, 82);
    if (powerBoostUntil > time) {
      drawMonitor('Power', Math.ceil(powerBoostUntil - time), 286, 110);
    }
    if (specialVolley?.type === 'marisa-laser') {
      const elapsed = time - specialVolley.startedAt;
      drawMonitor('Laser DPS', Math.floor(5 + elapsed * 3), 286, powerBoostUntil > time ? 138 : 110);
      drawMonitor('Laser', Math.ceil(specialVolley.endsAt - time), 286, powerBoostUntil > time ? 166 : 138);
    }
    drawYoumuTimingPrompt(specialVolley, time, context);

    const barX = STAGE_WIDTH / 2 + FIELD.left + 5;
    const barY = STAGE_HEIGHT / 2 - FIELD.top + 6;
    const barWidth = FIELD.right - FIELD.left - 10;
    context.fillStyle = 'rgba(0,0,0,.7)';
    context.fillRect(barX, barY, barWidth, 7);
    context.fillStyle = '#e73548';
    context.fillRect(barX, barY, barWidth * clamp(bossHealth / bossMaxHealth, 0, 1), 7);
    context.fillStyle = '#fff';
    context.font = '10px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'top';
    const fieldCenterX = STAGE_WIDTH / 2 + (FIELD.left + FIELD.right) / 2;
    context.fillText(`SPELL CARD ${spellCardIndex + 1}/6: ${currentSpellCardName()}`, fieldCenterX, 17);
    context.fillStyle = '#171717';
    for (let segment = 1; segment < 6; segment += 1) {
      context.fillRect(barX + barWidth * segment / 6, barY, 1, 7);
    }

    const phaseFlashTime = time - phaseFlashStartedAt;
    if (phaseFlashTime >= 0 && phaseFlashTime < 3.4) {
      const alpha = phaseFlashTime < 0.2
        ? phaseFlashTime / 0.2
        : phaseFlashTime < 3.2 ? 1 : (3.4 - phaseFlashTime) / 0.2;
      const transition = getTarget('BossPhaseTransition');
      drawTarget('BossPhaseTransition', 'costume1', transition.x, transition.y, transition.size, alpha);
    }

    const cardBannerTime = time - spellCardStartedAt;
    if (cardBannerTime >= 0 && cardBannerTime < 2) {
      const alpha = clamp(Math.min(cardBannerTime / 0.2, (2 - cardBannerTime) / 0.3), 0, 1);
      context.save();
      context.globalAlpha = alpha;
      context.fillStyle = '#16060b';
      context.fillRect(STAGE_WIDTH / 2 + FIELD.left, STAGE_HEIGHT / 2 - 27, FIELD.right - FIELD.left, 54);
      context.fillStyle = '#fff';
      context.font = 'bold 12px Arial, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(`SPELL CARD ${spellCardIndex + 1}/6`, fieldCenterX, STAGE_HEIGHT / 2 - 8);
      context.font = '11px Arial, sans-serif';
      context.fillText(currentSpellCardName(), fieldCenterX, STAGE_HEIGHT / 2 + 11);
      context.restore();
    }

    if (screen === 'gameover' || screen === 'won') {
      context.fillStyle = 'rgba(0,0,0,.72)';
      context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      context.fillStyle = '#fff';
      context.font = 'bold 24px Arial, sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText(screen === 'won' ? 'BOSS DEFEATED' : 'GAME OVER', STAGE_WIDTH / 2, STAGE_HEIGHT / 2);
      context.font = '14px Arial, sans-serif';
      context.fillText('Press Restart to play again', STAGE_WIDTH / 2, STAGE_HEIGHT / 2 + 28);
    }
    context.restore();
  }

  function livesCostume() {
    if (difficulty === 'Lunatic') {
      return lives >= 2 ? 'Max(Lunatic)' : lives === 1 ? '1/2' : '0/2';
    }
    return lives >= 3 ? 'Max' : lives === 2 ? '2/3' : lives === 1 ? '1/3' : '0/3';
  }

  function draw(timestamp = 0) {
    context.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    if (screen === 'menu') {
      drawMenu();
    } else {
      drawGame(timestamp);
    }
  }

  function menuHit(targetName, x, y) {
    const target = getTarget(targetName);
    const costumeName = targetName === 'MovementButton' ? movementMode
      : targetName === 'CharacterButton' ? character
        : targetName === 'DifficultyButton' ? difficulty
          : targetName === 'BossButton'
            ? bossChoice === 'TutorialBoss' ? 'Tutorial Boss' : 'Flandre Scarlet'
            : 'Start';
    const costume = getCostume(targetName, costumeName);
    const resolution = costume.bitmapResolution || 1;
    const scale = target.size / 100;
    const width = costume.image.naturalWidth / resolution * scale;
    const height = costume.image.naturalHeight / resolution * scale;
    const left = STAGE_WIDTH / 2 + target.x - costume.centerX / resolution * scale;
    const top = STAGE_HEIGHT / 2 - target.y - costume.centerY / resolution * scale;
    return x >= left && x <= left + width && y >= top && y <= top + height;
  }

  function setMenuOption(x, y) {
    if (menuHit('MovementButton', x, y)) {
      movementMode = MOVEMENT_MODES[(MOVEMENT_MODES.indexOf(movementMode) + 1) % MOVEMENT_MODES.length];
      reportStatus(`Movement: ${movementMode === 'Mouse' ? 'mouse' : movementMode === 'WASD' ? 'WASD' : 'arrow keys'}.`);
    } else if (menuHit('CharacterButton', x, y)) {
      character = CHARACTERS[(CHARACTERS.indexOf(character) + 1) % CHARACTERS.length];
      reportStatus(`${character} selected.`);
    } else if (menuHit('DifficultyButton', x, y)) {
      difficulty = DIFFICULTIES[(DIFFICULTIES.indexOf(difficulty) + 1) % DIFFICULTIES.length];
      reportStatus(`${difficulty} difficulty.`);
    } else if (menuHit('BossButton', x, y)) {
      bossChoice = bossChoice === 'TutorialBoss' ? 'FlandreScarlet' : 'TutorialBoss';
      reportStatus(`${bossChoice === 'TutorialBoss' ? 'Tutorial' : 'Scarlet'} selected.`);
    } else if (menuHit('Start', x, y)) {
      startGame();
    }
    draw();
  }

  function startGame() {
    const settings = DIFFICULTY_SETTINGS[difficulty];
    screen = 'playing';
    player.x = -85;
    player.y = -130;
    lives = settings.lives;
    bossHealth = settings.health;
    bossMaxHealth = bossHealth;
    bossPhase = 1;
    spellCardIndex = 0;
    spellCardAttackCount = 0;
    spellCardStartedAt = time;
    bossX = -85;
    bossMoveFromX = -85;
    bossTargetX = -85;
    bossMoveStarted = time;
    bossClones.length = 0;
    nextBossMove = time + settings.moveDelay;
    nextBossAttack = time + settings.attackDelay;
    charge = 0;
    graze = 0;
    lastShot = time;
    lastCharge = time;
    lastAbility = time - 3;
    invulnerableUntil = 0;
    cleanseUntil = 0;
    specialVolley = null;
    timeStopUntil = 0;
    youmuSpeedBoostUntil = 0;
    youmuSlashStartedAt = -10;
    youmuSlashType = null;
    powerPickup = null;
    nextPowerDrop = time + 20 + Math.random() * 10;
    powerBoostUntil = 0;
    phaseFlashStartedAt = -10;
    shots.length = 0;
    bossShots.length = 0;
    scheduledShots.length = 0;
    effects.length = 0;
    reportStatus(`Started. ${character}, ${difficulty}. Spell Card 1/6: ${currentSpellCardName()}.`);
  }

  function toStagePosition(event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * STAGE_WIDTH / bounds.width - STAGE_WIDTH / 2,
      y: STAGE_HEIGHT / 2 - (event.clientY - bounds.top) * STAGE_HEIGHT / bounds.height,
    };
  }

  function onPointerDown(event) {
    const point = toStagePosition(event);
    if (screen === 'menu') {
      setMenuOption(point.x + STAGE_WIDTH / 2, STAGE_HEIGHT / 2 - point.y);
    }
  }

  function onPointerMove(event) {
    mousePosition = toStagePosition(event);
  }

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    const movementKey = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)
      || (movementMode === 'WASD' && ['w', 'a', 's', 'd'].includes(key));
    if (movementKey || key === ' ' || key === 'control'
      || (event.ctrlKey && ['z', 'x', 'c'].includes(key))) {
      event.preventDefault();
    }
    keys.add(key);
    if (screen !== 'playing' || event.repeat) return;
    if (key === 'x') {
      if (character === 'Youmu' && specialVolley?.type === 'youmu-timing') {
        attemptYoumuSlash();
      } else {
        useChargedAttack();
      }
    }
    if (key === 'c') useGrazeAbility();
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function playDeathSound() {
    deathSound.currentTime = 0;
    const playback = deathSound.play();
    if (playback) {
      playback.catch((error) => reportStatus(`Game audio unavailable: ${error.message}`));
    }
  }

  function useChargedAttack() {
    if (charge < 100 || specialVolley) return;
    charge = 0;
    if (character === 'Reimu') {
      specialVolley = { type: 'bomb', remaining: 5, nextAt: time, costume: 'ReimuBomb' };
    } else if (character === 'Sakuya') {
      specialVolley = { type: 'sakuya', launchAt: time + 0.7 };
    } else if (character === 'Youmu') {
      specialVolley = {
        type: 'youmu-timing',
        startedAt: time,
        endsAt: time + 2,
        lockedX: player.x,
        lockedY: player.y,
        attempted: false,
        hit: false,
      };
      invulnerableUntil = time + 2;
    } else {
      specialVolley = { type: 'marisa-laser', startedAt: time, endsAt: time + 13 };
    }
    reportStatus(character === 'Reimu'
      ? 'Charged attack.'
      : character === 'Sakuya' ? 'Knives gathering.'
        : character === 'Youmu' ? 'Locked in place for 2 seconds. Press X when the marker reaches the bright zone.'
          : 'Marisa rainbow laser: 5 DPS, increasing by 3 DPS each second for 13 seconds.');
  }

  function attemptYoumuSlash() {
    if (specialVolley?.type !== 'youmu-timing' || specialVolley.attempted) return;
    const progress = clamp((time - specialVolley.startedAt - 0.3) / 1.4, 0, 1);
    specialVolley.attempted = true;
    specialVolley.hit = progress >= 0.58 && progress <= 0.68;
    if (specialVolley.hit) {
      youmuSlashStartedAt = time;
      youmuSlashType = 'strike';
      reportStatus('Timing hit! Youmu lands a 400-damage slash.');
      damageBoss(400, bossX, bossY);
    } else {
      reportStatus('Timing missed. Youmu is released when the 2-second lock ends.');
    }
  }

  function useGrazeAbility() {
    if (graze < 70 || time - lastAbility < 2.5) {
      reportStatus(graze < 70 ? 'Need 70 graze to use the ability.' : 'Ability recharging.');
      return;
    }
    graze -= 70;
    lastAbility = time;
    charge = Math.min(100, charge + (character === 'Sakuya' ? 20 : 35));
    if (character === 'Reimu') {
      cleanseUntil = time + 3;
      bossShots.length = 0;
      reportStatus('Enemy shots cleared.');
    } else if (character === 'Sakuya') {
      timeStopUntil = time + 3;
      reportStatus('Time stop: enemy projectiles slowed for 3 seconds.');
    } else if (character === 'Youmu') {
      for (let index = bossShots.length - 1; index >= 0; index -= 2) {
        bossShots.splice(index, 1);
      }
      youmuSlashStartedAt = time;
      youmuSlashType = 'clear';
      youmuSpeedBoostUntil = time + 3;
      reportStatus('Youmu clears half the enemy shots and gains Marisa-speed movement for 3 seconds.');
    } else {
      invulnerableUntil = time + 5;
      reportStatus('Invincible for 5 seconds.');
    }
  }

  function spawnPlayerShot(costume, type = 'normal') {
    const focused = keys.has('control');
    const y = player.y + 14;
    if (character === 'Sakuya' && type === 'normal') {
      for (const spread of [-0.55, 0, 0.55]) {
        shots.push({
          type: 'knife',
          costume: 'KnifeProjectile',
          x: player.x,
          y,
          vx: Math.sin(spread) * 420,
          vy: Math.cos(spread) * 420,
          rotation: spread - Math.PI / 2,
          damage: 2,
          nextGrazeAt: 0,
        });
      }
      return;
    }

    const reimu = character === 'Reimu';
    const youmu = character === 'Youmu';
    shots.push({
      type,
      costume,
      x: player.x,
      y,
      damage: type === 'bomb' ? 50 : type === 'homing' ? 35 : youmu ? 9 : reimu ? 5 : 3,
      speed: type === 'bomb' ? 250 : type === 'homing' ? 220 : youmu ? 200 : 300,
      age: 0,
      originX: player.x,
      wobbleAmplitude: type === 'normal' && !focused && !youmu ? 3 : 0,
      wobblePhase: Math.random() * Math.PI * 2,
      nextGrazeAt: 0,
    });
  }

  function scheduleBossAttack() {
    if (bossChoice === 'FlandreScarlet') {
      scheduleFlandreAttack();
      return;
    }
    scheduleTutorialAttack();
  }

  function queueAimedFan(type, originX, count, spread, speed, launchAt) {
    const originY = bossY - 12;
    const aim = Math.atan2(player.y - originY, player.x - originX);
    for (let index = 0; index < count; index += 1) {
      const offset = count === 1 ? 0 : index / (count - 1) - 0.5;
      const angle = aim + offset * spread;
      const shot = {
        at: launchAt + index * 0.055,
        type,
        x: originX,
        y: originY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rotation: angle + Math.PI / 2,
      };
      if (type === 'crystal') shot.color = CRYSTAL_COLORS[index % CRYSTAL_COLORS.length];
      scheduledShots.push(shot);
    }
  }

  function queueRadialWave(type, originX, count, speed, launchAt, rotationOffset = 0) {
    for (let index = 0; index < count; index += 1) {
      const angle = rotationOffset + index * Math.PI * 2 / count;
      const shot = {
        at: launchAt,
        type,
        x: originX,
        y: bossY - 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rotation: angle + Math.PI / 2,
      };
      if (type === 'crystal') shot.color = CRYSTAL_COLORS[index % CRYSTAL_COLORS.length];
      scheduledShots.push(shot);
    }
  }

  function queueLaserCurtain(count, speed, launchAt, offset = 0) {
    const usableWidth = FIELD.right - FIELD.left - 24;
    for (let index = 0; index < count; index += 1) {
      if (index % 5 === (offset ? 2 : 0)) continue;
      const slot = (index + offset) % count;
      scheduledShots.push({
        at: launchAt + index * 0.08,
        type: 'laser',
        x: FIELD.left + 12 + (slot + 0.5) * usableWidth / count,
        y: FIELD.top - 8,
        vx: 0,
        vy: -speed,
      });
    }
  }

  function scheduleTutorialAttack() {
    const settings = DIFFICULTY_SETTINGS[difficulty];
    const rank = DIFFICULTIES.indexOf(difficulty);
    const attack = spellCardAttackCount;
    spellCardAttackCount += 1;
    const speed = settings.bulletSpeed;

    if (spellCardIndex === 0) {
      queueAimedFan('aimed', bossX, 6 + rank * 2, 0.72 + (attack % 2) * 0.12, speed, time);
    } else if (spellCardIndex === 1) {
      const count = 10 + rank * 2;
      for (let wave = 0; wave < 2; wave += 1) {
        queueRadialWave(
          'aimed',
          bossX,
          count,
          speed * 0.85,
          time + wave * 0.55,
          (wave + attack) % 2 ? Math.PI / count : 0,
        );
      }
    } else if (spellCardIndex === 2) {
      const count = 7 + rank * 2;
      queueLaserCurtain(count, speed + 8, time, attack % 2 ? 0.5 : 0);
    } else if (spellCardIndex === 3) {
      const count = 5 + rank * 2;
      queueAimedFan('aimed', clamp(bossX - 36, FIELD.left, FIELD.right), count, 0.55, speed + 4, time);
      queueAimedFan('aimed', clamp(bossX + 36, FIELD.left, FIELD.right), count, 0.55, speed + 4, time + 0.65);
    } else if (spellCardIndex === 4) {
      const count = 12 + rank * 2;
      for (let wave = 0; wave < 2; wave += 1) {
        queueRadialWave('aimed', bossX, count, speed * 0.85, time + wave * 0.55, wave ? Math.PI / count : 0);
      }
      queueLaserCurtain(6 + rank, speed + 10, time + 1.4, attack % 2 ? 0.5 : 0);
    } else {
      const count = 14 + rank * 2;
      for (let wave = 0; wave < 3; wave += 1) {
        queueRadialWave('aimed', bossX, count, speed * 0.9, time + wave * 0.55, wave * Math.PI / count);
      }
      queueAimedFan('aimed', bossX, 7 + rank * 2, 1.1, speed + 8, time + 1.35);
      queueLaserCurtain(5 + rank, speed + 10, time + 2.1, attack % 2 ? 0.5 : 0);
    }

    nextBossAttack = time + (bossPhase === 2 ? 3.4 : 3.8);
  }

  function queueCrystalFan(originX, count, spread, speed, launchAt) {
    queueAimedFan('crystal', originX, count, spread, speed, launchAt);
  }

  function scheduleFlandreAttack() {
    const settings = DIFFICULTY_SETTINGS[difficulty];
    const rank = DIFFICULTIES.indexOf(difficulty);
    const attack = spellCardAttackCount;
    spellCardAttackCount += 1;
    const speed = settings.bulletSpeed;

    if (spellCardIndex === 0) {
      bossClones.length = 0;
      queueCrystalFan(bossX, 8 + rank * 2, 1, speed + 20, time);
    } else if (spellCardIndex === 1) {
      bossClones = FLANDRE_CLONE_POSITIONS.map((x) => ({ x, expiresAt: time + 1.6 }));
      const count = 3 + Math.floor(rank / 2);
      const cloneSpeed = speed + 18;
      const cloneGap = count * 0.055 + 0.05;
      for (let index = 0; index < bossClones.length; index += 1) {
        queueCrystalFan(
          bossClones[index].x,
          count,
          0.5,
          cloneSpeed,
          time + index * cloneGap,
        );
      }
    } else if (spellCardIndex === 2) {
      bossClones.length = 0;
      const count = 10 + rank * 2;
      for (let wave = 0; wave < 3; wave += 1) {
        queueRadialWave(
          'crystal',
          bossX,
          count,
          speed * 0.85,
          time + wave * 0.55,
          (wave + attack) % 2 ? Math.PI / count : 0,
        );
      }
    } else if (spellCardIndex === 3) {
      const origins = [FLANDRE_CLONE_POSITIONS[0], FLANDRE_CLONE_POSITIONS[3]];
      bossClones = origins.map((x) => ({ x, expiresAt: time + 1.6 }));
      const count = 5 + rank;
      for (let index = 0; index < origins.length; index += 1) {
        queueCrystalFan(origins[index], count, 0.6, speed + 20, time + index * 0.55);
      }
      queueCrystalFan(bossX, count, 1.15, speed + 12, time + 1.25);
    } else if (spellCardIndex === 4) {
      const origins = [FLANDRE_CLONE_POSITIONS[0], -85, FLANDRE_CLONE_POSITIONS[3]];
      bossClones = origins.map((x) => ({ x, expiresAt: time + 2 }));
      const count = 4 + Math.floor(rank / 2);
      const cloneGap = count * 0.055 + 0.05;
      for (let index = 0; index < origins.length; index += 1) {
        queueCrystalFan(origins[index], count, 0.38, speed + 15, time + index * cloneGap);
      }
      const ringCount = 12 + rank * 2;
      queueRadialWave('crystal', bossX, ringCount, speed * 0.88, time + 1, attack % 2 ? Math.PI / ringCount : 0);
      queueRadialWave('crystal', bossX, ringCount, speed * 0.88, time + 1.55, Math.PI / ringCount);
    } else {
      bossClones = FLANDRE_CLONE_POSITIONS.map((x) => ({ x, expiresAt: time + 1.6 }));
      const count = 4 + Math.floor(rank / 2);
      const cloneGap = count * 0.055 + 0.05;
      for (let index = 0; index < bossClones.length; index += 1) {
        queueCrystalFan(bossClones[index].x, count, 0.55, speed + 20, time + index * cloneGap);
      }
      const ringCount = 12 + rank * 2;
      for (let wave = 0; wave < 2; wave += 1) {
        queueRadialWave('crystal', bossX, ringCount, speed * 0.9, time + 1.35 + wave * 0.55, wave * Math.PI / ringCount);
      }
      queueCrystalFan(bossX, 8 + rank, 0.9, speed + 25, time + 2.55);
    }

    nextBossAttack = time + (bossPhase === 2 ? 3.5 : 3.9);
  }

  function spawnBossShot(type, details = {}) {
    const x = details.x ?? bossX;
    const y = details.y ?? bossY - 12;
    let velocity = {};
    if (type === 'aimed' && details.vx === undefined) {
      const angle = Math.atan2(player.y - y, player.x - x);
      const speed = DIFFICULTY_SETTINGS[difficulty].bulletSpeed;
      velocity = { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
    }
    bossShots.push({
      type,
      x,
      y,
      age: 0,
      rotation: details.rotation ?? 0,
      nextGrazeAt: 0,
      targetX: Math.random() * (FIELD.right - FIELD.left) + FIELD.left,
      targetY: Math.random() * (FIELD.top - FIELD.bottom) + FIELD.bottom,
      ...velocity,
      ...details,
    });
  }

  function loseLife() {
    if (time < invulnerableUntil || screen !== 'playing') return;
    lives -= 1;
    invulnerableUntil = time + 1.5;
    playDeathSound();
    if (lives <= 0) {
      screen = 'gameover';
      reportStatus('Game over. Press Restart to try again.');
    } else {
      reportStatus(`${lives} ${lives === 1 ? 'life' : 'lives'} remaining.`);
    }
  }

  function damageBoss(amount, x, y) {
    bossHealth = Math.max(0, bossHealth - amount);
    effects.push({ x, y, startedAt: time, duration: 0.3, color: '#ffdc56' });
    if (bossHealth > 0) {
      const cardHealth = bossMaxHealth / 6;
      const nextCard = Math.min(5, Math.floor((bossMaxHealth - bossHealth) / cardHealth));
      if (nextCard > spellCardIndex) {
        const previousPhase = bossPhase;
        spellCardIndex = nextCard;
        spellCardAttackCount = 0;
        bossPhase = spellCardIndex >= 3 ? 2 : 1;
        if (bossPhase !== previousPhase) phaseFlashStartedAt = time;
        spellCardStartedAt = time;
        bossShots.length = 0;
        scheduledShots.length = 0;
        bossClones.length = 0;
        nextBossAttack = time + 2.4;
        reportStatus(`Spell Card ${spellCardIndex + 1}/6: ${currentSpellCardName()}.`);
      }
    }
    if (bossHealth <= 0) {
      screen = 'won';
      reportStatus('Boss defeated.');
    }
  }

  function updatePlayer(dt) {
    const focused = keys.has('control');
    const baseSpeed = character === 'Youmu' && time >= youmuSpeedBoostUntil ? 100 : 150;
    if (specialVolley?.type === 'youmu-timing') {
      player.x = specialVolley.lockedX;
      player.y = specialVolley.lockedY;
      return;
    }
    if (movementMode === 'Mouse') {
      if (mousePosition
        && mousePosition.x > -205 && mousePosition.x < 35
        && mousePosition.y > -155 && mousePosition.y < 155) {
        const dx = mousePosition.x - player.x;
        const dy = mousePosition.y - player.y;
        const distance = Math.hypot(dx, dy);
        const step = Math.min(distance, baseSpeed * (focused ? 1 / 3 : 1) * dt);
        if (distance > 0) {
          player.x += dx / distance * step;
          player.y += dy / distance * step;
        }
      }
    } else {
      const up = keys.has(movementMode === 'WASD' ? 'w' : 'arrowup');
      const down = keys.has(movementMode === 'WASD' ? 's' : 'arrowdown');
      const left = keys.has(movementMode === 'WASD' ? 'a' : 'arrowleft');
      const right = keys.has(movementMode === 'WASD' ? 'd' : 'arrowright');
      const vertical = up || down;
      const speedScale = focused ? 1 / 3 : 1;
      const horizontalSpeed = (vertical ? baseSpeed / 2 : baseSpeed) * speedScale;
      if (up) player.y += baseSpeed * speedScale * dt;
      if (down) player.y -= baseSpeed * speedScale * dt;
      if (left) player.x -= horizontalSpeed * dt;
      if (right) player.x += horizontalSpeed * dt;
    }
    player.x = clamp(player.x, FIELD.left, FIELD.right);
    player.y = clamp(player.y, FIELD.bottom, FIELD.top);
  }

  function update(dt) {
    time += dt;
    if (screen === 'menu') {
      updateSnow(dt);
      return;
    }
    if (screen !== 'playing') return;

    updatePlayer(dt);
    if (specialVolley?.type === 'youmu-timing' && time >= specialVolley.endsAt) {
      if (!specialVolley.attempted) reportStatus('Youmu timing window expired.');
      specialVolley = null;
    }
    bossClones = bossClones.filter((clone) => clone.expiresAt > time);
    const settings = DIFFICULTY_SETTINGS[difficulty];
    const powerMultiplier = powerBoostUntil > time ? 2 : 1;
    const firingInterval = character === 'Youmu' ? 0.3 : 0.1;
    if (keys.has('z') && time - lastShot >= firingInterval / powerMultiplier) {
      const costume = character === 'Reimu'
        ? 'ReimuProjectile'
        : character === 'Marisa' ? 'MarisaProjectile'
          : character === 'Sakuya' ? 'KnifeProjectile' : 'Youmu Konpaku';
      spawnPlayerShot(costume);
      lastShot = time;
    }
    if (time - lastCharge >= 0.4) {
      charge = Math.min(100, charge + 1);
      lastCharge = time;
    }
    if (specialVolley?.type === 'sakuya' && time >= specialVolley.launchAt) {
      for (let index = 0; index < SAKUYA_KNIFE_COUNT; index += 1) {
        const angle = sakuyaKnifeAngle(index);
        shots.push({
          type: 'knife',
          costume: 'KnifeProjectile',
          x: player.x + Math.cos(angle) * 16,
          y: player.y + Math.sin(angle) * 16,
          vx: Math.cos(angle) * 380,
          vy: Math.sin(angle) * 380,
          rotation: -angle,
          damage: 15,
          nextGrazeAt: 0,
        });
      }
      specialVolley = null;
    } else if (specialVolley && time >= specialVolley.nextAt) {
      if (specialVolley.type === 'homing') {
        if (time <= specialVolley.endsAt) spawnPlayerShot('MarisaHoming', 'homing');
        specialVolley.nextAt += 0.3;
        if (specialVolley.nextAt > specialVolley.endsAt) specialVolley = null;
      } else {
        spawnPlayerShot(specialVolley.costume, 'bomb');
        specialVolley.remaining -= 1;
        specialVolley.nextAt = time + 0.1;
        if (specialVolley.remaining <= 0) specialVolley = null;
      }
    }

    if (time >= nextBossMove) {
      bossMoveFromX = bossX;
      bossTargetX = BOSS_POSITIONS[Math.floor(Math.random() * BOSS_POSITIONS.length)];
      bossMoveStarted = time;
      nextBossMove = time + settings.moveDelay;
    }
    bossX = bossMoveFromX + (bossTargetX - bossMoveFromX) * clamp(time - bossMoveStarted, 0, 1);
    if (specialVolley?.type === 'marisa-laser') {
      const start = Math.max(0, time - dt - specialVolley.startedAt);
      const end = Math.min(13, time - specialVolley.startedAt);
      if (end > start && Math.abs(player.x - bossX) <= 24) {
        const damage = 5 * (end - start) + 1.5 * (end * end - start * start);
        damageBoss(damage, bossX, bossY);
      }
      if (time >= specialVolley.endsAt) specialVolley = null;
    }
    if (time >= nextBossAttack) scheduleBossAttack();
    while (scheduledShots.length && scheduledShots[0].at <= time) {
      const { at, type, ...details } = scheduledShots.shift();
      spawnBossShot(type, details);
    }
    updateSnow(dt);

    if (!powerPickup && time >= nextPowerDrop) {
      powerPickup = {
        x: Math.random() * (FIELD.right - FIELD.left) + FIELD.left,
        y: FIELD.top + 12,
      };
    }
    if (powerPickup) {
      powerPickup.y -= 65 * dt;
      if (Math.hypot(powerPickup.x - player.x, powerPickup.y - player.y) < 12) {
        powerPickup = null;
        powerBoostUntil = time + POWER_UP_DURATION;
        nextPowerDrop = time + 20 + Math.random() * 10;
        reportStatus(`Power up! Firerate doubled for ${POWER_UP_DURATION} seconds.`);
      } else if (powerPickup.y < FIELD.bottom - 12) {
        powerPickup = null;
        nextPowerDrop = time + 20 + Math.random() * 10;
      }
    }

    for (let index = shots.length - 1; index >= 0; index -= 1) {
      const shot = shots[index];
      if (shot.type === 'homing') {
        const dx = bossX - shot.x;
        const dy = bossY - shot.y;
        const distance = Math.hypot(dx, dy) || 1;
        shot.x += dx / distance * shot.speed * dt;
        shot.y += dy / distance * shot.speed * dt;
      } else if (shot.type === 'knife') {
        shot.x += shot.vx * dt;
        shot.y += shot.vy * dt;
      } else {
        shot.age += dt;
        shot.y += shot.speed * dt;
        if (shot.wobbleAmplitude) {
          shot.x = shot.originX + Math.sin(shot.age * 8 + shot.wobblePhase) * shot.wobbleAmplitude;
        }
      }
      if (Math.hypot(shot.x - bossX, shot.y - bossY) < 22) {
        damageBoss(shot.damage, bossX, bossY);
        shots.splice(index, 1);
      } else if (shot.y < FIELD.bottom - 20 || shot.y > FIELD.top + 20
        || shot.x < FIELD.left - 20 || shot.x > FIELD.right + 20) {
        shots.splice(index, 1);
      }
    }

    const enemyProjectileDt = time < timeStopUntil ? dt * 0.15 : dt;
    for (let index = bossShots.length - 1; index >= 0; index -= 1) {
      const shot = bossShots[index];
      shot.age += enemyProjectileDt;
      if (shot.type === 'crystal') {
        shot.x += shot.vx * enemyProjectileDt;
        shot.y += shot.vy * enemyProjectileDt;
        shot.rotation += enemyProjectileDt * 2;
      } else if (shot.type === 'aimed') {
        shot.x += shot.vx * enemyProjectileDt;
        shot.y += shot.vy * enemyProjectileDt;
      } else if (shot.type === 'laser') {
        shot.y += (shot.vy ?? -(difficulty === 'Lunatic' ? 190 : 155)) * enemyProjectileDt;
      } else {
        const dx = shot.targetX - shot.x;
        const dy = shot.targetY - shot.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 7) {
          shot.targetX = Math.random() * (FIELD.right - FIELD.left) + FIELD.left;
          shot.targetY = Math.random() * (FIELD.top - FIELD.bottom) + FIELD.bottom;
        } else {
          const speed = difficulty === 'Hard' || difficulty === 'Lunatic' ? 170 : 115;
          shot.x += dx / distance * speed * enemyProjectileDt;
          shot.y += dy / distance * speed * enemyProjectileDt;
          shot.rotation += enemyProjectileDt * 3;
        }
      }

      const distance = Math.hypot(shot.x - player.x, shot.y - player.y);
      const hitRadius = shot.type === 'strike' ? 17 : shot.type === 'aimed' ? 8 : shot.type === 'crystal' ? 6 : 5;
      if (projectileHitsPlayer(shot.x, shot.y, hitRadius)) {
        loseLife();
        bossShots.splice(index, 1);
        continue;
      } else if (distance < 18 && time >= shot.nextGrazeAt) {
        graze += 1;
        shot.nextGrazeAt = time + 0.1;
      }
      if (shot.y < FIELD.bottom - 30 || shot.y > FIELD.top + 30
        || shot.x < FIELD.left - 30 || shot.x > FIELD.right + 30) {
        bossShots.splice(index, 1);
      }
    }

    for (let index = effects.length - 1; index >= 0; index -= 1) {
      if (time - effects[index].startedAt >= effects[index].duration) effects.splice(index, 1);
    }
    if (Math.hypot(player.x - bossX, player.y - bossY) < 20 + playerHitboxSize() / 2) loseLife();
  }

  function frame(timestamp) {
    if (destroyed) return;
    const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 1 / 30;
    lastFrame = timestamp;
    update(delta);
    draw(timestamp);
    frameRequest = window.requestAnimationFrame(frame);
  }

  function restart() {
    screen = 'menu';
    character = 'Reimu';
    difficulty = 'Easy';
    movementMode = 'ArrowKeys';
    bossChoice = 'TutorialBoss';
    bossHealth = Number(manifest.variables.BossHealth) || 0;
    bossMaxHealth = bossHealth;
    lives = Number(manifest.variables.Lives) || 3;
    charge = 0;
    graze = 0;
    spellCardIndex = 0;
    spellCardAttackCount = 0;
    spellCardStartedAt = 0;
    time = 0;
    lastFrame = 0;
    player.x = -85;
    player.y = -130;
    shots.length = 0;
    bossShots.length = 0;
    scheduledShots.length = 0;
    bossClones.length = 0;
    snowflakes.length = 0;
    effects.length = 0;
    specialVolley = null;
    timeStopUntil = 0;
    youmuSpeedBoostUntil = 0;
    youmuSlashStartedAt = -10;
    youmuSlashType = null;
    powerPickup = null;
    nextPowerDrop = 0;
    powerBoostUntil = 0;
    phaseFlashStartedAt = -10;
    nextSnow = 0;
    keys.clear();
    deathSound.pause();
    deathSound.currentTime = 0;
    reportStatus('Choose settings and click Start.');
    draw();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  draw();
  frameRequest = window.requestAnimationFrame(frame);

  return {
    restart,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameRequest);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      deathSound.pause();
      deathSound.currentTime = 0;
    },
  };
}
