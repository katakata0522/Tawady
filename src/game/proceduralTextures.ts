import * as THREE from 'three';

function makeSeededRand(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function createProceduralNoiseBump(size = 256, contrast = 1): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rand = makeSeededRand(1337);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.max(0, Math.min(255, Math.round(128 + (rand() - 0.5) * 180 * contrast)));
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates a military armored steel panel-seam, brushed grain, and rivet bump map.
 */
export function createArmorPanelBump(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(4242);

  ctx.fillStyle = '#828282';
  ctx.fillRect(0, 0, size, size);

  // Subtle horizontal brushed micro-scratches
  for (let y = 0; y < size; y++) {
    const shade = Math.round(118 + rand() * 28);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, size, 1);
  }

  // Recessed armored plate seam lines
  ctx.strokeStyle = '#3a3a3a';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.beginPath();
  ctx.moveTo(8, size / 2);
  ctx.lineTo(size - 8, size / 2);
  ctx.moveTo(size / 2, 8);
  ctx.lineTo(size / 2, size - 8);
  ctx.stroke();

  // Bright micro-bevel highlights along seams
  ctx.strokeStyle = '#b4b4b4';
  ctx.lineWidth = 1;
  ctx.strokeRect(10, 10, size - 20, size - 20);

  // Raised corner bolts / rivets
  ctx.fillStyle = '#d4d4d4';
  const offsets = [20, size / 2 - 12, size / 2 + 12, size - 20];
  for (const x of offsets) {
    for (const y of offsets) {
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates weathered military paint roughness variation (subtle edge wear & dust patches).
 */
export function createWeatheredRoughnessMap(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(7771);

  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 20;
    const v = Math.round(90 + rand() * 115);
    ctx.fillStyle = `rgba(${v},${v},${v},0.16)`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Slight shiny scratch marks (darker = lower roughness)
  ctx.strokeStyle = 'rgba(42, 42, 42, 0.38)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 28, y + (rand() - 0.5) * 14);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/**
 * Generates stratified desert sandstone & basalt cliff rock texture for rock outcrops.
 */
export function createStratifiedRockTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = makeSeededRand(5512);

  const bands = ['#6d5442', '#7e634e', '#584437', '#8b6d55', '#644d3e', '#4c3c32'];
  let y = 0;
  while (y < size) {
    const h = 10 + Math.floor(rand() * 26);
    ctx.fillStyle = bands[Math.floor(rand() * bands.length)];
    ctx.fillRect(0, y, size, h);
    ctx.fillStyle = 'rgba(22, 16, 12, 0.34)';
    ctx.fillRect(0, y, size, 2);
    y += h;
  }

  for (let i = 0; i < 1600; i++) {
    const x = rand() * size;
    const py = rand() * size;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(218, 190, 152, 0.14)' : 'rgba(25, 18, 14, 0.18)';
    ctx.fillRect(x, py, 2 + rand() * 3, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createHazardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#cf9427';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#1b1f24';
  for (let i = -256; i < 512; i += 48) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i - 104, 256);
    ctx.lineTo(i - 128, 256);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(130, 110, 82, 0.14)';
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createHelipadTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#383e46';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#d8a642';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 96, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#e5dcc8';
  ctx.fillRect(84, 72, 20, 112);
  ctx.fillRect(152, 72, 20, 112);
  ctx.fillRect(84, 118, 88, 20);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(6, 8, 12, 0.78)');
  grad.addColorStop(0.52, 'rgba(6, 8, 12, 0.36)');
  grad.addColorStop(1, 'rgba(6, 8, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createScorchTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(12, 10, 8, 0.85)');
  grad.addColorStop(0.45, 'rgba(26, 20, 16, 0.52)');
  grad.addColorStop(0.78, 'rgba(54, 42, 32, 0.18)');
  grad.addColorStop(1, 'rgba(20, 16, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

export function createDustSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(248, 224, 184, 0.75)');
  grad.addColorStop(0.45, 'rgba(222, 190, 142, 0.28)');
  grad.addColorStop(1, 'rgba(222, 190, 142, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBurnZoneTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 168, 52, 0.72)');
  grad.addColorStop(0.45, 'rgba(234, 88, 12, 0.48)');
  grad.addColorStop(0.82, 'rgba(185, 28, 28, 0.28)');
  grad.addColorStop(1, 'rgba(153, 27, 27, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let cachedPadBaseCanvas: HTMLCanvasElement | null = null;

function getPadStencilBaseCanvas(): HTMLCanvasElement {
  if (cachedPadBaseCanvas) return cachedPadBaseCanvas;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#363c44';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle metallic grid floor texture
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  for (let i = 16; i < 256; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 256);
    ctx.moveTo(0, i);
    ctx.lineTo(256, i);
    ctx.stroke();
  }

  // Octagonal tactical framing lines
  ctx.strokeStyle = 'rgba(224, 178, 86, 0.56)';
  ctx.lineWidth = 5;
  ctx.strokeRect(20, 20, 216, 216);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(128, 128, 72, 0, Math.PI * 2);
  ctx.stroke();

  // Sighting crosshairs
  ctx.strokeStyle = 'rgba(232, 180, 74, 0.65)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 52, 128 + Math.sin(a) * 52);
    ctx.lineTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
    ctx.stroke();
  }

  cachedPadBaseCanvas = canvas;
  return canvas;
}

export function createPadStencilTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(getPadStencilBaseCanvas(), 0, 0);

  ctx.fillStyle = 'rgba(242, 232, 208, 0.85)';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
