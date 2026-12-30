import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';
import { TacticalAudio } from './audio';
import { CameraRig } from './cameraRig';
import { WAVES } from './config';
import { EnemyRigPool } from './enemyPool';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary, createMaterialLibrary } from './materials';
import { PlacementOverlay } from './placementOverlay';
import { buildRoadPath, getEffectiveEnemySpeed, getEffectiveTowerStats } from './rules';
import { GameSimulation, MuzzlePos } from './simulation';
import { loadRecords, saveRunRecord } from './storage';
import {
  EnemyScreenMarker,
  EnemyUnit,
  FloatingPopup,
  GamePhase,
  HudSnapshot,
  PlacedTower,
  PopupKind,
  RadialAnchorState,
  TacticalSkillDefinition,
  TacticalSkillId,
  TargetPriority,
  TowerType,
  UpgradeId,
  WorldOverlayState,
} from './types';
import { TACTICAL_SKILLS } from './upgrades';
import { EnemyRig, TurretRig, createTurretMesh, syncTurretLevelVisuals } from './unitBuilders';
import { VfxSystem } from './vfxSystem';
import { PadVisual, WorldHandles, buildCanyonWorld } from './worldBuilder';

const _vec3A = new THREE.Vector3();
const _vec3Proj = new THREE.Vector3();
const _groundHit = new THREE.Vector3();

const MAX_ACTIVE_POPUPS = 36;
const SPAWN_GATE_WORLD = new THREE.Vector3(-28.5, 5.4, -19.5);

interface ActivePopup {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  text: string;
  kind: PopupKind;
  elapsed: number;
  duration: number;
}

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
  onOverlayUpdate: (overlay: WorldOverlayState) => void;
}

/**
 * Three.js & DOM presentation orchestrator for Iron Bastion 3D.
 * Drives Vampire Survivors-style 3-choice upgrades, cooldown tactical support skills
 * (with 0.2x tactical slow-mo + 3D strike reticle), pause-time live editing & camera control,
 * viewport-clamped world-space Radial Menus, always-readable enemy HUD tags, and pooled combat VFX.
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
  private speedMultiplier: 1 | 2 | 3 = 1;
  private selectedBuildType: TowerType = 'vulcan';
  private selectedTowerId: string | null = null;
  private hoveredPadId: string | null = null;
  private radialPadId: string | null = null;
  private radialPreviewType: TowerType | null = null;
  private armedSkillId: TacticalSkillId | null = null;
  private groundCursor: { x: number; z: number } | null = null;
  private announcement: string | null = null;
  private announcementTimer = 0;
  private visualTime = 0;
  private hitstopTimer = 0;
  private outcomeDelayTimer = 0;

  // Floating 3D combat popups
  private activePopups: ActivePopup[] = [];
  private nextPopupId = 1;

  // 3D Entity Rig Maps
  private towerRigs = new Map<string, TurretRig>();
  private enemyRigs = new Map<string, EnemyRig>();
  private padById = new Map<string, PadVisual>();
  private padHitboxes: THREE.Object3D[] = [];

  // Input & loop bookkeeping
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.15);
  private keysHeld = new Set<string>();
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverRaycast = 0;
  private frameId = 0;
  private lastFrameMs = performance.now();
  private lastHudEmitMs = 0;
  private lastOverlayEmitMs = 0;
  private hudDirty = true;
  private overlayDirty = true;
  private disposed = false;
  private resizeObserver: ResizeObserver;
  private canvasRect = { left: 0, top: 0, width: 1280, height: 720 };

  constructor(container: HTMLElement, callbacks: EngineCallbacks, autoStart = false) {
    this.container = container;
    this.callbacks = callbacks;
    this.bestScore = loadRecords().bestScore;
    this.isSoftwareGl = detectSoftwareWebGL();

    const roadPath = buildRoadPath();

    // 1. WebGLRenderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.isSoftwareGl ? 1 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Sky, IBL & Golden-Hour Atmospheric Depth
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xcab69b);
    this.scene.fog = new THREE.FogExp2(0xd8c3a5, 0.0055);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmremTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremTarget.texture;
    this.scene.environmentIntensity = 0.52;
    pmrem.dispose();

    this.sky = new Sky();
    this.sky.scale.setScalar(450000);
    const skyUniforms = this.sky.material.uniforms;
    skyUniforms.turbidity.value = 6.2;
    skyUniforms.rayleigh.value = 1.65;
    skyUniforms.mieCoefficient.value = 0.006;
    skyUniforms.mieDirectionalG.value = 0.78;
    const sunDir = new THREE.Vector3();
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(71), THREE.MathUtils.degToRad(138));
    skyUniforms.sunPosition.value.copy(sunDir);
    this.scene.add(this.sky);

    // 3. Three-Point Natural Military Daylight Lighting
    const hemi = new THREE.HemisphereLight(0xeef5ff, 0x7c5d41, 0.85);
    this.scene.add(hemi);

    const sunKey = new THREE.DirectionalLight(0xffe1b4, 2.35);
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
        this.selectedTowerId = null;
        this.radialPadId = null;
        this.radialPreviewType = null;
        this.audio.playBuild();
        this.syncOverlay();
        this.emitWorldOverlay(true);
      },
      onTowerUpgraded: (tower) => {
        const rig = this.towerRigs.get(tower.id);
        if (rig) {
          syncTurretLevelVisuals(rig, tower.level);
          this.vfx.spawnBurst(tower.x, tower.elevation + 1.1, tower.z, 0xf2ca6b, 16, 4.5, 0.55);
          this.vfx.spawnShockwave(tower.x, tower.elevation + 0.35, tower.z, 2.8, 0xe5a93c, 0.35);
        }
        this.audio.playUpgrade();
        this.syncOverlay();
        this.emitWorldOverlay(true);
      },
      onTowerSold: (tower) => {
        const rig = this.towerRigs.get(tower.id);
        if (rig) {
          this.scene.remove(rig.root);
          this.towerRigs.delete(tower.id);
        }
        this.vfx.spawnBurst(tower.x, tower.elevation + 0.6, tower.z, 0x94a3b8, 12, 3.4, 0.45);
        if (this.selectedTowerId === tower.id) {
          this.selectedTowerId = null;
        }
        this.radialPadId = null;
        this.radialPreviewType = null;
        this.audio.playSell();
        this.syncOverlay();
        this.emitWorldOverlay(true);
      },
      onEnemySpawned: (enemy) => {
        const rig = this.enemyPool.acquire(enemy.type);
        rig.root.position.set(enemy.x, 0.095, enemy.z);
        rig.root.rotation.y = enemy.heading;
        rig.shieldMesh.visible = enemy.shield > 0;
        rig.frostMesh.visible = false;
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
        this.vfx.spawnBurst(enemy.x, 0.85, enemy.z, heavy ? 0xff7b29 : 0xf59e0b, heavy ? 22 : 12, heavy ? 7.8 : 5.4, 0.58);
        this.vfx.spawnBurst(enemy.x, 0.9, enemy.z, 0x2a2520, heavy ? 10 : 5, 3.5, 0.72);
        this.vfx.spawnShockwave(enemy.x, 0.25, enemy.z, heavy ? 4.4 : 2.5, 0xff8a2b, 0.36);
        this.vfx.triggerFlash(enemy.x, 1.4, enemy.z, 0xff8a2b, heavy ? 11 : 6, 0.12);
        this.audio.playExplosion(heavy);
        if (heavy) {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.045);
          this.cameraRig.addTrauma(0.32);
        }
      },
      onBaseBreached: (enemy) => {
        this.vfx.spawnBurst(enemy.x, 1.2, enemy.z, 0xef4444, 18, 6.5, 0.55);
        this.vfx.triggerFlash(25.5, 2.5, 17, 0xef4444, 11, 0.18);
        this.cameraRig.addTrauma(0.42);
        this.audio.playBaseHit();
      },
      onAegisPulse: (enemy) => {
        this.vfx.spawnShockwave(enemy.x, 0.4, enemy.z, 7.2, 0x38bdf8, 0.48);
      },
      onTowerFired: (tower, target, mx, my, mz, killedInstant) => {
        const stats = getEffectiveTowerStats(tower, this.sim.upgrades, this.sim.overdriveTimer > 0);
        if (tower.type === 'cryo') {
          this.vfx.spawnShockwave(target.x, 0.35, target.z, stats.splashRadius, 0x60a5fa, 0.35);
          this.vfx.spawnBurst(target.x, 0.8, target.z, 0x93c5fd, 10, 4.2, 0.4);
          this.audio.playCryo();
        } else if (tower.type === 'railgun') {
          this.vfx.spawnRailBeam(mx, my, mz, target.x, 0.85, target.z, 0.22);
          this.vfx.spawnBurst(target.x, 0.9, target.z, 0x7dd3fc, 14, 6.5, 0.42);
          this.vfx.triggerFlash(mx, my, mz, 0x38bdf8, 8, 0.09);
          this.audio.playRailgun();
          this.cameraRig.addTrauma(0.18);
          if (killedInstant) {
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
          }
        } else if (tower.type === 'vulcan') {
          this.vfx.triggerFlash(mx, my, mz, 0xffc86b, 4.2, 0.05);
          this.audio.playVulcan();
        } else {
          this.vfx.spawnBurst(mx, my, mz, 0xd4c6b0, 6, 3.2, 0.32);
          this.vfx.triggerFlash(mx, my, mz, 0xff9b38, 7, 0.08);
          this.audio.playHowitzer();
          this.cameraRig.addTrauma(0.1);
        }
      },
      onShellImpact: (x, y, z, splashRadius) => {
        this.vfx.spawnBurst(x, y, z, 0xff7b29, 16, 7.2, 0.52);
        this.vfx.spawnBurst(x, y + 0.3, z, 0x3a322a, 8, 3.4, 0.65);
        this.vfx.spawnShockwave(x, 0.28, z, splashRadius, 0xf97316, 0.36);
        this.vfx.triggerFlash(x, y + 0.6, z, 0xff7b29, 10, 0.12);
        this.audio.playExplosion(true);
        this.cameraRig.addTrauma(0.22);
      },
      onBulletImpact: (x, y, z) => {
        this.vfx.spawnBurst(x, y, z, 0xf5c869, 4, 3.5, 0.22);
      },
      onAirstrike: (x, z, radius) => {
        this.vfx.spawnAirstrike(x, z, radius);
        this.audio.playExplosion(true);
        this.cameraRig.addTrauma(0.42);
      },
      onEmpPulse: (x, z, radius) => {
        this.vfx.spawnEmpPulse(x, z, radius);
        this.audio.playCryo();
        this.cameraRig.addTrauma(0.2);
      },
      onOrbitalLaser: (x, z, radius) => {
        this.vfx.spawnOrbitalLaser(x, z, radius);
        this.audio.playRailgun();
        this.cameraRig.addTrauma(0.32);
      },
      onOverdrive: () => {
        this.audio.playUpgrade();
        for (const tw of this.sim.towers.values()) {
          this.vfx.spawnShockwave(tw.x, tw.elevation + 0.4, tw.z, 2.6, 0xf59e0b, 0.4);
        }
      },
      onDamagePopup: (x, y, z, amount, kind) => {
        const label = kind === 'crit' ? `${amount}!` : `${amount}`;
        this.pushPopup(x, y, z, label, kind, kind === 'pierce' || kind === 'blast' || kind === 'crit' ? 0.92 : 0.72);
      },
      onCreditPopup: (x, y, z, amount) => {
        this.pushPopup(x, y + 0.35, z, `+${amount} CR`, 'credit', 1.05);
      },
      onWaveStarted: () => {
        this.audio.playWaveStart();
        this.overlayDirty = true;
      },
      onDraftOpened: () => {
        this.armedSkillId = null;
        this.radialPadId = null;
        this.radialPreviewType = null;
        this.selectedTowerId = null;
        this.groundCursor = null;
        this.audio.playUpgrade();
        this.setPhase('draft');
        this.syncOverlay();
        this.emitHud(true);
        this.emitWorldOverlay(true);
      },
      onDraftClosed: () => {
        this.setPhase('playing');
        this.lastFrameMs = performance.now();
        this.syncOverlay();
        this.emitHud(true);
        this.emitWorldOverlay(true);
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

  private pushPopup(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    kind: PopupKind,
    duration: number
  ): void {
    if (this.activePopups.length >= MAX_ACTIVE_POPUPS) {
      this.activePopups.shift();
    }
    const jitterX = (Math.random() - 0.5) * 0.9;
    const jitterZ = (Math.random() - 0.5) * 0.9;
    this.activePopups.push({
      id: this.nextPopupId++,
      worldX: worldX + jitterX,
      worldY,
      worldZ: worldZ + jitterZ,
      text,
      kind,
      elapsed: 0,
      duration,
    });
  }

  private getArmedSkillDef(): TacticalSkillDefinition | null {
    return this.armedSkillId ? TACTICAL_SKILLS[this.armedSkillId] : null;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private unbindEvents(): void {
    const dom = this.renderer.domElement;
    window.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.armedSkillId) {
      this.cancelSkill();
    } else if (this.radialPadId || this.selectedTowerId) {
      this.closeRadial();
    }
  };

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

  private updateRayFromClient(clientX: number, clientY: number): void {
    const r = this.canvasRect;
    this.pointerNdc.x = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    this.pointerNdc.y = -((clientY - r.top) / Math.max(1, r.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.cameraRig.camera);
  }

  private raycastPad(clientX: number, clientY: number): PadVisual | null {
    this.updateRayFromClient(clientX, clientY);
    const hits = this.raycaster.intersectObjects(this.padHitboxes, false);
    if (hits.length === 0) return null;
    const padId = hits[0].object.userData.padId as string | undefined;
    return padId ? this.padById.get(padId) ?? null : null;
  }

  private raycastGround(clientX: number, clientY: number): { x: number; z: number } | null {
    this.updateRayFromClient(clientX, clientY);
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, _groundHit)) return null;
    const x = Math.max(-34, Math.min(34, _groundHit.x));
    const z = Math.max(-26, Math.min(26, _groundHit.z));
    return { x, z };
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    const now = performance.now();
    if (now - this.lastHoverRaycast < 32) return;
    this.lastHoverRaycast = now;

    const armed = this.getArmedSkillDef();
    if (armed?.targetMode === 'ground') {
      const hit = this.raycastGround(e.clientX, e.clientY);
      if (hit) {
        this.groundCursor = hit;
      }
      this.hoveredPadId = null;
      this.renderer.domElement.style.cursor = 'crosshair';
      this.syncOverlay();
      return;
    }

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
    if ((this.phase !== 'playing' && this.phase !== 'paused') || e.button !== 0) return;
    if (Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y) > 7) return;

    const armed = this.getArmedSkillDef();

    // 1. Ground-targeted tactical support skill
    if (armed?.targetMode === 'ground' && this.armedSkillId) {
      const hit = this.raycastGround(e.clientX, e.clientY);
      if (hit) {
        const used = this.sim.useSkill(this.armedSkillId, { x: hit.x, z: hit.z });
        if (used) {
          this.armedSkillId = null;
          this.groundCursor = null;
          this.renderer.domElement.style.cursor = 'grab';
          this.syncOverlay();
          this.emitHud(true);
        }
      }
      return;
    }

    const pad = this.raycastPad(e.clientX, e.clientY);

    // 2. Open/close Contextual World-Space Radial Menu on clicked pad
    if (!pad) {
      if (this.radialPadId || this.selectedTowerId) {
        this.closeRadial();
      }
      return;
    }

    const existingTowerId = this.sim.padToTowerId.get(pad.padId);
    if (existingTowerId) {
      this.selectedTowerId = existingTowerId;
      this.radialPadId = pad.padId;
      this.radialPreviewType = null;
      this.syncOverlay();
      this.emitHud(true);
      this.emitWorldOverlay(true);
      return;
    }

    if (this.radialPadId === pad.padId) {
      this.closeRadial();
      return;
    }
    this.selectedTowerId = null;
    this.radialPadId = pad.padId;
    this.radialPreviewType = null;
    this.syncOverlay();
    this.emitHud(true);
    this.emitWorldOverlay(true);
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
    this.overlayDirty = true;
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    document.body.dataset.state =
      phase === 'victory' || phase === 'defeat' ? 'gameover' : phase;
    this.cameraRig.setEnabled(phase === 'playing' || phase === 'paused');
    this.hudDirty = true;
    this.overlayDirty = true;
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
      radialPadId: this.radialPadId,
      radialPreviewType: this.radialPreviewType,
      armedSkill: this.getArmedSkillDef(),
      groundCursor: this.groundCursor,
      upgrades: this.sim.upgrades,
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
    this.radialPadId = null;
    this.radialPreviewType = null;
    this.armedSkillId = null;
    this.groundCursor = null;
    this.activePopups.length = 0;
    this.hitstopTimer = 0;
    this.outcomeDelayTimer = 0;

    this.cameraRig.resetToTactical();
    this.setPhase('playing');
    this.showAnnouncement('パッドをクリックして砲塔を配備し、敵部隊を迎え撃て', 3.4);
    this.syncOverlay();
    this.emitHud(true);
    this.emitWorldOverlay(true);
  }

  public returnToTitle(): void {
    this.clearVisualEntities();
    this.sim.reset();
    this.keysHeld.clear();
    this.selectedTowerId = null;
    this.hoveredPadId = null;
    this.radialPadId = null;
    this.radialPreviewType = null;
    this.armedSkillId = null;
    this.groundCursor = null;
    this.activePopups.length = 0;
    this.setPhase('title');
    this.syncOverlay();
    this.emitHud(true);
    this.emitWorldOverlay(true);
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.setPhase('paused');
      this.syncOverlay();
      this.emitHud(true);
    } else if (this.phase === 'paused') {
      this.setPhase('playing');
      this.lastFrameMs = performance.now();
      this.syncOverlay();
      this.emitHud(true);
    }
  }

  public selectSkill(skillId: TacticalSkillId): boolean {
    if (this.phase !== 'playing' && this.phase !== 'paused') return false;
    this.audio.unlock();

    if (this.armedSkillId === skillId) {
      this.cancelSkill();
      return false;
    }

    const def = TACTICAL_SKILLS[skillId];
    const st = this.sim.getSkillState(skillId);
    if (!def || !st) return false;

    if (st.cooldownRemaining > 0.05) {
      this.showAnnouncement(`${def.name} 準備中（あと ${Math.ceil(st.cooldownRemaining)}秒）`, 1.4);
      return false;
    }

    if (def.targetMode === 'instant') {
      const ok = this.sim.useSkill(skillId);
      if (ok) {
        this.armedSkillId = null;
        this.emitHud(true);
      }
      return ok;
    }

    this.armedSkillId = skillId;
    this.radialPadId = null;
    this.radialPreviewType = null;
    this.selectedTowerId = null;
    this.groundCursor = { x: 0, z: 0 };
    this.renderer.domElement.style.cursor = 'crosshair';
    this.syncOverlay();
    this.emitHud(true);
    this.emitWorldOverlay(true);
    return true;
  }

  public cancelSkill(): void {
    if (!this.armedSkillId) return;
    this.armedSkillId = null;
    this.groundCursor = null;
    this.renderer.domElement.style.cursor = 'grab';
    this.syncOverlay();
    this.emitHud(true);
  }

  public previewRadialTower(type: TowerType | null): void {
    if (this.radialPreviewType === type) return;
    this.radialPreviewType = type;
    if (type) this.selectedBuildType = type;
    this.syncOverlay();
  }

  public closeRadial(): void {
    this.radialPadId = null;
    this.radialPreviewType = null;
    this.selectedTowerId = null;
    this.syncOverlay();
    this.emitHud(true);
    this.emitWorldOverlay(true);
  }

  public buildFromRadial(padId: string, type: TowerType): boolean {
    if (this.phase !== 'playing' && this.phase !== 'paused') return false;
    const padVis = this.padById.get(padId);
    if (!padVis) return false;
    const built = this.sim.buildTower(padId, type, padVis.worldPos.y);
    if (built) {
      this.selectedBuildType = type;
      this.emitHud(true);
      return true;
    }
    this.emitHud(true);
    return false;
  }

  public pickUpgrade(upgradeId: UpgradeId): boolean {
    if (this.phase !== 'draft') return false;
    const ok = this.sim.pickUpgrade(upgradeId);
    if (ok) this.emitHud(true);
    return ok;
  }

  public rerollDraft(): boolean {
    if (this.phase !== 'draft') return false;
    const ok = this.sim.rerollDraft();
    if (ok) {
      this.audio.playBuild();
      this.emitHud(true);
    }
    return ok;
  }

  public skipDraft(): boolean {
    if (this.phase !== 'draft') return false;
    const ok = this.sim.skipDraft();
    if (ok) this.emitHud(true);
    return ok;
  }

  public toggleSpeed(): void {
    this.speedMultiplier = this.speedMultiplier === 1 ? 2 : this.speedMultiplier === 2 ? 3 : 1;
    this.hudDirty = true;
    this.emitHud(true);
  }

  public toggleMute(): void {
    this.audio.setMuted(!this.audio.isMuted());
    this.hudDirty = true;
    this.emitHud(true);
  }

  public cycleCameraPreset(): void {
    this.cameraRig.cyclePreset();
    this.hudDirty = true;
    this.emitHud(true);
  }

  public resetCameraView(): void {
    this.cameraRig.smoothResetToTactical();
    this.showAnnouncement('標準戦術カメラへ復帰', 1.4);
    this.hudDirty = true;
    this.emitHud(true);
  }

  public upgradeSelectedTower(): boolean {
    if ((this.phase !== 'playing' && this.phase !== 'paused') || !this.selectedTowerId) return false;
    const upgraded = this.sim.upgradeTower(this.selectedTowerId);
    this.emitHud(true);
    return upgraded !== null;
  }

  public sellSelectedTower(): boolean {
    if ((this.phase !== 'playing' && this.phase !== 'paused') || !this.selectedTowerId) return false;
    const refund = this.sim.sellTower(this.selectedTowerId);
    this.emitHud(true);
    return refund !== null;
  }

  public setSelectedTowerPriority(priority: TargetPriority): void {
    if (!this.selectedTowerId) return;
    if (this.sim.setTowerPriority(this.selectedTowerId, priority)) {
      this.emitHud(true);
      this.emitWorldOverlay(true);
    }
  }

  public callNextWave(): boolean {
    if (this.phase !== 'playing') return false;
    this.audio.unlock();
    this.radialPadId = null;
    this.radialPreviewType = null;
    const ok = this.sim.callNextWave();
    if (ok) {
      this.syncOverlay();
      this.emitHud(true);
      this.emitWorldOverlay(true);
    }
    return ok;
  }

  private syncEntitiesToScene(renderDt: number): void {
    const simTime = this.sim.elapsedSeconds;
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

    this.vfx.syncProjectiles(this.sim.projectiles);
  }

  private stepVisuals(rawDt: number): void {
    const paused = this.phase === 'paused' || this.phase === 'draft';
    if (!paused) {
      this.visualTime += rawDt;
      this.world.radarDish.rotation.y += rawDt * 1.15;
      const shieldMat = this.world.citadelShield.material as THREE.MeshPhysicalMaterial;
      shieldMat.opacity = 0.2 + Math.sin(this.visualTime * 2.5) * 0.05;
    }

    for (let i = this.activePopups.length - 1; i >= 0; i--) {
      this.activePopups[i].elapsed += rawDt;
      if (this.activePopups[i].elapsed >= this.activePopups[i].duration) {
        this.activePopups.splice(i, 1);
      }
    }

    if (this.announcementTimer > 0) {
      this.announcementTimer -= rawDt;
      if (this.announcementTimer <= 0) {
        this.announcement = null;
        this.hudDirty = true;
      }
    }

    this.vfx.updateRouteGuide(this.sim.roadPath, this.visualTime, this.sim.waveActive);
    this.vfx.syncBurnZones(this.sim.burnZones, this.visualTime);
    this.vfx.update(rawDt, this.visualTime, paused);
    this.cameraRig.update(rawDt, this.phase, this.keysHeld);
  }

  private projectPoint(x: number, y: number, z: number): { sx: number; sy: number; inFront: boolean } {
    _vec3Proj.set(x, y, z).project(this.cameraRig.camera);
    const inFront = _vec3Proj.z >= -1 && _vec3Proj.z <= 1;
    const sx = (_vec3Proj.x * 0.5 + 0.5) * this.canvasRect.width;
    const sy = (-_vec3Proj.y * 0.5 + 0.5) * this.canvasRect.height;
    return { sx, sy, inFront };
  }

  private emitWorldOverlay(force = false): void {
    const activeUi = this.phase === 'playing' || this.phase === 'paused';
    if (!activeUi) {
      if (force || this.overlayDirty) {
        this.overlayDirty = false;
        this.callbacks.onOverlayUpdate({
          markers: [],
          popups: [],
          spawnGate: { visible: false, screenX: 0, screenY: 0 },
          radial: null,
        });
      }
      return;
    }

    const w = this.canvasRect.width;
    const h = this.canvasRect.height;

    // 1. Always show crisp slim HP + archetype tags for ALL living enemies so none blend into terrain
    const markers: EnemyScreenMarker[] = [];
    const enemies = this.sim.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.koTimer > 0) continue;
      const p = this.projectPoint(e.x, e.type === 'tank' ? 2.55 : 2.05, e.z);
      if (!p.inFront || p.sx < -40 || p.sx > w + 40 || p.sy < -40 || p.sy > h + 40) continue;
      markers.push({
        id: e.id,
        type: e.type,
        screenX: Math.round(p.sx),
        screenY: Math.round(p.sy),
        hpRatio: Math.max(0, Math.min(1, e.hp / e.maxHp)),
        shieldRatio: e.maxShield > 0 ? Math.max(0, Math.min(1, e.shield / e.maxShield)) : 0,
        isBoss: e.type === 'tank',
        slowed: e.slowTimer > 0,
        burning: e.burnTimer > 0,
      });
    }

    // 2. Floating damage & credit popups
    const popups: FloatingPopup[] = [];
    for (let i = 0; i < this.activePopups.length; i++) {
      const ap = this.activePopups[i];
      const age = Math.min(1, ap.elapsed / ap.duration);
      const liftY = ap.worldY + age * 1.9;
      const p = this.projectPoint(ap.worldX, liftY, ap.worldZ);
      if (!p.inFront || p.sx < -30 || p.sx > w + 30 || p.sy < -30 || p.sy > h + 30) continue;
      popups.push({
        id: ap.id,
        text: ap.text,
        kind: ap.kind,
        screenX: Math.round(p.sx),
        screenY: Math.round(p.sy),
        age,
      });
    }

    // 3. Diegetic NW Spawn-Gate Wave Trigger anchor
    const canShowGate =
      !this.sim.waveActive && !this.sim.draft && this.sim.currentWave < WAVES.length;
    let spawnGate = { visible: false, screenX: 0, screenY: 0 };
    if (canShowGate) {
      const gp = this.projectPoint(SPAWN_GATE_WORLD.x, SPAWN_GATE_WORLD.y, SPAWN_GATE_WORLD.z);
      if (gp.inFront) {
        spawnGate = {
          visible: true,
          screenX: Math.round(Math.max(120, Math.min(w - 120, gp.sx))),
          screenY: Math.round(Math.max(96, Math.min(h - 130, gp.sy))),
        };
      }
    }

    // 4. Contextual World-Space Radial Menu anchor (viewport-clamped so never clipped by HUD/edges)
    let radial: RadialAnchorState | null = null;
    if (this.radialPadId && !this.armedSkillId) {
      const padVis = this.padById.get(this.radialPadId);
      if (padVis) {
        const rp = this.projectPoint(
          padVis.worldPos.x,
          padVis.worldPos.y + 1.0,
          padVis.worldPos.z
        );
        if (rp.inFront) {
          const towerId = this.sim.padToTowerId.get(this.radialPadId);
          radial = {
            kind: towerId ? 'tower' : 'emptyPad',
            padId: this.radialPadId,
            towerId,
            screenX: Math.round(Math.max(152, Math.min(w - 152, rp.sx))),
            screenY: Math.round(Math.max(158, Math.min(h - 172, rp.sy))),
          };
        }
      }
    }

    this.overlayDirty = false;
    this.callbacks.onOverlayUpdate({
      markers,
      popups,
      spawnGate,
      radial,
    });
  }

  private isTacticalSlowMoActive(): boolean {
    return this.phase === 'playing' && this.sim.waveActive && this.armedSkillId !== null;
  }

  private emitHud(force = false): void {
    const now = performance.now();
    const hasTickingTimers =
      (!this.sim.waveActive && this.sim.nextWaveCountdown > 0) ||
      this.sim.overdriveTimer > 0 ||
      this.sim.breachFlashTimer > 0 ||
      this.sim.orbitalCooldown > 0 ||
      this.sim.skills.some((s) => s.cooldownRemaining > 0);

    if (!force && !this.hudDirty && !(hasTickingTimers && now - this.lastHudEmitMs >= 200)) {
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
      maxBaseHp: this.sim.maxBaseHp,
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
      tacticalSlowMo: this.isTacticalSlowMoActive(),
      selectedBuildType: this.selectedBuildType,
      selectedTower: selected ? { ...selected } : null,
      hoveredPadId: this.hoveredPadId,
      radialOpen: this.radialPadId !== null,
      cameraPreset: this.cameraRig.preset,
      muted: this.audio.isMuted(),
      announcement: this.announcement,
      waveTitle: this.sim.waveTitle,
      breachFlashTimer: this.sim.breachFlashTimer,
      commanderLevel: this.sim.commanderLevel,
      xp: this.sim.xp,
      xpToNext: this.sim.xpToNext,
      overdriveTimer: this.sim.overdriveTimer,
      orbitalCooldown: this.sim.orbitalCooldown,
      orbitalMaxCooldown: this.sim.orbitalMaxCooldown,
      skills: this.sim.skills.map((s) => ({ ...s })),
      armedSkillId: this.armedSkillId,
      upgrades: { ...this.sim.upgrades },
      freeRerollsRemaining: this.sim.freeRerollsRemaining,
      draft: this.sim.draft
        ? {
            ...this.sim.draft,
            choices: this.sim.draft.choices.slice(),
          }
        : null,
      mvpTower: this.sim.getMvpTower(),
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
          this.emitWorldOverlay(true);
        }
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - Math.min(0.05, frameElapsed));
      } else {
        const timeScale = this.isTacticalSlowMoActive() ? 0.2 : this.speedMultiplier;
        let remaining = frameElapsed * timeScale;
        while (remaining > 0.0001) {
          const step = Math.min(0.04, remaining);
          this.sim.step(step);
          remaining -= step;
          if (this.sim.pendingOutcome || this.sim.draft) break;
        }
        this.syncEntitiesToScene(Math.min(0.05, frameElapsed) * timeScale);
      }
    }

    this.stepVisuals(Math.min(0.05, frameElapsed));
    this.renderer.render(this.scene, this.cameraRig.camera);

    if (now - this.lastOverlayEmitMs >= 50) {
      this.lastOverlayEmitMs = now;
      this.emitWorldOverlay(false);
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
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.isSoftwareGl) {
      clearTimeout(this.frameId);
    } else {
      cancelAnimationFrame(this.frameId);
    }
    this.resizeObserver.disconnect();
    this.unbindEvents();
    this.clearVisualEntities();
    this.enemyPool.dispose();
    this.placement.dispose();
    this.vfx.dispose();
    this.world.dispose();
    this.cameraRig.dispose();
    this.materials.dispose();
    this.geoCache.dispose();
    this.sky.geometry.dispose();
    (this.sky.material as THREE.Material).dispose();
    this.pmremTarget.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
