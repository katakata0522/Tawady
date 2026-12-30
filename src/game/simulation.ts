import {
  MAX_BASE_HP,
  PAD_DEF_BY_ID,
  STARTING_CREDITS,
  TOWER_BLUEPRINTS,
  WAVES,
  WAVE_PREP_DURATION,
} from './config';
import {
  DamageResult,
  PathSample,
  RoadPath,
  applyAegisAura,
  applyDamageToEnemyInto,
  applySlowToEnemy,
  calculateEarlyCallBonus,
  canAffordBuild,
  checkVictoryOrDefeat,
  createEnemyUnit,
  getEffectiveEnemySpeed,
  getEffectiveStatsInto,
  getSellValue,
  getUpgradeCost,
  sampleRoadPathInto,
  selectTowerTarget,
} from './rules';
import {
  BurnZone,
  DraftState,
  EnemyType,
  EnemyUnit,
  MvpTowerSummary,
  PlacedTower,
  PopupKind,
  TacticalSkillId,
  TacticalSkillState,
  TargetPriority,
  TowerLevelStats,
  TowerType,
  UpgradeId,
  UpgradeLevels,
} from './types';
import {
  TACTICAL_SKILLS,
  TACTICAL_SKILL_ORDER,
  UPGRADE_CATALOG,
  generateUpgradeChoices,
  getEffectiveSkillCooldown,
  getOrbitalProtocolDamage,
  getOrbitalProtocolInterval,
  getRerollCost,
  getUpgradeLevel,
  getXpForEnemy,
  getXpRequiredForLevel,
} from './upgrades';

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
  isCrit: boolean;
  targetId: string | null;
  towerId: string;
}

export interface MuzzlePos {
  x: number;
  y: number;
  z: number;
}

export interface SkillTargetPayload {
  x?: number;
  z?: number;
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
  onAirstrike?: (x: number, z: number, radius: number) => void;
  onEmpPulse?: (x: number, z: number, radius: number) => void;
  onOrbitalLaser?: (x: number, z: number, radius: number) => void;
  onOverdrive?: () => void;
  onDamagePopup?: (x: number, y: number, z: number, amount: number, kind: PopupKind) => void;
  onCreditPopup?: (x: number, y: number, z: number, amount: number) => void;
  onWaveStarted?: (waveNumber: number, title: string, earlyBonus: number) => void;
  onWaveCleared?: (waveNumber: number, clearBonus: number) => void;
  onDraftOpened?: (draft: DraftState) => void;
  onDraftClosed?: () => void;
  onAnnouncement?: (text: string, duration: number) => void;
  onOutcomePending?: (outcome: 'victory' | 'defeat') => void;
  onStateChanged?: () => void;
}

const BULLET_POOL_SIZE = 48;
const SHELL_POOL_SIZE = 24;
const SKIP_DRAFT_BONUS = 60;

function dampScalar(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

/**
 * Pure, Three.js-free deterministic simulation core for Iron Bastion 3D.
 * Drives tower defense combat, Vampire Survivors-style XP level-ups & stackable 3-choice upgrades,
 * cooldown tactical support skills, auto orbital satellite strikes, burn zones, and zero-GC projectiles.
 */
export class GameSimulation {
  public readonly roadPath: RoadPath;
  private readonly events: SimulationEvents;

  public credits = STARTING_CREDITS;
  public baseHp = MAX_BASE_HP;
  public maxBaseHp = MAX_BASE_HP;
  public score = 0;
  public currentWave = 0;
  public waveActive = false;
  public nextWaveCountdown = 0;
  public kills = 0;
  public damageTaken = 0;
  public elapsedSeconds = 0;
  public waveTitle = '出撃待機';
  public pendingOutcome: 'victory' | 'defeat' | null = null;
  public breachFlashTimer = 0;

  // Vampire Survivors-style progression & cooldown tactical skills
  public commanderLevel = 1;
  public xp = 0;
  public xpToNext = getXpRequiredForLevel(1);
  public upgrades: UpgradeLevels = {};
  public freeRerollsRemaining = 1;
  public overdriveTimer = 0;
  public orbitalCooldown = 0;
  public orbitalMaxCooldown = 0;
  public skills: TacticalSkillState[] = [];
  public draft: DraftState | null = null;
  public burnZones: BurnZone[] = [];

  public readonly towers = new Map<string, PlacedTower>();
  public readonly padToTowerId = new Map<string, string>();
  public readonly enemies: EnemyUnit[] = [];
  public readonly enemyMap = new Map<string, EnemyUnit>();
  public readonly spawnQueue: PendingSpawn[] = [];
  public readonly projectiles: SimProjectile[] = [];

  private nextId = 1;
  private bulletCursor = 0;
  private shellCursor = 0;
  private activeProjectileCount = 0;
  private burnTickAccum = 0;
  private pendingWavePostDraft = false;
  private cachedUpgrades: UpgradeLevels = {};
  private cachedTowerCounts: Record<TowerType, number> = {
    vulcan: 0,
    howitzer: 0,
    railgun: 0,
    cryo: 0,
  };
  private towerCountsDirty = true;
  private cachedMvpTower: MvpTowerSummary | null = null;
  private mvpDirty = true;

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
  private readonly scratchStats: TowerLevelStats = {
    damage: 0,
    range: 0,
    fireRate: 0,
    splashRadius: 0,
    slowFactor: 0,
    slowDuration: 0,
    armorPierce: 0,
    upgradeCost: 0,
  };
  private readonly scratchDamage: DamageResult = {
    dealtShield: 0,
    dealtHp: 0,
    totalDealt: 0,
    mitigated: false,
    killed: false,
  };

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
        isCrit: false,
        targetId: null,
        towerId: '',
      });
    }

    this.initProgression();
  }

  private initProgression(): void {
    this.commanderLevel = 1;
    this.xp = 0;
    this.xpToNext = getXpRequiredForLevel(1);
    this.upgrades = {};
    this.cachedUpgrades = {};
    this.freeRerollsRemaining = 1;
    this.overdriveTimer = 0;
    this.orbitalCooldown = 0;
    this.orbitalMaxCooldown = 0;
    this.draft = null;
    this.burnZones = [];
    this.burnTickAccum = 0;
    this.breachFlashTimer = 0;
    this.pendingWavePostDraft = false;
    this.skills = TACTICAL_SKILL_ORDER.map((id) => ({
      id,
      cooldownRemaining: 0,
      maxCooldown: getEffectiveSkillCooldown(id, this.upgrades),
    }));
  }

  public getSkillState(id: TacticalSkillId): TacticalSkillState {
    for (let i = 0; i < this.skills.length; i++) {
      if (this.skills[i].id === id) return this.skills[i];
    }
    return this.skills[0];
  }

  public hasActiveSkillCooldowns(): boolean {
    for (let i = 0; i < this.skills.length; i++) {
      if (this.skills[i].cooldownRemaining > 0) return true;
    }
    return false;
  }

  public getUpgradesSnapshot(): UpgradeLevels {
    return this.cachedUpgrades;
  }

  public getActiveProjectileCount(): number {
    return this.activeProjectileCount;
  }

  public getTowerCounts(): Record<TowerType, number> {
    if (!this.towerCountsDirty) return this.cachedTowerCounts;
    const counts: Record<TowerType, number> = {
      vulcan: 0,
      howitzer: 0,
      railgun: 0,
      cryo: 0,
    };
    for (const tw of this.towers.values()) {
      counts[tw.type]++;
    }
    this.cachedTowerCounts = counts;
    this.towerCountsDirty = false;
    return counts;
  }

  public getPendingDraftCount(): number {
    return this.pendingWavePostDraft ? 1 : 0;
  }

  public getMvpTower(): MvpTowerSummary | null {
    if (!this.mvpDirty) return this.cachedMvpTower;
    let best: PlacedTower | null = null;
    for (const tw of this.towers.values()) {
      if (!best || tw.totalDamage > best.totalDamage) {
        best = tw;
      }
    }
    this.cachedMvpTower =
      !best || best.totalDamage <= 0
        ? null
        : {
            type: best.type,
            level: best.level,
            kills: best.kills,
            totalDamage: Math.round(best.totalDamage),
          };
    this.mvpDirty = false;
    return this.cachedMvpTower;
  }

  private recordTowerDamage(tower: PlacedTower | undefined, amount: number): void {
    if (!tower || amount <= 0) return;
    tower.totalDamage += amount;
    this.mvpDirty = true;
  }

  public reset(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      this.events.onEnemyRemoved?.(this.enemies[i]);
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
    this.activeProjectileCount = 0;
    this.towerCountsDirty = true;
    this.mvpDirty = true;

    this.credits = STARTING_CREDITS;
    this.maxBaseHp = MAX_BASE_HP;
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
    this.initProgression();
    this.events.onStateChanged?.();
  }

  public buildTower(
    padId: string,
    type: TowerType,
    elevation = 0.5
  ): PlacedTower | null {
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
      totalDamage: 0,
      shotCounter: 0,
    };

    this.towers.set(id, tower);
    this.padToTowerId.set(padId, id);
    this.towerCountsDirty = true;
    this.mvpDirty = true;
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
    this.mvpDirty = true;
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
    this.towerCountsDirty = true;
    this.mvpDirty = true;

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

  public spawnBurnZone(x: number, z: number, radius: number, dps = 28, duration = 4.5): void {
    if (this.burnZones.length >= 12) {
      this.burnZones.shift();
    }
    this.burnZones.push({
      id: `bz-${this.nextId++}`,
      x,
      z,
      radius,
      dps,
      remaining: duration,
      maxDuration: duration,
    });
  }

  private damageMultiplierFor(enemy: EnemyUnit): number {
    const cryoLv = getUpgradeLevel(this.upgrades, 'cryo_core');
    if (enemy.slowTimer > 0 && cryoLv > 0) {
      return 1 + cryoLv * 0.22;
    }
    return 1.0;
  }

  private shieldDamageMultiplier(): number {
    const empLv = getUpgradeLevel(this.upgrades, 'emp_capacitor');
    return 1 + empLv * 0.45;
  }

  private emitDamagePopup(
    enemy: EnemyUnit,
    amount: number,
    baseKind: PopupKind,
    mitigated: boolean
  ): void {
    const rounded = Math.round(amount);
    if (rounded <= 0) return;
    const kind: PopupKind = mitigated && baseKind === 'normal' ? 'mitigated' : baseKind;
    this.events.onDamagePopup?.(enemy.x, 1.55, enemy.z, rounded, kind);
  }

  /**
   * Executes one of the 3 cooldown-based Tactical Support Skills.
   */
  public useSkill(skillId: TacticalSkillId, target: SkillTargetPayload = {}): boolean {
    if (this.draft || this.pendingOutcome) return false;
    const def = TACTICAL_SKILLS[skillId];
    const state = this.getSkillState(skillId);
    if (!def || !state) return false;

    if (state.cooldownRemaining > 0.05) {
      this.events.onAnnouncement?.(`${def.name} クールダウン中`, 1.4);
      return false;
    }

    const uplinkLv = getUpgradeLevel(this.upgrades, 'command_uplink');
    const skillPowerMult = 1 + uplinkLv * 0.22;
    const empLv = getUpgradeLevel(this.upgrades, 'emp_capacitor');
    const incendiaryLv = getUpgradeLevel(this.upgrades, 'incendiary_cluster');

    if (def.targetMode === 'ground') {
      if (typeof target.x !== 'number' || typeof target.z !== 'number') return false;
      const gx = target.x;
      const gz = target.z;
      const radius = (def.aoeRadius ?? 6.4) + (skillId === 'airstrike' ? incendiaryLv * 0.4 : 0);
      const rSq = radius * radius;

      if (skillId === 'airstrike') {
        const strikeDmg = Math.round(145 * skillPowerMult);
        const shieldMult = this.shieldDamageMultiplier();
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (!e.alive || e.koTimer > 0) continue;
          const dx = e.x - gx;
          const dz = e.z - gz;
          if (dx * dx + dz * dz <= rSq) {
            const res = applyDamageToEnemyInto(
              e,
              strikeDmg,
              0.6,
              this.damageMultiplierFor(e),
              shieldMult,
              this.scratchDamage
            );
            this.emitDamagePopup(e, res.totalDealt, 'blast', res.mitigated);
            if (res.killed) this.handleEnemyKilled(e);
          }
        }
        const burnDps = Math.round((26 + incendiaryLv * 10) * skillPowerMult);
        this.spawnBurnZone(gx, gz, radius * 0.72, burnDps, 4.5);
        this.events.onAirstrike?.(gx, gz, radius);
        this.events.onAnnouncement?.('戦術空爆 着弾！', 1.8);
      } else if (skillId === 'emp') {
        const empDmg = Math.round(28 * skillPowerMult * (1 + empLv * 0.25));
        const empSlowDur = 3.5 + empLv * 0.5;
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (!e.alive || e.koTimer > 0) continue;
          const dx = e.x - gx;
          const dz = e.z - gz;
          if (dx * dx + dz * dz <= rSq) {
            const stripped = e.shield;
            e.shield = 0;
            applySlowToEnemy(e, 0.65, empSlowDur);
            const res = applyDamageToEnemyInto(
              e,
              empDmg,
              1.0,
              this.damageMultiplierFor(e),
              1,
              this.scratchDamage
            );
            this.emitDamagePopup(e, stripped + res.totalDealt, 'cryo', false);
            if (res.killed) this.handleEnemyKilled(e);
          }
        }
        this.events.onEmpPulse?.(gx, gz, radius);
        this.events.onAnnouncement?.('EMPパルス 炸裂！', 1.8);
      }
    } else if (skillId === 'overdrive') {
      const duration = 5.0 + uplinkLv * 0.8;
      this.overdriveTimer = Math.max(this.overdriveTimer, duration);
      this.events.onOverdrive?.();
      this.events.onAnnouncement?.(`弾薬過給 起動（連射2倍 / ${duration.toFixed(1)}秒）`, 2.0);
    }

    const maxCd = getEffectiveSkillCooldown(skillId, this.upgrades);
    state.maxCooldown = maxCd;
    state.cooldownRemaining = maxCd;
    this.events.onStateChanged?.();
    return true;
  }

  private getDraftWeightContext() {
    return {
      towerCounts: this.getTowerCounts(),
      baseHpRatio: this.baseHp / Math.max(1, this.maxBaseHp),
    };
  }

  private openUpgradeDraft(source: 'levelup' | 'wave', waveNum: number): void {
    const choices = generateUpgradeChoices(
      this.upgrades,
      Math.max(1, waveNum),
      this.getDraftWeightContext()
    );
    if (choices.length === 0) {
      // All upgrades maxed -> award bonus credits instead
      this.credits += SKIP_DRAFT_BONUS;
      this.events.onAnnouncement?.(`全強化MAX！補給ボーナス +${SKIP_DRAFT_BONUS} CR`, 2.0);
      return;
    }
    this.draft = {
      source,
      commanderLevel: this.commanderLevel,
      waveNumber: waveNum,
      choices,
      rerollsUsed: 0,
    };
    this.events.onDraftOpened?.(this.draft);
    this.events.onStateChanged?.();
  }

  public rerollDraft(): boolean {
    if (!this.draft) return false;
    const cost = getRerollCost(this.freeRerollsRemaining, this.draft.rerollsUsed);
    if (this.credits < cost) {
      this.events.onAnnouncement?.(`引き直し資金不足（必要 ${cost} CR）`, 1.6);
      return false;
    }

    if (this.freeRerollsRemaining > 0) {
      this.freeRerollsRemaining -= 1;
    } else {
      this.credits -= cost;
    }
    this.draft.rerollsUsed += 1;
    this.draft.choices = generateUpgradeChoices(
      this.upgrades,
      Math.max(1, this.draft.waveNumber),
      this.getDraftWeightContext()
    );
    this.events.onStateChanged?.();
    return true;
  }

  private finalizeDraft(): void {
    const wasWaveDraft = this.draft?.source === 'wave' || this.pendingWavePostDraft;
    this.draft = null;
    if (wasWaveDraft && !this.waveActive && this.currentWave < WAVES.length) {
      this.nextWaveCountdown = WAVE_PREP_DURATION;
      this.pendingWavePostDraft = false;
    }
    this.events.onDraftClosed?.();
    this.events.onStateChanged?.();
  }

  public pickUpgrade(upgradeId: UpgradeId): boolean {
    if (!this.draft) return false;
    const offer = this.draft.choices.find((c) => c.id === upgradeId);
    if (!offer) return false;

    const def = UPGRADE_CATALOG[upgradeId];
    const nextLv = Math.min(def.maxLevel, offer.nextLevel);
    this.upgrades[upgradeId] = nextLv;
    this.cachedUpgrades = { ...this.upgrades };

    // Immediate side effects of specific upgrades
    if (upgradeId === 'citadel_nanobots') {
      this.maxBaseHp += 2;
      this.baseHp = Math.min(this.maxBaseHp, this.baseHp + 3);
    } else if (upgradeId === 'command_uplink') {
      for (const s of this.skills) {
        const nextMax = getEffectiveSkillCooldown(s.id, this.upgrades);
        s.maxCooldown = nextMax;
        s.cooldownRemaining = Math.min(s.cooldownRemaining, nextMax);
      }
    } else if (upgradeId === 'orbital_protocol') {
      const interval = getOrbitalProtocolInterval(nextLv);
      this.orbitalMaxCooldown = interval;
      if (nextLv === 1) {
        // Trigger first auto orbital laser shortly after acquiring!
        this.orbitalCooldown = 2.0;
      } else {
        this.orbitalCooldown = Math.min(this.orbitalCooldown, interval);
      }
    }

    this.events.onAnnouncement?.(`強化獲得：${def.name} Lv.${nextLv}`, 2.2);
    this.finalizeDraft();
    return true;
  }

  public skipDraft(): boolean {
    if (!this.draft) return false;
    this.credits += SKIP_DRAFT_BONUS;
    this.events.onAnnouncement?.(`補給クレジット獲得 +${SKIP_DRAFT_BONUS} CR`, 1.8);
    this.finalizeDraft();
    return true;
  }

  public callNextWave(): boolean {
    if (this.waveActive || this.draft || this.currentWave >= WAVES.length) {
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
    this.events.onAnnouncement?.(`WAVE ${waveDef.waveNumber} — ${waveDef.title}`, 2.6);
    this.events.onStateChanged?.();
    return true;
  }

  private acquireProjectile(kind: 'bullet' | 'shell'): SimProjectile | null {
    const startIdx = kind === 'bullet' ? 0 : BULLET_POOL_SIZE;
    const size = kind === 'bullet' ? BULLET_POOL_SIZE : SHELL_POOL_SIZE;
    const cursor = kind === 'bullet' ? this.bulletCursor : this.shellCursor;

    for (let n = 0; n < size; n++) {
      const idx = startIdx + ((cursor + n) % size);
      const pr = this.projectiles[idx];
      if (!pr.active) {
        if (kind === 'bullet') this.bulletCursor = (cursor + n + 1) % size;
        else this.shellCursor = (cursor + n + 1) % size;
        pr.active = true;
        pr.elapsed = 0;
        pr.isCrit = false;
        this.activeProjectileCount++;
        return pr;
      }
    }
    return null;
  }

  private hasRemainingWaveThreats(): boolean {
    if (this.spawnQueue.length > 0) return true;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (e.alive && e.koTimer === 0) return true;
    }
    return false;
  }

  private grantXp(amount: number): void {
    this.xp += amount;
    // Defer level-up if this kill was the final enemy of a wave (avoids back-to-back modals with Wave Clear)
    if (
      this.xp >= this.xpToNext &&
      !this.draft &&
      !this.pendingOutcome &&
      (this.currentWave >= WAVES.length || this.hasRemainingWaveThreats())
    ) {
      this.xp -= this.xpToNext;
      this.commanderLevel += 1;
      this.xpToNext = getXpRequiredForLevel(this.commanderLevel);
      this.openUpgradeDraft('levelup', Math.max(1, this.currentWave));
    }
  }

  private handleEnemyKilled(enemy: EnemyUnit, killerTower?: PlacedTower): void {
    if (enemy.rewarded) return;
    enemy.rewarded = true;

    const spoilsLv = getUpgradeLevel(this.upgrades, 'war_spoils');
    const bounty = Math.round(enemy.bounty * (1 + spoilsLv * 0.18));
    this.credits += bounty;
    this.score += enemy.scoreValue;
    this.kills += 1;
    if (killerTower) {
      killerTower.kills += 1;
      this.mvpDirty = true;
    }

    this.events.onCreditPopup?.(enemy.x, 1.8, enemy.z, bounty);
    const heavy = enemy.type === 'tank' || enemy.type === 'aegis';
    this.events.onEnemyKilled?.(enemy, heavy);

    // Vampire Survivors-style XP progression toward mid-combat 3-choice level-ups
    this.grantXp(getXpForEnemy(enemy.type));
    this.events.onStateChanged?.();
  }

  private removeEnemyAt(index: number): void {
    const enemy = this.enemies[index];
    this.enemyMap.delete(enemy.id);
    const last = this.enemies.length - 1;
    if (index !== last) {
      this.enemies[index] = this.enemies[last];
    }
    this.enemies.pop();
    this.events.onEnemyRemoved?.(enemy);
  }

  private fireAutoOrbitalStrike(): void {
    const lv = getUpgradeLevel(this.upgrades, 'orbital_protocol');
    if (lv <= 0) return;

    // Pick highest-HP living enemy on the field
    let best: EnemyUnit | null = null;
    let bestScore = -1;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.koTimer > 0) continue;
      const metric = e.hp + e.shield;
      if (metric > bestScore) {
        bestScore = metric;
        best = e;
      }
    }
    if (!best) return;

    const radius = 4.6 + lv * 0.35;
    const rSq = radius * radius;
    const dmg = getOrbitalProtocolDamage(lv);
    const gx = best.x;
    const gz = best.z;

    const shieldMult = this.shieldDamageMultiplier();
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive || e.koTimer > 0) continue;
      const dx = e.x - gx;
      const dz = e.z - gz;
      if (dx * dx + dz * dz <= rSq) {
        const res = applyDamageToEnemyInto(
          e,
          dmg,
          1.0,
          this.damageMultiplierFor(e),
          shieldMult,
          this.scratchDamage
        );
        this.emitDamagePopup(e, res.totalDealt, 'pierce', false);
        if (res.killed) this.handleEnemyKilled(e);
      }
    }

    this.events.onOrbitalLaser?.(gx, gz, radius);
    const interval = getOrbitalProtocolInterval(lv);
    this.orbitalMaxCooldown = interval;
    this.orbitalCooldown = interval;
  }

  private fireTower(tower: PlacedTower, target: EnemyUnit, stats: TowerLevelStats): void {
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
    const shieldMult = this.shieldDamageMultiplier();

    tower.recoil = tower.type === 'howitzer' ? 0.55 : tower.type === 'railgun' ? 0.45 : 0.16;
    tower.muzzleFlashTimer = tower.type === 'cryo' ? 0 : 0.065;
    tower.shotCounter += 1;

    if (tower.type === 'cryo') {
      const rSq = stats.splashRadius * stats.splashRadius;
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e.alive || e.koTimer > 0) continue;
        const dx = e.x - tx;
        const dz = e.z - tz;
        if (dx * dx + dz * dz <= rSq) {
          applySlowToEnemy(e, stats.slowFactor, stats.slowDuration);
          const res = applyDamageToEnemyInto(
            e,
            stats.damage,
            stats.armorPierce,
            this.damageMultiplierFor(e),
            shieldMult,
            this.scratchDamage
          );
          this.recordTowerDamage(tower, res.totalDealt);
          this.emitDamagePopup(e, res.totalDealt, 'cryo', res.mitigated);
          if (res.killed) this.handleEnemyKilled(e, tower);
        }
      }
      this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, false);
      return;
    }

    if (tower.type === 'railgun') {
      const res = applyDamageToEnemyInto(
        target,
        stats.damage,
        stats.armorPierce,
        this.damageMultiplierFor(target),
        shieldMult,
        this.scratchDamage
      );
      const killedMain = res.killed;
      this.recordTowerDamage(tower, res.totalDealt);
      this.emitDamagePopup(target, res.totalDealt, 'pierce', res.mitigated);
      this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, killedMain);
      if (killedMain) {
        this.handleEnemyKilled(target, tower);
      }

      // Railgun Overcharge shockwave splash
      const railLv = getUpgradeLevel(this.upgrades, 'railgun_overcharge');
      if (railLv > 0) {
        const shockRadius = 3.6;
        const rSq = shockRadius * shockRadius;
        const shockDmg = stats.damage * (railLv * 0.2);
        for (let i = 0; i < this.enemies.length; i++) {
          const e = this.enemies[i];
          if (e.id === target.id || !e.alive || e.koTimer > 0) continue;
          const dx = e.x - tx;
          const dz = e.z - tz;
          if (dx * dx + dz * dz <= rSq) {
            const sres = applyDamageToEnemyInto(
              e,
              shockDmg,
              0.85,
              this.damageMultiplierFor(e),
              shieldMult,
              this.scratchDamage
            );
            this.recordTowerDamage(tower, sres.totalDealt);
            this.emitDamagePopup(e, sres.totalDealt, 'pierce', false);
            if (sres.killed) this.handleEnemyKilled(e, tower);
          }
        }
      }
      return;
    }

    const dist = Math.hypot(tx - muzzle.x, ty - muzzle.y, tz - muzzle.z);
    if (tower.type === 'vulcan') {
      const vulcanLv = getUpgradeLevel(this.upgrades, 'vulcan_barrage');
      const critEvery = vulcanLv > 0 ? Math.max(2, 6 - vulcanLv) : 0;
      const isCrit = critEvery > 0 && tower.shotCounter % critEvery === 0;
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
        pr.damage = isCrit ? stats.damage * 2 : stats.damage;
        pr.armorPierce = stats.armorPierce;
        pr.splashRadius = 0;
        pr.isCrit = isCrit;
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
      pr.isCrit = false;
      pr.targetId = target.id;
      pr.towerId = tower.id;
    }
    this.events.onTowerFired?.(tower, target, muzzle.x, muzzle.y, muzzle.z, false);
  }

  public step(simDt: number): void {
    if (this.pendingOutcome || this.draft) return;
    this.elapsedSeconds += simDt;

    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - simDt);
    }
    if (this.breachFlashTimer > 0) {
      this.breachFlashTimer = Math.max(0, this.breachFlashTimer - simDt);
    }

    // Tick tactical support skill cooldowns (also cool down smoothly between waves)
    for (let i = 0; i < this.skills.length; i++) {
      if (this.skills[i].cooldownRemaining > 0) {
        this.skills[i].cooldownRemaining = Math.max(0, this.skills[i].cooldownRemaining - simDt);
      }
    }

    // Auto Orbital Satellite Protocol (Vampire Survivors auto-weapon!)
    const orbitalLv = getUpgradeLevel(this.upgrades, 'orbital_protocol');
    if (orbitalLv > 0 && this.waveActive) {
      this.orbitalCooldown -= simDt;
      if (this.orbitalCooldown <= 0) {
        let hasLiveTarget = false;
        for (let i = 0; i < this.enemies.length; i++) {
          if (this.enemies[i].alive && this.enemies[i].koTimer === 0) {
            hasLiveTarget = true;
            break;
          }
        }
        if (hasLiveTarget) {
          this.fireAutoOrbitalStrike();
        }
      }
    }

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

    // 2. Burn Zones
    if (this.burnZones.length > 0) {
      this.burnTickAccum += simDt;
      const shouldTick = this.burnTickAccum >= 0.4;
      if (shouldTick) this.burnTickAccum -= 0.4;

      for (let b = this.burnZones.length - 1; b >= 0; b--) {
        const zone = this.burnZones[b];
        zone.remaining -= simDt;
        if (shouldTick) {
          const rSq = zone.radius * zone.radius;
          const tickDmg = zone.dps * 0.4;
          const shieldMult = this.shieldDamageMultiplier();
          for (let j = 0; j < this.enemies.length; j++) {
            const e = this.enemies[j];
            if (!e.alive || e.koTimer > 0) continue;
            const dx = e.x - zone.x;
            const dz = e.z - zone.z;
            if (dx * dx + dz * dz <= rSq) {
              e.burnTimer = Math.max(e.burnTimer, 0.75);
              e.burnDps = zone.dps;
              const res = applyDamageToEnemyInto(
                e,
                tickDmg,
                0.65,
                this.damageMultiplierFor(e),
                shieldMult,
                this.scratchDamage
              );
              this.emitDamagePopup(e, res.totalDealt, 'burn', false);
              if (res.killed) this.handleEnemyKilled(e);
            }
          }
        }
        if (zone.remaining <= 0) {
          this.burnZones.splice(b, 1);
        }
      }
    }

    // 3. Enemy Pathing, Aegis Aura, KO Decay & Base Breach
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

      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - simDt);
        if (e.burnTimer === 0) e.burnDps = 0;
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
        this.breachFlashTimer = 0.65;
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

    // 4. Turret Targeting, Smooth Yaw Tracking, Firing & Recoil Recovery
    const overdriveActive = this.overdriveTimer > 0;
    const stats = this.scratchStats;
    for (const tower of this.towers.values()) {
      getEffectiveStatsInto(tower.type, tower.level, this.upgrades, overdriveActive, stats);
      tower.cooldown = Math.max(0, tower.cooldown - simDt);
      tower.recoil = dampScalar(tower.recoil, 0, 14, simDt);
      tower.muzzleFlashTimer = Math.max(0, tower.muzzleFlashTimer - simDt);

      const target = selectTowerTarget(tower, this.enemies, stats.range);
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
        if (tower.cooldown <= 0 && !this.draft) {
          this.fireTower(tower, target, stats);
          tower.cooldown = 1 / stats.fireRate;
        }
      }
    }

    // 5. Pooled Projectiles & Ballistic Detonations
    if (this.activeProjectileCount > 0) {
      const incendiaryLv = getUpgradeLevel(this.upgrades, 'incendiary_cluster');
      const projShieldMult = this.shieldDamageMultiplier();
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
            if (incendiaryLv > 0) {
              this.spawnBurnZone(
                pr.endX,
                pr.endZ,
                Math.max(2.6, pr.splashRadius * 0.72),
                22 + incendiaryLv * 10,
                3.8
              );
            }
            const rSq = pr.splashRadius * pr.splashRadius;
            for (let j = 0; j < this.enemies.length; j++) {
              const e = this.enemies[j];
              if (!e.alive || e.koTimer > 0) continue;
              const dx = e.x - pr.endX;
              const dz = e.z - pr.endZ;
              const dSq = dx * dx + dz * dz;
              if (dSq <= rSq) {
                const falloff = 1 - (Math.sqrt(dSq) / pr.splashRadius) * 0.4;
                const res = applyDamageToEnemyInto(
                  e,
                  pr.damage * falloff,
                  pr.armorPierce,
                  this.damageMultiplierFor(e),
                  projShieldMult,
                  this.scratchDamage
                );
                this.recordTowerDamage(killer, res.totalDealt);
                this.emitDamagePopup(e, res.totalDealt, 'blast', res.mitigated);
                if (res.killed) this.handleEnemyKilled(e, killer);
              }
            }
          } else if (pr.targetId) {
            const target = this.enemyMap.get(pr.targetId);
            if (target && target.alive && target.koTimer === 0) {
              const res = applyDamageToEnemyInto(
                target,
                pr.damage,
                pr.armorPierce,
                this.damageMultiplierFor(target),
                projShieldMult,
                this.scratchDamage
              );
              this.recordTowerDamage(killer, res.totalDealt);
              this.emitDamagePopup(target, res.totalDealt, pr.isCrit ? 'crit' : 'normal', res.mitigated);
              this.events.onBulletImpact?.(pr.endX, pr.endY, pr.endZ);
              if (res.killed) this.handleEnemyKilled(target, killer);
            }
          }
          pr.active = false;
          pr.targetId = null;
          this.activeProjectileCount--;
        }
      }
    }

    // 6. Wave Clear -> Post-Wave 3-Choice Upgrade & Victory / Defeat Evaluation
    if (this.waveActive && this.spawnQueue.length === 0 && this.enemies.length === 0) {
      this.waveActive = false;
      const clearedWave = WAVES[this.currentWave - 1];
      if (clearedWave) {
        const spoilsLv = getUpgradeLevel(this.upgrades, 'war_spoils');
        const bonus = Math.round(clearedWave.clearBonus * (1 + spoilsLv * 0.15));
        this.credits += bonus;
        this.score += bonus * 3;

        const nanoLv = getUpgradeLevel(this.upgrades, 'citadel_nanobots');
        if (nanoLv > 0) {
          this.baseHp = Math.min(this.maxBaseHp, this.baseHp + nanoLv);
        }

        if (this.currentWave < WAVES.length && this.baseHp > 0) {
          this.events.onAnnouncement?.(
            `WAVE ${clearedWave.waveNumber} 撃退！報酬 +${bonus} CR`,
            2.4
          );
          this.events.onWaveCleared?.(clearedWave.waveNumber, bonus);
          if (!this.draft) {
            this.openUpgradeDraft('wave', clearedWave.waveNumber);
          } else {
            this.pendingWavePostDraft = true;
          }
        } else {
          this.events.onWaveCleared?.(clearedWave.waveNumber, bonus);
        }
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
