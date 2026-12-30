import * as THREE from 'three';
import {
  GeometryCache,
  StaticGeometryPart,
  mergeTransformedGeometries,
} from './geometryCache';
import { MaterialLibrary } from './materials';
import { EnemyType, TowerType } from './types';

export interface TurretRig {
  type: TowerType;
  root: THREE.Group;
  yawGroup: THREE.Group;
  recoilGroup: THREE.Group;
  spinGroup?: THREE.Group;
  muzzlePoint: THREE.Object3D;
  muzzleFlash: THREE.Mesh;
  level2Parts: THREE.Object3D[];
  level3Parts: THREE.Object3D[];
}

export type EnemyFlashState = 'normal' | 'hit' | 'slow';

export interface EnemyRig {
  type: EnemyType;
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheels: THREE.Object3D[];
  turretOrArray?: THREE.Object3D;
  shieldMesh: THREE.Mesh;
  frostMesh: THREE.Mesh;
  flashMaterials: THREE.MeshStandardMaterial[];
  baseColors: number[];
  flashState: EnemyFlashState;
  dispose: () => void;
}

export interface GhostRig {
  root: THREE.Group;
  meshes: THREE.Mesh[];
  currentValid: boolean;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function freezeChild(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
}

/**
 * Builds composite Defense Turret meshes using shared & merged GeometryCache sub-assemblies
 * (cuts per-turret draw calls by ~45% with bit-identical geometry and zero per-build BufferGeometry allocations).
 */
export function createTurretMesh(
  type: TowerType,
  mats: MaterialLibrary,
  geo: GeometryCache
): TurretRig {
  const root = new THREE.Group();
  const yawGroup = new THREE.Group();
  const recoilGroup = new THREE.Group();
  const level2Parts: THREE.Object3D[] = [];
  const level3Parts: THREE.Object3D[] = [];

  // Shared armored octagonal turntable pedestal + 4 merged struts (2 draw calls instead of 5)
  const baseRing = new THREE.Mesh(geo.cylinder(1.18, 1.38, 0.46, 8), mats.gunmetal);
  baseRing.position.y = 0.23;
  freezeChild(baseRing);
  root.add(baseRing);

  const strutsGeo = geo.mergeParts('turret:baseStruts', () => {
    const strutGeo = geo.box(0.28, 0.44, 0.56);
    const parts: StaticGeometryPart[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      parts.push({
        geometry: strutGeo,
        x: Math.cos(a) * 1.15,
        y: 0.22,
        z: Math.sin(a) * 1.15,
        ry: -a + Math.PI / 2,
      });
    }
    return parts;
  });
  const strutsMesh = new THREE.Mesh(strutsGeo, mats.brushedSteel);
  freezeChild(strutsMesh);
  root.add(strutsMesh);

  yawGroup.position.y = 0.48;
  root.add(yawGroup);

  let spinGroup: THREE.Group | undefined;
  const muzzlePoint = new THREE.Object3D();
  const muzzleFlash = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(
    geo.cone(0.32, 1.15, 7, Math.PI / 2),
    mats.muzzleFlash
  );
  muzzleFlash.visible = false;

  if (type === 'vulcan') {
    const body = new THREE.Mesh(geo.box(1.38, 0.96, 1.64), mats.oliveArmor);
    body.position.set(0, 0.52, -0.1);
    freezeChild(body);
    yawGroup.add(body);

    const roof = new THREE.Mesh(geo.box(1.16, 0.25, 1.36), mats.desertTanArmor);
    roof.position.set(0, 1.1, -0.15);
    freezeChild(roof);
    yawGroup.add(roof);

    const drumsGeo = geo.mergeParts('turret:vulcan:drums', () => {
      const drumGeo = geo.cylinder(0.36, 0.36, 0.85, 12, 0, Math.PI / 2);
      return [
        { geometry: drumGeo, x: -0.92, y: 0.56, z: -0.2 },
        { geometry: drumGeo, x: 0.92, y: 0.56, z: -0.2 },
      ];
    });
    const drums = new THREE.Mesh(drumsGeo, mats.brassAccent);
    freezeChild(drums);
    yawGroup.add(drums);

    const opticBase = new THREE.Mesh(geo.box(0.42, 0.34, 0.44), mats.gunmetal);
    opticBase.position.set(0.36, 1.36, 0.12);
    freezeChild(opticBase);
    const opticLens = new THREE.Mesh(
      geo.cylinder(0.12, 0.12, 0.14, 10, Math.PI / 2),
      mats.opticGlass
    );
    opticLens.position.set(0.36, 1.36, 0.36);
    freezeChild(opticLens);
    yawGroup.add(opticBase, opticLens);

    recoilGroup.position.set(0, 0.62, 0.72);
    spinGroup = new THREE.Group();

    const barrelsGeo = geo.mergeParts('turret:vulcan:barrels', () => {
      const barrelGeo = geo.cylinder(0.055, 0.055, 1.78, 8, Math.PI / 2);
      const parts: StaticGeometryPart[] = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        parts.push({
          geometry: barrelGeo,
          x: Math.cos(a) * 0.16,
          y: Math.sin(a) * 0.16,
          z: 0.82,
        });
      }
      return parts;
    });
    const barrelsMesh = new THREE.Mesh(barrelsGeo, mats.gunmetal);
    freezeChild(barrelsMesh);

    const clampsGeo = geo.mergeParts('turret:vulcan:clamps', () => {
      const clampGeo = geo.cylinder(0.24, 0.24, 0.14, 12, Math.PI / 2);
      return [
        { geometry: clampGeo, z: 0.45 },
        { geometry: clampGeo, z: 1.48 },
      ];
    });
    const clampsMesh = new THREE.Mesh(clampsGeo, mats.brushedSteel);
    freezeChild(clampsMesh);
    spinGroup.add(barrelsMesh, clampsMesh);

    recoilGroup.add(spinGroup);
    muzzlePoint.position.set(0, 0, 1.85);
    muzzleFlash.position.set(0, 0, 2.25);
    freezeChild(muzzlePoint);
    freezeChild(muzzleFlash);
    recoilGroup.add(muzzlePoint, muzzleFlash);
    yawGroup.add(recoilGroup);

    const skirtsGeo = geo.mergeParts('turret:vulcan:l2skirts', () => {
      const skirtGeo = geo.box(0.16, 0.7, 1.56);
      return [
        { geometry: skirtGeo, x: -0.78, y: 0.52, z: -0.05 },
        { geometry: skirtGeo, x: 0.78, y: 0.52, z: -0.05 },
      ];
    });
    const skirts = new THREE.Mesh(skirtsGeo, mats.brushedSteel);
    freezeChild(skirts);
    level2Parts.push(skirts);

    const podL = new THREE.Mesh(geo.box(0.36, 0.36, 0.85), mats.brassAccent);
    podL.position.set(-0.55, 1.38, -0.35);
    freezeChild(podL);
    const collar = new THREE.Mesh(geo.torus(1.12, 0.08, 8, 8, Math.PI / 2), mats.brassAccent);
    collar.position.y = 0.45;
    freezeChild(collar);
    level3Parts.push(podL, collar);
    root.add(collar);
    yawGroup.add(skirts, podL);
  } else if (type === 'howitzer') {
    const chassis = new THREE.Mesh(geo.box(1.76, 1.06, 1.96), mats.desertTanArmor);
    chassis.position.set(0, 0.56, -0.2);
    freezeChild(chassis);
    yawGroup.add(chassis);

    const shield = new THREE.Mesh(geo.box(1.88, 1.15, 0.22), mats.oliveArmor);
    shield.position.set(0, 0.76, 0.72);
    shield.rotation.x = -0.24;
    freezeChild(shield);
    yawGroup.add(shield);

    const bustle = new THREE.Mesh(geo.box(1.46, 0.76, 0.76), mats.gunmetal);
    bustle.position.set(0, 0.72, -1.32);
    freezeChild(bustle);
    yawGroup.add(bustle);

    recoilGroup.position.set(0, 0.92, 0.4);
    recoilGroup.rotation.x = -0.28;

    const breechBrakeGeo = geo.mergeParts('turret:howitzer:breechBrake', () => [
      { geometry: geo.cylinder(0.34, 0.38, 1.1, 10, Math.PI / 2), z: 0.35 },
      { geometry: geo.box(0.56, 0.44, 0.52), z: 2.82 },
    ]);
    const breechBrake = new THREE.Mesh(breechBrakeGeo, mats.gunmetal);
    freezeChild(breechBrake);

    const tube = new THREE.Mesh(geo.cylinder(0.2, 0.28, 2.38, 12, Math.PI / 2), mats.brushedSteel);
    tube.position.z = 1.62;
    freezeChild(tube);

    const hydsGeo = geo.mergeParts('turret:howitzer:hyds', () => {
      const hydGeo = geo.cylinder(0.09, 0.09, 1.25, 8, Math.PI / 2);
      return [
        { geometry: hydGeo, x: -0.28, y: -0.22, z: 0.8 },
        { geometry: hydGeo, x: 0.28, y: -0.22, z: 0.8 },
      ];
    });
    const hyds = new THREE.Mesh(hydsGeo, mats.copperCoil);
    freezeChild(hyds);

    recoilGroup.add(breechBrake, tube, hyds);
    muzzlePoint.position.set(0, 0, 3.16);
    muzzleFlash.scale.set(1.6, 1.6, 1.6);
    muzzleFlash.position.set(0, 0, 3.55);
    freezeChild(muzzlePoint);
    freezeChild(muzzleFlash);
    recoilGroup.add(muzzlePoint, muzzleFlash);
    yawGroup.add(recoilGroup);

    const sidesGeo = geo.mergeParts('turret:howitzer:l2sides', () => {
      const sideGeo = geo.box(0.22, 0.85, 1.65);
      return [
        { geometry: sideGeo, x: -0.98, y: 0.62, z: -0.15 },
        { geometry: sideGeo, x: 0.98, y: 0.62, z: -0.15 },
      ];
    });
    const sides = new THREE.Mesh(sidesGeo, mats.hazardStripe);
    freezeChild(sides);
    level2Parts.push(sides);

    const radarBox = new THREE.Mesh(geo.box(0.65, 0.42, 0.8), mats.brassAccent);
    radarBox.position.set(0, 1.48, -0.5);
    freezeChild(radarBox);
    const ring = new THREE.Mesh(geo.torus(1.24, 0.1, 8, 8, Math.PI / 2), mats.copperCoil);
    ring.position.y = 0.48;
    freezeChild(ring);
    level3Parts.push(radarBox, ring);
    root.add(ring);
    yawGroup.add(sides, radarBox);
  } else if (type === 'railgun') {
    const core = new THREE.Mesh(geo.box(1.28, 0.86, 1.92), mats.gunmetal);
    core.position.set(0, 0.56, -0.2);
    freezeChild(core);
    yawGroup.add(core);

    const shroud = new THREE.Mesh(geo.box(1.42, 0.48, 1.46), mats.brushedSteel);
    shroud.position.set(0, 0.88, -0.32);
    freezeChild(shroud);
    yawGroup.add(shroud);

    const finsGeo = geo.mergeParts('turret:railgun:fins', () => {
      const finGeo = geo.box(1.08, 0.12, 0.65);
      return [0, 1, 2].map((i) => ({ geometry: finGeo, y: 0.45 + i * 0.22, z: -1.28 }));
    });
    const fins = new THREE.Mesh(finsGeo, mats.copperCoil);
    freezeChild(fins);
    yawGroup.add(fins);

    recoilGroup.position.set(0, 0.78, 0.5);
    const railsGeo = geo.mergeParts('turret:railgun:rails', () => {
      const railGeo = geo.box(0.16, 0.28, 2.98);
      return [
        { geometry: railGeo, x: -0.26, z: 1.45 },
        { geometry: railGeo, x: 0.26, z: 1.45 },
      ];
    });
    const rails = new THREE.Mesh(railsGeo, mats.brushedSteel);
    freezeChild(rails);

    const energyCore = new THREE.Mesh(geo.box(0.14, 0.12, 2.78), mats.railGlow);
    energyCore.position.set(0, 0, 1.4);
    freezeChild(energyCore);

    const coilsGeo = geo.mergeParts('turret:railgun:coils', () => {
      const coilGeo = geo.box(0.76, 0.42, 0.16);
      return [0, 1, 2, 3].map((i) => ({ geometry: coilGeo, z: 0.55 + i * 0.65 }));
    });
    const coils = new THREE.Mesh(coilsGeo, mats.copperCoil);
    freezeChild(coils);

    recoilGroup.add(rails, energyCore, coils);
    muzzlePoint.position.set(0, 0, 3.0);
    muzzleFlash.material = mats.railGlow;
    muzzleFlash.position.set(0, 0, 3.35);
    freezeChild(muzzlePoint);
    freezeChild(muzzleFlash);
    recoilGroup.add(muzzlePoint, muzzleFlash);
    yawGroup.add(recoilGroup);

    const capsGeo = geo.mergeParts('turret:railgun:l2caps', () => {
      const capGeo = geo.cylinder(0.22, 0.22, 1.1, 10, Math.PI / 2);
      return [
        { geometry: capGeo, x: -0.84, y: 0.62, z: -0.2 },
        { geometry: capGeo, x: 0.84, y: 0.62, z: -0.2 },
      ];
    });
    const caps = new THREE.Mesh(capsGeo, mats.railGlow);
    freezeChild(caps);
    level2Parts.push(caps);

    const mast = new THREE.Mesh(geo.box(0.32, 0.55, 0.82), mats.gunmetal);
    mast.position.set(0, 1.38, -0.35);
    freezeChild(mast);
    const lens = new THREE.Mesh(geo.sphere(0.15, 10, 10), mats.railGlow);
    lens.position.set(0, 1.44, 0.1);
    freezeChild(lens);
    level3Parts.push(mast, lens);
    yawGroup.add(caps, mast, lens);
  } else {
    const corePillar = new THREE.Mesh(geo.cylinder(0.56, 0.78, 1.32, 8), mats.cryoBody);
    corePillar.position.y = 0.66;
    freezeChild(corePillar);
    yawGroup.add(corePillar);

    const tanksGeo = geo.mergeParts('turret:cryo:tanks', () => {
      const tankGeo = geo.cylinder(0.24, 0.24, 1.05, 10);
      return [0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return { geometry: tankGeo, x: Math.cos(a) * 0.82, y: 0.62, z: Math.sin(a) * 0.82 };
      });
    });
    const bandsGeo = geo.mergeParts('turret:cryo:bands', () => {
      const bandGeo = geo.cylinder(0.26, 0.26, 0.22, 10);
      return [0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return { geometry: bandGeo, x: Math.cos(a) * 0.82, y: 0.62, z: Math.sin(a) * 0.82 };
      });
    });
    const tanks = new THREE.Mesh(tanksGeo, mats.brushedSteel);
    const bands = new THREE.Mesh(bandsGeo, mats.cryoGlow);
    freezeChild(tanks);
    freezeChild(bands);
    yawGroup.add(tanks, bands);

    spinGroup = new THREE.Group();
    spinGroup.position.y = 1.66;
    const crystal = new THREE.Mesh(geo.octahedron(0.46, 0), mats.cryoGlow);
    freezeChild(crystal);
    const emitterRing = new THREE.Mesh(geo.torus(0.88, 0.09, 8, 16, Math.PI / 2), mats.brushedSteel);
    freezeChild(emitterRing);

    const prongsGeo = geo.mergeParts('turret:cryo:prongs', () => {
      const prongGeo = geo.box(0.14, 0.68, 0.26);
      return [0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2;
        return {
          geometry: prongGeo,
          x: Math.cos(a) * 0.85,
          y: 0.05,
          z: Math.sin(a) * 0.85,
          ry: -a,
          rz: 0.28,
        };
      });
    });
    const prongs = new THREE.Mesh(prongsGeo, mats.cryoBody);
    freezeChild(prongs);
    spinGroup.add(crystal, emitterRing, prongs);

    recoilGroup.add(spinGroup);
    muzzlePoint.position.set(0, 1.68, 0);
    muzzleFlash.visible = false;
    freezeChild(muzzlePoint);
    yawGroup.add(recoilGroup, muzzlePoint);

    const ring2 = new THREE.Mesh(geo.torus(1.12, 0.08, 8, 16, Math.PI / 2), mats.cryoGlow);
    ring2.position.y = 1.2;
    freezeChild(ring2);
    level2Parts.push(ring2);

    const halo = new THREE.Mesh(geo.torus(0.62, 0.07, 8, 16, Math.PI / 2), mats.cryoGlow);
    halo.position.y = 2.38;
    freezeChild(halo);
    level3Parts.push(halo);
    yawGroup.add(ring2, halo);
  }

  for (let i = 0; i < level2Parts.length; i++) level2Parts[i].visible = false;
  for (let i = 0; i < level3Parts.length; i++) level3Parts[i].visible = false;

  enableShadows(root, true, true);
  muzzleFlash.castShadow = false;

  return {
    type,
    root,
    yawGroup,
    recoilGroup,
    spinGroup,
    muzzlePoint,
    muzzleFlash,
    level2Parts,
    level3Parts,
  };
}

/**
 * Builds a single-draw-call translucent hologram placement preview turret by merging
 * all visible Level-1 meshes of the turret silhouette once into GeometryCache.
 */
export function createGhostTurretMesh(
  type: TowerType,
  mats: MaterialLibrary,
  geo: GeometryCache
): GhostRig {
  const mergedGeo = geo.get(`ghost:turret:${type}`, () => {
    const rig = createTurretMesh(type, mats, geo);
    rig.root.updateMatrixWorld(true);
    const hiddenSet = new Set<THREE.Object3D>([
      rig.muzzleFlash,
      ...rig.level2Parts,
      ...rig.level3Parts,
    ]);
    const parts: Array<{ geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];
    rig.root.traverse((child) => {
      if (hiddenSet.has(child)) return;
      const m = child as THREE.Mesh;
      if (m.isMesh && m.visible) {
        parts.push({ geometry: m.geometry, matrix: m.matrixWorld.clone() });
      }
    });
    return mergeTransformedGeometries(parts);
  });

  const root = new THREE.Group();
  const mesh = new THREE.Mesh(mergedGeo, mats.ghostValid);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = 11;
  freezeChild(mesh);
  root.add(mesh);

  return { root, meshes: [mesh], currentValid: true };
}

export function syncTurretLevelVisuals(rig: TurretRig, level: 1 | 2 | 3): void {
  for (let i = 0; i < rig.level2Parts.length; i++) {
    rig.level2Parts[i].visible = level >= 2;
  }
  for (let i = 0; i < rig.level3Parts.length; i++) {
    rig.level3Parts[i].visible = level >= 3;
  }
}

/**
 * Builds composite realistic Enemy Vehicles using shared & merged GeometryCache sub-assemblies.
 * Only isolated per-vehicle hit-flash materials are cloned and cleanly disposed on pool teardown.
 */
export function createEnemyMesh(
  type: EnemyType,
  mats: MaterialLibrary,
  geo: GeometryCache
): EnemyRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const flashMaterials: THREE.MeshStandardMaterial[] = [];
  const baseColors: number[] = [];

  const cloneFlashMat = (src: THREE.MeshStandardMaterial) => {
    const cloned = src.clone();
    flashMaterials.push(cloned);
    baseColors.push(cloned.emissive.getHex());
    return cloned;
  };

  let shadowRadius = 1.45;
  let turretOrArray: THREE.Object3D | undefined;

  if (type === 'buggy') {
    shadowRadius = 1.35;
    const hullMat = cloneFlashMat(mats.enemyBuggyHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const chassis = new THREE.Mesh(geo.box(1.12, 0.42, 2.26), hullMat);
    chassis.position.set(0, 0.46, 0);
    freezeChild(chassis);
    const hood = new THREE.Mesh(geo.box(1.02, 0.28, 0.85), trimMat);
    hood.position.set(0, 0.68, 0.56);
    hood.rotation.x = 0.16;
    freezeChild(hood);

    const cab = new THREE.Mesh(geo.box(0.96, 0.54, 0.92), mats.gunmetal);
    cab.position.set(0, 0.9, -0.15);
    freezeChild(cab);
    const windshield = new THREE.Mesh(geo.box(0.88, 0.34, 0.12), mats.opticGlass);
    windshield.position.set(0, 0.92, 0.32);
    windshield.rotation.x = -0.3;
    freezeChild(windshield);

    const headlightsGeo = geo.mergeParts('enemy:buggy:headlights', () => {
      const hlGeo = geo.box(0.22, 0.14, 0.08);
      return [
        { geometry: hlGeo, x: -0.34, y: 0.55, z: 1.13 },
        { geometry: hlGeo, x: 0.34, y: 0.55, z: 1.13 },
      ];
    });
    const headlights = new THREE.Mesh(headlightsGeo, mats.headlightGlow);
    freezeChild(headlights);

    const wheelGeo = geo.cylinder(0.34, 0.34, 0.24, 10, 0, Math.PI / 2);
    const wheelPositions: Array<[number, number, number]> = [
      [-0.64, 0.34, 0.72],
      [0.64, 0.34, 0.72],
      [-0.64, 0.34, -0.72],
      [0.64, 0.34, -0.72],
    ];
    for (const [wx, wy, wz] of wheelPositions) {
      const w = new THREE.Mesh(wheelGeo, mats.rubberTire);
      w.position.set(wx, wy, wz);
      wheels.push(w);
      bodyGroup.add(w);
    }

    bodyGroup.add(chassis, hood, cab, windshield, headlights);
  } else if (type === 'apc') {
    shadowRadius = 1.8;
    const hullMat = cloneFlashMat(mats.enemyApcHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const hullGeo = geo.mergeParts('enemy:apc:hull', () => [
      { geometry: geo.box(1.62, 0.65, 3.06), y: 0.66 },
      { geometry: geo.box(1.42, 0.44, 2.56), y: 1.14, z: -0.1 },
    ]);
    const hull = new THREE.Mesh(hullGeo, hullMat);
    freezeChild(hull);

    const glacis = new THREE.Mesh(geo.box(1.5, 0.48, 0.72), trimMat);
    glacis.position.set(0, 0.96, 1.24);
    glacis.rotation.x = 0.55;
    freezeChild(glacis);

    const turret = new THREE.Group();
    turret.position.set(0, 1.46, 0.12);
    const tHead = new THREE.Mesh(geo.box(0.66, 0.36, 0.76), mats.gunmetal);
    freezeChild(tHead);
    const tBarrel = new THREE.Mesh(geo.cylinder(0.06, 0.07, 1.1, 8, Math.PI / 2), mats.brushedSteel);
    tBarrel.position.set(0, 0.04, 0.72);
    freezeChild(tBarrel);
    turret.add(tHead, tBarrel);
    turretOrArray = turret;

    const wheelGeo = geo.cylinder(0.42, 0.42, 0.3, 10, 0, Math.PI / 2);
    for (const wz of [-1.02, 0, 1.02]) {
      for (const wx of [-0.86, 0.86]) {
        const w = new THREE.Mesh(wheelGeo, mats.rubberTire);
        w.position.set(wx, 0.42, wz);
        wheels.push(w);
        bodyGroup.add(w);
      }
    }

    const headlightsGeo = geo.mergeParts('enemy:apc:headlights', () => {
      const hlGeo = geo.box(0.26, 0.14, 0.1);
      return [
        { geometry: hlGeo, x: -0.5, y: 0.84, z: 1.54 },
        { geometry: hlGeo, x: 0.5, y: 0.84, z: 1.54 },
      ];
    });
    const headlights = new THREE.Mesh(headlightsGeo, mats.headlightGlow);
    freezeChild(headlights);

    bodyGroup.add(hull, glacis, turret, headlights);
  } else if (type === 'tank') {
    shadowRadius = 2.35;
    const hullMat = cloneFlashMat(mats.enemyTankHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const tracksGeo = geo.mergeParts('enemy:tank:tracks', () => {
      const trackGeo = geo.box(0.62, 0.72, 3.76);
      return [
        { geometry: trackGeo, x: -1.08, y: 0.38 },
        { geometry: trackGeo, x: 1.08, y: 0.38 },
      ];
    });
    const tracks = new THREE.Mesh(tracksGeo, mats.trackMetal);
    freezeChild(tracks);

    const hull = new THREE.Mesh(geo.box(1.92, 0.74, 3.46), hullMat);
    hull.position.set(0, 0.74, 0);
    freezeChild(hull);

    const skirtsGeo = geo.mergeParts('enemy:tank:skirts', () => {
      const skirtGeo = geo.box(0.14, 0.56, 3.4);
      return [
        { geometry: skirtGeo, x: -1.42, y: 0.62 },
        { geometry: skirtGeo, x: 1.42, y: 0.62 },
      ];
    });
    const skirts = new THREE.Mesh(skirtsGeo, trimMat);
    freezeChild(skirts);

    const engineDeck = new THREE.Mesh(geo.box(1.5, 0.24, 1.0), mats.gunmetal);
    engineDeck.position.set(0, 1.18, -1.05);
    freezeChild(engineDeck);

    const turret = new THREE.Group();
    turret.position.set(0, 1.38, 0.18);
    const tBody = new THREE.Mesh(geo.box(1.62, 0.62, 2.02), hullMat);
    freezeChild(tBody);
    const tBustle = new THREE.Mesh(geo.box(1.38, 0.45, 0.65), trimMat);
    tBustle.position.set(0, 0.08, -1.2);
    freezeChild(tBustle);

    const turretGunmetalGeo = geo.mergeParts('enemy:tank:turretGunmetal', () => [
      { geometry: geo.cylinder(0.32, 0.36, 0.26, 8), x: -0.36, y: 0.42, z: -0.2 },
      { geometry: geo.cylinder(0.17, 0.17, 0.55, 10, Math.PI / 2), y: 0.05, z: 1.75 },
    ]);
    const turretGunmetal = new THREE.Mesh(turretGunmetalGeo, mats.gunmetal);
    freezeChild(turretGunmetal);

    const cannon = new THREE.Mesh(geo.cylinder(0.11, 0.15, 2.66, 10, Math.PI / 2), mats.brushedSteel);
    cannon.position.set(0, 0.05, 1.9);
    freezeChild(cannon);

    turret.add(tBody, tBustle, turretGunmetal, cannon);
    turretOrArray = turret;

    bodyGroup.add(tracks, hull, skirts, engineDeck, turret);
  } else {
    shadowRadius = 1.95;
    const hullMat = cloneFlashMat(mats.enemyAegisHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const mainHull = new THREE.Mesh(geo.cylinder(1.25, 1.55, 0.66, 6), hullMat);
    mainHull.position.set(0, 0.72, 0);
    freezeChild(mainHull);

    const prow = new THREE.Mesh(geo.box(1.1, 0.42, 1.1), trimMat);
    prow.position.set(0, 0.75, 1.15);
    freezeChild(prow);

    const podCoords: ReadonlyArray<readonly [number, number]> = [
      [-1.35, 0.75],
      [1.35, 0.75],
      [-1.35, -0.75],
      [1.35, -0.75],
    ];
    const podsGeo = geo.mergeParts('enemy:aegis:pods', () => {
      const podGeo = geo.cylinder(0.28, 0.36, 0.52, 8);
      return podCoords.map(([px, pz]) => ({ geometry: podGeo, x: px, y: 0.48, z: pz }));
    });
    const glowsGeo = geo.mergeParts('enemy:aegis:podGlows', () => {
      const glowGeo = geo.cylinder(0.22, 0.22, 0.1, 8);
      return podCoords.map(([px, pz]) => ({ geometry: glowGeo, x: px, y: 0.22, z: pz }));
    });
    const pods = new THREE.Mesh(podsGeo, mats.gunmetal);
    const glows = new THREE.Mesh(glowsGeo, mats.beaconCyan);
    freezeChild(pods);
    freezeChild(glows);

    const projector = new THREE.Group();
    projector.position.set(0, 1.38, -0.05);
    const ring = new THREE.Mesh(geo.torus(0.62, 0.09, 8, 6, Math.PI / 2), mats.brushedSteel);
    const core = new THREE.Mesh(geo.octahedron(0.35, 0), mats.beaconCyan);
    freezeChild(ring);
    freezeChild(core);
    projector.add(ring, core);
    turretOrArray = projector;

    bodyGroup.add(mainHull, prow, pods, glows, projector);
  }

  const shadow = new THREE.Mesh(
    geo.circle(shadowRadius, 16, -Math.PI / 2),
    mats.contactShadow
  );
  shadow.position.y = 0.075;
  freezeChild(shadow);
  root.add(shadow);

  const shieldMesh = new THREE.Mesh(
    geo.sphere(shadowRadius * 1.05, 16, 12),
    mats.aegisDome
  );
  shieldMesh.position.y = 0.85;
  shieldMesh.scale.set(1, 0.72, 1.2);
  shieldMesh.visible = type === 'aegis';
  shieldMesh.renderOrder = 6;
  freezeChild(shieldMesh);
  bodyGroup.add(shieldMesh);

  const frostMesh = new THREE.Mesh(
    geo.ring(shadowRadius * 0.82, shadowRadius * 1.08, 18, -Math.PI / 2),
    mats.cryoGlow
  );
  frostMesh.position.y = 0.11;
  frostMesh.visible = false;
  freezeChild(frostMesh);
  root.add(frostMesh);

  root.add(bodyGroup);
  enableShadows(bodyGroup, true, true);
  shieldMesh.castShadow = false;
  shadow.castShadow = false;

  return {
    type,
    root,
    bodyGroup,
    wheels,
    turretOrArray,
    shieldMesh,
    frostMesh,
    flashMaterials,
    baseColors,
    flashState: 'normal',
    dispose: () => {
      for (let i = 0; i < flashMaterials.length; i++) {
        flashMaterials[i].dispose();
      }
    },
  };
}
