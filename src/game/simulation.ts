import {
  MAX_BASE_HP,
  PAD_DEF_BY_ID,
  STARTING_CREDITS,
  TOWER_BLUEPRINTS,
  WAVES,
  WAVE_PREP_DURATION,
} from './config';
import {
  PathSample,
  RoadPath,
  applyAegisAura,
  applyDamageToEnemy,
  applySlowToEnemy,
  calculateEarlyCallBonus,
  canAffordBuild,
  checkVictoryOrDefeat,
  createEnemyUnit,
  getEffectiveEnemySpeed,
  getSellValue,
  getTowerStats,
  getUpgradeCost,
  sampleRoadPathInto,
  selectTowerTarget,
} from './rules';
import { EnemyType, EnemyUnit, PlacedTower, TargetPriority, TowerType } from './types';

export interface PendingSpawn {
  timeRemaining: number;
  type: EnemyType;
  hpMultiplier: number;
  index: number;
}

export interface SimProjectile {
  active: boolean;
  kind: 'bullet' | 'shell';
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  posX: number;
  posY: number;
  posZ: number;
  elapsed: number;
  duration: number;
  arcHeight: number;
  damage: number;
  armorPierce: number;
  splashRadius: number;
  targetId: string | null;
  towerId: string;
}

export interface MuzzlePos {
  x: number;
  y: number;
  z: number;
}

export interface SimulationEvents {
  getMuzzlePos?: (tower: PlacedTower, out: MuzzlePos) => void;
  onTowerBuilt?: (tower: PlacedTower) => void;
  onTowerUpgraded?: (tower: PlacedTower) => void;
  onTowerSold?: (tower: PlacedTower, refund: number) => void;
  onEnemySpawned?: (enemy: EnemyUnit) => void;
  onEnemyRemoved?: (enemy: EnemyUnit) => void;
  onEnemyKilled?: (enemy: EnemyUnit, heavy: boolean) => void;
  onBaseBreached?: (enemy: EnemyUnit) => void;
  onAegisPulse?: (enemy: EnemyUnit) => void;
  onTowerFired?: (
    tower: PlacedTower,
    target: EnemyUnit,
    muzzleX: number,
    muzzleY: number,
    muzzleZ: number,
    killedInstant: boolean
  ) => void;
  onShellImpact?: (x: number, y: number, z: number, splashRadius: number) => void;
  onBulletImpact?: (x: number, y: number, z: number) => void;
  onWaveStarted?: (waveNumber: number, title: string, earlyBonus: number) => void;
  onWaveCleared?: (waveNumber: number, clearBonus: number) => void;
  onAnnouncement?: (text: string, duration: number) => void;
  onOutcomePending?: (outcome: 'victory' | 'defeat') => void;
  onStateChanged?: () => void;
}

const BULLET_POOL_SIZE = 48;
const SHELL_POOL_SIZE = 24;

function dampScalar(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Pure, Three.js-free deterministic simulation core for Iron Bastion 3D.
 * Manages economy, waves, zero-GC pooled projectiles, enemy pathing, turret combat,
 * Aegis shield auras, and victory/defeat evaluation.
 */
export class GameSimulation {
  public readonly roadPath: RoadPath;
  private readonly events: SimulationEvents;

  public credits = STARTING_CREDITS;
  public baseHp = MAX_BASE_HP;
  public score = 0;
  public currentWave = 0;
  public waveActive = false;
  public nextWaveCountdown = 0;
  public kills = 0;
  public damageTaken = 0;
  public elapsedSeconds = 0;
  public waveTitle = '出撃待機';
  public pendingOutcome: 'victory' | 'defeat' | null = null;

  public readonly towers = new Map<string, PlacedTower>();
  public readonly padToTowerId = new Map<string, string>();
  public readonly enemies: EnemyUnit[] = [];
  public readonly enemyMap = new Map<string, EnemyUnit>();
  public readonly spawnQueue: PendingSpawn[] = [];
  public readonly projectiles: SimProjectile[] = [];

  private nextId = 1;
  private bulletCursor = 0;
  private shellCursor = 0;

  // Reusable scratch objects (zero per-step allocations)
  private readonly scratchSample: PathSample = {
    x: 0,
    z: 0,
    tx: 0,
    tz: 1,
    nx: -1,
    nz: 0,
    heading: 0,
  };
  private readonly scratchMuzzle: MuzzlePos = { x: 0, y: 0, z: 0 };

  constructor(roadPath: RoadPath, events: SimulationEvents = {}) {
    this.roadPath = roadPath;
    this.events = events;

    for (let i = 0; i < BULLET_POOL_SIZE + SHELL_POOL_SIZE; i++) {
      this.projectiles.push({
        active: false,
        kind: i < BULLET_POOL_SIZE ? 'bullet' : 'shell',
        startX: 0,
        startY: 0,
        startZ: 0,
        endX: 0,
        endY: 0,
        endZ: 0,
        posX: 0,
        posY: 0,
        posZ: 0,
        elapsed: 0,
        duration: 0.2,
        arcHeight: 0,
        damage: 0,
        armorPierce: 0,
        splashRadius: 0,
        targetId: null,
        towerId: '',
      });
    }
  }

  public reset(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      this.events.onEnemyRemoved?.(e);
    }
    this.enemies.length = 0;
    this.enemyMap.clear();
    this.towers.clear();
    this.padToTowerId.clear();
    this.spawnQueue.length = 0;

    for (let i = 0; i < this.projectiles.length; i++) {
      this.projectiles[i].active = false;
      this.projectiles[i].targetId = null;
    }

    this.credits = STARTING_CREDITS;
    this.baseHp = MAX_BASE_HP;
    this.score = 0;
    this.currentWave = 0;
    this.waveActive = false;
    this.nextWaveCountdown = 0;
    this.kills = 0;
    this.damageTaken = 0;
    this.elapsedSeconds = 0;
    this.waveTitle = '防衛網構築フェーズ';
    this.pendingOutcome = null;
    this.nextId = 1;
    this.events.onStateChanged?.();
  }

  public buildTower(padId: string, type: TowerType, elevation = 0.5): PlacedTower | null {
    if (this.padToTowerId.has(padId)) return null;
    if (!canAffordBuild(this.credits, type)) {
      this.events.onAnnouncement?.('軍資金が不足しています', 1.8);
      return null;
    }

    const padDef = PAD_DEF_BY_ID.get(padId);
    if (!padDef) return null;

    const cost = TOWER_BLUEPRINTS[type].cost;
    this.credits -= cost;

    const id = `tw-${this.nextId++}`;
    const tower: PlacedTower = {
      id,
      padId,
      type,
      level: 1,
      x: padDef.x,
      z: padDef.z,
      elevation,
      priority: 'first',
      totalInvested: cost,
      cooldown: 0.12,
      yaw: 0,
      pitch: 0,
      recoil: 0,
      spinAngle: 0,
      muzzleFlashTimer: 0,
      kills: 0,
    };

    this.towers.set(id, tower);
    this.padToTowerId.set(padId, id);
    this.events.onTowerBuilt?.(tower);
    this.events.onStateChanged?.();
    return tower;
  }

  public upgradeTower(towerId: string): PlacedTower | null {
    const tower = this.towers.get(towerId);
    if (!tower) return null;
    const cost = getUpgradeCost(tower);
    if (cost === null) return null;
    if (this.credits < cost) {
      this.events.onAnnouncement?.('強化資金が不足しています', 1.8);
      return null;
    }

    this.credits -= cost;
    tower.totalInvested += cost;
    tower.level = (tower.level + 1) as 2 | 3;
    this.events.onTowerUpgraded?.(tower);
    this.events.onStateChanged?.();
    return tower;
  }

  public sellTower(towerId: string): number | null {
    const tower = this.towers.get(towerId);
    if (!tower) return null;

    const refund = getSellValue(tower);
    this.credits += refund;
    this.towers.delete(tower.id);
    this.padToTowerId.delete(tower.padId);

    this.events.onTowerSold?.(tower, refund);
    this.events.onStateChanged?.();
    return refund;
  }

  public setTowerPriority(towerId: string, priority: TargetPriority): boolean {
    const tower = this.towers.get(towerId);
    if (!tower) return false;
    tower.priority = priority;
    this.events.onStateChanged?.();
    return true;
  }

  public callNextWave(): boolean {
    if (this.waveActive || this.currentWave >= WAVES.length) {
      return false;
    }

    let earlyBonus = 0;
    if (this.currentWave > 0 && this.nextWaveCountdown > 0) {
      earlyBonus = calculateEarlyCallBonus(this.nextWaveCountdown);
      this.credits += earlyBonus;
      this.score += earlyBonus * 2;
      this.events.onAnnouncement?.(`早期出撃ボーナス +${earlyBonus} CR`, 2.2);
    }

    const waveDef = WAVES[this.currentWave];
    this.currentWave += 1;
    this.waveActive = true;
    this.nextWaveCountdown = 0;
    this.waveTitle = waveDef.title;

    let cursor = 0;
    let spawnIdx = 0;
    for (let g = 0; g < waveDef.groups.length; g++) {
      const group = waveDef.groups[g];
      cursor += group.delayBefore;
      for (let i = 0; i < group.count; i++) {
        this.spawnQueue.push({
          timeRemaining: cursor,
          type: group.type,
          hpMultiplier: group.hpMultiplier,
          index: spawnIdx++,
        });
        cursor += group.interval;
      }
    }

    this.events.onWaveStarted?.(waveDef.waveNumber, waveDef.title, earlyBonus);
    this.events.onAnnouncement?.(`WAVE ${waveDef.waveNumber} — ${waveDef.title}`, 2.8);
    this.events.onStateChanged?.();
    return true;
  }

  private acquireProjectile(kind: 'bullet' | 'shell'): SimProjectile | null {
    const startIdx = kind === 'bullet' ? 0 : BULLET_POOL_SIZE;
    const size = kind === 'bullet' ? BULLET_POOL_SIZE : SHELL_POOL_SIZE;
    let cursor = kind === 'bullet' ? this.bulletCursor : this.shellCursor;

    for (let n = 0; n < size; n++) {
      const idx = startIdx + ((cursor + n) % size);
      const pr = this.projectiles[idx];
      if (!pr.active) {
        if (kind === 'bullet') this.bulletCursor = (cursor + n + 1) % size;
        else this.shellCursor = (cursor + n + 1) % size;
        pr.active = true;
        pr.elapsed = 0;
        return pr;
      }
    }
    return null;
  }

  private handleEnemyKilled(enemy: EnemyUnit, killerTower?: PlacedTower): void {
    if (enemy.rewarded) return;
    enemy.rewarded = true;
    this.credits += enemy.bounty;
    this.score += enemy.scoreValue;
    this.kills += 1;
    if (killerTower) killerTower.kills += 1;

    const heavy = enemy.type === 'tank' || enemy.type === 'aegis';
    this.events.onEnemyKilled?.(enemy, heavy);
    this.events.onStateChanged?.();
  }

  private removeEnemyAt(index: number): void {
    const enemy = this.enemies[index];
    this.enemyMap.delete(enemy.id);
    this.enemies.splice(index, 1);
    this.events.onEnemyRemoved?.(enemy);
  }

  private fireTower(tower: PlacedTower, target: EnemyUnit): void {
    const stats = getTowerStats(tower.type, tower.level);
    const muzzle = this.scratchMuzzle;
    if (this.events.getMuzzlePos) {
      this.events.getMuzzlePos(tower, muzzle);
    } else {
      muzzle.x = tower.x;
      muzzle.y = tower.elevation + 1.3;
      muzzle.z = tower.z;
    }

    const tx = target.x;
    const ty = 0.85;
    const tz = target.z;

    tower.recoil = tower.type === 'howitzer' ? 0.55 : tower.type === 'railgun' ? 0.45 : 0.16;
    tower.muzzleFlashTimer = tower.type === 'cryo' ? 0 : 0.065;

    if (tower.type === 'cryo') {
      const rSq = stats.splashRadius * stats.splashRadius;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.alive || e.koTimer > 0) continue;
        const dx = e.x - tx;
        const dz = e.z - tz;
        if (dx * dx + dz * dz <= rSq) {
          applySlowToEnemy(e, stats.slowFactor, stats.slowDuration);
          const res = applyDamageToEnemy(e, stats.damage, stats.armorPierce);
          if (res.killed) this.handleEnemyKilled(e, tower);
        }
      }
      this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, false);
      return;
    }

    if (tower.type === 'railgun') {
      const res = applyDamageToEnemy(target, stats.damage, stats.armorPierce);
      this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, res.killed);
      if (res.killed) {
        this.handleEnemyKilled(target, tower);
      }
      return;
    }

    const dist = Math.hypot(tx - muzzle.x, ty - muzzle.y, tz - muzzle.z);
    if (tower.type === 'vulcan') {
      const pr = this.acquireProjectile('bullet');
      if (pr) {
        pr.startX = muzzle.x;
        pr.startY = muzzle.y;
        pr.startZ = muzzle.z;
        pr.endX = tx;
        pr.endY = ty;
        pr.endZ = tz;
        pr.posX = muzzle.x;
        pr.posY = muzzle.y;
        pr.posZ = muzzle.z;
        pr.duration = Math.max(0.06, dist / 54);
        pr.arcHeight = 0.15;
        pr.damage = stats.damage;
        pr.armorPierce = stats.armorPierce;
        pr.splashRadius = 0;
        pr.targetId = target.id;
        pr.towerId = tower.id;
      }
      this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, false);
      return;
    }

    // Howitzer ballistic lobbing shell
    const pr = this.acquireProjectile('shell');
    if (pr) {
      pr.startX = muzzle.x;
      pr.startY = muzzle.y;
      pr.startZ = muzzle.z;
      pr.endX = tx;
      pr.endY = ty;
      pr.endZ = tz;
      pr.posX = muzzle.x;
      pr.posY = muzzle.y;
      pr.posZ = muzzle.z;
      pr.duration = Math.max(0.32, Math.min(0.75, dist / 24));
      pr.arcHeight = 3.4 + dist * 0.14;
      pr.damage = stats.damage;
      pr.armorPierce = stats.armorPierce;
      pr.splashRadius = stats.splashRadius;
      pr.targetId = target.id;
      pr.towerId = tower.id;
    }
    this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, false);
  }

  public step(simDt: number): void {
    if (this.pendingOutcome) return;
    this.elapsedSeconds += simDt;

    // 1. Wave Countdown & Spawning
    if (!this.waveActive && this.currentWave > 0 && this.currentWave < WAVES.length) {
      this.nextWaveCountdown -= simDt;
      if (this.nextWaveCountdown <= 0) {
        this.callNextWave();
      }
    }

    for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
      this.spawnQueue[i].timeRemaining -= simDt;
      if (this.spawnQueue[i].timeRemaining <= 0) {
        const item = this.spawnQueue.splice(i, 1)[0];
        const enemy = createEnemyUnit(
          `en-${this.nextId++}`,
          item.type,
          item.hpMultiplier,
          this.roadPath,
          item.index
        );
        this.enemies.push(enemy);
        this.enemyMap.set(enemy.id, enemy);
        this.events.onEnemySpawned?.(enemy);
        this.events.onStateChanged?.();
      }
    }

    // 2. Enemy Pathing, Aegis Aura, KO Decay & Base Breach
    const sample = this.scratchSample;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];

      if (e.koTimer > 0) {
        e.koTimer -= simDt;
        if (e.koTimer <= 0) {
          e.alive = false;
          this.removeEnemyAt(i);
          this.events.onStateChanged?.();
        }
        continue;
      }

      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - simDt);
        if (e.slowTimer === 0) e.slowFactor = 0;
      }

      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - simDt);
      }

      if (e.behavior === 'support') {
        e.shieldPulseTimer -= simDt;
        if (e.shieldPulseTimer <= 0) {
          e.shieldPulseTimer = 3.2;
          applyAegisAura(e, this.enemies);
          this.events.onAegisPulse?.(e);
        }
      }

      const spd = getEffectiveEnemySpeed(e);
      e.pathDist += spd * simDt;

      if (e.pathDist >= this.roadPath.totalLength) {
        e.alive = false;
        e.reachedBase = true;
        this.baseHp = Math.max(0, this.baseHp - e.baseDamage);
        this.damageTaken += e.baseDamage;
        this.events.onBaseBreached?.(e);
        this.events.onAnnouncement?.(`防衛線突破！拠点耐久 -${e.baseDamage}`, 2.0);
        this.removeEnemyAt(i);
        this.events.onStateChanged?.();
        continue;
      }

      sampleRoadPathInto(this.roadPath, e.pathDist, sample);
      let offset = 0;
      if (e.behavior === 'evasive') {
        offset = Math.sin(e.pathDist * 0.24 + e.weavePhase) * 1.15;
      } else if (e.behavior === 'steady') {
        offset = e.lateralOffset * 0.35;
      }
      e.x = sample.x + sample.nx * offset;
      e.z = sample.z + sample.nz * offset;
      e.heading = sample.heading;
    }

    // 3. Turret Targeting, Smooth Yaw Tracking, Firing & Recoil Recovery
    for (const tower of this.towers.values()) {
      const stats = getTowerStats(tower.type, tower.level);
      tower.cooldown = Math.max(0, tower.cooldown - simDt);
      tower.recoil = dampScalar(tower.recoil, 0, 14, simDt);
      tower.muzzleFlashTimer = Math.max(0, tower.muzzleFlashTimer - simDt);

      const target = selectTowerTarget(tower, this.enemies);
      if (target) {
        if (tower.type !== 'cryo') {
          const desiredYaw = Math.atan2(target.x - tower.x, target.z - tower.z);
          const deltaYaw = Math.atan2(
            Math.sin(desiredYaw - tower.yaw),
            Math.cos(desiredYaw - tower.yaw)
          );
          tower.yaw += deltaYaw * Math.min(1, simDt * 12);
        }
        if (tower.type === 'vulcan') {
          tower.spinAngle += simDt * 18;
        }
        if (tower.cooldown <= 0) {
          this.fireTower(tower, target);
          tower.cooldown = 1 / stats.fireRate;
        }
      }
    }

    // 4. Pooled Projectiles & Ballistic Detonations
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (!pr.active) continue;
      pr.elapsed += simDt;
      const t = Math.min(1, pr.elapsed / pr.duration);

      if (pr.targetId && pr.kind === 'bullet') {
        const target = this.enemyMap.get(pr.targetId);
        if (target && target.alive) {
          pr.endX = target.x;
          pr.endY = 0.8;
          pr.endZ = target.z;
        }
      }

      pr.posX = pr.startX + (pr.endX - pr.startX) * t;
      pr.posY = pr.startY + (pr.endY - pr.startY) * t + Math.sin(t * Math.PI) * pr.arcHeight;
      pr.posZ = pr.startZ + (pr.endZ - pr.startZ) * t;

      if (t >= 1) {
        const killer = this.towers.get(pr.towerId);
        if (pr.splashRadius > 0) {
          this.events.onShellImpact?.(pr.endX, pr.endY, pr.endZ, pr.splashRadius);
          const rSq = pr.splashRadius * pr.splashRadius;
          for (let j = 0; j < this.enemies.length; j++) {
            const e = this.enemies[j];
            if (!e.alive || e.koTimer > 0) continue;
            const dx = e.x - pr.endX;
            const dz = e.z - pr.endZ;
            const dSq = dx * dx + dz * dz;
            if (dSq <= rSq) {
              const falloff = 1 - (Math.sqrt(dSq) / pr.splashRadius) * 0.4;
              const res = applyDamageToEnemy(e, pr.damage * falloff, pr.armorPierce);
              if (res.killed) this.handleEnemyKilled(e, killer);
            }
          }
        } else if (pr.targetId) {
          const target = this.enemyMap.get(pr.targetId);
          if (target && target.alive && target.koTimer === 0) {
            const res = applyDamageToEnemy(target, pr.damage, pr.armorPierce);
            this.events.onBulletImpact?.(pr.endX, pr.endY, pr.endZ);
            if (res.killed) this.handleEnemyKilled(target, killer);
          }
        }
        pr.active = false;
        pr.targetId = null;
      }
    }

    // 5. Wave Clear & Victory / Defeat Evaluation
    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveActive = false;
      const clearedWave = WAVES[this.currentWave - 1];
      if (clearedWave) {
        this.credits += clearedWave.clearBonus;
        this.score += clearedWave.clearBonus * 3;
        if (this.currentWave < WAVES.length) {
          this.nextWaveCountdown = WAVE_PREP_DURATION;
          this.events.onAnnouncement?.(
            `WAVE ${clearedWave.waveNumber} 撃退成功！報酬 +${clearedWave.clearBonus} CR`,
            2.8
          );
        }
        this.events.onWaveCleared?.(clearedWave.waveNumber, clearedWave.clearBonus);
      }
      this.events.onStateChanged?.();
    }

    const outcome = checkVictoryOrDefeat({
      baseHp: this.baseHp,
      currentWave: this.currentWave,
      totalWaves: WAVES.length,
      waveActive: this.waveActive,
      pendingSpawns: this.spawnQueue.length,
      livingEnemies: this.enemies.length,
    });
    if (outcome !== 'ongoing') {
      this.pendingOutcome = outcome;
      this.events.onOutcomePending?.(outcome);
    }
  }
}
