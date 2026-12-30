import * as THREE from 'three';
import { EnemyRigPool } from './enemyPool';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary } from './materials';
import { getEffectiveEnemySpeed } from './rules';
import { GameSimulation, MuzzlePos } from './simulation';
import { EnemyUnit, PlacedTower, TowerType } from './types';
import { EnemyRig, TurretRig, createTurretMesh, syncTurretLevelVisuals } from './unitBuilders';
import { VfxSystem } from './vfxSystem';

const _muzzleVec = new THREE.Vector3();

const DEFAULT_RECOIL_Z: Record<TowerType, number> = {
  vulcan: 0.72,
  howitzer: 0.4,
  railgun: 0.5,
  cryo: 0,
};

/**
 * Owns 3D entity rigs (pooled turrets & pooled enemy vehicles) and synchronizes
 * deterministic GameSimulation transforms, animations, recoil, and visual states
 * into the Three.js scene without per-frame allocations.
 */
export class EntityRenderer {
  private readonly scene: THREE.Scene;
  private readonly materials: MaterialLibrary;
  private readonly geoCache: GeometryCache;
  private readonly enemyPool: EnemyRigPool;

  private readonly towerRigs = new Map<string, TurretRig>();
  private readonly enemyRigs = new Map<string, EnemyRig>();
  private readonly turretPool: Record<TowerType, TurretRig[]> = {
    vulcan: [],
    howitzer: [],
    railgun: [],
    cryo: [],
  };
  private readonly allTurrets: TurretRig[] = [];

  constructor(scene: THREE.Scene, materials: MaterialLibrary, geoCache: GeometryCache) {
    this.scene = scene;
    this.materials = materials;
    this.geoCache = geoCache;
    this.enemyPool = new EnemyRigPool(scene, materials, geoCache);
  }

  private acquireTurret(type: TowerType): TurretRig {
    const bucket = this.turretPool[type];
    let rig = bucket.pop();
    if (!rig) {
      rig = createTurretMesh(type, this.materials, this.geoCache);
      this.allTurrets.push(rig);
      this.scene.add(rig.root);
    }
    rig.root.visible = true;
    rig.yawGroup.rotation.y = 0;
    if (type !== 'cryo') {
      rig.recoilGroup.position.z = DEFAULT_RECOIL_Z[type];
    }
    if (rig.spinGroup) {
      rig.spinGroup.rotation.set(0, 0, 0);
    }
    rig.muzzleFlash.visible = false;
    syncTurretLevelVisuals(rig, 1);
    return rig;
  }

  private releaseTurret(rig: TurretRig): void {
    rig.root.visible = false;
    rig.muzzleFlash.visible = false;
    this.turretPool[rig.type].push(rig);
  }

  public spawnTower(tower: PlacedTower, worldPos?: THREE.Vector3): void {
    const rig = this.acquireTurret(tower.type);
    if (worldPos) {
      rig.root.position.copy(worldPos);
    } else {
      rig.root.position.set(tower.x, tower.elevation, tower.z);
    }
    this.towerRigs.set(tower.id, rig);
  }

  public upgradeTower(tower: PlacedTower): boolean {
    const rig = this.towerRigs.get(tower.id);
    if (!rig) return false;
    syncTurretLevelVisuals(rig, tower.level);
    return true;
  }

  public removeTower(towerId: string): void {
    const rig = this.towerRigs.get(towerId);
    if (!rig) return;
    this.releaseTurret(rig);
    this.towerRigs.delete(towerId);
  }

  public spawnEnemy(enemy: EnemyUnit): void {
    const rig = this.enemyPool.acquire(enemy.type);
    rig.root.position.set(enemy.x, 0.095, enemy.z);
    rig.root.rotation.y = enemy.heading;
    rig.shieldMesh.visible = enemy.shield > 0;
    rig.frostMesh.visible = false;
    this.enemyRigs.set(enemy.id, rig);
  }

  public removeEnemy(enemyId: string): void {
    const rig = this.enemyRigs.get(enemyId);
    if (!rig) return;
    this.enemyPool.release(rig);
    this.enemyRigs.delete(enemyId);
  }

  public getMuzzlePos(tower: PlacedTower, out: MuzzlePos): void {
    const rig = this.towerRigs.get(tower.id);
    if (rig) {
      rig.yawGroup.rotation.y = tower.yaw;
      rig.root.updateMatrixWorld(true);
      rig.muzzlePoint.getWorldPosition(_muzzleVec);
      out.x = _muzzleVec.x;
      out.y = _muzzleVec.y;
      out.z = _muzzleVec.z;
    } else {
      out.x = tower.x;
      out.y = tower.elevation + 1.3;
      out.z = tower.z;
    }
  }

  public syncToScene(sim: GameSimulation, vfx: VfxSystem, renderDt: number): void {
    const simTime = sim.elapsedSeconds;
    const enemies = sim.enemies;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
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

    for (const tower of sim.towers.values()) {
      const rig = this.towerRigs.get(tower.id);
      if (!rig) continue;

      rig.muzzleFlash.visible = tower.muzzleFlashTimer > 0;
      if (tower.type === 'cryo') {
        if (rig.spinGroup) rig.spinGroup.rotation.y += renderDt * 1.8;
      } else {
        rig.yawGroup.rotation.y = tower.yaw;
        rig.recoilGroup.position.z = DEFAULT_RECOIL_Z[tower.type] - tower.recoil;
        if (tower.type === 'vulcan' && rig.spinGroup) {
          rig.spinGroup.rotation.z = tower.spinAngle;
        }
      }
    }

    vfx.syncProjectiles(sim.projectiles, sim.getActiveProjectileCount());
  }

  public clear(): void {
    for (const rig of this.towerRigs.values()) {
      this.releaseTurret(rig);
    }
    this.towerRigs.clear();

    for (const rig of this.enemyRigs.values()) {
      this.enemyPool.release(rig);
    }
    this.enemyRigs.clear();
  }

  public dispose(): void {
    this.clear();
    for (let i = 0; i < this.allTurrets.length; i++) {
      this.scene.remove(this.allTurrets[i].root);
    }
    this.allTurrets.length = 0;
    this.turretPool.vulcan.length = 0;
    this.turretPool.howitzer.length = 0;
    this.turretPool.railgun.length = 0;
    this.turretPool.cryo.length = 0;
    this.enemyPool.dispose();
  }
}
