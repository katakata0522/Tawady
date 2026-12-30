import * as THREE from 'three';
import { TEXTURE_PATHS } from './config';

export interface MaterialLibrary {
  textures: THREE.Texture[];
  materials: THREE.Material[];
  ground: THREE.MeshStandardMaterial;
  road: THREE.MeshStandardMaterial;
  roadCurb: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  darkConcrete: THREE.MeshStandardMaterial;
  hazardStripe: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  pineWood: THREE.MeshStandardMaterial;
  pineFoliage: THREE.MeshStandardMaterial;
  sandbag: THREE.MeshStandardMaterial;
  helipadMark: THREE.MeshStandardMaterial;
  // Friendly turret PBR palette
  oliveArmor: THREE.MeshStandardMaterial;
  desertTanArmor: THREE.MeshStandardMaterial;
  gunmetal: THREE.MeshPhysicalMaterial;
  brushedSteel: THREE.MeshPhysicalMaterial;
  copperCoil: THREE.MeshPhysicalMaterial;
  brassAccent: THREE.MeshPhysicalMaterial;
  cryoBody: THREE.MeshStandardMaterial;
  cryoGlow: THREE.MeshStandardMaterial;
  railGlow: THREE.MeshStandardMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  // Hostile vehicle PBR palette
  enemyBuggyHull: THREE.MeshStandardMaterial;
  enemyApcHull: THREE.MeshStandardMaterial;
  enemyTankHull: THREE.MeshStandardMaterial;
  enemyAegisHull: THREE.MeshStandardMaterial;
  enemyCrimsonTrim: THREE.MeshStandardMaterial;
  rubberTire: THREE.MeshStandardMaterial;
  trackMetal: THREE.MeshStandardMaterial;
  headlightGlow: THREE.MeshStandardMaterial;
  aegisDome: THREE.MeshPhysicalMaterial;
  // FX & grounding
  contactShadow: THREE.MeshBasicMaterial;
  scorchDecal: THREE.MeshBasicMaterial;
  dustSprite: THREE.PointsMaterial;
  muzzleFlash: THREE.MeshBasicMaterial;
  ghostValid: THREE.MeshBasicMaterial;
  ghostInvalid: THREE.MeshBasicMaterial;
  beaconAmber: THREE.MeshStandardMaterial;
  beaconRed: THREE.MeshStandardMaterial;
  beaconCyan: THREE.MeshStandardMaterial;
  routeChevron: THREE.MeshBasicMaterial;
  burnZone: THREE.MeshBasicMaterial;
  orbitalBeam: THREE.MeshBasicMaterial;
  dispose: () => void;
}

function makeSeededRand(seedInit: number): () => number {
  let seed = seedInit;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function createProceduralNoiseBump(size = 256, contrast = 1): THREE.CanvasTexture {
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
function createArmorPanelBump(size = 256): THREE.CanvasTexture {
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
function createWeatheredRoughnessMap(size = 256): THREE.CanvasTexture {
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
function createStratifiedRockTexture(size = 256): THREE.CanvasTexture {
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
    // Dark sediment fissure line
    ctx.fillStyle = 'rgba(22, 16, 12, 0.34)';
    ctx.fillRect(0, y, size, 2);
    y += h;
  }

  // Fine mineral grain speckles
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

function createHazardTexture(): THREE.CanvasTexture {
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
  // Subtle grime dusting
  ctx.fillStyle = 'rgba(130, 110, 82, 0.14)';
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function createHelipadTexture(): THREE.CanvasTexture {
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

function createContactShadowTexture(): THREE.CanvasTexture {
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

function createScorchTexture(): THREE.CanvasTexture {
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

function createDustSpriteTexture(): THREE.CanvasTexture {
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

function createBurnZoneTexture(): THREE.CanvasTexture {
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

export function createPadStencilTexture(label: string): THREE.CanvasTexture {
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

  ctx.fillStyle = 'rgba(242, 232, 208, 0.85)';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 128, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean
): MaterialLibrary {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const loader = new THREE.TextureLoader();
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const loadTiledColorMap = (url: string, repeatX: number, repeatY: number) => {
    const tex = loader.load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = maxAniso;
    return trackTex(tex);
  };

  const groundMap = loadTiledColorMap(TEXTURE_PATHS.canyonGround, 20, 20);
  // CRITICAL FIX: road UV V-coord already tiles per 4.6m segment, so repeat stays (1, 1) -> razor-sharp aggregate & tire tracks!
  const asphaltMap = loadTiledColorMap(TEXTURE_PATHS.militaryAsphalt, 1, 1);
  const concreteMap = loadTiledColorMap(TEXTURE_PATHS.reinforcedConcrete, 2, 2);

  const gritBump = trackTex(createProceduralNoiseBump(256, 1.0));
  gritBump.repeat.set(16, 16);
  const roadBump = trackTex(createProceduralNoiseBump(256, 0.85));
  roadBump.repeat.set(1, 1);
  const armorBump = trackTex(createArmorPanelBump(256));
  const weatherRough = trackTex(createWeatheredRoughnessMap(256));
  const rockMap = trackTex(createStratifiedRockTexture(256));
  rockMap.anisotropy = maxAniso;
  const hazardMap = trackTex(createHazardTexture());
  hazardMap.anisotropy = maxAniso;
  const helipadTex = trackTex(createHelipadTexture());
  helipadTex.anisotropy = maxAniso;
  const shadowTex = trackTex(createContactShadowTexture());
  const scorchTex = trackTex(createScorchTexture());
  const dustTex = trackTex(createDustSpriteTexture());
  const burnTex = trackTex(createBurnZoneTexture());

  const ground = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe6dfd2,
      map: groundMap,
      bumpMap: gritBump,
      bumpScale: 0.32,
      roughness: 0.94,
      metalness: 0.03,
      vertexColors: true,
    })
  );

  const road = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltMap,
      bumpMap: roadBump,
      bumpScale: 0.16,
      roughnessMap: weatherRough,
      roughness: 0.86,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  const roadCurb = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x746d62,
      bumpMap: gritBump,
      bumpScale: 0.18,
      roughness: 0.9,
      metalness: 0.08,
    })
  );

  const concrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteMap,
      bumpMap: gritBump,
      bumpScale: 0.14,
      roughnessMap: weatherRough,
      roughness: 0.84,
      metalness: 0.08,
    })
  );

  const darkConcrete = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x525861,
      bumpMap: gritBump,
      bumpScale: 0.15,
      roughness: 0.86,
      metalness: 0.14,
    })
  );

  const hazardStripe = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: hazardMap,
      roughness: 0.56,
      metalness: 0.16,
    })
  );

  const rock = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: rockMap,
      bumpMap: gritBump,
      bumpScale: 0.34,
      roughness: 0.94,
      metalness: 0.04,
      flatShading: true,
    })
  );

  const pineWood = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a382b,
      roughness: 0.94,
      metalness: 0.02,
    })
  );

  const pineFoliage = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x354632,
      bumpMap: gritBump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.02,
    })
  );

  const sandbag = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xaa936f,
      bumpMap: gritBump,
      bumpScale: 0.14,
      roughness: 0.96,
      metalness: 0.0,
    })
  );

  const helipadMark = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: helipadTex,
      roughness: 0.78,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );

  // Friendly turret PBR palette with panel-seam bump & metallic sheen contrast
  const oliveArmor = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4c5842,
      bumpMap: armorBump,
      bumpScale: 0.08,
      roughnessMap: weatherRough,
      roughness: 0.68,
      metalness: 0.32,
    })
  );

  const desertTanArmor = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9c8867,
      bumpMap: armorBump,
      bumpScale: 0.07,
      roughnessMap: weatherRough,
      roughness: 0.64,
      metalness: 0.24,
    })
  );

  const gunmetal = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x262c34,
      bumpMap: armorBump,
      bumpScale: 0.05,
      roughnessMap: weatherRough,
      roughness: 0.34,
      metalness: 0.88,
      clearcoat: 0.22,
      clearcoatRoughness: 0.35,
    })
  );

  const brushedSteel = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x939eab,
      bumpMap: armorBump,
      bumpScale: 0.04,
      roughness: 0.24,
      metalness: 0.92,
      anisotropy: isSoftwareGl ? 0 : 0.65,
      clearcoat: 0.3,
      clearcoatRoughness: 0.22,
    })
  );

  const copperCoil = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xc97640,
      roughness: 0.22,
      metalness: 0.94,
      clearcoat: 0.35,
      clearcoatRoughness: 0.2,
    })
  );

  const brassAccent = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdba544,
      roughness: 0.26,
      metalness: 0.88,
      clearcoat: 0.3,
      clearcoatRoughness: 0.22,
    })
  );

  const cryoBody = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x45586b,
      bumpMap: armorBump,
      bumpScale: 0.06,
      roughnessMap: weatherRough,
      roughness: 0.4,
      metalness: 0.68,
    })
  );

  const cryoGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.45,
      roughness: 0.16,
      metalness: 0.22,
    })
  );

  const railGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.65,
      roughness: 0.14,
      metalness: 0.25,
    })
  );

  const opticGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x163252,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      transmission: isSoftwareGl ? 0 : 0.45,
      transparent: isSoftwareGl,
      opacity: isSoftwareGl ? 0.84 : 1,
    })
  );

  // Hostile vehicle PBR palette (weathered slate-charcoal + oxidized crimson markings)
  const enemyBuggyHull = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x4a3630,
      bumpMap: armorBump,
      bumpScale: 0.05,
      roughness: 0.64,
      metalness: 0.3,
    })
  );

  const enemyApcHull = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x353b44,
      bumpMap: armorBump,
      bumpScale: 0.07,
      roughnessMap: weatherRough,
      roughness: 0.54,
      metalness: 0.48,
    })
  );

  const enemyTankHull = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x292e36,
      bumpMap: armorBump,
      bumpScale: 0.08,
      roughnessMap: weatherRough,
      roughness: 0.48,
      metalness: 0.62,
    })
  );

  const enemyAegisHull = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x263242,
      bumpMap: armorBump,
      bumpScale: 0.06,
      roughness: 0.32,
      metalness: 0.78,
    })
  );

  const enemyCrimsonTrim = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc93b2b,
      emissive: 0x5c110a,
      emissiveIntensity: 0.42,
      roughness: 0.38,
      metalness: 0.4,
    })
  );

  const rubberTire = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16181b,
      roughness: 0.94,
      metalness: 0.04,
    })
  );

  const trackMetal = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x202328,
      bumpMap: armorBump,
      bumpScale: 0.08,
      roughness: 0.76,
      metalness: 0.66,
    })
  );

  const headlightGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3d1,
      emissive: 0xffd27d,
      emissiveIntensity: 1.75,
      roughness: 0.18,
    })
  );

  const aegisDome = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.6,
      roughness: 0.1,
      metalness: 0.1,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );

  const contactShadow = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    })
  );

  const scorchDecal = trackMat(
    new THREE.MeshBasicMaterial({
      map: scorchTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const dustSprite = trackMat(
    new THREE.PointsMaterial({
      map: dustTex,
      size: 1.5,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.NormalBlending,
    })
  );

  const muzzleFlash = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd978,
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    })
  );

  const ghostValid = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );

  const ghostInvalid = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );

  const beaconAmber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.5,
      roughness: 0.22,
    })
  );

  const beaconRed = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xdc2626,
      emissiveIntensity: 1.6,
      roughness: 0.22,
    })
  );

  const beaconCyan = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.65,
      roughness: 0.18,
    })
  );

  const routeChevron = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const burnZone = trackMat(
    new THREE.MeshBasicMaterial({
      map: burnTex,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );

  const orbitalBeam = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  );

  return {
    textures,
    materials,
    ground,
    road,
    roadCurb,
    concrete,
    darkConcrete,
    hazardStripe,
    rock,
    pineWood,
    pineFoliage,
    sandbag,
    helipadMark,
    oliveArmor,
    desertTanArmor,
    gunmetal,
    brushedSteel,
    copperCoil,
    brassAccent,
    cryoBody,
    cryoGlow,
    railGlow,
    opticGlass,
    enemyBuggyHull,
    enemyApcHull,
    enemyTankHull,
    enemyAegisHull,
    enemyCrimsonTrim,
    rubberTire,
    trackMetal,
    headlightGlow,
    aegisDome,
    contactShadow,
    scorchDecal,
    dustSprite,
    muzzleFlash,
    ghostValid,
    ghostInvalid,
    beaconAmber,
    beaconRed,
    beaconCyan,
    routeChevron,
    burnZone,
    orbitalBeam,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
