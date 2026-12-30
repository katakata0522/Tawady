import * as THREE from 'three';
import { TEXTURE_PATHS } from './config';
import {
  createArmorPanelBump,
  createBurnZoneTexture,
  createContactShadowTexture,
  createDustSpriteTexture,
  createHazardTexture,
  createHelipadTexture,
  createPadStencilTexture,
  createProceduralNoiseBump,
  createScorchTexture,
  createStratifiedRockTexture,
  createWeatheredRoughnessMap,
} from './proceduralTextures';

export { createPadStencilTexture };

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
  dispose: () => void;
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
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
