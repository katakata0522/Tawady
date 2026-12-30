import {
  EARLY_CALL_MAX_BONUS,
  ENEMY_BLUEPRINTS,
  ROAD_CONTROL_POINTS,
  SELL_REFUND_RATIO,
  TOWER_BLUEPRINTS,
  WAVES,
  WAVE_PREP_DURATION,
} from './config';
import {
  EnemyType,
  EnemyUnit,
  PlacedTower,
  TargetPriority,
  TowerLevelStats,
  TowerType,
  Vec2,
} from './types';

export interface PathSample {
  x: number;
  z: number;
  tx: number; // unit tangent x
  tz: number; // unit tangent z
  nx: number; // unit right normal x
  nz: number; // unit right normal z
  heading: number; // radians atan2(tx, tz)
}

export interface RoadPath {
  points: Vec2[];
  cumDist: number[];
  totalLength: number;
}

/**
 * Generates a smooth Catmull-Rom sampled polyline from 2D control points.
 * Pure math (no Three.js dependency) so unit tests run directly in Node.
 */
export function buildRoadPath(
  controlPoints: Vec2[] = ROAD_CONTROL_POINTS,
  subdivisionsPerSegment = 14
): RoadPath {
  const points: Vec2[] = [];
  const n = controlPoints.length;

  for (let i = 0; i < n - 1; i++) {
    const p0 = controlPoints[Math.max(0, i - 1)];
    const p1 = controlPoints[i];
    const p2 = controlPoints[i + 1];
    const p3 = controlPoints[Math.min(n - 1, i + 2)];

    const steps = i === n - 2 ? subdivisionsPerSegment + 1 : subdivisionsPerSegment;
    for (let s = 0; s < steps; s++) {
      const t = s / subdivisionsPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;

      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      points.push({ x, z });
    }
  }

  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dz = points[i].z - points[i - 1].z;
    total += Math.hypot(dx, dz);
    cumDist.push(total);
  }

  return { points, cumDist, totalLength: total };
}

export function sampleRoadPathInto(path: RoadPath, distance: number, out: PathSample): PathSample {
  const clamped = Math.max(0, Math.min(path.totalLength, distance));
  const { points, cumDist } = path;
  let lo = 0;
  let hi = cumDist.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumDist[mid] <= clamped) lo = mid;
    else hi = mid;
  }

  const segLen = Math.max(1e-5, cumDist[hi] - cumDist[lo]);
  const alpha = (clamped - cumDist[lo]) / segLen;
  const a = points[lo];
  const b = points[hi];

  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.max(1e-5, Math.hypot(dx, dz));
  const tx = dx / len;
  const tz = dz / len;

  out.x = a.x + dx * alpha;
  out.z = a.z + dz * alpha;
  out.tx = tx;
  out.tz = tz;
  // Right-hand perpendicular vector in XZ plane
  out.nx = -tz;
  out.nz = tx;
  out.heading = Math.atan2(tx, tz);
  return out;
}

export function sampleRoadPath(path: RoadPath, distance: number): PathSample {
  return sampleRoadPathInto(path, distance, {
    x: 0,
    z: 0,
    tx: 0,
    tz: 1,
    nx: -1,
    nz: 0,
    heading: 0,
  });
}

export function getTowerStats(type: TowerType, level: 1 | 2 | 3): TowerLevelStats {
  return TOWER_BLUEPRINTS[type].levels[level - 1];
}

export function getUpgradeCost(tower: PlacedTower): number | null {
  if (tower.level >= 3) return null;
  return getTowerStats(tower.type, tower.level).upgradeCost;
}

export function getSellValue(tower: PlacedTower): number {
  return Math.round(tower.totalInvested * SELL_REFUND_RATIO);
}

export function canAffordBuild(credits: number, type: TowerType): boolean {
  return credits >= TOWER_BLUEPRINTS[type].cost;
}

export function calculateEarlyCallBonus(remainingSeconds: number): number {
  if (remainingSeconds <= 0) return 0;
  const ratio = Math.min(1, remainingSeconds / WAVE_PREP_DURATION);
  return Math.max(5, Math.round(ratio * EARLY_CALL_MAX_BONUS));
}

/**
 * Applies damage with flat armor mitigation, armor pierce, and regenerating energy shield absorption.
 */
export function applyDamageToEnemy(
  enemy: EnemyUnit,
  rawDamage: number,
  armorPierce: number
): { dealtShield: number; dealtHp: number; killed: boolean } {
  if (!enemy.alive || enemy.koTimer > 0) {
    return { dealtShield: 0, dealtHp: 0, killed: false };
  }

  let remaining = Math.max(1, rawDamage);
  let dealtShield = 0;
  let dealtHp = 0;

  if (enemy.shield > 0) {
    const absorbed = Math.min(enemy.shield, remaining);
    enemy.shield = Math.max(0, enemy.shield - absorbed);
    dealtShield = absorbed;
    remaining -= absorbed;
  }

  if (remaining > 0) {
    const effectiveArmor = enemy.armor * (1 - Math.max(0, Math.min(1, armorPierce)));
    const mitigated = Math.max(rawDamage * 0.2, remaining - effectiveArmor);
    const applied = Math.min(enemy.hp, mitigated);
    enemy.hp = Math.max(0, enemy.hp - applied);
    dealtHp = applied;
  }

  enemy.hitFlashTimer = 0.08;

  if (enemy.hp <= 0) {
    enemy.koTimer = enemy.koDuration;
    return { dealtShield, dealtHp, killed: true };
  }
  return { dealtShield, dealtHp, killed: false };
}

export function applySlowToEnemy(
  enemy: EnemyUnit,
  slowFactor: number,
  duration: number
): void {
  if (!enemy.alive || enemy.koTimer > 0 || slowFactor <= 0) return;
  if (slowFactor >= enemy.slowFactor) {
    enemy.slowFactor = slowFactor;
    enemy.slowTimer = Math.max(enemy.slowTimer, duration);
  } else {
    enemy.slowTimer = Math.max(enemy.slowTimer, duration * 0.65);
  }
}

export function getEffectiveEnemySpeed(enemy: EnemyUnit): number {
  const slowMult = enemy.slowTimer > 0 ? 1 - Math.min(0.7, enemy.slowFactor) : 1;
  return enemy.speed * slowMult;
}

/**
 * Selects the best living enemy in range according to the turret's TargetPriority.
 */
export function selectTowerTarget(
  tower: PlacedTower,
  enemies: EnemyUnit[]
): EnemyUnit | null {
  const stats = getTowerStats(tower.type, tower.level);
  const rangeSq = stats.range * stats.range;

  let best: EnemyUnit | null = null;
  let bestMetric = -Infinity;

  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e.alive || e.koTimer > 0) continue;
    const dx = e.x - tower.x;
    const dz = e.z - tower.z;
    const distSq = dx * dx + dz * dz;
    if (distSq > rangeSq) continue;

    let metric = 0;
    if (tower.priority === 'first') {
      metric = e.pathDist;
    } else if (tower.priority === 'strongest') {
      metric = e.hp + e.shield;
    } else {
      metric = -distSq;
    }

    if (metric > bestMetric) {
      bestMetric = metric;
      best = e;
    }
  }

  return best;
}

/**
 * Aegis Command vehicle emits a tactical shield recharge aura to nearby convoy allies.
 */
export function applyAegisAura(aegis: EnemyUnit, allies: EnemyUnit[]): number {
  if (!aegis.alive || aegis.koTimer > 0 || aegis.behavior !== 'support') return 0;
  const auraRadiusSq = 7.5 * 7.5;
  let shieldedCount = 0;

  for (let i = 0; i < allies.length; i++) {
    const ally = allies[i];
    if (!ally.alive || ally.koTimer > 0) continue;
    const dx = ally.x - aegis.x;
    const dz = ally.z - aegis.z;
    if (dx * dx + dz * dz <= auraRadiusSq) {
      const cap = Math.max(ally.maxShield, Math.round(ally.maxHp * 0.25));
      ally.maxShield = Math.max(ally.maxShield, cap);
      ally.shield = Math.min(ally.maxShield, ally.shield + 35);
      shieldedCount++;
    }
  }
  return shieldedCount;
}

export function createEnemyUnit(
  id: string,
  type: EnemyType,
  hpMultiplier: number,
  path: RoadPath,
  spawnIndex: number
): EnemyUnit {
  const bp = ENEMY_BLUEPRINTS[type];
  const start = sampleRoadPath(path, 0);
  const maxHp = Math.round(bp.maxHp * hpMultiplier);
  const maxShield = Math.round(bp.maxShield * hpMultiplier);

  return {
    id,
    type,
    hp: maxHp,
    maxHp,
    shield: maxShield,
    maxShield,
    speed: bp.speed,
    armor: bp.armor,
    bounty: bp.bounty,
    scoreValue: bp.scoreValue,
    baseDamage: bp.baseDamage,
    radius: bp.radius,
    behavior: bp.behavior,
    pathDist: 0,
    lateralOffset: bp.behavior === 'evasive' ? (spawnIndex % 2 === 0 ? 0.75 : -0.75) : 0,
    weavePhase: spawnIndex * 1.3,
    x: start.x,
    y: 0,
    z: start.z,
    heading: start.heading,
    slowTimer: 0,
    slowFactor: 0,
    hitFlashTimer: 0,
    shieldPulseTimer: 2.2,
    koTimer: 0,
    koDuration: type === 'tank' ? 0.55 : 0.36,
    alive: true,
    reachedBase: false,
    rewarded: false,
  };
}

export function checkVictoryOrDefeat(params: {
  baseHp: number;
  currentWave: number;
  totalWaves: number;
  waveActive: boolean;
  pendingSpawns: number;
  livingEnemies: number;
}): 'victory' | 'defeat' | 'ongoing' {
  if (params.baseHp <= 0) return 'defeat';
  if (
    params.currentWave >= params.totalWaves &&
    !params.waveActive &&
    params.pendingSpawns === 0 &&
    params.livingEnemies === 0
  ) {
    return 'victory';
  }
  return 'ongoing';
}

export function computeGroundDistanceToRoad(
  x: number,
  z: number,
  path: RoadPath
): number {
  let minSq = Infinity;
  for (let i = 0; i < path.points.length; i++) {
    const dx = x - path.points[i].x;
    const dz = z - path.points[i].z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

/**
 * Natural canyon terrain elevation function used by terrain mesh, props, pads, and road grounding.
 */
export function groundHeightAt(x: number, z: number, path?: RoadPath): number {
  const distFromCenter = Math.hypot(x * 0.78, z * 0.95);
  // Subtle natural undulating valley floor
  const undulation =
    Math.sin(x * 0.09) * Math.cos(z * 0.11) * 0.22 +
    Math.sin((x + z) * 0.05) * 0.15;

  // Canyon walls rising smoothly outside the playable valley basin (> 32m)
  let rimRise = 0;
  if (distFromCenter > 29) {
    const t = Math.min(1, (distFromCenter - 29) / 36);
    const terrace = Math.floor(t * 4.5) * 0.55 + (t * 4.5 - Math.floor(t * 4.5)) * 0.55;
    rimRise = t * t * 14.5 + terrace * 1.4 + Math.sin(x * 0.18 + z * 0.14) * 1.2 * t;
  }

  // Flatten valley basin near road so road sits cleanly flush at y ≈ 0.04
  if (path) {
    const roadDist = computeGroundDistanceToRoad(x, z, path);
    if (roadDist < 4.4) {
      const blend = Math.max(0, Math.min(1, (roadDist - 2.6) / 1.8));
      return (undulation + rimRise) * blend;
    }
  }

  return undulation + rimRise;
}

export function cycleTargetPriority(current: TargetPriority): TargetPriority {
  if (current === 'first') return 'strongest';
  if (current === 'strongest') return 'closest';
  return 'first';
}

export interface WaveCompositionEntry {
  type: EnemyType;
  name: string;
  count: number;
}

/**
 * Aggregates enemy vehicle counts for a given 0-based wave index so the HUD can preview threats.
 */
export function getWaveComposition(waveIndex: number): WaveCompositionEntry[] {
  const wave = WAVES[waveIndex];
  if (!wave) return [];

  const totals = new Map<EnemyType, number>();
  const order: EnemyType[] = [];

  for (let i = 0; i < wave.groups.length; i++) {
    const group = wave.groups[i];
    if (!totals.has(group.type)) {
      order.push(group.type);
      totals.set(group.type, group.count);
    } else {
      totals.set(group.type, (totals.get(group.type) ?? 0) + group.count);
    }
  }

  return order.map((type) => ({
    type,
    name: ENEMY_BLUEPRINTS[type].name,
    count: totals.get(type) ?? 0,
  }));
}

/**
 * Computes effective single-target damage per second for a turret at a specific upgrade tier.
 */
export function calculateTowerDps(type: TowerType, level: 1 | 2 | 3): number {
  const stats = getTowerStats(type, level);
  return Math.round(stats.damage * stats.fireRate);
}

