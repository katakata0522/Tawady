import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_UPGRADE_IDS,
  UPGRADE_CATALOG,
  generateUpgradeChoices,
  getEffectiveSkillCooldown,
  getOrbitalProtocolInterval,
  getRerollCost,
  getXpForEnemy,
  getXpRequiredForLevel,
} from './upgrades';
import { UpgradeLevels } from './types';

test('upgrade choice generator produces 3 unique non-maxed upgrades with accurate nextLevel', () => {
  const current: UpgradeLevels = {
    tungsten_rounds: 2,
    autoloader: 5, // maxed -> must be excluded
  };
  const choices = generateUpgradeChoices(current, 3, () => 0.42);
  assert.equal(choices.length, 3);
  const ids = new Set(choices.map((c) => c.id));
  assert.equal(ids.size, 3);
  assert.equal(ids.has('autoloader'), false);

  for (const c of choices) {
    assert.ok(UPGRADE_CATALOG[c.id]);
    assert.equal(c.nextLevel, c.currentLevel + 1);
    assert.ok(c.nextLevel <= UPGRADE_CATALOG[c.id].maxLevel);
  }
});

test('all upgrade definitions have positive maxLevel and levelText formatter', () => {
  assert.ok(ALL_UPGRADE_IDS.length >= 12);
  for (const id of ALL_UPGRADE_IDS) {
    const def = UPGRADE_CATALOG[id];
    assert.ok(def.maxLevel >= 3);
    assert.ok(def.levelText(1).length > 4);
    assert.ok(def.levelText(def.maxLevel).length > 4);
  }
});

test('XP curve, skill cooldown scaling, orbital interval, and reroll pricing behave monotonically', () => {
  assert.ok(getXpRequiredForLevel(2) > getXpRequiredForLevel(1));
  assert.ok(getXpRequiredForLevel(5) > getXpRequiredForLevel(3));
  assert.ok(getXpForEnemy('tank') > getXpForEnemy('apc'));
  assert.ok(getXpForEnemy('apc') > getXpForEnemy('buggy'));

  const baseCd = getEffectiveSkillCooldown('airstrike', {});
  const fastCd = getEffectiveSkillCooldown('airstrike', { command_uplink: 3 });
  assert.ok(fastCd < baseCd);

  assert.ok(getOrbitalProtocolInterval(3) < getOrbitalProtocolInterval(1));

  assert.equal(getRerollCost(1, 0), 0);
  assert.ok(getRerollCost(0, 0) > 0);
  assert.ok(getRerollCost(0, 2) > getRerollCost(0, 0));

  // Wave 1 (6 buggies) stays cleanly below LV.2 so Wave 1 Clear doesn't stack two drafts back-to-back
  assert.ok(6 * getXpForEnemy('buggy') < getXpRequiredForLevel(1));
});

test('context-aware draft weighting gates early anti-shield, boosts deployed turrets, and caps undeployed synergies', () => {
  // Deterministic linear congruential generator for repeatable probability checks
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  let vulcanOffers = 0;
  let cryoOffers = 0;
  const undeployedIds = new Set(['incendiary_cluster', 'railgun_overcharge', 'cryo_core']);

  for (let i = 0; i < 240; i++) {
    const choices = generateUpgradeChoices(
      {},
      1,
      { towerCounts: { vulcan: 2, howitzer: 0, railgun: 0, cryo: 0 }, baseHpRatio: 1 },
      rng
    );
    assert.equal(choices.length, 3);
    assert.equal(
      choices.some((c) => c.id === 'emp_capacitor'),
      false,
      'emp_capacitor should not appear in Wave 1 before shielded Aegis arrives in Wave 4'
    );
    const undeployedInDraw = choices.filter((c) => undeployedIds.has(c.id)).length;
    assert.ok(
      undeployedInDraw <= 1,
      `Expected at most 1 undeployed turret card per draw, got ${undeployedInDraw}`
    );
    if (choices.some((c) => c.id === 'vulcan_barrage')) vulcanOffers++;
    if (choices.some((c) => c.id === 'cryo_core')) cryoOffers++;
  }

  assert.ok(
    vulcanOffers > cryoOffers * 2,
    `Expected deployed vulcan_barrage (${vulcanOffers}) to outnumber undeployed cryo_core (${cryoOffers}) by >2x`
  );
});
