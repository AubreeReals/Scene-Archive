const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;
const STARTING_FUMOS = 100;
const SCRATCH_CLONE_LIMIT = 300;
const SWARM_START_TIME = 10;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${url}`));
    image.src = url;
  });
}

function randomBetween(minimum, maximum) {
  return minimum + Math.random() * (maximum - minimum);
}

function randomInteger(minimum, maximum) {
  return Math.floor(randomBetween(minimum, maximum + 1));
}

export async function createFumoFumo(canvas, manifestUrl, reportStatus) {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Game assets returned HTTP ${response.status}`);
  }
  const manifest = await response.json();
  const assetUrl = (asset) => new URL(`assets/${asset}`, manifestUrl).href;
  const [backdrops, costumes] = await Promise.all([
    Promise.all(manifest.backdrops.map(async (backdrop) => ({
      ...backdrop,
      image: await loadImage(assetUrl(backdrop.asset)),
    }))),
    Promise.all(manifest.fumos.map(async (costume) => ({
      ...costume,
      image: await loadImage(assetUrl(costume.asset)),
    }))),
  ]);
  const squeakyToy = manifest.sounds.find((sound) => sound.name === 'Squeaky Toy');
  if (!squeakyToy) throw new Error('Missing Squeaky Toy sound in the Fumo Fumo project');
  const squeakyToyUrl = assetUrl(squeakyToy.asset);
  const context = canvas.getContext('2d');
  const backdropByName = new Map(backdrops.map((backdrop) => [backdrop.name, backdrop]));
  const costumeNames = costumes.map((costume) => costume.name);

  let time = 0;
  let lastFrame = 0;
  let frameRequest = 0;
  let destroyed = false;
  let backdrop2Active = false;
  let backdropColor = 0;
  let nextBackdropColorAt = Infinity;
  let cloneCount = 0;
  let eHeld = false;
  let dragging = null;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let soundErrorReported = false;
  const fumos = [];

  function makeFumo({
    x = 0,
    y = 0,
    costumeIndex = 0,
    size = 100,
    colorEffect = 0,
    isClone = false,
  } = {}) {
    const sound = new Audio(squeakyToyUrl);
    sound.preload = 'auto';
    const fumo = {
      x,
      y,
      costumeIndex,
      size,
      colorEffect,
      isClone,
      draggable: isClone,
      glideStartedAt: time,
      glideDuration: 0,
      glideFromX: x,
      glideFromY: y,
      targetX: x,
      targetY: y,
      nextCloneAt: isClone ? time : SWARM_START_TIME,
      nextCostumeAt: null,
      randomizeStarted: false,
      resetSizeAt: null,
      sound,
    };
    if (isClone && eHeld) startCostumeShuffle(fumo);
    return fumo;
  }

  function resetFumos() {
    for (const fumo of fumos) {
      fumo.sound.pause();
      fumo.sound.currentTime = 0;
    }
    fumos.length = 0;
    for (let index = 0; index < STARTING_FUMOS; index += 1) {
      fumos.push(makeFumo());
    }
    cloneCount = 0;
  }

  function startCostumeShuffle(fumo) {
    fumo.randomizeStarted = true;
    fumo.nextCostumeAt = time + randomBetween(0.1, 1.5);
  }

  function playSqueakyToy(fumo) {
    fumo.sound.currentTime = 0;
    const playback = fumo.sound.play();
    if (playback) {
      playback.catch((error) => {
        if (soundErrorReported) return;
        soundErrorReported = true;
        reportStatus(`Game audio unavailable: ${error.message}`);
      });
    }
  }

  function costumeFor(fumo) {
    return costumes[fumo.costumeIndex];
  }

  function boundsFor(fumo) {
    const costume = costumeFor(fumo);
    const resolution = costume.bitmapResolution || 1;
    const scale = fumo.size / 100 / resolution;
    const width = costume.image.naturalWidth * scale;
    const height = costume.image.naturalHeight * scale;
    const left = fumo.x - costume.centerX * scale;
    const top = fumo.y + costume.centerY * scale;
    return {
      left,
      right: left + width,
      bottom: top - height,
      top,
    };
  }

  function keepInsideStage(fumo) {
    const costume = costumeFor(fumo);
    const resolution = costume.bitmapResolution || 1;
    const scale = fumo.size / 100 / resolution;
    const leftOffset = -costume.centerX * scale;
    const rightOffset = (costume.image.naturalWidth / resolution - costume.centerX) * scale;
    const bottomOffset = (costume.centerY - costume.image.naturalHeight / resolution) * scale;
    const topOffset = costume.centerY * scale;
    const minX = -STAGE_WIDTH / 2 - leftOffset;
    const maxX = STAGE_WIDTH / 2 - rightOffset;
    const minY = -STAGE_HEIGHT / 2 - bottomOffset;
    const maxY = STAGE_HEIGHT / 2 - topOffset;
    fumo.x = minX > maxX ? 0 : Math.max(minX, Math.min(maxX, fumo.x));
    fumo.y = minY > maxY ? 0 : Math.max(minY, Math.min(maxY, fumo.y));
  }

  function glideToRandomPoint(fumo) {
    fumo.glideFromX = fumo.x;
    fumo.glideFromY = fumo.y;
    fumo.targetX = randomBetween(-STAGE_WIDTH / 2, STAGE_WIDTH / 2);
    fumo.targetY = randomBetween(-STAGE_HEIGHT / 2, STAGE_HEIGHT / 2);
    fumo.glideStartedAt = time;
    fumo.glideDuration = randomBetween(0.1, 1.5);
    fumo.nextCloneAt = time + fumo.glideDuration;
  }

  function startCloneCycle(fumo) {
    if (fumo.isClone) keepInsideStage(fumo);
    if (cloneCount < SCRATCH_CLONE_LIMIT) {
      fumos.push(makeFumo({
        x: fumo.x,
        y: fumo.y,
        costumeIndex: fumo.costumeIndex,
        size: fumo.size,
        colorEffect: fumo.colorEffect,
        isClone: true,
      }));
      cloneCount += 1;
    }
    fumo.colorEffect = randomInteger(-255, 255);
    fumo.size = randomInteger(1, 300);
    glideToRandomPoint(fumo);
  }

  function updateGlide(fumo) {
    if (!fumo.glideDuration) return;
    const progress = Math.min(1, (time - fumo.glideStartedAt) / fumo.glideDuration);
    fumo.x = fumo.glideFromX + (fumo.targetX - fumo.glideFromX) * progress;
    fumo.y = fumo.glideFromY + (fumo.targetY - fumo.glideFromY) * progress;
    if (progress === 1) fumo.glideDuration = 0;
  }

  function update(dt) {
    time += dt;
    if (!backdrop2Active && time >= SWARM_START_TIME) {
      backdrop2Active = true;
      nextBackdropColorAt = time + randomBetween(0.1, 1.5);
      reportStatus('The Fumo swarm is loose. Press E to shuffle clone costumes.');
    } else if (backdrop2Active && time >= nextBackdropColorAt) {
      backdropColor = randomInteger(-255, 255);
      nextBackdropColorAt = time + randomBetween(0.1, 1.5);
    }

    const countAtFrameStart = fumos.length;
    for (let index = 0; index < countAtFrameStart; index += 1) {
      const fumo = fumos[index];
      if (!fumo.isClone && time >= SWARM_START_TIME) fumo.draggable = true;
      if (fumo.resetSizeAt !== null && time >= fumo.resetSizeAt) {
        fumo.size = 100;
        fumo.resetSizeAt = null;
      }
      updateGlide(fumo);
      if (fumo.isClone && fumo.randomizeStarted && time >= fumo.nextCostumeAt) {
        fumo.costumeIndex = randomInteger(0, 6);
        fumo.nextCostumeAt = time + randomBetween(0.1, 1.5);
        playSqueakyToy(fumo);
      }
      if (time >= fumo.nextCloneAt) startCloneCycle(fumo);
    }
  }

  function drawBackdrop() {
    const backdrop = backdropByName.get(backdrop2Active ? 'backdrop2' : 'backdrop1');
    const resolution = backdrop.bitmapResolution || 1;
    const width = backdrop.image.naturalWidth / resolution;
    const height = backdrop.image.naturalHeight / resolution;
    context.save();
    if (backdrop2Active) context.filter = `hue-rotate(${backdropColor * 1.8}deg)`;
    context.drawImage(
      backdrop.image,
      STAGE_WIDTH / 2 - backdrop.centerX / resolution,
      STAGE_HEIGHT / 2 - backdrop.centerY / resolution,
      width,
      height,
    );
    context.restore();
  }

  function drawFumo(fumo) {
    const costume = costumeFor(fumo);
    const resolution = costume.bitmapResolution || 1;
    const scale = fumo.size / 100 / resolution;
    const width = costume.image.naturalWidth / resolution * scale;
    const height = costume.image.naturalHeight / resolution * scale;
    const centerX = costume.centerX / resolution * scale;
    const centerY = costume.centerY / resolution * scale;
    context.save();
    context.filter = `hue-rotate(${fumo.colorEffect * 1.8}deg)`;
    context.drawImage(
      costume.image,
      STAGE_WIDTH / 2 + fumo.x - centerX,
      STAGE_HEIGHT / 2 - fumo.y - centerY,
      width,
      height,
    );
    context.restore();
  }

  function draw() {
    context.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    drawBackdrop();
    for (const fumo of fumos) drawFumo(fumo);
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
    const hits = fumos.filter((fumo) => {
      const bounds = boundsFor(fumo);
      return point.x >= bounds.left && point.x <= bounds.right
        && point.y >= bounds.bottom && point.y <= bounds.top;
    });
    for (const fumo of hits) {
      fumo.size = 90;
      fumo.resetSizeAt = time + 0.1;
    }
    dragging = [...hits].reverse().find((fumo) => fumo.draggable) ?? null;
    if (dragging) {
      dragOffsetX = dragging.x - point.x;
      dragOffsetY = dragging.y - point.y;
      canvas.setPointerCapture?.(event.pointerId);
    }
  }

  function onPointerMove(event) {
    if (!dragging) return;
    const point = toStagePosition(event);
    dragging.x = point.x + dragOffsetX;
    dragging.y = point.y + dragOffsetY;
  }

  function onPointerUp() {
    dragging = null;
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === 'arrowleft' || key === 'arrowright') {
      event.preventDefault();
      for (const fumo of fumos) {
        fumo.costumeIndex = (fumo.costumeIndex + (key === 'arrowright' ? 1 : 7)) % costumeNames.length;
      }
    } else if (key === 'e') {
      eHeld = true;
      for (const fumo of fumos) {
        if (fumo.isClone && !fumo.randomizeStarted) startCostumeShuffle(fumo);
      }
    }
  }

  function onKeyUp(event) {
    if (event.key.toLowerCase() === 'e') eHeld = false;
  }

  function frame(timestamp) {
    if (destroyed) return;
    const delta = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 0.05) : 1 / 60;
    lastFrame = timestamp;
    update(delta);
    draw();
    frameRequest = window.requestAnimationFrame(frame);
  }

  function restart() {
    window.cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    time = 0;
    lastFrame = 0;
    backdrop2Active = false;
    backdropColor = 0;
    nextBackdropColorAt = Infinity;
    eHeld = false;
    dragging = null;
    soundErrorReported = false;
    resetFumos();
    reportStatus('Click a fumo to squish it. The clone swarm starts after 10 seconds.');
    draw();
    frameRequest = window.requestAnimationFrame(frame);
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  resetFumos();
  reportStatus('Click a fumo to squish it. The clone swarm starts after 10 seconds.');
  draw();
  frameRequest = window.requestAnimationFrame(frame);

  return {
    restart,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameRequest);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      for (const fumo of fumos) {
        fumo.sound.pause();
        fumo.sound.currentTime = 0;
      }
    },
  };
}
