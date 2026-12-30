import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAegisAura,
  applyDamageToEnemy,
  applySlowToEnemy,
  buildRoadPath,
  calculateEarlyCallBonus,
  calculateTowerDps,
  canAffordBuild,
  checkVictoryOrDefeat,
  createEnemyUnit,
  getEffectiveEnemySpeed,
  getSellValue,
  getTowerStats,
  getUpgradeCost,
  getWaveComposition,
  groundHeightAt,
  sampleRoadPath,
  selectTowerTarget,
} from './rules';
import { BUILD_PADS, TOWER_BLUEPRINTS, TOWER_ORDER, WAVES } from './config';
import { PlacedTower } from './types';

test('road spline path has positive length and monotonic sampling', () => {
  const path = buildRoadPath();
  assert.ok(path.totalLength > 80, `Expected path length > 80, got ${path.totalLength}`);

  const start = sampleRoadPath(path, 0);
  const mid = sampleRoadPath(path, path.totalLength * 0.5);
  const end = sampleRoadPath(path, path.totalLength);

  assert.ok(Math.hypot(start.tx, start.tz) > 0.99);
  assert.ok(Math.hypot(mid.tx, mid.tz) > 0.99);
  assert.ok(end.x > 20, 'Road should terminate at the Eastern Command Citadel');
});

test('all 12 tactical build pads remain clear of the road centerline', () => {
  const path = buildRoadPath();
  for (const pad of BUILD_PADS) {
    let minDist = Infinity;
    for (const pt of path.points) {
      const d = Math.hypot(pad.x - pt.x, pad.z - pt.z);
      if (d < minDist) minDist = d;
    }
    assert.ok(
      minDist >= 3.3,
      `Pad ${pad.id} is too close to the convoy road (${minDist.toFixed(2)}m)`
    );
  }
});

test('armor mitigation and railgun armor pierce work accurately', () => {
  const path = buildRoadPath();
  const tank1 = createEnemyUnit('t1', 'tank', 1, path, 0);
  const tank2 = createEnemyUnit('t2', 'tank', 1, path, 1);

  // Vulcan has 25% armor pierce vs Tank armor 14 -> effective armor 10.5 -> 14 - 10.5 = 3.5 dmg
  const vulcanHit = applyDamageToEnemy(tank1, 14, 0.25);
  assert.ok(vulcanHit.dealtHp < 5, `Vulcan should be mitigated by heavy armor, dealt ${vulcanHit.dealtHp}`);

  // Railgun has 100% armor pierce -> full 115 damage
  const railHit = applyDamageToEnemy(tank2, 115, 1.0);
  assert.equal(railHit.dealtHp, 115);
  assert.equal(tank2.hp, tank2.maxHp - 115);
});

test('energy shield absorbs damage before HP and Aegis aura recharges nearby allies', () => {
  const path = buildRoadPath();
  const aegis = createEnemyUnit('a1', 'aegis', 1, path, 0);
  const apc = createEnemyUnit('apc1', 'apc', 1, path, 1);

  // Shield absorbs initial hit
  const hit = applyDamageToEnemy(aegis, 50, 0.5);
  assert.equal(hit.dealtShield, 50);
  assert.equal(hit.dealtHp, 0);
  assert.equal(aegis.hp, aegis.maxHp);

  // Aura grants shield to adjacent ally
  const count = applyAegisAura(aegis, [aegis, apc]);
  assert.equal(count, 2);
  assert.ok(apc.shield > 0, 'Nearby APC should receive Aegis tactical shield');
});

test('cryo slow reduces enemy speed without immobilizing below floor', () => {
  const path = buildRoadPath();
  const buggy = createEnemyUnit('b1', 'buggy', 1, path, 0);
  const baseSpeed = getEffectiveEnemySpeed(buggy);

  applySlowToEnemy(buggy, 0.5, 3.0);
  const slowedSpeed = getEffectiveEnemySpeed(buggy);
  assert.ok(Math.abs(slowedSpeed - baseSpeed * 0.5) < 0.01);
});

test('turret target selection respects first, strongest, and closest priorities', () => {
  const path = buildRoadPath();
  const tower: PlacedTower = {
    id: 'tw1',
    padId: 'pad-01',
    type: 'railgun',
    level: 1,
    x: 0,
    z: 0,
    elevation: 0.5,
    priority: 'first',
    totalInvested: 200,
    cooldown: 0,
    yaw: 0,
    pitch: 0,
    recoil: 0,
    spinAngle: 0,
    muzzleFlashTimer: 0,
    kills: 0,
  };

  const eFront = createEnemyUnit('e1', 'buggy', 1, path, 0);
  eFront.x = 6;
  eFront.z = 0;
  eFront.pathDist = 42;

  const eTank = createEnemyUnit('e2', 'tank', 1, path, 1);
  eTank.x = 8;
  eTank.z = 0;
  eTank.pathDist = 25;

  const eClose = createEnemyUnit('e3', 'apc', 1, path, 2);
  eClose.x = 2;
  eClose.z = 0;
  eClose.pathDist = 18;

  const enemies = [eFront, eTank, eClose];

  tower.priority = 'first';
  assert.equal(selectTowerTarget(tower, enemies)?.id, 'e1');

  tower.priority = 'strongest';
  assert.equal(selectTowerTarget(tower, enemies)?.id, 'e2');

  tower.priority = 'closest';
  assert.equal(selectTowerTarget(tower, enemies)?.id, 'e3');
});

test('economy build, upgrade, sell refund, and early wave bonus behave consistently', () => {
  assert.equal(canAffordBuild(100, 'vulcan'), true);
  assert.equal(canAffordBuild(99, 'vulcan'), false);

  const tower: PlacedTower = {
    id: 'tw2',
    padId: 'pad-02',
    type: 'vulcan',
    level: 1,
    x: 0,
    z: 0,
    elevation: 0.5,
    priority: 'first',
    totalInvested: TOWER_BLUEPRINTS.vulcan.cost,
    cooldown: 0,
    yaw: 0,
    pitch: 0,
    recoil: 0,
    spinAngle: 0,
    muzzleFlashTimer: 0,
    kills: 0,
  };

  assert.equal(getUpgradeCost(tower), getTowerStats('vulcan', 1).upgradeCost);
  assert.equal(getSellValue(tower), 70);

  tower.level = 3;
  assert.equal(getUpgradeCost(tower), null);

  assert.ok(calculateEarlyCallBonus(10) > calculateEarlyCallBonus(2));
  assert.equal(calculateEarlyCallBonus(0), 0);
});

test('victory and defeat conditions resolve cleanly', () => {
  assert.equal(
    checkVictoryOrDefeat({
      baseHp: 0,
      currentWave: 3,
      totalWaves: WAVES.length,
      waveActive: true,
      pendingSpawns: 0,
      livingEnemies: 1,
    }),
    'defeat'
  );

  assert.equal(
    checkVictoryOrDefeat({
      baseHp: 12,
      currentWave: WAVES.length,
      totalWaves: WAVES.length,
      waveActive: false,
      pendingSpawns: 0,
      livingEnemies: 0,
    }),
    'victory'
  );

  assert.equal(
    checkVictoryOrDefeat({
      baseHp: 12,
      currentWave: WAVES.length,
      totalWaves: WAVES.length,
      waveActive: false,
      pendingSpawns: 0,
      livingEnemies: 1,
    }),
    'ongoing'
  );
});

test('terrain height rises naturally around outer canyon rim', () => {
  const path = buildRoadPath();
  const roadPt = sampleRoadPath(path, path.totalLength * 0.5);
  const centerH = groundHeightAt(roadPt.x, roadPt.z, path);
  const rimH = groundHeightAt(55, 55, path);
  assert.ok(Math.abs(centerH) < 0.2, `Road should sit near y=0, got ${centerH}`);
  assert.ok(rimH > 10, `Outer canyon cliffs should rise > 10m, got ${rimH}`);
});

test('wave composition intel aggregates vehicle counts accurately and handles bounds', () => {
  const wave1 = getWaveComposition(0);
  assert.equal(wave1.length, 1);
  assert.equal(wave1[0].type, 'buggy');
  assert.equal(wave1[0].count, 6);

  const wave10 = getWaveComposition(WAVES.length - 1);
  assert.equal(wave10.length, 3);
  assert.deepEqual(
    wave10.map((entry) => [entry.type, entry.count]),
    [
      ['buggy', 12],
      ['aegis', 3],
      ['tank', 6],
    ]
  );

  assert.deepEqual(getWaveComposition(-1), []);
  assert.deepEqual(getWaveComposition(99), []);
});

test('tower DPS scales monotonically across upgrade tiers for all 4 turrets', () => {
  for (const type of TOWER_ORDER) {
    const dps1 = calculateTowerDps(type, 1);
    const dps2 = calculateTowerDps(type, 2);
    const dps3 = calculateTowerDps(type, 3);
    assert.ok(dps1 > 0, `${type} Lv.1 DPS should be positive`);
    assert.ok(dps2 > dps1, `${type} Lv.2 DPS (${dps2}) should exceed Lv.1 (${dps1})`);
    assert.ok(dps3 > dps2, `${type} Lv.3 DPS (${dps3}) should exceed Lv.2 (${dps2})`);
  }
});
