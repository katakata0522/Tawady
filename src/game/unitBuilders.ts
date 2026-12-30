import * as THREE from 'three';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary } from './materials';
import { EnemyType, TowerType } from './types';

export interface TurretRig {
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

/**
 * Builds composite 8–14 part Defense Turret meshes using shared GeometryCache
 * (zero per-build BufferGeometry allocations).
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

  // Shared armored octagonal turntable pedestal
  const baseRing = new THREE.Mesh(geo.cylinder(1.18, 1.38, 0.46, 8), mats.gunmetal);
  baseRing.position.y = 0.23;
  root.add(baseRing);

  const strutGeo = geo.box(0.28, 0.44, 0.56);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const strut = new THREE.Mesh(strutGeo, mats.brushedSteel);
    strut.position.set(Math.cos(a) * 1.15, 0.22, Math.sin(a) * 1.15);
    strut.rotation.y = -a + Math.PI / 2;
    root.add(strut);
  }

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
    yawGroup.add(body);

    const roof = new THREE.Mesh(geo.box(1.16, 0.25, 1.36), mats.desertTanArmor);
    roof.position.set(0, 1.1, -0.15);
    yawGroup.add(roof);

    const drumGeo = geo.cylinder(0.36, 0.36, 0.85, 12, 0, Math.PI / 2);
    const drumL = new THREE.Mesh(drumGeo, mats.brassAccent);
    drumL.position.set(-0.92, 0.56, -0.2);
    const drumR = new THREE.Mesh(drumGeo, mats.brassAccent);
    drumR.position.set(0.92, 0.56, -0.2);
    yawGroup.add(drumL, drumR);

    const opticBase = new THREE.Mesh(geo.box(0.42, 0.34, 0.44), mats.gunmetal);
    opticBase.position.set(0.36, 1.36, 0.12);
    const opticLens = new THREE.Mesh(
      geo.cylinder(0.12, 0.12, 0.14, 10, Math.PI / 2),
      mats.opticGlass
    );
    opticLens.position.set(0.36, 1.36, 0.36);
    yawGroup.add(opticBase, opticLens);

    recoilGroup.position.set(0, 0.62, 0.72);
    spinGroup = new THREE.Group();
    const barrelGeo = geo.cylinder(0.055, 0.055, 1.78, 8, Math.PI / 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = new THREE.Mesh(barrelGeo, mats.gunmetal);
      b.position.set(Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0.82);
      spinGroup.add(b);
    }
    const clampGeo = geo.cylinder(0.24, 0.24, 0.14, 12, Math.PI / 2);
    const clamp1 = new THREE.Mesh(clampGeo, mats.brushedSteel);
    clamp1.position.z = 0.45;
    const clamp2 = new THREE.Mesh(clampGeo, mats.brushedSteel);
    clamp2.position.z = 1.48;
    spinGroup.add(clamp1, clamp2);

    recoilGroup.add(spinGroup);
    muzzlePoint.position.set(0, 0, 1.85);
    muzzleFlash.position.set(0, 0, 2.25);
    recoilGroup.add(muzzlePoint, muzzleFlash);
    yawGroup.add(recoilGroup);

    const skirtGeo = geo.box(0.16, 0.7, 1.56);
    const skirtL = new THREE.Mesh(skirtGeo, mats.brushedSteel);
    skirtL.position.set(-0.78, 0.52, -0.05);
    const skirtR = new THREE.Mesh(skirtGeo, mats.brushedSteel);
    skirtR.position.set(0.78, 0.52, -0.05);
    level2Parts.push(skirtL, skirtR);

    const podL = new THREE.Mesh(geo.box(0.36, 0.36, 0.85), mats.brassAccent);
    podL.position.set(-0.55, 1.38, -0.35);
    const collar = new THREE.Mesh(geo.torus(1.12, 0.08, 8, 8, Math.PI / 2), mats.brassAccent);
    collar.position.y = 0.45;
    level3Parts.push(podL, collar);
    root.add(collar);
    yawGroup.add(skirtL, skirtR, podL);
  } else if (type === 'howitzer') {
    const chassis = new THREE.Mesh(geo.box(1.76, 1.06, 1.96), mats.desertTanArmor);
    chassis.position.set(0, 0.56, -0.2);
    yawGroup.add(chassis);

    const shield = new THREE.Mesh(geo.box(1.88, 1.15, 0.22), mats.oliveArmor);
    shield.position.set(0, 0.76, 0.72);
    shield.rotation.x = -0.24;
    yawGroup.add(shield);

    const bustle = new THREE.Mesh(geo.box(1.46, 0.76, 0.76), mats.gunmetal);
    bustle.position.set(0, 0.72, -1.32);
    yawGroup.add(bustle);

    recoilGroup.position.set(0, 0.92, 0.4);
    recoilGroup.rotation.x = -0.28;

    const breech = new THREE.Mesh(geo.cylinder(0.34, 0.38, 1.1, 10, Math.PI / 2), mats.gunmetal);
    breech.position.z = 0.35;

    const tube = new THREE.Mesh(geo.cylinder(0.2, 0.28, 2.38, 12, Math.PI / 2), mats.brushedSteel);
    tube.position.z = 1.62;

    const brake = new THREE.Mesh(geo.box(0.56, 0.44, 0.52), mats.gunmetal);
    brake.position.z = 2.82;

    const hydGeo = geo.cylinder(0.09, 0.09, 1.25, 8, Math.PI / 2);
    const hydL = new THREE.Mesh(hydGeo, mats.copperCoil);
    hydL.position.set(-0.28, -0.22, 0.8);
    const hydR = new THREE.Mesh(hydGeo, mats.copperCoil);
    hydR.position.set(0.28, -0.22, 0.8);

    recoilGroup.add(breech, tube, brake, hydL, hydR);
    muzzlePoint.position.set(0, 0, 3.16);
    muzzleFlash.scale.set(1.6, 1.6, 1.6);
    muzzleFlash.position.set(0, 0, 3.55);
    recoilGroup.add(muzzlePoint, muzzleFlash);
    yawGroup.add(recoilGroup);

    const sideGeo = geo.box(0.22, 0.85, 1.65);
    const sideL = new THREE.Mesh(sideGeo, mats.hazardStripe);
    sideL.position.set(-0.98, 0.62, -0.15);
    const sideR = new THREE.Mesh(sideGeo, mats.hazardStripe);
    sideR.position.set(0.98, 0.62, -0.15);
    level2Parts.push(sideL, sideR);

    const radarBox = new THREE.Mesh(geo.box(0.65, 0.42, 0.8), mats.brassAccent);
    radarBox.position.set(0, 1.48, -0.5);
    const ring = new THREE.Mesh(geo.torus(1.24, 0.1, 8, 8, Math.PI / 2), mats.copperCoil);
    ring.position.y = 0.48;
    level3Parts.push(radarBox, ring);
    root.add(ring);
    yawGroup.add(sideL, sideR, radarBox);
  } else if (type === 'railgun') {
    const core = new THREE.Mesh(geo.box(1.28, 0.86, 1.92), mats.gunmetal);
    core.position.set(0, 0.56, -0.2);
    yawGroup.add(core);

    const shroud = new THREE.Mesh(geo.box(1.42, 0.48, 1.46), mats.brushedSteel);
    shroud.position.set(0, 0.88, -0.32);
    yawGroup.add(shroud);

    const finGeo = geo.box(1.08, 0.12, 0.65);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(finGeo, mats.copperCoil);
      fin.position.set(0, 0.45 + i * 0.22, -1.28);
      yawGroup.add(fin);
    }

    recoilGroup.position.set(0, 0.78, 0.5);
    const railGeo = geo.box(0.16, 0.28, 2.98);
    const railL = new THREE.Mesh(railGeo, mats.brushedSteel);
    railL.position.set(-0.26, 0, 1.45);
    const railR = new THREE.Mesh(railGeo, mats.brushedSteel);
    railR.position.set(0.26, 0, 1.45);

    const energyCore = new THREE.Mesh(geo.box(0.14, 0.12, 2.78), mats.railGlow);
    energyCore.position.set(0, 0, 1.4);

    const coilGeo = geo.box(0.76, 0.42, 0.16);
    for (let i = 0; i < 4; i++) {
      const coil = new THREE.Mesh(coilGeo, mats.copperCoil);
      coil.position.set(0, 0, 0.55 + i * 0.65);
      recoilGroup.add(coil);
    }

    recoilGroup.add(railL, railR, energyCore);
    muzzlePoint.position.set(0, 0, 3.0);
    muzzleFlash.material = mats.railGlow;
    muzzleFlash.position.set(0, 0, 3.35);
    recoilGroup.add(muzzlePoint, muzzleFlash);
    yawGroup.add(recoilGroup);

    const capGeo = geo.cylinder(0.22, 0.22, 1.1, 10, Math.PI / 2);
    const capL = new THREE.Mesh(capGeo, mats.railGlow);
    capL.position.set(-0.84, 0.62, -0.2);
    const capR = new THREE.Mesh(capGeo, mats.railGlow);
    capR.position.set(0.84, 0.62, -0.2);
    level2Parts.push(capL, capR);

    const mast = new THREE.Mesh(geo.box(0.32, 0.55, 0.82), mats.gunmetal);
    mast.position.set(0, 1.38, -0.35);
    const lens = new THREE.Mesh(geo.sphere(0.15, 10, 10), mats.railGlow);
    lens.position.set(0, 1.44, 0.1);
    level3Parts.push(mast, lens);
    yawGroup.add(capL, capR, mast, lens);
  } else {
    const corePillar = new THREE.Mesh(geo.cylinder(0.56, 0.78, 1.32, 8), mats.cryoBody);
    corePillar.position.y = 0.66;
    yawGroup.add(corePillar);

    const tankGeo = geo.cylinder(0.24, 0.24, 1.05, 10);
    const bandGeo = geo.cylinder(0.26, 0.26, 0.22, 10);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const tank = new THREE.Mesh(tankGeo, mats.brushedSteel);
      tank.position.set(Math.cos(a) * 0.82, 0.62, Math.sin(a) * 0.82);
      const band = new THREE.Mesh(bandGeo, mats.cryoGlow);
      band.position.copy(tank.position);
      yawGroup.add(tank, band);
    }

    spinGroup = new THREE.Group();
    spinGroup.position.y = 1.66;
    const crystal = new THREE.Mesh(geo.octahedron(0.46, 0), mats.cryoGlow);
    spinGroup.add(crystal);

    const emitterRing = new THREE.Mesh(geo.torus(0.88, 0.09, 8, 16, Math.PI / 2), mats.brushedSteel);
    spinGroup.add(emitterRing);

    const prongGeo = geo.box(0.14, 0.68, 0.26);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const prong = new THREE.Mesh(prongGeo, mats.cryoBody);
      prong.position.set(Math.cos(a) * 0.85, 0.05, Math.sin(a) * 0.85);
      prong.rotation.y = -a;
      prong.rotation.z = 0.28;
      spinGroup.add(prong);
    }

    recoilGroup.add(spinGroup);
    muzzlePoint.position.set(0, 1.68, 0);
    muzzleFlash.visible = false;
    yawGroup.add(recoilGroup, muzzlePoint);

    const ring2 = new THREE.Mesh(geo.torus(1.12, 0.08, 8, 16, Math.PI / 2), mats.cryoGlow);
    ring2.position.y = 1.2;
    level2Parts.push(ring2);

    const halo = new THREE.Mesh(geo.torus(0.62, 0.07, 8, 16, Math.PI / 2), mats.cryoGlow);
    halo.position.y = 2.38;
    level3Parts.push(halo);
    yawGroup.add(ring2, halo);
  }

  level2Parts.forEach((p) => (p.visible = false));
  level3Parts.forEach((p) => (p.visible = false));

  enableShadows(root, true, true);
  muzzleFlash.castShadow = false;

  return {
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
 * Builds a translucent hologram placement preview turret using shared geometries.
 */
export function createGhostTurretMesh(
  type: TowerType,
  mats: MaterialLibrary,
  geo: GeometryCache
): GhostRig {
  const rig = createTurretMesh(type, mats, geo);
  const meshes: THREE.Mesh[] = [];
  rig.root.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh) {
      m.material = mats.ghostValid;
      m.castShadow = false;
      m.receiveShadow = false;
      m.renderOrder = 11;
      meshes.push(m);
    }
  });
  return { root: rig.root, meshes, currentValid: true };
}

export function syncTurretLevelVisuals(rig: TurretRig, level: 1 | 2 | 3): void {
  rig.level2Parts.forEach((p) => (p.visible = level >= 2));
  rig.level3Parts.forEach((p) => (p.visible = level >= 3));
}

/**
 * Builds composite 6–12 part realistic Enemy Vehicles using shared GeometryCache.
 * Only isolated per-vehicle hit-flash materials are cloned and cleanly disposed on unit death.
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
    const hood = new THREE.Mesh(geo.box(1.02, 0.28, 0.85), trimMat);
    hood.position.set(0, 0.68, 0.56);
    hood.rotation.x = 0.16;

    const cab = new THREE.Mesh(geo.box(0.96, 0.54, 0.92), mats.gunmetal);
    cab.position.set(0, 0.9, -0.15);
    const windshield = new THREE.Mesh(geo.box(0.88, 0.34, 0.12), mats.opticGlass);
    windshield.position.set(0, 0.92, 0.32);
    windshield.rotation.x = -0.3;

    const hlGeo = geo.box(0.22, 0.14, 0.08);
    const hl1 = new THREE.Mesh(hlGeo, mats.headlightGlow);
    hl1.position.set(-0.34, 0.55, 1.13);
    const hl2 = new THREE.Mesh(hlGeo, mats.headlightGlow);
    hl2.position.set(0.34, 0.55, 1.13);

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

    bodyGroup.add(chassis, hood, cab, windshield, hl1, hl2);
  } else if (type === 'apc') {
    shadowRadius = 1.8;
    const hullMat = cloneFlashMat(mats.enemyApcHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const lowerHull = new THREE.Mesh(geo.box(1.62, 0.65, 3.06), hullMat);
    lowerHull.position.set(0, 0.66, 0);

    const upperDeck = new THREE.Mesh(geo.box(1.42, 0.44, 2.56), hullMat);
    upperDeck.position.set(0, 1.14, -0.1);

    const glacis = new THREE.Mesh(geo.box(1.5, 0.48, 0.72), trimMat);
    glacis.position.set(0, 0.96, 1.24);
    glacis.rotation.x = 0.55;

    const turret = new THREE.Group();
    turret.position.set(0, 1.46, 0.12);
    const tHead = new THREE.Mesh(geo.box(0.66, 0.36, 0.76), mats.gunmetal);
    const tBarrel = new THREE.Mesh(geo.cylinder(0.06, 0.07, 1.1, 8, Math.PI / 2), mats.brushedSteel);
    tBarrel.position.set(0, 0.04, 0.72);
    turret.add(tHead, tBarrel);
    turretOrArray = turret;

    const wheelGeo = geo.cylinder(0.42, 0.42, 0.3, 10, 0, Math.PI / 2);
    [-1.02, 0, 1.02].forEach((wz) => {
      [-0.86, 0.86].forEach((wx) => {
        const w = new THREE.Mesh(wheelGeo, mats.rubberTire);
        w.position.set(wx, 0.42, wz);
        wheels.push(w);
        bodyGroup.add(w);
      });
    });

    const hlGeo = geo.box(0.26, 0.14, 0.1);
    const hl1 = new THREE.Mesh(hlGeo, mats.headlightGlow);
    hl1.position.set(-0.5, 0.84, 1.54);
    const hl2 = new THREE.Mesh(hlGeo, mats.headlightGlow);
    hl2.position.set(0.5, 0.84, 1.54);

    bodyGroup.add(lowerHull, upperDeck, glacis, turret, hl1, hl2);
  } else if (type === 'tank') {
    shadowRadius = 2.35;
    const hullMat = cloneFlashMat(mats.enemyTankHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const trackGeo = geo.box(0.62, 0.72, 3.76);
    const trackL = new THREE.Mesh(trackGeo, mats.trackMetal);
    trackL.position.set(-1.08, 0.38, 0);
    const trackR = new THREE.Mesh(trackGeo, mats.trackMetal);
    trackR.position.set(1.08, 0.38, 0);

    const hull = new THREE.Mesh(geo.box(1.92, 0.74, 3.46), hullMat);
    hull.position.set(0, 0.74, 0);

    const skirtGeo = geo.box(0.14, 0.56, 3.4);
    const skirtL = new THREE.Mesh(skirtGeo, trimMat);
    skirtL.position.set(-1.42, 0.62, 0);
    const skirtR = new THREE.Mesh(skirtGeo, trimMat);
    skirtR.position.set(1.42, 0.62, 0);

    const engineDeck = new THREE.Mesh(geo.box(1.5, 0.24, 1.0), mats.gunmetal);
    engineDeck.position.set(0, 1.18, -1.05);

    const turret = new THREE.Group();
    turret.position.set(0, 1.38, 0.18);
    const tBody = new THREE.Mesh(geo.box(1.62, 0.62, 2.02), hullMat);
    const tBustle = new THREE.Mesh(geo.box(1.38, 0.45, 0.65), trimMat);
    tBustle.position.set(0, 0.08, -1.2);
    const cupola = new THREE.Mesh(geo.cylinder(0.32, 0.36, 0.26, 8), mats.gunmetal);
    cupola.position.set(-0.36, 0.42, -0.2);

    const cannon = new THREE.Mesh(geo.cylinder(0.11, 0.15, 2.66, 10, Math.PI / 2), mats.brushedSteel);
    cannon.position.set(0, 0.05, 1.9);
    const extractor = new THREE.Mesh(geo.cylinder(0.17, 0.17, 0.55, 10, Math.PI / 2), mats.gunmetal);
    extractor.position.set(0, 0.05, 1.75);

    turret.add(tBody, tBustle, cupola, cannon, extractor);
    turretOrArray = turret;

    bodyGroup.add(trackL, trackR, hull, skirtL, skirtR, engineDeck, turret);
  } else {
    shadowRadius = 1.95;
    const hullMat = cloneFlashMat(mats.enemyAegisHull);
    const trimMat = cloneFlashMat(mats.enemyCrimsonTrim);

    const mainHull = new THREE.Mesh(geo.cylinder(1.25, 1.55, 0.66, 6), hullMat);
    mainHull.position.set(0, 0.72, 0);

    const prow = new THREE.Mesh(geo.box(1.1, 0.42, 1.1), trimMat);
    prow.position.set(0, 0.75, 1.15);

    const podGeo = geo.cylinder(0.28, 0.36, 0.52, 8);
    const glowGeo = geo.cylinder(0.22, 0.22, 0.1, 8);
    const podCoords: Array<[number, number]> = [
      [-1.35, 0.75],
      [1.35, 0.75],
      [-1.35, -0.75],
      [1.35, -0.75],
    ];
    for (const [px, pz] of podCoords) {
      const pod = new THREE.Mesh(podGeo, mats.gunmetal);
      pod.position.set(px, 0.48, pz);
      const glow = new THREE.Mesh(glowGeo, mats.beaconCyan);
      glow.position.set(px, 0.22, pz);
      bodyGroup.add(pod, glow);
    }

    const projector = new THREE.Group();
    projector.position.set(0, 1.38, -0.05);
    const ring = new THREE.Mesh(geo.torus(0.62, 0.09, 8, 6, Math.PI / 2), mats.brushedSteel);
    const core = new THREE.Mesh(geo.octahedron(0.35, 0), mats.beaconCyan);
    projector.add(ring, core);
    turretOrArray = projector;

    bodyGroup.add(mainHull, prow, projector);
  }

  const shadow = new THREE.Mesh(
    geo.circle(shadowRadius, 16, -Math.PI / 2),
    mats.contactShadow
  );
  shadow.position.y = 0.075;
  root.add(shadow);

  const shieldMesh = new THREE.Mesh(
    geo.sphere(shadowRadius * 1.05, 16, 12),
    mats.aegisDome
  );
  shieldMesh.position.y = 0.85;
  shieldMesh.scale.set(1, 0.72, 1.2);
  shieldMesh.visible = type === 'aegis';
  shieldMesh.renderOrder = 6;
  bodyGroup.add(shieldMesh);

  const frostMesh = new THREE.Mesh(
    geo.ring(shadowRadius * 0.82, shadowRadius * 1.08, 18, -Math.PI / 2),
    mats.cryoGlow
  );
  frostMesh.position.y = 0.11;
  frostMesh.visible = false;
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
