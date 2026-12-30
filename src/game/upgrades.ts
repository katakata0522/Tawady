import {
  EnemyType,
  TacticalSkillDefinition,
  TacticalSkillId,
  TowerType,
  UpgradeChoiceOffer,
  UpgradeDefinition,
  UpgradeId,
  UpgradeLevels,
} from './types';

export const SYNERGY_TOWER_MAP: Partial<Record<UpgradeId, TowerType>> = {
  vulcan_barrage: 'vulcan',
  incendiary_cluster: 'howitzer',
  railgun_overcharge: 'railgun',
  cryo_core: 'cryo',
};

export interface DraftWeightContext {
  towerCounts?: Partial<Record<TowerType, number>>;
  baseHpRatio?: number;
}

export const TACTICAL_SKILL_ORDER: TacticalSkillId[] = ['airstrike', 'emp', 'overdrive'];

export const TACTICAL_SKILLS: Record<TacticalSkillId, TacticalSkillDefinition> = {
  airstrike: {
    id: 'airstrike',
    name: '戦術空爆',
    hotkey: '1',
    targetMode: 'ground',
    baseCooldown: 22,
    aoeRadius: 6.4,
    summary: '指定地点へ絨毯爆撃（範囲ダメージ＋炎上地帯）',
    accentHex: '#f97316',
  },
  emp: {
    id: 'emp',
    name: 'EMPパルス',
    hotkey: '2',
    targetMode: 'ground',
    baseCooldown: 18,
    aoeRadius: 7.6,
    summary: '範囲内のシールド全破壊＋65%減速（3.5秒）',
    accentHex: '#38bdf8',
  },
  overdrive: {
    id: 'overdrive',
    name: '弾薬過給',
    hotkey: '3',
    targetMode: 'instant',
    baseCooldown: 25,
    summary: '5秒間、全砲塔の連射速度を2倍にする',
    accentHex: '#f59e0b',
  },
};

export const UPGRADE_CATALOG: Record<UpgradeId, UpgradeDefinition> = {
  tungsten_rounds: {
    id: 'tungsten_rounds',
    name: 'タングステン徹甲弾',
    englishName: 'TUNGSTEN ROUNDS',
    category: 'firepower',
    rarity: 'common',
    maxLevel: 5,
    accentHex: '#f59e0b',
    tag: '貫通・火力',
    summary: '全砲塔の装甲貫通と基本火力を強化する',
    levelText: (lv) => `全砲塔の装甲貫通 +${lv * 18}%・威力 +${lv * 12}%`,
  },
  autoloader: {
    id: 'autoloader',
    name: '高速自動装填機',
    englishName: 'RAPID AUTOLOADER',
    category: 'firepower',
    rarity: 'common',
    maxLevel: 5,
    accentHex: '#eab308',
    tag: '連射強化',
    summary: '全砲塔の装填サイクルを短縮して手数を増やす',
    levelText: (lv) => `全砲塔の連射速度 +${lv * 14}%`,
  },
  long_range_optics: {
    id: 'long_range_optics',
    name: '長距離照準レーダー',
    englishName: 'LONG-RANGE OPTICS',
    category: 'support',
    rarity: 'common',
    maxLevel: 5,
    accentHex: '#38bdf8',
    tag: '射程延長',
    summary: '全砲塔の射程を延長し、遠距離から先制攻撃する',
    levelText: (lv) => `全砲塔の射程 +${(lv * 1.4).toFixed(1)}m・威力 +${lv * 5}%`,
  },
  incendiary_cluster: {
    id: 'incendiary_cluster',
    name: '焼夷クラスター弾',
    englishName: 'SCORCHED EARTH',
    category: 'synergy',
    rarity: 'rare',
    maxLevel: 5,
    accentHex: '#f97316',
    tag: '榴弾・炎上連携',
    summary: '榴弾着弾点に炎上地帯を生成し、炎上ダメージを大幅強化',
    levelText: (lv) => `榴弾が炎上地帯を生成（毎秒${22 + lv * 10}ダメ・範囲+${(lv * 0.6).toFixed(1)}m）`,
  },
  cryo_core: {
    id: 'cryo_core',
    name: '絶対零度コア',
    englishName: 'CRYO SHATTER',
    category: 'synergy',
    rarity: 'rare',
    maxLevel: 5,
    accentHex: '#60a5fa',
    tag: '凍結・追撃連携',
    summary: '減速中の敵に対する全ての攻撃ダメージが大幅アップ',
    levelText: (lv) => `減速中の敵へ全ダメ +${lv * 22}%・クライオ持続 +${(lv * 0.7).toFixed(1)}秒`,
  },
  war_spoils: {
    id: 'war_spoils',
    name: '戦時補給ライン',
    englishName: 'WAR SPOILS',
    category: 'support',
    rarity: 'common',
    maxLevel: 5,
    accentHex: '#22c55e',
    tag: '経済成長',
    summary: '敵撃破クレジットとウェーブ報酬を継続的に増やす',
    levelText: (lv) => `撃破報酬 +${lv * 18}%・ウェーブ報酬 +${lv * 15}%`,
  },
  emp_capacitor: {
    id: 'emp_capacitor',
    name: '電磁パルス増幅器',
    englishName: 'EMP CAPACITOR',
    category: 'synergy',
    rarity: 'rare',
    maxLevel: 5,
    accentHex: '#22d3ee',
    tag: '対シールド',
    summary: 'シールドへの与ダメージを倍増し、EMP減速時間を延長',
    levelText: (lv) => `シールド特効 +${lv * 45}%・EMP威力 +${lv * 25}%`,
  },
  citadel_nanobots: {
    id: 'citadel_nanobots',
    name: '要塞自動修復ナノ',
    englishName: 'CITADEL NANOBOTS',
    category: 'support',
    rarity: 'common',
    maxLevel: 5,
    accentHex: '#4ade80',
    tag: '耐久回復',
    summary: '選択時に拠点耐久を即時回復し、毎ウェーブ終了時にも修復',
    levelText: (lv) => `即時耐久+3＆最大耐久+2・ウェーブ毎回復 +${lv}`,
  },
  railgun_overcharge: {
    id: 'railgun_overcharge',
    name: 'レールガン過充電',
    englishName: 'RAILGUN OVERCHARGE',
    category: 'firepower',
    rarity: 'rare',
    maxLevel: 5,
    accentHex: '#38bdf8',
    tag: 'レールガン特化',
    summary: 'レールガン砲塔の破壊力を極大化し、貫通衝撃波を追加',
    levelText: (lv) => `レールガン威力 +${lv * 28}%・着弾周囲へ${lv * 20}%衝撃波`,
  },
  vulcan_barrage: {
    id: 'vulcan_barrage',
    name: 'バルカン会心弾幕',
    englishName: 'VULCAN BARRAGE',
    category: 'firepower',
    rarity: 'common',
    maxLevel: 5,
    accentHex: '#fb923c',
    tag: 'バルカン特化',
    summary: 'バルカン砲塔が一定発数ごとに2倍会心弾を撃ち込む',
    levelText: (lv) => `バルカン威力 +${lv * 18}%・${Math.max(2, 6 - lv)}発毎に2倍クリティカル`,
  },
  command_uplink: {
    id: 'command_uplink',
    name: '衛星戦術リンク',
    englishName: 'COMMAND UPLINK',
    category: 'support',
    rarity: 'rare',
    maxLevel: 5,
    accentHex: '#a78bfa',
    tag: 'スキル回転率',
    summary: '空爆・EMP・弾薬過給のクールダウンを短縮し威力を強化',
    levelText: (lv) => `戦術スキルCT -${lv * 14}%・スキル威力/効果 +${lv * 22}%`,
  },
  orbital_protocol: {
    id: 'orbital_protocol',
    name: '軌道レーザー自動照準',
    englishName: 'ORBITAL SATELLITE',
    category: 'auto',
    rarity: 'epic',
    maxLevel: 5,
    accentHex: '#22d3ee',
    tag: '自動軌道兵器',
    summary: '一定間隔で戦場最強の敵へ衛星軌道レーザーを自動照射！',
    levelText: (lv) =>
      `${Math.max(4.5, 11.5 - (lv - 1) * 1.6).toFixed(1)}秒毎に自動照射（${160 + lv * 85}貫通ダメ）`,
  },
};

export const ALL_UPGRADE_IDS: UpgradeId[] = Object.keys(UPGRADE_CATALOG) as UpgradeId[];

export function getUpgradeLevel(upgrades: UpgradeLevels, id: UpgradeId): number {
  return upgrades[id] ?? 0;
}

export function getOrbitalProtocolInterval(level: number): number {
  if (level <= 0) return 0;
  return Math.max(4.5, 11.5 - (level - 1) * 1.6);
}

export function getOrbitalProtocolDamage(level: number): number {
  if (level <= 0) return 0;
  return 160 + level * 85;
}

export function getEffectiveSkillCooldown(
  skillId: TacticalSkillId,
  upgrades: UpgradeLevels
): number {
  const base = TACTICAL_SKILLS[skillId].baseCooldown;
  const uplinkLv = getUpgradeLevel(upgrades, 'command_uplink');
  const mult = Math.max(0.3, 1 - uplinkLv * 0.14);
  return Math.round(base * mult * 10) / 10;
}

export function getXpForEnemy(type: EnemyType): number {
  if (type === 'tank') return 42;
  if (type === 'aegis') return 32;
  if (type === 'apc') return 20;
  return 12;
}

export function getXpRequiredForLevel(level: number): number {
  // Wave 1 yields 72 XP (6 buggies * 12) -> ends at 82% bar with 1 clean Wave-Clear draft;
  // LV.2 pops smoothly mid-Wave 2, avoiding back-to-back modals in Wave 1.
  return Math.round(88 + (level - 1) * 52 + (level - 1) * (level - 1) * 11);
}

export function getRerollCost(freeRerollsRemaining: number, rerollsUsed: number): number {
  if (freeRerollsRemaining > 0) return 0;
  return 25 + rerollsUsed * 15;
}

/**
 * Generates 3 unique Vampire Survivors-style upgrade choices with battlefield context weighting:
 * - Boosts synergies matching currently deployed turrets and existing build levels.
 * - Dampens undeployed turret-specific upgrades early and caps them at most 1 per 3-card draw.
 * - Gates anti-shield `emp_capacitor` out of Waves 1–2 (before shielded Aegis units appear in Wave 4).
 * - Scales `citadel_nanobots` gently down at full HP early and boosts it when Citadel HP drops.
 */
export function generateUpgradeChoices(
  upgrades: UpgradeLevels,
  waveNumber: number,
  contextOrRng?: DraftWeightContext | (() => number),
  maybeRng?: () => number
): UpgradeChoiceOffer[] {
  const context: DraftWeightContext =
    typeof contextOrRng === 'function' || contextOrRng === undefined ? {} : contextOrRng;
  const rng: () => number =
    typeof contextOrRng === 'function' ? contextOrRng : maybeRng ?? Math.random;

  const eligible = ALL_UPGRADE_IDS.filter((id) => {
    const def = UPGRADE_CATALOG[id];
    return getUpgradeLevel(upgrades, id) < def.maxLevel;
  });

  if (eligible.length === 0) return [];

  const counts = context.towerCounts;
  const totalTowers = counts
    ? (counts.vulcan ?? 0) + (counts.howitzer ?? 0) + (counts.railgun ?? 0) + (counts.cryo ?? 0)
    : 0;
  const baseHpRatio = context.baseHpRatio ?? 1;

  // Exclude anti-shield emp_capacitor in Waves 1–2 (Aegis first arrives in Wave 4) when enough other upgrades exist
  const waveFiltered =
    waveNumber <= 2 && eligible.length > 3
      ? eligible.filter((id) => id !== 'emp_capacitor')
      : eligible;

  const weighted = waveFiltered.map((id) => {
    const def = UPGRADE_CATALOG[id];
    const currentLv = getUpgradeLevel(upgrades, id);
    let weight =
      def.rarity === 'epic'
        ? waveNumber >= 2
          ? 0.85
          : 0.45
        : def.rarity === 'rare'
        ? 1.15
        : 1.35;

    // Slight Vampire Survivors bias toward leveling existing build items so synergies feel cohesive
    if (currentLv > 0) weight *= 1.35;

    // Context-aware turret synergy weighting
    const targetTower = SYNERGY_TOWER_MAP[id];
    let isUndeployedSynergy = false;
    if (targetTower && totalTowers > 0 && counts) {
      const deployedCount = counts[targetTower] ?? 0;
      if (deployedCount > 0) {
        weight *= 1.7;
      } else {
        isUndeployedSynergy = true;
        weight *= waveNumber <= 3 ? 0.25 : 0.55;
      }
    }

    // Wave-aware anti-shield ramp starting Wave 3 (preparing right before Wave 4 Aegis)
    if (id === 'emp_capacitor' && waveNumber >= 3 && waveNumber <= 5) {
      weight *= 1.3;
    }

    // Citadel HP awareness for repair nanobots
    if (id === 'citadel_nanobots') {
      if (baseHpRatio < 0.75) {
        weight *= 1.65;
      } else if (baseHpRatio >= 0.99 && waveNumber <= 2) {
        weight *= 0.55;
      }
    }

    return { id, weight, isUndeployedSynergy };
  });

  const picked: UpgradeChoiceOffer[] = [];
  let pool = weighted.slice();
  let pickedUndeployedCount = 0;

  while (picked.length < 3 && pool.length > 0) {
    const total = pool.reduce((sum, item) => sum + item.weight, 0);
    let roll = rng() * total;
    let chosenIdx = 0;
    for (let i = 0; i < pool.length; i++) {
      roll -= pool[i].weight;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    const [chosen] = pool.splice(chosenIdx, 1);
    const currentLevel = getUpgradeLevel(upgrades, chosen.id);
    picked.push({
      id: chosen.id,
      currentLevel,
      nextLevel: currentLevel + 1,
    });

    // Guarantee at most 1 undeployed turret-specific card per 3-choice draw whenever alternatives exist
    if (chosen.isUndeployedSynergy) {
      pickedUndeployedCount += 1;
      if (pickedUndeployedCount >= 1) {
        const remainingNeeded = 3 - picked.length;
        const nonUndeployed = pool.filter((item) => !item.isUndeployedSynergy);
        if (nonUndeployed.length >= remainingNeeded) {
          pool = nonUndeployed;
        }
      }
    }
  }

  return picked;
}
