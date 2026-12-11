const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${url}`));
    image.src = url;
  });
}

function randomInteger(minimum, maximum) {
  return Math.floor(Math.random() * (maximum - minimum + 1)) + minimum;
}

export async function createWebdriverTorso(canvas, manifestUrl, reportStatus) {
  const response = await fetch(manifestUrl);
  if (!response.ok) {
    throw new Error(`Game assets returned HTTP ${response.status}`);
  }
  const manifest = await response.json();
  const assetUrl = (asset) => new URL(`assets/${asset}`, manifestUrl).href;
  const loadAsset = async (item) => ({
    ...item,
    image: await loadImage(assetUrl(item.asset)),
  });
  const [backdrop, square1, square2, aqua] = await Promise.all([
    loadAsset(manifest.backdrop),
    Promise.all(manifest.square1.costumes.map(loadAsset)).then((costumes) => ({
      ...manifest.square1,
      costumes,
    })),
    Promise.all(manifest.square2.costumes.map(loadAsset)).then((costumes) => ({
      ...manifest.square2,
      costumes,
    })),
    loadAsset(manifest.aqua),
  ]);
  const audio = new Audio(assetUrl(manifest.sound.asset));
  audio.preload = 'auto';
  audio.preservesPitch = false;
  const context = canvas.getContext('2d');
  const state = {
    slide: 0,
    square1: {
      x: square1.initial.x,
      y: square1.initial.y,
      size: square1.initial.size,
      costumeIndex: square1.initial.costumeIndex,
    },
    square2: {
      x: square2.initial.x,
      y: square2.initial.y,
      size: square2.initial.size,
      costumeIndex: square2.initial.costumeIndex,
    },
  };
  let elapsed = 0;
  let nextPositionAt = 1;
  let nextSizeAt = 5;
  let nextSlideAt = 1;
  let lastFrame = performance.now();
  let frameRequest = 0;
  let destroyed = false;
  let audioStarted = false;
  let audioErrorReported = false;

  function drawSprite(sprite, position) {
    const costume = sprite.costumes[position.costumeIndex];
    const scale = position.size / 100;
    const left = STAGE_WIDTH / 2 + position.x - costume.centerX * scale;
    const top = STAGE_HEIGHT / 2 - position.y - costume.centerY * scale;
    context.drawImage(
      costume.image,
      left,
      top,
      costume.image.naturalWidth * scale,
      costume.image.naturalHeight * scale,
    );
  }

  function drawVariable() {
    const width = Math.max(34, String(state.slide).length * 12 + 16);
    const height = 30;
    context.fillStyle = '#ffab19';
    context.beginPath();
    context.roundRect(manifest.variableMonitor.x, manifest.variableMonitor.y, width, height, 8);
    context.fill();
    context.fillStyle = '#111';
    context.font = '18px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(
      String(state.slide),
      manifest.variableMonitor.x + width / 2,
      manifest.variableMonitor.y + height / 2,
    );
  }

  function draw() {
    context.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.drawImage(
      backdrop.image,
      STAGE_WIDTH / 2 - backdrop.centerX,
      STAGE_HEIGHT / 2 - backdrop.centerY,
    );
    drawSprite(square1, state.square1);
    drawSprite(square2, state.square2);
    context.drawImage(
      aqua.image,
      STAGE_WIDTH / 2 + aqua.x - aqua.centerX,
      STAGE_HEIGHT / 2 - aqua.y - aqua.centerY,
    );
    drawVariable();
  }

  function randomizeSquare(square) {
    square.x = randomInteger(-240, 240);
    square.y = randomInteger(-180, 180);
    square.costumeIndex = randomInteger(0, 6);
  }

  function update(timestamp) {
    if (destroyed) return;
    const delta = Math.min(100, timestamp - lastFrame);
    lastFrame = timestamp;
    elapsed += delta / 1000;

    while (elapsed >= nextPositionAt) {
      randomizeSquare(state.square1);
      randomizeSquare(state.square2);
      nextPositionAt += 1;
    }
    while (elapsed >= nextSizeAt) {
      state.square1.size = randomInteger(75, 100);
      state.square2.size = randomInteger(75, 100);
      nextSizeAt += 5;
    }
    while (elapsed >= nextSlideAt) {
      state.slide += 1;
      nextSlideAt += 1;
    }

    draw();
    frameRequest = window.requestAnimationFrame(update);
  }

  function playAudio() {
    if (destroyed || !audioStarted) return;
    const pitch = randomInteger(1, 500);
    audio.volume = randomInteger(1, 100) / 100;
    audio.playbackRate = 2 ** (pitch / 1200);
    audio.currentTime = 0;
    const playback = audio.play();
    if (playback) {
      playback.catch((error) => {
        audioStarted = false;
        if (audioErrorReported) return;
        audioErrorReported = true;
        reportStatus(`Game audio unavailable: ${error.message}`);
      });
    }
  }

  function startAudio() {
    if (audioStarted) return;
    audioStarted = true;
    playAudio();
  }

  function onPointerDown() {
    startAudio();
  }

  function restart() {
    window.cancelAnimationFrame(frameRequest);
    audio.pause();
    audio.currentTime = 0;
    state.slide = 0;
    state.square1.x = square1.initial.x;
    state.square1.y = square1.initial.y;
    state.square1.size = square1.initial.size;
    state.square1.costumeIndex = square1.initial.costumeIndex;
    state.square2.x = square2.initial.x;
    state.square2.y = square2.initial.y;
    state.square2.size = square2.initial.size;
    state.square2.costumeIndex = square2.initial.costumeIndex;
    elapsed = 0;
    nextPositionAt = 1;
    nextSizeAt = 5;
    nextSlideAt = 1;
    lastFrame = performance.now();
    draw();
    frameRequest = window.requestAnimationFrame(update);
    if (audioStarted) playAudio();
  }

  audio.addEventListener('ended', playAudio);
  canvas.addEventListener('pointerdown', onPointerDown);
  draw();
  frameRequest = window.requestAnimationFrame(update);
  startAudio();

  return {
    restart,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameRequest);
      canvas.removeEventListener('pointerdown', onPointerDown);
      audio.removeEventListener('ended', playAudio);
      audio.pause();
      audio.currentTime = 0;
    },
  };
}
