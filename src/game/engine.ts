import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { TacticalAudio } from './audio';
import { CameraRig } from './cameraRig';
import { MAX_BASE_HP, WAVES } from './config';
import { EnemyRigPool } from './enemyPool';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary, createMaterialLibrary } from './materials';
import { PlacementOverlay } from './placementOverlay';
import { buildRoadPath, getEffectiveEnemySpeed, getTowerStats } from './rules';
import { GameSimulation, MuzzlePos } from './simulation';
import { loadRecords, saveRunRecord } from './storage';
import {
  EnemyScreenMarker,
  EnemyUnit,
  GamePhase,
  HudSnapshot,
  PlacedTower,
  TargetPriority,
  TowerType,
} from './types';
import { EnemyRig, TurretRig, createTurretMesh, syncTurretLevelVisuals } from './unitBuilders';
import { VfxSystem } from './vfxSystem';
import { PadVisual, WorldHandles, buildCanyonWorld } from './worldBuilder';

const _vec3A = new THREE.Vector3();
const _vec3Proj = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMarkersUpdate: (markers: EnemyScreenMarker[]) => void;
}

/**
 * Lean Three.js & DOM presentation orchestrator for Iron Bastion 3D.
 * Delegates all rules/combat/waves to GameSimulation, 3D enemy recycling to EnemyRigPool,
 * placement previews to PlacementOverlay, instanced combat FX to VfxSystem,
 * camera controls to CameraRig, and Web Audio synthesis to TacticalAudio.
 */
export class TowerDefenseEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private sky: Sky;
  private pmremTarget: THREE.WebGLRenderTarget;
  private cameraRig: CameraRig;
  private geoCache: GeometryCache;
  private materials: MaterialLibrary;
  private world: WorldHandles;
  private vfx: VfxSystem;
  private enemyPool: EnemyRigPool;
  private placement: PlacementOverlay;
  private audio = new TacticalAudio();
  private sim: GameSimulation;

  // Presentation state
  private phase: GamePhase = 'title';
  private bestScore = 0;
  private speedMultiplier: 1 | 2 = 1;
  private selectedBuildType: TowerType = 'vulcan';
  private selectedTowerId: string | null = null;
  private hoveredPadId: string | null = null;
  private announcement: string | null = null;
  private announcementTimer = 0;
  private visualTime = 0;
  private hitstopTimer = 0;
  private outcomeDelayTimer = 0;

  // 3D Entity Rig Maps
  private towerRigs = new Map<string, TurretRig>();
  private enemyRigs = new Map<string, EnemyRig>();
  private padById = new Map<string, PadVisual>();
  private padHitboxes: THREE.Object3D[] = [];

  // Input & loop bookkeeping
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private keysHeld = new Set<string>();
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverRaycast = 0;
  private frameId = 0;
  private disposed = false;
  private lastFrameMs = 0;
  private lastHudEmitMs = 0;
  private lastMarkerEmitMs = 0;
  private prevHadMarkers = false;
  private hudDirty = true;
  private resizeObserver: ResizeObserver;
  private canvasRect = { left: 0, top: 0, width: 1280, height: 720 };

  constructor(container: HTMLElement, callbacks: EngineCallbacks, autoStart = false) {
    this.container = container;
    this.callbacks = callbacks;
    this.bestScore = loadRecords().bestScore;
    this.isSoftwareGl = detectSoftwareWebGL();
    const roadPath = buildRoadPath();

    // 1. WebGLRenderer with Software-WebGL Guard
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Golden-Hour Horizon Fog, Procedural Sky & PMREM Environment
    this.scene = new THREE.Scene();
    const horizonHex = 0xc3ae92;
    this.scene.background = new THREE.Color(horizonHex);
    this.scene.fog = new THREE.FogExp2(horizonHex, 0.0082);

    this.sky = new Sky();
    this.sky.scale.setScalar(450);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms['rayleigh'].value = 1.9;
    skyUniforms['mieCoefficient'].value = 0.016;
    skyUniforms['mieDirectionalG'].value = 0.84;
    skyUniforms['sunPosition'].value.setFromSphericalCoords(
      1,
      THREE.MathUtils.degToRad(72),
      THREE.MathUtils.degToRad(132)
    );
    this.scene.add(this.sky);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.pmremTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.pmremTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // 3. Golden-Hour 3-Point Lighting Rig (1 shadow caster)
    const hemiLight = new THREE.HemisphereLight(0x88b4de, 0x453526, 0.76);
    hemiLight.position.set(0, 60, 0);
    this.scene.add(hemiLight);

    const sunKey = new THREE.DirectionalLight(0xffd7a3, 2.65);
    sunKey.position.set(46, 44, -34);
    sunKey.castShadow = !this.isSoftwareGl;
    sunKey.shadow.mapSize.width = 1024;
    sunKey.shadow.mapSize.height = 1024;
    sunKey.shadow.camera.near = 10;
    sunKey.shadow.camera.far = 160;
    const d = 44;
    sunKey.shadow.camera.left = -d;
    sunKey.shadow.camera.right = d;
    sunKey.shadow.camera.top = d;
    sunKey.shadow.camera.bottom = -d;
    sunKey.shadow.bias = -0.0005;
    sunKey.shadow.normalBias = 0.03;
    this.scene.add(sunKey);

    const coolRim = new THREE.DirectionalLight(0x96c0ee, 0.68);
    coolRim.position.set(-44, 24, 42);
    this.scene.add(coolRim);

    // 4. Modular Subsystems
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.cameraRig = new CameraRig(this.renderer.domElement, width, height, this.isSoftwareGl);
    this.geoCache = new GeometryCache();
    this.materials = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.world = buildCanyonWorld(this.scene, this.materials, roadPath);
    this.vfx = new VfxSystem(this.scene, this.materials, this.geoCache);
    this.enemyPool = new EnemyRigPool(this.scene, this.materials, this.geoCache);
    this.placement = new PlacementOverlay(this.scene, this.materials, this.geoCache);

    for (const p of this.world.pads) {
      this.padHitboxes.push(p.hitbox);
      this.padById.set(p.padId, p);
    }

    // 5. Decoupled Pure Simulation wired via Event Hooks
    this.sim = new GameSimulation(roadPath, {
      getMuzzlePos: (tower: PlacedTower, out: MuzzlePos) => {
        const rig = this.towerRigs.get(tower.id);
        if (rig) {
          rig.yawGroup.rotation.y = tower.yaw;
          rig.root.updateMatrixWorld(true);
          rig.muzzlePoint.getWorldPosition(_vec3A);
          out.x = _vec3A.x;
          out.y = _vec3A.y;
          out.z = _vec3A.z;
        } else {
          out.x = tower.x;
          out.y = tower.elevation + 1.3;
          out.z = tower.z;
        }
      },
      onTowerBuilt: (tower) => {
        const padVis = this.padById.get(tower.padId);
        const rig = createTurretMesh(tower.type, this.materials, this.geoCache);
        if (padVis) {
          rig.root.position.copy(padVis.worldPos);
          this.vfx.spawnBurst(padVis.worldPos.x, padVis.worldPos.y, padVis.worldPos.z, 0xd6b062, 12, 3.8, 0.45);
          this.vfx.triggerFlash(padVis.worldPos.x, padVis.worldPos.y, padVis.worldPos.z, 0xe5a93c, 4.5, 0.1);
        }
        this.scene.add(rig.root);
        this.towerRigs.set(tower.id, rig);
        this.selectedTowerId = tower.id;
        this.audio.playBuild();
        this.syncOverlay();
      },
      onTowerUpgraded: (tower) => {
        const rig = this.towerRigs.get(tower.id);
        if (rig) {
          syncTurretLevelVisuals(rig, tower.level);
          const pos = rig.root.position;
          this.vfx.spawnBurst(pos.x, pos.y, pos.z, 0x38bdf8, 16, 4.8, 0.55);
          this.vfx.triggerFlash(pos.x, pos.y, pos.z, 0x38bdf8, 6.0, 0.12);
        }
        this.audio.playUpgrade();
        this.syncOverlay();
      },
      onTowerSold: (tower) => {
        const rig = this.towerRigs.get(tower.id);
        if (rig) {
          const pos = rig.root.position;
          this.vfx.spawnBurst(pos.x, pos.y, pos.z, 0xd4a359, 10, 3.2, 0.4);
          this.scene.remove(rig.root);
          this.towerRigs.delete(tower.id);
        }
        this.selectedTowerId = null;
        this.audio.playSell();
        this.syncOverlay();
      },
      onEnemySpawned: (enemy) => {
        const rig = this.enemyPool.acquire(enemy.type);
        rig.root.position.set(enemy.x, 0.08, enemy.z);
        rig.root.rotation.y = enemy.heading;
        this.enemyRigs.set(enemy.id, rig);
      },
      onEnemyRemoved: (enemy) => {
        const rig = this.enemyRigs.get(enemy.id);
        if (rig) {
          this.enemyPool.release(rig);
          this.enemyRigs.delete(enemy.id);
        }
      },
      onEnemyKilled: (enemy, heavy) => {
        this.audio.playExplosion(heavy);
        this.vfx.spawnBurst(enemy.x, 0.9, enemy.z, 0xf97316, heavy ? 22 : 13, heavy ? 7.5 : 5.4, heavy ? 0.65 : 0.45, 11);
        this.vfx.spawnBurst(enemy.x, 0.9, enemy.z, 0x333840, heavy ? 12 : 7, 3.2, 0.75, -1.5);
        this.vfx.spawnShockwave(enemy.x, 0.25, enemy.z, heavy ? 3.8 : 2.2, 0xf59e0b, 0.34);
        this.vfx.spawnScorch(enemy.x, enemy.z, heavy ? 2.1 : 1.35);
        this.vfx.triggerFlash(enemy.x, 0.8, enemy.z, 0xff8c2b, heavy ? 9.0 : 6.0, 0.12);
        if (heavy) {
          this.cameraRig.addTrauma(0.34);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
        }
      },
      onBaseBreached: (enemy) => {
        this.cameraRig.addTrauma(0.4);
        this.audio.playBaseHit();
        this.vfx.spawnShockwave(enemy.x, 0.8, enemy.z, 4.5, 0xef4444, 0.4);
      },
      onAegisPulse: (enemy) => {
        this.vfx.spawnShockwave(enemy.x, 0.3, enemy.z, 7.2, 0x38bdf8, 0.45);
      },
      onTowerFired: (tower, target, mx, my, mz, killedInstant) => {
        const stats = getTowerStats(tower.type, tower.level);
        if (tower.type === 'cryo') {
          this.audio.playCryo();
          this.vfx.spawnShockwave(target.x, 0.22, target.z, stats.splashRadius, 0x60a5fa, 0.42);
          this.vfx.spawnBurst(target.x, 0.85, target.z, 0x93c5fd, 12, 4.2, 0.5, 4);
          this.vfx.triggerFlash(target.x, 0.4, target.z, 0x60a5fa, 5.2, 0.11);
        } else if (tower.type === 'railgun') {
          this.audio.playRailgun();
          this.vfx.spawnRailBeam(mx, my, mz, target.x, 0.85, target.z, 0.22);
          this.vfx.triggerFlash(mx, my, mz, 0x38bdf8, 7.5, 0.11);
          this.vfx.spawnBurst(target.x, 0.85, target.z, 0x7dd3fc, 14, 6.5, 0.35, 8);
          if (killedInstant) {
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.035);
            this.cameraRig.addTrauma(0.22);
          }
        } else if (tower.type === 'vulcan') {
          this.audio.playVulcan();
          this.vfx.triggerFlash(mx, my, mz, 0xffd166, 3.8, 0.06);
        } else {
          this.audio.playHowitzer();
          this.vfx.triggerFlash(mx, my, mz, 0xff9238, 6.5, 0.1);
        }
      },
      onShellImpact: (x, y, z, splashRadius) => {
        this.audio.playExplosion(false);
        this.vfx.spawnBurst(x, y, z, 0xfb923c, 16, 6.2, 0.5, 10);
        this.vfx.spawnBurst(x, y, z, 0x3b3f46, 8, 2.8, 0.68, -1.2);
        this.vfx.spawnShockwave(x, 0.24, z, splashRadius, 0xf97316, 0.34);
        this.vfx.spawnScorch(x, z, 1.85);
        this.vfx.triggerFlash(x, 0.6, z, 0xff7b24, 7.0, 0.11);
        this.cameraRig.addTrauma(0.14);
      },
      onBulletImpact: (x, y, z) => {
        this.vfx.spawnBurst(x, y, z, 0xfde047, 5, 4.2, 0.24, 9);
      },
      onWaveStarted: () => {
        this.audio.playWaveStart();
      },
      onAnnouncement: (text, duration) => {
        this.showAnnouncement(text, duration);
      },
      onOutcomePending: (outcome) => {
        this.outcomeDelayTimer = outcome === 'defeat' ? 0.5 : 0.35;
      },
      onStateChanged: () => {
        this.hudDirty = true;
      },
    });

    // ResizeObserver & DOM Listeners
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.cameraRig.camera);
    }

    if (autoStart) {
      this.startNewGame();
    } else {
      this.setPhase('title');
      this.emitHud(true);
    }

    this.lastFrameMs = performance.now();
    this.scheduleNextTick();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private onWindowBlur = (): void => {
    this.keysHeld.clear();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) this.keysHeld.clear();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keysHeld.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
  };

  private raycastPad(clientX: number, clientY: number): PadVisual | null {
    const r = this.canvasRect;
    this.pointerNdc.x = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    this.pointerNdc.y = -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraRig.camera);
    const hits = this.raycaster.intersectObjects(this.padHitboxes, false);
    if (hits.length === 0) return null;
    const padId = hits[0].object.userData.padId as string | undefined;
    return padId ? this.padById.get(padId) ?? null : null;
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    const now = performance.now();
    if (now - this.lastHoverRaycast < 40) return;
    this.lastHoverRaycast = now;

    const pad = this.raycastPad(e.clientX, e.clientY);
    const nextId = pad ? pad.padId : null;
    if (nextId !== this.hoveredPadId) {
      this.hoveredPadId = nextId;
      this.renderer.domElement.style.cursor = nextId ? 'pointer' : 'grab';
      this.syncOverlay();
      this.hudDirty = true;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.phase !== 'playing' || e.button !== 0) return;
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) return;

    const pad = this.raycastPad(e.clientX, e.clientY);
    if (!pad) {
      if (this.selectedTowerId) {
        this.selectedTowerId = null;
        this.syncOverlay();
        this.emitHud(true);
      }
      return;
    }

    const existingTowerId = this.sim.padToTowerId.get(pad.padId);
    if (existingTowerId) {
      this.selectedTowerId = existingTowerId;
      this.syncOverlay();
      this.emitHud(true);
      return;
    }

    this.buildTowerOnPad(pad.padId, this.selectedBuildType);
  };

  public handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const rect = this.container.getBoundingClientRect();
    this.canvasRect = {
      left: rect.left,
      top: rect.top,
      width: rect.width || width,
      height: rect.height || height,
    };
    this.cameraRig.resize(width, height);
    this.renderer.setSize(width, height, false);
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state =
      phase === 'victory' || phase === 'defeat' ? 'gameover' : phase;
    this.cameraRig.setEnabled(phase === 'playing');
    this.hudDirty = true;
  }

  private showAnnouncement(text: string, duration = 2.4): void {
    this.announcement = text;
    this.announcementTimer = duration;
    this.hudDirty = true;
  }

  private syncOverlay(): void {
    const selectedTower = this.selectedTowerId
      ? this.sim.towers.get(this.selectedTowerId) ?? null
      : null;
    this.placement.update({
      phase: this.phase,
      credits: this.sim.credits,
      selectedBuildType: this.selectedBuildType,
      selectedTower,
      hoveredPadId: this.hoveredPadId,
      padToTowerId: this.sim.padToTowerId,
      pads: this.world.pads,
      padById: this.padById,
    });
  }

  public startNewGame(): void {
    this.audio.unlock();
    this.clearVisualEntities();
    this.sim.reset();
    this.keysHeld.clear();

    this.speedMultiplier = 1;
    this.selectedBuildType = 'vulcan';
    this.selectedTowerId = null;
    this.hoveredPadId = null;
    this.outcomeDelayTimer = 0;
    this.hitstopTimer = 0;
    this.showAnnouncement('砲塔を配置し、ウェーブ出撃に備えよ', 3.4);

    this.cameraRig.resetToTactical();
    this.setPhase('playing');
    this.syncOverlay();
    this.emitHud(true);
  }

  public returnToTitle(): void {
    this.clearVisualEntities();
    this.sim.reset();
    this.selectedTowerId = null;
    this.hoveredPadId = null;
    this.setPhase('title');
    this.syncOverlay();
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.keysHeld.clear();
      this.setPhase('paused');
      this.emitHud(true);
    } else if (this.phase === 'paused') {
      this.keysHeld.clear();
      this.setPhase('playing');
      this.lastFrameMs = performance.now();
      this.emitHud(true);
    }
  }

  public selectBuildType(type: TowerType): void {
    this.audio.unlock();
    this.selectedBuildType = type;
    this.selectedTowerId = null;
    this.syncOverlay();
    this.emitHud(true);
  }

  public deselectTower(): void {
    this.selectedTowerId = null;
    this.syncOverlay();
    this.emitHud(true);
  }

  public toggleSpeed(): void {
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : 1;
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.isMuted());
    this.emitHud(true);
  }

  public cycleCameraPreset(): void {
    this.cameraRig.cyclePreset();
    this.emitHud(true);
  }

  public buildTowerOnPad(padId: string, type: TowerType): boolean {
    if (this.phase !== 'playing') return false;
    const padVis = this.padById.get(padId);
    if (!padVis) return false;
    const built = this.sim.buildTower(padId, type, padVis.worldPos.y);
    if (!built) {
      this.emitHud(true);
      return false;
    }
    this.emitHud(true);
    return true;
  }

  public upgradeSelectedTower(): boolean {
    if (this.phase !== 'playing' || !this.selectedTowerId) return false;
    const upgraded = this.sim.upgradeTower(this.selectedTowerId);
    this.emitHud(true);
    return upgraded !== null;
  }

  public sellSelectedTower(): boolean {
    if (this.phase !== 'playing' || !this.selectedTowerId) return false;
    const refund = this.sim.sellTower(this.selectedTowerId);
    this.emitHud(true);
    return refund !== null;
  }

  public setSelectedTowerPriority(priority: TargetPriority): void {
    if (!this.selectedTowerId) return;
    if (this.sim.setTowerPriority(this.selectedTowerId, priority)) {
      this.emitHud(true);
    }
  }

  public callNextWave(): boolean {
    if (this.phase !== 'playing') return false;
    this.audio.unlock();
    const ok = this.sim.callNextWave();
    if (ok) this.emitHud(true);
    return ok;
  }

  /**
   * Synchronizes Three.js entity transforms once per rendered frame (never per physics substep).
   */
  private syncEntitiesToScene(renderDt: number): void {
    const simTime = this.sim.elapsedSeconds;

    // 1. Enemy rigs (transform, wheels, KO tumble, dirty-tracked emissive flash)
    const enemies = this.sim.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e: EnemyUnit = enemies[i];
      const rig = this.enemyRigs.get(e.id);
      if (!rig) continue;

      if (e.koTimer > 0) {
        const progress = 1 - Math.max(0, e.koTimer / e.koDuration);
        rig.bodyGroup.rotation.z = progress * 0.65;
        rig.bodyGroup.rotation.x = progress * 0.32;
        rig.bodyGroup.position.y = Math.sin(progress * Math.PI) * 0.55 - progress * 0.35;
        rig.root.scale.setScalar(Math.max(0.01, 1 - progress * 0.45));
        continue;
      }

      rig.root.position.set(e.x, 0.095, e.z);
      const diff = Math.atan2(
        Math.sin(e.heading - rig.root.rotation.y),
        Math.cos(e.heading - rig.root.rotation.y)
      );
      rig.root.rotation.y += diff * Math.min(1, renderDt * 11);

      const wheelSpin = getEffectiveEnemySpeed(e) * renderDt * 2.2;
      for (let w = 0; w < rig.wheels.length; w++) {
        rig.wheels[w].rotation.x += wheelSpin;
      }
      if (e.type === 'aegis') {
        rig.bodyGroup.position.y = 0.2 + Math.sin(simTime * 4.5 + e.weavePhase) * 0.1;
        if (rig.turretOrArray) rig.turretOrArray.rotation.y += renderDt * 2.4;
      } else if (rig.turretOrArray) {
        rig.turretOrArray.rotation.y = Math.sin(simTime * 1.2 + e.weavePhase) * 0.35;
      }

      rig.shieldMesh.visible = e.shield > 0;
      rig.frostMesh.visible = e.slowTimer > 0;

      const flashState = e.hitFlashTimer > 0 ? 'hit' : e.slowTimer > 0 ? 'slow' : 'normal';
      this.enemyPool.setFlashState(rig, flashState);
    }

    // 2. Turret rigs (yaw, recoil slide, vulcan spin, cryo crystal rotation, muzzle flash)
    for (const tower of this.sim.towers.values()) {
      const rig = this.towerRigs.get(tower.id);
      if (!rig) continue;

      rig.muzzleFlash.visible = tower.muzzleFlashTimer > 0;
      if (tower.type === 'cryo') {
        if (rig.spinGroup) rig.spinGroup.rotation.y += renderDt * 1.8;
      } else {
        rig.yawGroup.rotation.y = tower.yaw;
        rig.recoilGroup.position.z =
          (tower.type === 'vulcan' ? 0.72 : tower.type === 'howitzer' ? 0.4 : 0.5) - tower.recoil;
        if (tower.type === 'vulcan' && rig.spinGroup) {
          rig.spinGroup.rotation.z = tower.spinAngle;
        }
      }
    }

    // 3. Instanced projectiles (bullets & artillery shells -> 2 draw calls)
    this.vfx.syncProjectiles(this.sim.projectiles);
  }

  private stepVisuals(rawDt: number): void {
    const paused = this.phase === 'paused';
    if (!paused) {
      this.visualTime += rawDt;
      this.world.radarDish.rotation.y += rawDt * 1.15;
      const shieldMat = this.world.citadelShield.material as THREE.MeshPhysicalMaterial;
      shieldMat.opacity = 0.2 + Math.sin(this.visualTime * 2.5) * 0.05;
    }

    if (this.announcementTimer > 0) {
      this.announcementTimer -= rawDt;
      if (this.announcementTimer <= 0) {
        this.announcement = null;
        this.hudDirty = true;
      }
    }

    this.vfx.update(rawDt, this.visualTime, paused);
    this.cameraRig.update(rawDt, this.phase, this.keysHeld);
  }

  private emitMarkers(): void {
    const enemies = this.sim.enemies;
    if (this.phase !== 'playing' || enemies.length === 0) {
      if (this.prevHadMarkers) {
        this.prevHadMarkers = false;
        this.callbacks.onMarkersUpdate([]);
      }
      return;
    }

    const markers: EnemyScreenMarker[] = [];
    const w = this.canvasRect.width;
    const h = this.canvasRect.height;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.koTimer > 0) continue;
      if (e.hp >= e.maxHp && e.shield <= 0 && e.type !== 'tank' && e.type !== 'aegis') continue;

      _vec3Proj.set(e.x, e.type === 'tank' ? 2.55 : 2.05, e.z);
      _vec3Proj.project(this.cameraRig.camera);
      if (_vec3Proj.z < -1 || _vec3Proj.z > 1) continue;

      const sx = (_vec3Proj.x * 0.5 + 0.5) * w;
      const sy = (-_vec3Proj.y * 0.5 + 0.5) * h;
      if (sx < -40 || sx > w + 40 || sy < -40 || sy > h + 40) continue;

      markers.push({
        id: e.id,
        screenX: Math.round(sx),
        screenY: Math.round(sy),
        hpRatio: Math.max(0, Math.min(1, e.hp / e.maxHp)),
        shieldRatio: e.maxShield > 0 ? Math.max(0, Math.min(1, e.shield / e.maxShield)) : 0,
        isBoss: e.type === 'tank',
        slowed: e.slowTimer > 0,
      });
    }

    if (markers.length > 0 || this.prevHadMarkers) {
      this.prevHadMarkers = markers.length > 0;
      this.callbacks.onMarkersUpdate(markers);
    }
  }

  private emitHud(force = false): void {
    const now = performance.now();
    const countdownTicking = !this.sim.waveActive && this.sim.nextWaveCountdown > 0;
    if (!force && !this.hudDirty && !(countdownTicking && now - this.lastHudEmitMs >= 250)) {
      return;
    }
    this.hudDirty = false;
    this.lastHudEmitMs = now;

    const selected = this.selectedTowerId
      ? this.sim.towers.get(this.selectedTowerId) ?? null
      : null;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      credits: Math.round(this.sim.credits),
      baseHp: Math.round(this.sim.baseHp),
      maxBaseHp: MAX_BASE_HP,
      score: Math.round(this.sim.score),
      bestScore: Math.max(this.bestScore, Math.round(this.sim.score)),
      wave: this.sim.currentWave,
      totalWaves: WAVES.length,
      waveActive: this.sim.waveActive,
      nextWaveCountdown: Math.max(0, this.sim.nextWaveCountdown),
      enemiesRemaining: this.sim.enemies.length + this.sim.spawnQueue.length,
      kills: this.sim.kills,
      damageTaken: this.sim.damageTaken,
      elapsedSeconds: Math.round(this.sim.elapsedSeconds),
      speedMultiplier: this.speedMultiplier,
      selectedBuildType: this.selectedBuildType,
      selectedTower: selected ? { ...selected } : null,
      hoveredPadId: this.hoveredPadId,
      cameraPreset: this.cameraRig.preset,
      muted: this.audio.isMuted(),
      announcement: this.announcement,
      waveTitle: this.sim.waveTitle,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private scheduleNextTick(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const frameElapsed = Math.min(0.2, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;

    if (this.phase === 'playing') {
      if (this.sim.pendingOutcome) {
        this.outcomeDelayTimer -= Math.min(0.05, frameElapsed);
        if (this.outcomeDelayTimer <= 0) {
          const outcome = this.sim.pendingOutcome;
          const won = outcome === 'victory';
          const saved = saveRunRecord(this.sim.score, this.sim.currentWave, won);
          this.bestScore = saved.bestScore;
          if (won) this.audio.playVictory();
          else this.audio.playDefeat();
          this.setPhase(outcome);
          this.sim.pendingOutcome = null;
          this.emitHud(true);
        }
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - Math.min(0.05, frameElapsed));
      } else {
        let remaining = frameElapsed * this.speedMultiplier;
        while (remaining > 0.0001) {
          const step = Math.min(0.04, remaining);
          this.sim.step(step);
          remaining -= step;
          if (this.sim.pendingOutcome) break;
        }
        this.syncEntitiesToScene(Math.min(0.05, frameElapsed) * this.speedMultiplier);
      }
    }

    this.stepVisuals(Math.min(0.05, frameElapsed));
    this.renderer.render(this.scene, this.cameraRig.camera);

    if (now - this.lastMarkerEmitMs >= 50) {
      this.lastMarkerEmitMs = now;
      this.emitMarkers();
    }
    this.emitHud(false);

    this.scheduleNextTick();
  };

  private clearVisualEntities(): void {
    for (const rig of this.towerRigs.values()) {
      this.scene.remove(rig.root);
    }
    this.towerRigs.clear();

    for (const rig of this.enemyRigs.values()) {
      this.enemyPool.release(rig);
    }
    this.enemyRigs.clear();
    this.vfx.clearCombat();

    if (this.prevHadMarkers) {
      this.prevHadMarkers = false;
      this.callbacks.onMarkersUpdate([]);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.clearVisualEntities();

    this.enemyPool.dispose();
    this.placement.dispose();
    this.vfx.dispose();
    this.world.dispose();
    this.geoCache.dispose();
    this.materials.dispose();
    this.cameraRig.dispose();
    this.audio.dispose();

    this.scene.remove(this.sky);
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.pmremTarget.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
