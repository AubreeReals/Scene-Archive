const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;
const FRAME_TIME = 1000 / 30;
const START_X = -200;
const START_Y = 150;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${url}`));
    image.src = url;
  });
}

function getCostume(costumes, name) {
  const costume = costumes.find((item) => item.name === name);
  if (!costume) throw new Error(`Missing costume "${name}" in the game assets`);
  return costume;
}

export async function createPlatformer(canvas, manifestUrl, reportStatus) {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Game assets returned HTTP ${response.status}`);
  }
  const manifest = await response.json();
  const assetUrl = (asset) => new URL(`assets/${asset}`, manifestUrl).href;
  const loadCostume = async (item) => ({
    ...item,
    image: await loadImage(assetUrl(item.asset)),
  });

  const [backdrops, playerCostumes, introCostume, hitboxOverlay] = await Promise.all([
    Promise.all(manifest.backdrops.map(loadCostume)),
    Promise.all(manifest.playerCostumes.map(loadCostume)),
    loadCostume(manifest.introCostume),
    loadCostume(manifest.hitboxOverlay),
  ]);
  const sounds = new Map(
    manifest.sounds
      .filter((sound) => sound.name === 'jump' || sound.name === 'hurt')
      .map((sound) => {
        const audio = new Audio(assetUrl(sound.asset));
        audio.preload = 'auto';
        return [sound.name, audio];
      }),
  );
  const context = canvas.getContext('2d', { willReadFrequently: true });
  const backgroundCanvas = document.createElement('canvas');
  backgroundCanvas.width = STAGE_WIDTH;
  backgroundCanvas.height = STAGE_HEIGHT;
  const backgroundContext = backgroundCanvas.getContext('2d', { willReadFrequently: true });
  const hitbox = getCostume(playerCostumes, 'Hitbox');
  const costumesByName = new Map(playerCostumes.map((costume) => [costume.name, costume]));
  const maskCache = new Map();
  const keys = new Set();
  const player = { x: START_X, y: START_Y, vx: 0, vy: 0, direction: 1, crouching: false, walkFrame: 0 };
  let currentBackdrop = 0;
  let backgroundPixels;
  let started = false;
  let finished = false;
  let showHitbox = false;
  let elapsed = 0;
  let lastFrame = 0;
  let frameRequest = 0;
  let destroyed = false;

  function playSound(name) {
    const audio = sounds.get(name);
    if (!audio) return;
    audio.currentTime = 0;
    const playback = audio.play();
    if (playback) {
      playback.catch((error) => {
        reportStatus(`Game audio unavailable: ${error.message}`);
      });
    }
  }

  function drawBackdrop(index) {
    currentBackdrop = (index + backdrops.length) % backdrops.length;
    const backdrop = backdrops[currentBackdrop];
    backgroundContext.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    backgroundContext.fillStyle = '#fff';
    backgroundContext.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    backgroundContext.drawImage(
      backdrop.image,
      STAGE_WIDTH / 2 - backdrop.centerX,
      STAGE_HEIGHT / 2 - backdrop.centerY,
    );
    backgroundPixels = backgroundContext.getImageData(0, 0, STAGE_WIDTH, STAGE_HEIGHT).data;
    context.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.drawImage(backgroundCanvas, 0, 0);
  }

  function playerMask(costume) {
    const cacheKey = `${costume.name}:${costume.scale}`;
    if (maskCache.has(cacheKey)) return maskCache.get(cacheKey);
    const width = Math.max(1, Math.ceil(costume.image.naturalWidth * costume.scale));
    const height = Math.max(1, Math.ceil(costume.image.naturalHeight * costume.scale));
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = width;
    maskCanvas.height = height;
    const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true });
    maskContext.drawImage(costume.image, 0, 0, width, height);
    const data = maskContext.getImageData(0, 0, width, height).data;
    const pixels = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        if (data[(y * width + x) * 4 + 3] > 16) pixels.push([x, y]);
      }
    }
    const result = {
      width,
      height,
      pixels,
      offsetX: costume.centerX * costume.scale,
      offsetY: costume.centerY * costume.scale,
    };
    maskCache.set(cacheKey, result);
    return result;
  }

  function collisionAt(x, y, color, size = 0.5, region = 'all') {
    const sourceCostume = hitbox;
    const mask = playerMask({ ...sourceCostume, scale: size });
    const darkMaze = backdrops[currentBackdrop].name === 'backdrop20';
    const left = Math.round(x + STAGE_WIDTH / 2 - mask.offsetX);
    const top = Math.round(STAGE_HEIGHT / 2 - y - mask.offsetY);
    for (const [offsetX, offsetY] of mask.pixels) {
      if (region === 'wall' && (offsetY < mask.height * 0.12 || offsetY > mask.height * 0.8)) {
        continue;
      }
      const screenX = left + offsetX;
      const screenY = top + offsetY;
      if (screenX < 0 || screenX >= STAGE_WIDTH || screenY < 0 || screenY >= STAGE_HEIGHT) {
        continue;
      }
      const index = (screenY * STAGE_WIDTH + screenX) * 4;
      const red = backgroundPixels[index];
      const green = backgroundPixels[index + 1];
      const blue = backgroundPixels[index + 2];
      if (color === 'solid') {
        const isSolid = darkMaze
          ? red < 8 && green < 8 && blue < 16
          : red < 18 && green < 18 && blue < 18;
        if (isSolid) return true;
      }
      if (color === 'danger' && red > 180 && green < 90 && blue < 90) return true;
      if (color === 'exit' && red < 50 && green < 120 && blue > 150) return true;
    }
    return false;
  }

  function moveAxis(distance, axis, size) {
    if (distance === 0) return 0;
    const steps = Math.ceil(Math.abs(distance));
    const step = distance / steps;
    const ceilingY = STAGE_HEIGHT / 2 - playerCostume().centerY * size;
    for (let index = 0; index < steps; index += 1) {
      player[axis] += step;
      if ((axis === 'y' && distance > 0 && player.y > ceilingY)
        || collisionAt(player.x, player.y, 'solid', size)) {
        player[axis] -= step;
        return Math.sign(distance);
      }
    }
    return 0;
  }

  function playerCostume() {
    if (player.vy > 2) return costumesByName.get('19');
    if (player.vy < -1.5) return costumesByName.get('20');
    if (player.walkFrame > 0) {
      const index = Math.min(16, 2 + Math.floor(player.walkFrame / 4) % 15);
      return costumesByName.get(String(index)) ?? costumesByName.get('13');
    }
    return costumesByName.get('13');
  }

  function drawSprite(costume, x, y, scale, flipped = false) {
    const width = costume.image.naturalWidth * scale;
    const height = costume.image.naturalHeight * scale;
    const left = x + STAGE_WIDTH / 2 - costume.centerX * scale;
    const top = STAGE_HEIGHT / 2 - y - costume.centerY * scale;
    context.save();
    if (flipped) {
      context.translate(left * 2 + width, 0);
      context.scale(-1, 1);
    }
    context.drawImage(costume.image, left, top, width, height);
    context.restore();
  }

  function resetPlayer() {
    player.x = START_X;
    player.y = START_Y;
    player.vx = 0;
    player.vy = 0;
    player.direction = 1;
    player.crouching = false;
    player.walkFrame = 0;
  }

  function draw() {
    const backdrop = backdrops[currentBackdrop];
    context.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.drawImage(backgroundCanvas, 0, 0);
    const playerSize = player.crouching ? 0.25 : 0.5;
    drawSprite(playerCostume(), player.x, player.y, playerSize, player.direction < 0);
    if (showHitbox) {
      drawSprite(hitboxOverlay, player.x, player.y, playerSize);
    }

    context.save();
    context.fillStyle = 'rgba(255,255,255,.92)';
    context.fillRect(8, 8, 93, 25);
    context.fillStyle = '#111';
    context.font = '12px monospace';
    context.fillText(`${backdrop.name}  ·  ${elapsed.toFixed(1)}`, 14, 25);
    if (!started) {
      context.fillStyle = 'rgba(255,255,255,.88)';
      context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      drawSprite(
        introCostume,
        introCostume.x,
        introCostume.y,
        introCostume.size / 100,
      );
      context.fillStyle = '#111';
      context.font = '14px Arial, sans-serif';
      context.textAlign = 'center';
      context.fillText('CLICK START GAME TO PLAY', STAGE_WIDTH / 2, STAGE_HEIGHT - 20);
    } else if (finished) {
      context.fillStyle = 'rgba(255,255,255,.82)';
      context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      context.fillStyle = '#111';
      context.font = 'bold 16px Arial, sans-serif';
      context.textAlign = 'center';
      context.fillText(`FINISHED IN ${elapsed.toFixed(1)} — PRESS R TO PLAY AGAIN`, STAGE_WIDTH / 2, STAGE_HEIGHT / 2);
    }
    context.restore();
  }

  function goToBackdrop(index) {
    drawBackdrop(index);
    resetPlayer();
    if (backdrops[currentBackdrop].name === 'Final') {
      finished = true;
      reportStatus(`Finished in ${elapsed.toFixed(1)}.`);
    }
  }

  function movePlayer(frameScale) {
    const left = keys.has('ArrowLeft') || keys.has('a');
    const right = keys.has('ArrowRight') || keys.has('d');
    const down = keys.has('ArrowDown') || keys.has('s');
    const up = keys.has('ArrowUp') || keys.has('w') || keys.has(' ');
    if (down) {
      player.crouching = true;
    } else if (player.crouching) {
      const standingY = player.y + 14;
      if (!collisionAt(player.x, standingY, 'solid', 0.5)) {
        player.crouching = false;
        player.y += 12;
        if (collisionAt(player.x, player.y, 'solid', 0.5)) {
          player.y = standingY;
        }
      }
    }
    const size = player.crouching ? 0.25 : 0.5;

    player.vx += ((right ? 1 : 0) - (left ? 1 : 0)) * 0.7 * frameScale;
    player.vx *= 0.9 ** frameScale;
    player.vy -= 0.5 * frameScale;
    const horizontalDistance = player.vx * frameScale;
    const wallImpact = moveAxis(horizontalDistance, 'x', size);
    if (wallImpact) player.vx = 0;
    let wallSide = wallImpact;
    if (!wallSide && up) {
      const touchesLeftWall = collisionAt(player.x - 1, player.y, 'solid', size, 'wall');
      const touchesRightWall = collisionAt(player.x + 1, player.y, 'solid', size, 'wall');
      if (left && touchesLeftWall) wallSide = -1;
      else if (right && touchesRightWall) wallSide = 1;
      else if (touchesLeftWall) wallSide = -1;
      else if (touchesRightWall) wallSide = 1;
    }
    const wasGrounded = collisionAt(player.x, player.y - 1, 'solid', size);
    const verticalImpact = moveAxis(player.vy * frameScale, 'y', size);
    if (verticalImpact) player.vy = 0;
    const grounded = wasGrounded || verticalImpact < 0;
    if (up && wallSide) {
      player.vx = -wallSide * 8;
      player.vy = 10;
      playSound('jump');
    } else if (up && grounded) {
      player.vy = 10;
      playSound('jump');
    }
    if (collisionAt(player.x, player.y, 'exit', size)) {
      player.vy = 15;
      playSound('jump');
    }
    if (collisionAt(player.x, player.y, 'danger', size) || player.y < -170) {
      resetPlayer();
      playSound('hurt');
    }

    const exitsLeft = backdrops[currentBackdrop].name === 'Fakeout';
    const reachedExit = exitsLeft ? player.x < -237 : player.x > 237;
    if (reachedExit) {
      if (backdrops[currentBackdrop].name === 'Final' || currentBackdrop === backdrops.length - 1) {
        finished = true;
        reportStatus(`Finished in ${elapsed.toFixed(1)}.`);
      } else {
        goToBackdrop(currentBackdrop + 1);
        if (!finished) {
          reportStatus(`Scene ${currentBackdrop + 1} of ${backdrops.length}: ${backdrops[currentBackdrop].name}`);
        }
      }
    } else if (player.x < -237 || player.x > 237) {
      player.x = player.x < -237 ? -237 : 237;
      player.vx = 0;
    }

    if (left) player.direction = -1;
    if (right) player.direction = 1;
    player.walkFrame = left || right ? player.walkFrame + frameScale : 0;
  }

  function frame(timestamp) {
    if (destroyed) return;
    const delta = lastFrame ? Math.min(timestamp - lastFrame, FRAME_TIME * 3) : FRAME_TIME;
    lastFrame = timestamp;
    if (started && !finished) {
      const scale = delta / FRAME_TIME;
      elapsed += delta * (0.1 / 34);
      movePlayer(scale);
    }
    draw();
    frameRequest = window.requestAnimationFrame(frame);
  }

  function start() {
    if (finished) restart();
    started = true;
    canvas.focus();
    reportStatus(`Playing scene ${currentBackdrop + 1} of ${backdrops.length}: ${backdrops[currentBackdrop].name}`);
  }

  function restart() {
    elapsed = 0;
    started = false;
    finished = false;
    goToBackdrop(0);
    reportStatus('Ready. Start when you’re ready.');
  }

  function onKeyDown(event) {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) {
      event.preventDefault();
    }
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (key === 'h' && !event.repeat) {
      showHitbox = !showHitbox;
    }
    if (key === 'r') {
      restart();
      return;
    }
    keys.add(key);
  }

  function onKeyUp(event) {
    keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  }

  function onCanvasClick() {
    if (!started) start();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onCanvasClick);
  goToBackdrop(0);
  frameRequest = window.requestAnimationFrame(frame);

  return {
    start,
    restart,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameRequest);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onCanvasClick);
    },
  };
}
