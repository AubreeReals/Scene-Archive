const STAGE_WIDTH = 480;
const STAGE_HEIGHT = 360;
const MEMORIUM_FADE_DURATION = 10_000;

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`Unable to load ${url}`));
    image.src = url;
  });
}

export async function createRngEngine(canvas, manifestUrl, reportStatus) {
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
  const [backdrops, sprites] = await Promise.all([
    Promise.all(manifest.backdrops.map(loadAsset)),
    Promise.all(manifest.sprites.map(loadAsset)),
  ]);
  const sounds = new Map(manifest.sounds.map((sound) => {
    const audio = new Audio(assetUrl(sound.asset));
    audio.preload = 'auto';
    return [sound.name, audio];
  }));
  const context = canvas.getContext('2d');
  const backdropByName = new Map(backdrops.map((backdrop) => [backdrop.name, backdrop]));
  const spriteByName = new Map(sprites.map((sprite) => [sprite.name, sprite]));
  let oneIn = 2;
  let screen = 'game';
  let memoriumStartedAt = 0;
  let frameRequest = 0;
  let destroyed = false;

  function drawSprite(sprite, alpha = 1) {
    const { image, centerX, centerY, x, y } = sprite;
    const left = STAGE_WIDTH / 2 + x - centerX;
    const top = STAGE_HEIGHT / 2 - y - centerY;
    context.save();
    context.globalAlpha = alpha;
    context.drawImage(image, left, top);
    context.restore();
  }

  function drawVariable() {
    const { x, y } = manifest.variableMonitor;
    const width = Math.max(34, String(oneIn).length * 12 + 16);
    const height = 30;
    context.fillStyle = '#ffab19';
    context.beginPath();
    context.roundRect(x, y, width, height, 8);
    context.fill();
    context.fillStyle = '#111';
    context.font = '18px Arial, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(oneIn), x + width / 2, y + height / 2);
  }

  function draw(timestamp = 0) {
    context.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    context.fillStyle = '#fff';
    context.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    if (screen === 'ending' || screen === 'thumbnail') {
      const backdrop = backdropByName.get(screen === 'ending' ? 'backdrop2' : 'Thumbnail');
      context.drawImage(
        backdrop.image,
        STAGE_WIDTH / 2 - backdrop.centerX,
        STAGE_HEIGHT / 2 - backdrop.centerY,
      );
    }

    if (screen === 'game') {
      drawSprite(spriteByName.get('one in:'));
      drawSprite(spriteByName.get('Scratch Cat'));
      drawVariable();
    } else if (screen === 'ending') {
      const alpha = Math.min(1, (timestamp - memoriumStartedAt) / MEMORIUM_FADE_DURATION);
      drawSprite(spriteByName.get('in memorium'), alpha);
      drawSprite(spriteByName.get('in memorium label'));
    }
  }

  function playSound(name) {
    const audio = sounds.get(name);
    audio.currentTime = 0;
    const playback = audio.play();
    if (playback) {
      playback.catch((error) => {
        reportStatus(`Game audio unavailable: ${error.message}`);
      });
    }
  }

  function stopSounds() {
    for (const audio of sounds.values()) {
      audio.pause();
      audio.currentTime = 0;
    }
  }

  function restart() {
    window.cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    stopSounds();
    oneIn = 2;
    screen = 'game';
    memoriumStartedAt = 0;
    reportStatus('Click the cat to roll.');
    draw();
  }

  function onPointerDown(event) {
    if (screen !== 'game') return;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * STAGE_WIDTH / bounds.width;
    const y = (event.clientY - bounds.top) * STAGE_HEIGHT / bounds.height;
    const cat = spriteByName.get('Scratch Cat');
    const left = STAGE_WIDTH / 2 + cat.x - cat.centerX;
    const top = STAGE_HEIGHT / 2 - cat.y - cat.centerY;
    if (x < left || x > left + cat.image.naturalWidth
      || y < top || y > top + cat.image.naturalHeight) return;

    const gamble = Math.floor(Math.random() * 2) + 1;
    oneIn *= 2;
    if (gamble === 1) {
      screen = 'ending';
      memoriumStartedAt = performance.now();
      stopSounds();
      playSound('memorium');
      reportStatus('In memorium.');
      frameRequest = window.requestAnimationFrame(frame);
    } else {
      playSound('cheer');
      reportStatus(`No hit. One in ${oneIn}.`);
    }
    draw();
  }

  function onKeyDown(event) {
    if (event.code !== 'Space' || event.repeat) return;
    event.preventDefault();
    window.cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    screen = 'thumbnail';
    reportStatus('Title screen.');
    draw();
  }

  function frame(timestamp) {
    if (destroyed || screen !== 'ending') return;
    draw(timestamp);
    if (timestamp - memoriumStartedAt < MEMORIUM_FADE_DURATION) {
      frameRequest = window.requestAnimationFrame(frame);
    } else {
      frameRequest = 0;
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onKeyDown);
  draw();

  return {
    restart,
    destroy() {
      destroyed = true;
      window.cancelAnimationFrame(frameRequest);
      canvas.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      stopSounds();
    },
  };
}
