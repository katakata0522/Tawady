import * as THREE from 'three';
import { TacticalAudio } from './audio';
import { CameraRig } from './cameraRig';
import { WAVES } from './config';
import { EntityRenderer } from './entityRenderer';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary, createMaterialLibrary } from './materials';
import { PlacementOverlay } from './placementOverlay';
import { buildRoadPath, getEffectiveStatsInto } from './rules';
import { SceneRig, createSceneRig } from './sceneSetup';
import { GameSimulation, MuzzlePos } from './simulation';
import { loadRecords, saveRunRecord } from './storage';
import {
  GamePhase,
  HudSnapshot,
  PlacedTower,
  TacticalSkillDefinition,
  TacticalSkillId,
  TargetPriority,
  TowerLevelStats,
  TowerType,
  UpgradeId,
  WorldOverlayState,
} from './types';
import { TACTICAL_SKILLS } from './upgrades';
import { VfxSystem } from './vfxSystem';
import { PadVisual, WorldHandles, buildCanyonWorld } from './worldBuilder';
import { WorldOverlayProjector } from './worldOverlayProjector';

const _groundHit = new THREE.Vector3();
const _scratchTowerStats: TowerLevelStats = {
  damage: 0,
  range: 0,
  fireRate: 0,
  splashRadius: 0,
  slowFactor: 0,
  slowDuration: 0,
  armorPierce: 0,
  upgradeCost: 0,
};

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onOverlayUpdate: (overlay: WorldOverlayState) => void;
}

/**
 * Three.js & DOM presentation orchestrator for Iron Bastion 3D.
 * Coordinates SceneRig, CameraRig, WorldBuilder, VfxSystem, PlacementOverlay,
 * WorldOverlayProjector, and the decoupled GameSimulation core.
 */
export class TowerDefenseEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private sceneRig: SceneRig;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private cameraRig: CameraRig;
  private geoCache: GeometryCache;
  private materials: MaterialLibrary;
  private world: WorldHandles;
  private vfx: VfxSystem;
  private entities: EntityRenderer;
  private placement: PlacementOverlay;
  private overlayProjector = new WorldOverlayProjector();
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
  private showAllRanges = false;
  private altHeld = false;
  private draftPeeking = false;
  private rightDownPos = { x: 0, y: 0 };
  private announcement: string | null = null;
  private announcementTimer = 0;
  private visualTime = 0;
  private hitstopTimer = 0;
  private outcomeDelayTimer = 0;

  // Pad Lookup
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
    const roadPath = buildRoadPath();

    // 1. WebGLRenderer, Sky, IBL & Three-Point Daylight Rig
    this.sceneRig = createSceneRig(container);
    this.isSoftwareGl = this.sceneRig.isSoftwareGl;
    this.renderer = this.sceneRig.renderer;
    this.scene = this.sceneRig.scene;

    // 2. Modular Subsystems
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.cameraRig = new CameraRig(this.renderer.domElement, width, height, this.isSoftwareGl);
    this.geoCache = new GeometryCache();
    this.materials = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.world = buildCanyonWorld(this.scene, this.materials, roadPath);
    this.vfx = new VfxSystem(this.scene, this.materials, this.geoCache);
    this.entities = new EntityRenderer(this.scene, this.materials, this.geoCache);
    this.placement = new PlacementOverlay(this.scene, this.materials, this.geoCache);

    for (const p of this.world.pads) {
      this.padHitboxes.push(p.hitbox);
      this.padById.set(p.padId, p);
    }

    // 5. Decoupled Pure Simulation wired via Event Hooks
    this.sim = new GameSimulation(roadPath, {
      getMuzzlePos: (tower: PlacedTower, out: MuzzlePos) => {
        this.entities.getMuzzlePos(tower, out);
      },
      onTowerBuilt: (tower) => {
        const padVis = this.padById.get(tower.padId);
        this.entities.spawnTower(tower, padVis?.worldPos);
        if (padVis) {
          this.vfx.spawnBurst(padVis.worldPos.x, padVis.worldPos.y, padVis.worldPos.z, 0xd6b062, 12, 3.8, 0.45);
          this.vfx.triggerFlash(padVis.worldPos.x, padVis.worldPos.y, padVis.worldPos.z, 0xe5a93c, 4.5, 0.1);
        }
        this.selectedTowerId = null;
        this.radialPadId = null;
        this.radialPreviewType = null;
        this.audio.playBuild();
        this.syncOverlay();
        this.emitWorldOverlay(true);
      },
      onTowerUpgraded: (tower) => {
        if (this.entities.upgradeTower(tower)) {
          this.vfx.spawnBurst(tower.x, tower.elevation + 1.1, tower.z, 0xf2ca6b, 16, 4.5, 0.55);
          this.vfx.spawnShockwave(tower.x, tower.elevation + 0.35, tower.z, 2.8, 0xe5a93c, 0.35);
        }
        this.audio.playUpgrade();
        this.syncOverlay();
        this.emitWorldOverlay(true);
      },
      onTowerSold: (tower) => {
        this.entities.removeTower(tower.id);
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
        this.entities.spawnEnemy(enemy);
      },
      onEnemyRemoved: (enemy) => {
        this.entities.removeEnemy(enemy.id);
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
        if (tower.type === 'cryo') {
          const stats = getEffectiveStatsInto(
            tower.type,
            tower.level,
            this.sim.upgrades,
            this.sim.overdriveTimer > 0,
            _scratchTowerStats
          );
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
        this.overlayProjector.pushPopup(
          x,
          y + 0.25,
          z,
          amount,
          label,
          kind,
          kind === 'pierce' || kind === 'blast' || kind === 'crit' ? 0.9 : 0.68
        );
      },
      onCreditPopup: (x, y, z, amount) => {
        this.overlayProjector.pushPopup(x, y + 1.35, z, amount, `+${amount} CR`, 'credit', 1.0);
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
        this.draftPeeking = false;
        this.audio.playUpgrade();
        this.setPhase('draft');
        this.syncOverlay();
        this.emitHud(true);
        this.emitWorldOverlay(true);
      },
      onDraftClosed: () => {
        this.draftPeeking = false;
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
    // Only treat short right-click (not right-drag camera pan) as cancel
    const moved = Math.hypot(e.clientX - this.rightDownPos.x, e.clientY - this.rightDownPos.y);
    if (moved > 6) return;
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
    if (this.altHeld) {
      this.altHeld = false;
      this.syncOverlay();
    }
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysHeld.clear();
      if (this.altHeld) {
        this.altHeld = false;
        this.syncOverlay();
      }
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keysHeld.add(e.code);
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      if (!this.altHeld) {
        this.altHeld = true;
        this.syncOverlay();
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysHeld.delete(e.code);
    if (e.code === 'AltLeft' || e.code === 'AltRight') {
      if (this.altHeld) {
        this.altHeld = false;
        this.syncOverlay();
      }
    }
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
      this.overlayDirty = true;
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.unlock();
    const rect = this.container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.canvasRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    }
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    if (e.button === 2) {
      this.rightDownPos = { x: e.clientX, y: e.clientY };
    }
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
    this.cameraRig.setEnabled(
      phase === 'playing' || phase === 'paused' || (phase === 'draft' && this.draftPeeking)
    );
    this.hudDirty = true;
    this.overlayDirty = true;
  }

  public setDraftPeeking(peeking: boolean): void {
    this.draftPeeking = peeking;
    if (this.phase === 'draft') {
      this.cameraRig.setEnabled(peeking);
      this.syncOverlay();
      this.emitWorldOverlay(true);
    }
  }

  public toggleAllRanges(): void {
    this.showAllRanges = !this.showAllRanges;
    this.syncOverlay();
    this.emitHud(true);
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
      showAllRanges: this.showAllRanges || this.altHeld,
      towers: this.sim.towers.values(),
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
    this.showAllRanges = false;
    this.altHeld = false;
    this.draftPeeking = false;
    this.overlayProjector.clearPopups();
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
    this.overlayProjector.clearPopups();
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

  private stepVisuals(rawDt: number): void {
    const paused = this.phase === 'paused' || this.phase === 'draft';
    if (!paused) {
      this.visualTime += rawDt;
      this.world.radarDish.rotation.y += rawDt * 1.15;
      const shieldMat = this.world.citadelShield.material as THREE.MeshPhysicalMaterial;
      shieldMat.opacity = 0.2 + Math.sin(this.visualTime * 2.5) * 0.05;
    }

    this.overlayProjector.stepPopups(rawDt);

    if (this.announcementTimer > 0) {
      this.announcementTimer -= rawDt;
      if (this.announcementTimer <= 0) {
        this.announcement = null;
        this.hudDirty = true;
      }
    }

    this.vfx.updateRouteGuide(this.sim.roadPath, this.visualTime, this.sim.waveActive, paused);
    this.vfx.syncBurnZones(this.sim.burnZones, this.visualTime);
    this.vfx.update(rawDt, this.visualTime, paused);
    this.cameraRig.update(
      rawDt,
      this.phase,
      this.keysHeld,
      this.phase === 'draft' && this.draftPeeking
    );
  }

  private emitWorldOverlay(force = false): void {
    const next = this.overlayProjector.computeNext(
      {
        phase: this.phase,
        draftPeeking: this.draftPeeking,
        camera: this.cameraRig.camera,
        width: this.canvasRect.width,
        height: this.canvasRect.height,
        sim: this.sim,
        padById: this.padById,
        radialPadId: this.radialPadId,
        hoveredPadId: this.hoveredPadId,
        armedSkillId: this.armedSkillId,
        armedSkill: this.getArmedSkillDef(),
        groundCursor: this.groundCursor,
      },
      force || this.overlayDirty
    );
    this.overlayDirty = false;
    if (next !== null) {
      this.callbacks.onOverlayUpdate(next);
    }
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
      this.sim.hasActiveSkillCooldowns();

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
      radialPadId: this.radialPadId,
      showAllRanges: this.showAllRanges,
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
      upgrades: this.sim.getUpgradesSnapshot(),
      towerCounts: this.sim.getTowerCounts(),
      pendingDraftCount: this.sim.getPendingDraftCount(),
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
        this.entities.syncToScene(this.sim, this.vfx, Math.min(0.05, frameElapsed) * timeScale);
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
    this.entities.clear();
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
    this.audio.dispose();
    this.entities.dispose();
    this.placement.dispose();
    this.vfx.dispose();
    this.world.dispose();
    this.cameraRig.dispose();
    this.materials.dispose();
    this.geoCache.dispose();
    this.sceneRig.dispose();
  }
}
