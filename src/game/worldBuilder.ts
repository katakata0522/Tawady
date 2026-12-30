import * as THREE from 'three';
import { BUILD_PADS, ROAD_WIDTH } from './config';
import { mergeTransformedGeometries } from './geometryCache';
import { MaterialLibrary, createPadStencilTexture } from './materials';
import {
  PathSample,
  RoadPath,
  computeGroundDistanceToRoad,
  groundHeightAt,
  groundHeightWithRoadDist,
  sampleRoadPath,
  sampleRoadPathInto,
} from './rules';

export interface PadVisual {
  padId: string;
  group: THREE.Group;
  hitbox: THREE.Mesh;
  rimMaterial: THREE.MeshStandardMaterial;
  worldPos: THREE.Vector3;
}

export interface WorldHandles {
  pads: PadVisual[];
  radarDish: THREE.Group;
  citadelShield: THREE.Mesh;
  dispose: () => void;
}

function enableShadows(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function freezeStatic(obj: THREE.Object3D): void {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
  obj.traverse((child) => {
    child.updateMatrix();
    child.matrixAutoUpdate = false;
  });
}

/**
 * Merges static sibling meshes that share the same material inside a group into a single
 * draw call per material, preserving exact local transforms and shadow settings.
 */
function mergeGroupByMaterial(
  group: THREE.Group,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T
): void {
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  const children = group.children.slice();
  for (let i = 0; i < children.length; i++) {
    const m = children[i] as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) continue;
    let bucket = byMat.get(m.material);
    if (!bucket) {
      bucket = [];
      byMat.set(m.material, bucket);
    }
    bucket.push(m);
  }

  for (const [mat, meshes] of byMat.entries()) {
    if (meshes.length < 2) continue;
    const parts: Array<{ geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i];
      m.updateMatrix();
      parts.push({ geometry: m.geometry, matrix: m.matrix.clone() });
      group.remove(m);
    }
    const mergedGeo = trackGeo(mergeTransformedGeometries(parts));
    const mergedMesh = new THREE.Mesh(mergedGeo, mat);
    group.add(mergedMesh);
  }
}

/**
 * Builds the realistic highland canyon battlefield with aggressive static batching:
 * - Sculpted 180x180m terrain with vertex-colored ambient occlusion & cliff stratification
 * - Weathered military asphalt S-curve convoy road with curbs, instanced dashes & reflector posts
 * - Fortified NW Canyon Gate & SE Command Citadel (static matrices frozen)
 * - 12 Reinforced tactical concrete pads (instanced plinths & bollards: saves 58 draw calls)
 * - Instanced stratified rocks, 3-tier arid highland pines, sandbags & supply crates
 */
export function buildCanyonWorld(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  path: RoadPath
): WorldHandles {
  const worldRoot = new THREE.Group();
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];
  const disposableTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // 1. Extended Canyon Terrain with Vertex Color Ambient Occlusion & Sandstone Cliff Tinting
  const terrainSize = 180;
  const terrainSegs = 88;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colorArr = new Float32Array(posAttr.count * 3);
  const tmpColor = new THREE.Color();

  const roadMinX = path.minX - 6.0;
  const roadMaxX = path.maxX + 6.0;
  const roadMinZ = path.minZ - 6.0;
  const roadMaxZ = path.maxZ + 6.0;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const inRoadAabb = x >= roadMinX && x <= roadMaxX && z >= roadMinZ && z <= roadMaxZ;
    const roadDist = inRoadAabb ? computeGroundDistanceToRoad(x, z, path) : Infinity;
    const y = groundHeightWithRoadDist(x, z, roadDist);
    posAttr.setY(i, y);

    if (y > 2.2) {
      const cliffT = Math.min(1, (y - 2.2) / 10);
      tmpColor.setRGB(0.92 + cliffT * 0.08, 0.78 + cliffT * 0.05, 0.66 - cliffT * 0.08);
    } else if (roadDist < 5.8) {
      const ao = 0.72 + Math.min(1, Math.max(0, (roadDist - 2.4) / 3.4)) * 0.24;
      tmpColor.setRGB(ao * 0.96, ao * 0.92, ao * 0.87);
    } else {
      const variation = 0.92 + Math.sin(x * 0.13 + z * 0.09) * 0.06;
      tmpColor.setRGB(variation * 0.98, variation * 0.94, variation * 0.88);
    }
    colorArr[i * 3] = tmpColor.r;
    colorArr[i * 3 + 1] = tmpColor.g;
    colorArr[i * 3 + 2] = tmpColor.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArr, 3));
  terrainGeo.computeVertexNormals();

  const terrainMesh = new THREE.Mesh(terrainGeo, mats.ground);
  terrainMesh.receiveShadow = true;
  freezeStatic(terrainMesh);
  worldRoot.add(terrainMesh);

  // 2. Crisp Weathered Asphalt Convoy Road + Raised Curbs + Dashed Tactical Centerline
  const roadSamples = 148;
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  const curbVerts: number[] = [];
  const curbIndices: number[] = [];

  const halfW = ROAD_WIDTH * 0.5;
  const curbOuter = halfW + 0.54;

  const scratchRoadSample: PathSample = {
    x: 0,
    z: 0,
    tx: 0,
    tz: 1,
    nx: -1,
    nz: 0,
    heading: 0,
  };
  for (let i = 0; i <= roadSamples; i++) {
    const dist = (i / roadSamples) * path.totalLength;
    const s = sampleRoadPathInto(path, dist, scratchRoadSample);
    const yRoad = 0.095;
    const lx = s.x - s.nx * halfW;
    const lz = s.z - s.nz * halfW;
    const rx = s.x + s.nx * halfW;
    const rz = s.z + s.nz * halfW;

    roadVerts.push(lx, yRoad, lz, rx, yRoad, rz);
    const vCoord = dist / ROAD_WIDTH;
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < roadSamples) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      roadIndices.push(a, b, c, b, d, c);
    }

    const olx = s.x - s.nx * curbOuter;
    const olz = s.z - s.nz * curbOuter;
    const orx = s.x + s.nx * curbOuter;
    const orz = s.z + s.nz * curbOuter;

    curbVerts.push(olx, -0.08, olz, lx, 0.21, lz, rx, 0.21, rz, orx, -0.08, orz);
    if (i < roadSamples) {
      const base = i * 4;
      const next = base + 4;
      curbIndices.push(base, base + 1, next, base + 1, next + 1, next);
      curbIndices.push(base + 2, base + 3, next + 2, base + 3, next + 3, next + 2);
    }
  }

  const roadGeo = trackGeo(new THREE.BufferGeometry());
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(roadGeo, mats.road);
  roadMesh.receiveShadow = true;
  freezeStatic(roadMesh);
  worldRoot.add(roadMesh);

  const curbGeo = trackGeo(new THREE.BufferGeometry());
  curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
  curbGeo.setIndex(curbIndices);
  curbGeo.computeVertexNormals();
  const curbMesh = new THREE.Mesh(curbGeo, mats.roadCurb);
  curbMesh.receiveShadow = true;
  curbMesh.castShadow = true;
  freezeStatic(curbMesh);
  worldRoot.add(curbMesh);

  // Instanced faded ochre convoy centerline dashes
  const dashGeo = trackGeo(new THREE.PlaneGeometry(0.18, 1.55));
  dashGeo.rotateX(-Math.PI / 2);
  const dashMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc29e56,
      roughness: 0.9,
      metalness: 0.0,
      transparent: true,
      opacity: 0.62,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const dashStep = 3.6;
  const dashCount = Math.floor((path.totalLength - 4) / dashStep);
  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, Math.max(1, dashCount));
  const dummy = new THREE.Object3D();
  let dashIdx = 0;
  for (let d = 2.5; d < path.totalLength - 2.5 && dashIdx < dashCount; d += dashStep) {
    const s = sampleRoadPathInto(path, d, scratchRoadSample);
    dummy.position.set(s.x, 0.118, s.z);
    dummy.rotation.set(0, s.heading, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(dashIdx++, dummy.matrix);
  }
  dashInst.count = dashIdx;
  dashInst.instanceMatrix.needsUpdate = true;
  dashInst.computeBoundingSphere();
  freezeStatic(dashInst);
  worldRoot.add(dashInst);

  // Instanced military roadside reflector posts
  const postGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.65, 0.14));
  const capGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.16));
  const postStep = 10.5;
  const postCount = Math.floor((path.totalLength - 8) / postStep) * 2;
  const postInst = new THREE.InstancedMesh(postGeo, mats.gunmetal, Math.max(1, postCount));
  const capInst = new THREE.InstancedMesh(capGeo, mats.beaconAmber, Math.max(1, postCount));
  let pIdx = 0;
  for (let d = 5; d < path.totalLength - 5 && pIdx + 1 < postCount; d += postStep) {
    const s = sampleRoadPathInto(path, d, scratchRoadSample);
    for (const side of [-1, 1]) {
      const px = s.x + s.nx * side * (curbOuter + 0.28);
      const pz = s.z + s.nz * side * (curbOuter + 0.28);
      const py = Math.max(0.05, groundHeightAt(px, pz, path));
      dummy.position.set(px, py + 0.32, pz);
      dummy.rotation.set(0, s.heading, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx, dummy.matrix);
      dummy.position.set(px, py + 0.64, pz);
      dummy.updateMatrix();
      capInst.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
  }
  postInst.count = pIdx;
  capInst.count = pIdx;
  postInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  capInst.computeBoundingSphere();
  freezeStatic(postInst);
  freezeStatic(capInst);
  worldRoot.add(postInst, capInst);

  // 3. North-West Enemy Spawn Canyon Gate
  const spawnSample = sampleRoadPath(path, 0.5);
  const spawnGate = new THREE.Group();
  spawnGate.position.set(spawnSample.x, 0, spawnSample.z);
  spawnGate.rotation.y = spawnSample.heading;

  const pillarGeo = trackGeo(new THREE.BoxGeometry(2.2, 4.6, 3.0));
  const leftPillar = new THREE.Mesh(pillarGeo, mats.concrete);
  leftPillar.position.set(-3.7, 2.3, 0);
  const rightPillar = new THREE.Mesh(pillarGeo, mats.concrete);
  rightPillar.position.set(3.7, 2.3, 0);

  const buttressGeo = trackGeo(new THREE.BoxGeometry(1.1, 3.2, 1.4));
  const butL = new THREE.Mesh(buttressGeo, mats.darkConcrete);
  butL.position.set(-4.9, 1.4, 0);
  butL.rotation.z = -0.26;
  const butR = new THREE.Mesh(buttressGeo, mats.darkConcrete);
  butR.position.set(4.9, 1.4, 0);
  butR.rotation.z = 0.26;

  const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.0, 1.35, 2.6)), mats.darkConcrete);
  lintel.position.set(0, 4.65, 0);

  const gateStripe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 0.44, 2.68)), mats.hazardStripe);
  gateStripe.position.set(0, 4.22, 0);

  const topGirder = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 0.35, 0.42)), mats.gunmetal);
  topGirder.position.set(0, 5.48, 0.85);

  const beaconGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.3, 0.48, 10));
  const leftBeacon = new THREE.Mesh(beaconGeo, mats.beaconRed);
  leftBeacon.position.set(-3.7, 5.05, 0.85);
  const rightBeacon = new THREE.Mesh(beaconGeo, mats.beaconRed);
  rightBeacon.position.set(3.7, 5.05, 0.85);

  const barrierGeo = trackGeo(new THREE.BoxGeometry(2.5, 1.15, 0.72));
  const b1 = new THREE.Mesh(barrierGeo, mats.concrete);
  b1.position.set(-4.4, 0.58, 2.5);
  b1.rotation.y = 0.25;
  const b2 = new THREE.Mesh(barrierGeo, mats.concrete);
  b2.position.set(4.4, 0.58, 2.5);
  b2.rotation.y = -0.25;

  spawnGate.add(
    leftPillar,
    rightPillar,
    butL,
    butR,
    lintel,
    gateStripe,
    topGirder,
    leftBeacon,
    rightBeacon,
    b1,
    b2
  );
  mergeGroupByMaterial(spawnGate, trackGeo);
  enableShadows(spawnGate, true, true);
  freezeStatic(spawnGate);
  worldRoot.add(spawnGate);

  // 4. South-East Command Citadel (Static bunker + dynamic radarDish landmark)
  const endSample = sampleRoadPath(path, path.totalLength);
  const citadel = new THREE.Group();
  citadel.position.set(endSample.x + 2.8, 0, endSample.z);

  const citadelStatic = new THREE.Group();
  const basePlinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(6.0, 6.9, 1.5, 8)),
    mats.darkConcrete
  );
  basePlinth.position.y = 0.75;

  const mainBunker = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.4, 3.8, 7.8)), mats.concrete);
  mainBunker.position.set(0.5, 3.25, 0);

  const cButGeo = trackGeo(new THREE.BoxGeometry(1.3, 4.1, 1.3));
  for (const [bx, bz] of [
    [-3.1, -3.7],
    [-3.1, 3.7],
    [4.1, -3.7],
    [4.1, 3.7],
  ] as const) {
    const col = new THREE.Mesh(cButGeo, mats.darkConcrete);
    col.position.set(bx, 2.8, bz);
    citadelStatic.add(col);
  }

  const upperDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.6, 1.65, 5.8)), mats.darkConcrete);
  upperDeck.position.set(0.7, 5.8, 0);

  const helipad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.5, 3.5)), mats.helipadMark);
  helipad.rotation.x = -Math.PI / 2;
  helipad.position.set(0.6, 6.66, -0.35);

  const visorFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 1.35, 4.6)), mats.gunmetal);
  visorFrame.position.set(-2.95, 3.75, 0);
  const visorGlass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.84, 4.0)), mats.opticGlass);
  visorGlass.position.set(-3.38, 3.8, 0);

  const apron = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.9, 0.32, 5.2)), mats.hazardStripe);
  apron.position.set(-4.35, 0.22, 0);

  const mastBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.44, 0.78, 5.0, 8)), mats.gunmetal);
  mastBase.position.set(2.0, 8.85, -1.6);

  const mastSpire = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.08, 0.22, 3.6, 8)),
    mats.brushedSteel
  );
  mastSpire.position.set(2.0, 12.6, -1.6);

  const spireBeacon = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 12, 12)), mats.beaconCyan);
  spireBeacon.position.set(2.0, 14.45, -1.6);

  citadelStatic.add(
    basePlinth,
    mainBunker,
    upperDeck,
    helipad,
    visorFrame,
    visorGlass,
    apron,
    mastBase,
    mastSpire,
    spireBeacon
  );
  mergeGroupByMaterial(citadelStatic, trackGeo);
  enableShadows(citadelStatic, true, true);
  freezeStatic(citadelStatic);

  // Rotating Radar Dish Assembly (dynamic)
  const radarDish = new THREE.Group();
  radarDish.position.set(-0.5, 7.65, 1.4);
  const radarStem = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.26, 0.34, 2.2, 8)), mats.gunmetal);
  const dishBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.26, 1.4, 3.5)), mats.brushedSteel);
  dishBack.position.set(0.18, 1.15, 0);
  const dishBar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 3.7, 8)), mats.brassAccent);
  dishBar.rotation.x = Math.PI / 2;
  dishBar.position.set(0.48, 1.15, 0);
  radarDish.add(radarStem, dishBack, dishBar);
  enableShadows(radarDish, true, true);

  const citadelShield = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(6.6, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.52)),
    mats.aegisDome
  );
  citadelShield.position.set(0.4, 0.65, 0);
  citadelShield.renderOrder = 5;
  citadelShield.castShadow = false;
  citadelShield.receiveShadow = false;
  freezeStatic(citadelShield);

  citadel.add(citadelStatic, radarDish, citadelShield);
  citadel.updateMatrix();
  citadel.matrixAutoUpdate = false;
  worldRoot.add(citadel);

  // 5. 12 Reinforced Tactical Gun Emplacement Pads (Instanced plinths + bollards save 58 draw calls)
  const pads: PadVisual[] = [];
  const padPlinthGeo = trackGeo(new THREE.CylinderGeometry(2.15, 2.58, 0.95, 8));
  const padRimGeo = trackGeo(new THREE.TorusGeometry(1.94, 0.088, 8, 8));
  padRimGeo.rotateX(Math.PI / 2);
  padRimGeo.rotateY(Math.PI / 8);
  const padPlateGeo = trackGeo(new THREE.CylinderGeometry(1.78, 1.78, 0.08, 8));
  const padHitboxGeo = trackGeo(new THREE.CylinderGeometry(2.55, 2.55, 1.65, 8));
  const bollardGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.28, 0.32));
  const sharedHitboxMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));

  const padPlinthInst = new THREE.InstancedMesh(padPlinthGeo, mats.concrete, BUILD_PADS.length);
  padPlinthInst.castShadow = true;
  padPlinthInst.receiveShadow = true;

  const bollardInst = new THREE.InstancedMesh(bollardGeo, mats.darkConcrete, BUILD_PADS.length * 4);
  bollardInst.castShadow = true;

  let bollardIdx = 0;
  for (let i = 0; i < BUILD_PADS.length; i++) {
    const def = BUILD_PADS[i];
    const gY = groundHeightAt(def.x, def.z, path);
    const padY = Math.max(gY, 0.16) + def.elevation;

    // Instanced concrete plinth
    dummy.position.set(def.x, padY - 0.47, def.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    padPlinthInst.setMatrixAt(i, dummy.matrix);

    // Instanced corner bollards (4 per pad)
    for (let k = 0; k < 4; k++) {
      const ang = (k * Math.PI) / 2 + Math.PI / 4;
      dummy.position.set(def.x + Math.cos(ang) * 1.98, padY + 0.14, def.z + Math.sin(ang) * 1.98);
      dummy.rotation.set(0, ang, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardInst.setMatrixAt(bollardIdx++, dummy.matrix);
    }

    const group = new THREE.Group();
    group.position.set(def.x, padY, def.z);

    const stencilTex = createPadStencilTexture(def.label);
    disposableTex.push(stencilTex);
    const plateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: stencilTex,
        roughness: 0.58,
        metalness: 0.32,
      })
    );
    const plate = new THREE.Mesh(padPlateGeo, plateMat);
    plate.position.y = 0.04;
    plate.rotation.y = Math.PI / 2;
    plate.receiveShadow = true;

    const rimMaterial = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x64748b,
        emissive: 0xc8953b,
        emissiveIntensity: 0.4,
        roughness: 0.32,
        metalness: 0.7,
      })
    );
    const rim = new THREE.Mesh(padRimGeo, rimMaterial);
    rim.position.y = 0.095;

    const hitbox = new THREE.Mesh(padHitboxGeo, sharedHitboxMat);
    hitbox.position.y = 0.48;
    hitbox.userData.padId = def.id;

    group.add(plate, rim, hitbox);
    freezeStatic(group);
    worldRoot.add(group);

    pads.push({
      padId: def.id,
      group,
      hitbox,
      rimMaterial,
      worldPos: new THREE.Vector3(def.x, padY + 0.08, def.z),
    });
  }
  padPlinthInst.instanceMatrix.needsUpdate = true;
  padPlinthInst.computeBoundingSphere();
  bollardInst.instanceMatrix.needsUpdate = true;
  bollardInst.computeBoundingSphere();
  freezeStatic(padPlinthInst);
  freezeStatic(bollardInst);
  worldRoot.add(padPlinthInst, bollardInst);

  // 6. Instanced Stratified Basalt & Sandstone Rock Outcrops
  const rockGeo = trackGeo(new THREE.DodecahedronGeometry(1.45, 1));
  const rockPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rockPos.count; i++) {
    const vx = rockPos.getX(i);
    const vy = rockPos.getY(i);
    const vz = rockPos.getZ(i);
    const n = 0.8 + 0.36 * Math.sin(vx * 2.2 + vz * 1.8 + vy * 2.6);
    const yScaled = vy > 0.65 ? vy * 0.68 : vy * 0.78;
    rockPos.setXYZ(i, vx * n, yScaled * n, vz * n);
  }
  rockGeo.computeVertexNormals();

  const rockCoords: Array<{ x: number; z: number; roadDist: number; s: number; ry: number }> = [];
  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 145; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 24 + rand() * 48;
    const x = Math.cos(angle) * radius * 1.15;
    const z = Math.sin(angle) * radius * 0.92;
    const roadDist = computeGroundDistanceToRoad(x, z, path);
    if (roadDist < 5.6) continue;
    let nearPad = false;
    for (const p of BUILD_PADS) {
      if (Math.hypot(x - p.x, z - p.z) < 6.8) {
        nearPad = true;
        break;
      }
    }
    if (nearPad || Math.hypot(x - (endSample.x + 2.8), z - endSample.z) < 9.8) continue;
    rockCoords.push({ x, z, roadDist, s: 0.75 + rand() * 2.65, ry: rand() * Math.PI * 2 });
  }

  const rockInst = new THREE.InstancedMesh(rockGeo, mats.rock, rockCoords.length);
  rockInst.castShadow = true;
  rockInst.receiveShadow = true;
  const tint = new THREE.Color();
  rockCoords.forEach((rc, idx) => {
    const y = groundHeightWithRoadDist(rc.x, rc.z, rc.roadDist);
    dummy.position.set(rc.x, y + rc.s * 0.28, rc.z);
    dummy.rotation.set((rand() - 0.5) * 0.22, rc.ry, (rand() - 0.5) * 0.22);
    dummy.scale.set(
      rc.s * (0.9 + rand() * 0.35),
      rc.s * (0.68 + rand() * 0.55),
      rc.s * (0.9 + rand() * 0.35)
    );
    dummy.updateMatrix();
    rockInst.setMatrixAt(idx, dummy.matrix);
    tint.setHSL(0.065 + (rand() - 0.5) * 0.025, 0.2 + rand() * 0.12, 0.68 + rand() * 0.24);
    rockInst.setColorAt(idx, tint);
  });
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  freezeStatic(rockInst);
  worldRoot.add(rockInst);

  // 7. Instanced 3-Tier Arid Highland Pine Trees
  const treeCoords: Array<{ x: number; z: number; roadDist: number; s: number; ry: number; tilt: number }> = [];
  for (let i = 0; i < 66; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 18 + rand() * 38;
    const x = Math.cos(angle) * radius * 1.1;
    const z = Math.sin(angle) * radius * 0.88;
    const roadDist = computeGroundDistanceToRoad(x, z, path);
    if (roadDist < 5.5) continue;
    let blocked = false;
    for (const p of BUILD_PADS) {
      if (Math.hypot(x - p.x, z - p.z) < 4.6) {
        blocked = true;
        break;
      }
    }
    if (
      blocked ||
      Math.hypot(x - (endSample.x + 2.8), z - endSample.z) < 9.8 ||
      Math.hypot(x - spawnSample.x, z - spawnSample.z) < 9.0
    ) {
      continue;
    }
    treeCoords.push({
      x,
      z,
      roadDist,
      s: 0.78 + rand() * 0.58,
      ry: rand() * Math.PI * 2,
      tilt: (rand() - 0.5) * 0.09,
    });
  }

  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.26, 2.0, 7));
  const crown1Geo = trackGeo(new THREE.ConeGeometry(1.45, 2.1, 7));
  const crown2Geo = trackGeo(new THREE.ConeGeometry(1.12, 2.0, 7));
  const crown3Geo = trackGeo(new THREE.ConeGeometry(0.72, 1.75, 7));

  const trunkInst = new THREE.InstancedMesh(trunkGeo, mats.pineWood, treeCoords.length);
  const crown1Inst = new THREE.InstancedMesh(crown1Geo, mats.pineFoliage, treeCoords.length);
  const crown2Inst = new THREE.InstancedMesh(crown2Geo, mats.pineFoliage, treeCoords.length);
  const crown3Inst = new THREE.InstancedMesh(crown3Geo, mats.pineFoliage, treeCoords.length);
  [trunkInst, crown1Inst, crown2Inst, crown3Inst].forEach((m) => {
    m.castShadow = true;
    m.receiveShadow = true;
  });

  treeCoords.forEach((tc, idx) => {
    const y = groundHeightWithRoadDist(tc.x, tc.z, tc.roadDist);
    dummy.rotation.set(tc.tilt, tc.ry, tc.tilt * 0.7);
    dummy.scale.set(tc.s, tc.s, tc.s);

    dummy.position.set(tc.x, y + 0.9 * tc.s, tc.z);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tc.x, y + 2.15 * tc.s, tc.z);
    dummy.updateMatrix();
    crown1Inst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tc.x, y + 3.25 * tc.s, tc.z);
    dummy.rotation.y = tc.ry + 0.45;
    dummy.updateMatrix();
    crown2Inst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(tc.x, y + 4.3 * tc.s, tc.z);
    dummy.rotation.y = tc.ry + 0.9;
    dummy.updateMatrix();
    crown3Inst.setMatrixAt(idx, dummy.matrix);

    tint.setHSL(0.27 + (rand() - 0.5) * 0.04, 0.24 + rand() * 0.08, 0.22 + rand() * 0.1);
    crown1Inst.setColorAt(idx, tint);
    tint.offsetHSL(0.01, 0.02, 0.03);
    crown2Inst.setColorAt(idx, tint);
    tint.offsetHSL(0.01, 0.02, 0.04);
    crown3Inst.setColorAt(idx, tint);
  });

  [trunkInst, crown1Inst, crown2Inst, crown3Inst].forEach((inst) => {
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    freezeStatic(inst);
    worldRoot.add(inst);
  });

  // 8. Instanced Tactical Sandbag Clusters & Supply Crates (2 draw calls instead of 24)
  const bagGeo = trackGeo(new THREE.CapsuleGeometry(0.24, 0.52, 4, 6));
  bagGeo.rotateZ(Math.PI / 2);
  const crateGeo = trackGeo(new THREE.BoxGeometry(0.85, 0.65, 0.62));
  const sandbagClusters: Array<[number, number, number]> = [
    [-13.5, -13.6, 0.2],
    [13.5, -12.8, -0.7],
    [-12.2, 6.2, 0.45],
    [15.8, 12.6, 0.1],
  ];

  const sandbagInst = new THREE.InstancedMesh(bagGeo, mats.sandbag, sandbagClusters.length * 5);
  sandbagInst.castShadow = true;
  sandbagInst.receiveShadow = true;
  const crateInst = new THREE.InstancedMesh(crateGeo, mats.oliveArmor, sandbagClusters.length);
  crateInst.castShadow = true;
  crateInst.receiveShadow = true;

  let bagIdx = 0;
  sandbagClusters.forEach(([cx, cz, rot], clusterIdx) => {
    const gy = groundHeightAt(cx, cz, path);
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 3 - row; col++) {
        const lx = (col - (2 - row) * 0.5) * 0.78;
        const ly = 0.2 + row * 0.34;
        dummy.position.set(cx + lx * cosR, gy + ly, cz - lx * sinR);
        dummy.rotation.set(0, rot, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        sandbagInst.setMatrixAt(bagIdx++, dummy.matrix);
      }
    }

    // Supply crate offset (1.5, 0.33, -0.2) rotated by cluster yaw
    const crateX = 1.5;
    const crateZ = -0.2;
    dummy.position.set(
      cx + crateX * cosR + crateZ * sinR,
      gy + 0.33,
      cz - crateX * sinR + crateZ * cosR
    );
    dummy.rotation.set(0, rot + 0.35, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    crateInst.setMatrixAt(clusterIdx, dummy.matrix);
  });

  sandbagInst.instanceMatrix.needsUpdate = true;
  sandbagInst.computeBoundingSphere();
  crateInst.instanceMatrix.needsUpdate = true;
  crateInst.computeBoundingSphere();
  freezeStatic(sandbagInst);
  freezeStatic(crateInst);
  worldRoot.add(sandbagInst, crateInst);

  scene.add(worldRoot);

  return {
    pads,
    radarDish,
    citadelShield,
    dispose: () => {
      scene.remove(worldRoot);
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTex.forEach((t) => t.dispose());
    },
  };
}
