import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILD_PADS, ROAD_WIDTH, STARTING_CREDITS, TOWER_BLUEPRINTS, WAVES } from './config';
import {
  DamageResult,
  applyAegisAura,
  applyDamageToEnemy,
  applyDamageToEnemyInto,
  applySlowToEnemy,
  buildRoadPath,
  calculateEarlyCallBonus,
  calculateTowerDps,
  canAffordBuild,
  checkVictoryOrDefeat,
  computeGroundDistanceToRoad,
  createEnemyUnit,
  getEffectiveEnemySpeed,
  getEffectiveStatsForTier,
  getEffectiveStatsInto,
  getEffectiveTowerStats,
  getNextLevelEffectiveTowerStats,
  getSellValue,
  getTowerStats,
  getUpgradeCost,
  getWaveComposition,
  groundHeightAt,
  groundHeightWithRoadDist,
  sampleRoadPath,
  selectTowerTarget,
} from './rules';
import { PlacedTower, TowerLevelStats, TowerType, WorldOverlayState } from './types';
import { isOverlayStateEqual } from './worldOverlayProjector';

function makeTower(overrides: Partial<PlacedTower> = {}): PlacedTower {
  return {
    id: 'tw-1',
    padId: 'pad-01',
    type: 'vulcan',
    level: 1,
    x: 0,
    z: 0,
    elevation: 0.5,
    priority: 'first',
    totalInvested: 100,
    cooldown: 0,
    yaw: 0,
    pitch: 0,
    recoil: 0,
    spinAngle: 0,
    muzzleFlashTimer: 0,
    kills: 0,
    totalDamage: 0,
    shotCounter: 0,
    ...overrides,
  };
}

test('road spline path has positive length, monotonic sampling, and tight AABB bounds', () => {
  const path = buildRoadPath();
  assert.ok(path.totalLength > 80);
  const start = sampleRoadPath(path, 0);
  const mid = sampleRoadPath(path, path.totalLength * 0.5);
  const end = sampleRoadPath(path, path.totalLength);
  assert.ok(Math.hypot(mid.x - start.x, mid.z - start.z) > 10);
  assert.ok(Math.hypot(end.x - start.x, end.z - start.z) > 30);

  assert.ok(path.minX < path.maxX && path.minZ < path.maxZ);
  for (const pt of path.points) {
    assert.ok(pt.x >= path.minX && pt.x <= path.maxX);
    assert.ok(pt.z >= path.minZ && pt.z <= path.maxZ);
  }
});

test('all 12 tactical build pads remain clear of the road centerline', () => {
  const path = buildRoadPath();
  assert.equal(BUILD_PADS.length, 12);
  for (const pad of BUILD_PADS) {
    const dist = computeGroundDistanceToRoad(pad.x, pad.z, path);
    assert.ok(dist > ROAD_WIDTH * 0.72, `Pad ${pad.id} too close to road (${dist.toFixed(2)})`);
  }
});

test('armor mitigation, railgun pierce, and EMP shield bonus work accurately', () => {
  const path = buildRoadPath();
  const tank = createEnemyUnit('e1', 'tank', 1, path, 0);
  const lowPierce = applyDamageToEnemy(tank, 20, 0.0);
  assert.equal(lowPierce.mitigated, true);

  const tank2 = createEnemyUnit('e2', 'tank', 1, path, 0);
  const fullPierce = applyDamageToEnemy(tank2, 115, 1.0);
  assert.equal(fullPierce.mitigated, false);
  assert.equal(fullPierce.dealtHp, 115);

  const aegis = createEnemyUnit('e3', 'aegis', 1, path, 0);
  const startShield = aegis.shield;
  const bonusHit = applyDamageToEnemy(aegis, 40, 0.5, 1.0, 2.0);
  assert.equal(bonusHit.dealtShield, 80);
  assert.equal(aegis.shield, startShield - 80);
});

test('Aegis aura recharges nearby allies and cryo slow reduces speed', () => {
  const path = buildRoadPath();
  const aegis = createEnemyUnit('a1', 'aegis', 1, path, 0);
  const buggy = createEnemyUnit('b1', 'buggy', 1, path, 1);
  const shielded = applyAegisAura(aegis, [aegis, buggy]);
  assert.equal(shielded, 2);
  assert.ok(buggy.shield > 0);

  const baseSpeed = getEffectiveEnemySpeed(buggy);
  applySlowToEnemy(buggy, 0.5, 2.5);
  assert.ok(getEffectiveEnemySpeed(buggy) < baseSpeed * 0.6);
});

test('effective tower stats stack Vampire Survivors upgrades and next-level previews cleanly', () => {
  const tw = makeTower({ type: 'vulcan', level: 1 });
  const base = getEffectiveTowerStats(tw, {}, false);
  const boosted = getEffectiveTowerStats(
    tw,
    { tungsten_rounds: 2, autoloader: 2, long_range_optics: 1, vulcan_barrage: 1 },
    true
  );
  assert.ok(boosted.damage > base.damage);
  assert.ok(boosted.range > base.range);
  assert.ok(boosted.fireRate > base.fireRate * 2.2);
  assert.ok(boosted.armorPierce > base.armorPierce);

  const nextPreview = getNextLevelEffectiveTowerStats(tw, { autoloader: 1 }, false);
  assert.ok(nextPreview);
  assert.ok(nextPreview.damage > base.damage);
  assert.ok(nextPreview.range > base.range);
});

test('turret target selection respects first, strongest, and closest priorities', () => {
  const path = buildRoadPath();
  const e1 = createEnemyUnit('e1', 'buggy', 1, path, 0);
  e1.x = 5;
  e1.z = 0;
  e1.pathDist = 45;
  const e2 = createEnemyUnit('e2', 'tank', 1, path, 1);
  e2.x = 8;
  e2.z = 0;
  e2.pathDist = 20;
  const e3 = createEnemyUnit('e3', 'apc', 1, path, 2);
  e3.x = 2;
  e3.z = 0;
  e3.pathDist = 30;

  assert.equal(selectTowerTarget(makeTower({ priority: 'first' }), [e1, e2, e3])?.id, 'e1');
  assert.equal(selectTowerTarget(makeTower({ priority: 'strongest' }), [e1, e2, e3])?.id, 'e2');
  assert.equal(selectTowerTarget(makeTower({ priority: 'closest' }), [e1, e2, e3])?.id, 'e3');
});

test('economy, victory/defeat, terrain elevation, and wave intel behave consistently', () => {
  assert.equal(canAffordBuild(STARTING_CREDITS, 'vulcan'), true);
  assert.equal(getUpgradeCost(makeTower({ level: 1 })), TOWER_BLUEPRINTS.vulcan.levels[0].upgradeCost);
  assert.equal(getUpgradeCost(makeTower({ level: 3 })), null);
  assert.equal(getSellValue(makeTower({ totalInvested: 100 })), 70);
  assert.ok(calculateEarlyCallBonus(12) > calculateEarlyCallBonus(3));

  assert.equal(
    checkVictoryOrDefeat({
      baseHp: 0,
      currentWave: 2,
      totalWaves: WAVES.length,
      waveActive: true,
      pendingSpawns: 3,
      livingEnemies: 1,
    }),
    'defeat'
  );
  assert.equal(
    checkVictoryOrDefeat({
      baseHp: 18,
      currentWave: WAVES.length,
      totalWaves: WAVES.length,
      waveActive: false,
      pendingSpawns: 0,
      livingEnemies: 0,
    }),
    'victory'
  );

  const path = buildRoadPath();
  assert.ok(groundHeightAt(48, 48, path) > groundHeightAt(0, 0, path) + 2);
  assert.equal(getWaveComposition(0)[0].count, 6);
  for (const t of ['vulcan', 'howitzer', 'railgun', 'cryo'] as TowerType[]) {
    assert.ok(calculateTowerDps(t, 2) > calculateTowerDps(t, 1));
    assert.ok(getTowerStats(t, 3).range > getTowerStats(t, 1).range);
  }
});

test('zero-allocation stats/damage/terrain helpers and wave cache match reference outputs identically', () => {
  const upgrades = {
    tungsten_rounds: 2,
    autoloader: 2,
    long_range_optics: 1,
    vulcan_barrage: 1,
    incendiary_cluster: 2,
    railgun_overcharge: 1,
    cryo_core: 2,
  };
  const scratchStats: TowerLevelStats = {
    damage: 0,
    range: 0,
    fireRate: 0,
    splashRadius: 0,
    armorPierce: 0,
    slowFactor: 0,
    slowDuration: 0,
    upgradeCost: 0,
  };

  for (const type of ['vulcan', 'howitzer', 'railgun', 'cryo'] as TowerType[]) {
    for (const level of [1, 2, 3] as const) {
      for (const overdrive of [false, true]) {
        const ref = getEffectiveStatsForTier(type, level, upgrades, overdrive);
        const into = getEffectiveStatsInto(type, level, upgrades, overdrive, scratchStats);
        assert.equal(into, scratchStats);
        assert.deepEqual(into, ref);
      }
    }
  }

  const path = buildRoadPath();
  const a1 = createEnemyUnit('a1', 'aegis', 2, path, 0);
  const a2 = createEnemyUnit('a2', 'aegis', 2, path, 0);
  const scratchDamage: DamageResult = {
    dealtShield: 0,
    dealtHp: 0,
    totalDealt: 0,
    mitigated: false,
    killed: false,
  };
  const refHit = applyDamageToEnemy(a1, 140, 0.35, 1.1, 1.5);
  const intoHit = applyDamageToEnemyInto(a2, 140, 0.35, 1.1, 1.5, scratchDamage);
  assert.equal(intoHit, scratchDamage);
  assert.deepEqual(intoHit, refHit);
  assert.equal(a2.hp, a1.hp);
  assert.equal(a2.shield, a1.shield);

  for (const [x, z] of [
    [0, 0],
    [-24, -18],
    [27.8, 17.0],
    [48, -32],
  ]) {
    const roadDist = computeGroundDistanceToRoad(x, z, path);
    assert.equal(groundHeightWithRoadDist(x, z, roadDist), groundHeightAt(x, z, path));
  }

  assert.equal(getWaveComposition(0), getWaveComposition(0));
});

test('isOverlayStateEqual skips identical frames and detects coordinate or state changes', () => {
  const makeState = (): WorldOverlayState => ({
    markers: [
      {
        id: 'e1',
        type: 'apc',
        screenX: 400,
        screenY: 300,
        hpRatio: 0.75,
        shieldRatio: 0,
        isBoss: false,
        slowed: false,
        burning: false,
        targeted: false,
      },
    ],
    popups: [],
    spawnGate: { visible: true, screenX: 200, screenY: 160 },
    citadel: { visible: true, screenX: 1180, screenY: 620 },
    radial: null,
    towerBadges: [
      { id: 'tw-1', padId: 'D1', level: 1, canUpgrade: true, screenX: 500, screenY: 600 },
    ],
    hoveredEmptyPad: null,
    skillAim: null,
  });

  const a = makeState();
  const b = makeState();
  assert.equal(isOverlayStateEqual(a, b), true);

  b.citadel.screenX = 1181;
  assert.equal(isOverlayStateEqual(a, b), false);

  const c = makeState();
  c.markers[0].targeted = true;
  assert.equal(isOverlayStateEqual(a, c), false);

  const d = makeState();
  d.radial = { kind: 'emptyPad', padId: 'D1', screenX: 460, screenY: 678 };
  assert.equal(isOverlayStateEqual(a, d), false);

  const e = makeState();
  e.towerBadges[0].level = 2;
  assert.equal(isOverlayStateEqual(a, e), false);

  const f = makeState();
  f.towerBadges[0].canUpgrade = false;
  assert.equal(isOverlayStateEqual(a, f), false);
});

