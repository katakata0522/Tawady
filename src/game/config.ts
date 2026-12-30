import {
  BuildPadDef,
  EnemyBlueprint,
  EnemyType,
  TowerBlueprint,
  TowerType,
  Vec2,
  WaveDefinition,
} from './types';

export const STARTING_CREDITS = 320;
export const MAX_BASE_HP = 20;
export const SELL_REFUND_RATIO = 0.7;
export const EARLY_CALL_MAX_BONUS = 45;
export const WAVE_PREP_DURATION = 14; // seconds between waves
export const ROAD_WIDTH = 4.6;

export const TEXTURE_PATHS = {
  canyonGround: '/src/assets/images/tex_canyon_ground_1798607722036.jpg',
  militaryAsphalt: '/src/assets/images/tex_military_asphalt_1798607724902.jpg',
  reinforcedConcrete: '/src/assets/images/tex_reinforced_concrete_1798607724495.jpg',
} as const;

export const TOWER_BLUEPRINTS: Record<TowerType, TowerBlueprint> = {
  vulcan: {
    type: 'vulcan',
    name: 'バルカン砲塔',
    englishName: 'VULCAN CIWS',
    role: '高速連射・軽装甲',
    hotkey: '1',
    cost: 100,
    accentHex: '#e59f3c',
    levels: [
      {
        damage: 14,
        range: 11.5,
        fireRate: 4.5,
        splashRadius: 0,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 0.25,
        upgradeCost: 85,
      },
      {
        damage: 21,
        range: 13.0,
        fireRate: 5.4,
        splashRadius: 0,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 0.35,
        upgradeCost: 145,
      },
      {
        damage: 31,
        range: 14.5,
        fireRate: 6.4,
        splashRadius: 0,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 0.45,
        upgradeCost: 0,
      },
    ],
  },
  howitzer: {
    type: 'howitzer',
    name: '榴弾砲塔',
    englishName: 'HOWITZER',
    role: '範囲爆撃・密集戦',
    hotkey: '2',
    cost: 160,
    accentHex: '#d95d39',
    levels: [
      {
        damage: 56,
        range: 15.0,
        fireRate: 0.62,
        splashRadius: 4.2,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 0.5,
        upgradeCost: 130,
      },
      {
        damage: 88,
        range: 16.8,
        fireRate: 0.72,
        splashRadius: 4.9,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 0.6,
        upgradeCost: 200,
      },
      {
        damage: 135,
        range: 18.8,
        fireRate: 0.85,
        splashRadius: 5.6,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 0.7,
        upgradeCost: 0,
      },
    ],
  },
  railgun: {
    type: 'railgun',
    name: 'レールガン砲塔',
    englishName: 'RAILGUN',
    role: '装甲貫通・対戦車',
    hotkey: '3',
    cost: 200,
    accentHex: '#38bdf8',
    levels: [
      {
        damage: 115,
        range: 19.0,
        fireRate: 0.58,
        splashRadius: 0,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 1.0,
        upgradeCost: 160,
      },
      {
        damage: 175,
        range: 21.5,
        fireRate: 0.68,
        splashRadius: 0,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 1.0,
        upgradeCost: 240,
      },
      {
        damage: 265,
        range: 24.5,
        fireRate: 0.8,
        splashRadius: 0,
        slowFactor: 0,
        slowDuration: 0,
        armorPierce: 1.0,
        upgradeCost: 0,
      },
    ],
  },
  cryo: {
    type: 'cryo',
    name: 'クライオ妨害塔',
    englishName: 'CRYO EMITTER',
    role: '範囲減速・足止め',
    hotkey: '4',
    cost: 130,
    accentHex: '#60a5fa',
    levels: [
      {
        damage: 12,
        range: 10.5,
        fireRate: 1.05,
        splashRadius: 4.5,
        slowFactor: 0.42,
        slowDuration: 2.8,
        armorPierce: 0.8,
        upgradeCost: 105,
      },
      {
        damage: 20,
        range: 12.0,
        fireRate: 1.25,
        splashRadius: 5.2,
        slowFactor: 0.52,
        slowDuration: 3.3,
        armorPierce: 0.9,
        upgradeCost: 165,
      },
      {
        damage: 32,
        range: 13.5,
        fireRate: 1.45,
        splashRadius: 6.0,
        slowFactor: 0.62,
        slowDuration: 3.8,
        armorPierce: 1.0,
        upgradeCost: 0,
      },
    ],
  },
};

export const TOWER_ORDER: TowerType[] = ['vulcan', 'howitzer', 'railgun', 'cryo'];

export const ENEMY_BLUEPRINTS: Record<EnemyType, EnemyBlueprint> = {
  buggy: {
    type: 'buggy',
    name: '偵察バギー',
    maxHp: 78,
    maxShield: 0,
    speed: 6.4,
    armor: 2,
    bounty: 18,
    scoreValue: 80,
    baseDamage: 1,
    radius: 1.05,
    behavior: 'evasive',
  },
  apc: {
    type: 'apc',
    name: '装甲輸送車',
    maxHp: 195,
    maxShield: 0,
    speed: 4.1,
    armor: 6,
    bounty: 28,
    scoreValue: 140,
    baseDamage: 2,
    radius: 1.35,
    behavior: 'steady',
  },
  tank: {
    type: 'tank',
    name: '重装甲戦車',
    maxHp: 560,
    maxShield: 0,
    speed: 2.55,
    armor: 14,
    bounty: 65,
    scoreValue: 350,
    baseDamage: 4,
    radius: 1.7,
    behavior: 'armored',
  },
  aegis: {
    type: 'aegis',
    name: 'イージス指揮車',
    maxHp: 260,
    maxShield: 160,
    speed: 3.5,
    armor: 5,
    bounty: 50,
    scoreValue: 260,
    baseDamage: 3,
    radius: 1.45,
    behavior: 'support',
  },
};

// S-curve highland canyon convoy route (North-West Canyon Gate -> South-East Citadel)
export const ROAD_CONTROL_POINTS: Vec2[] = [
  { x: -30, z: -20 },
  { x: -19, z: -18 },
  { x: -6, z: -16 },
  { x: 10, z: -16 },
  { x: 18, z: -11 },
  { x: 16, z: -2 },
  { x: 5, z: 0 },
  { x: -10, z: 1 },
  { x: -18, z: 6 },
  { x: -15, z: 15 },
  { x: -3, z: 17 },
  { x: 12, z: 17 },
  { x: 25, z: 17 },
];

// 12 reinforced tactical gun emplacement pads strategically framing the S-curves
export const BUILD_PADS: BuildPadDef[] = [
  { id: 'pad-01', label: 'A1', x: -15, z: -11.2, elevation: 0.45 },
  { id: 'pad-02', label: 'A2', x: -2.5, z: -22.2, elevation: 0.65 },
  { id: 'pad-03', label: 'A3', x: 7.5, z: -9.5, elevation: 0.55 },
  { id: 'pad-04', label: 'B1', x: 23.6, z: -9.0, elevation: 0.8 },
  { id: 'pad-05', label: 'B2', x: 22.8, z: 1.2, elevation: 0.65 },
  { id: 'pad-06', label: 'B3', x: -3.2, z: -6.8, elevation: 0.5 },
  { id: 'pad-07', label: 'C1', x: 9.0, z: 7.2, elevation: 0.55 },
  { id: 'pad-08', label: 'C2', x: -4.2, z: 8.6, elevation: 0.5 },
  { id: 'pad-09', label: 'C3', x: -23.8, z: 7.5, elevation: 0.75 },
  { id: 'pad-10', label: 'D1', x: -11.8, z: 22.8, elevation: 0.6 },
  { id: 'pad-11', label: 'D2', x: 3.5, z: 10.2, elevation: 0.55 },
  { id: 'pad-12', label: 'D3', x: 14.5, z: 23.2, elevation: 0.65 },
];

export const PAD_DEF_BY_ID: ReadonlyMap<string, BuildPadDef> = new Map(
  BUILD_PADS.map((pad) => [pad.id, pad])
);

export const WAVES: WaveDefinition[] = [
  {
    waveNumber: 1,
    title: '前衛偵察隊',
    clearBonus: 65,
    groups: [
      { type: 'buggy', count: 6, interval: 1.35, delayBefore: 0.15, hpMultiplier: 1.0 },
    ],
  },
  {
    waveNumber: 2,
    title: '機械化先遣中隊',
    clearBonus: 75,
    groups: [
      { type: 'buggy', count: 5, interval: 1.15, delayBefore: 0.5, hpMultiplier: 1.05 },
      { type: 'apc', count: 3, interval: 2.0, delayBefore: 1.6, hpMultiplier: 1.0 },
    ],
  },
  {
    waveNumber: 3,
    title: '高速奇襲コンボイ',
    clearBonus: 85,
    groups: [
      { type: 'buggy', count: 9, interval: 0.85, delayBefore: 0.5, hpMultiplier: 1.15 },
      { type: 'apc', count: 4, interval: 1.7, delayBefore: 1.4, hpMultiplier: 1.08 },
    ],
  },
  {
    waveNumber: 4,
    title: '電子防護車列',
    clearBonus: 95,
    groups: [
      { type: 'apc', count: 4, interval: 1.6, delayBefore: 0.5, hpMultiplier: 1.15 },
      { type: 'aegis', count: 2, interval: 2.6, delayBefore: 0.9, hpMultiplier: 1.0 },
      { type: 'buggy', count: 6, interval: 0.85, delayBefore: 1.2, hpMultiplier: 1.2 },
    ],
  },
  {
    waveNumber: 5,
    title: '重戦車突破強襲',
    clearBonus: 130,
    groups: [
      { type: 'apc', count: 3, interval: 1.5, delayBefore: 0.5, hpMultiplier: 1.2 },
      { type: 'tank', count: 2, interval: 3.4, delayBefore: 1.5, hpMultiplier: 1.05 },
      { type: 'aegis', count: 1, interval: 2.0, delayBefore: 1.0, hpMultiplier: 1.1 },
    ],
  },
  {
    waveNumber: 6,
    title: '挟撃機甲大隊',
    clearBonus: 120,
    groups: [
      { type: 'buggy', count: 12, interval: 0.65, delayBefore: 0.5, hpMultiplier: 1.3 },
      { type: 'aegis', count: 2, interval: 2.2, delayBefore: 1.2, hpMultiplier: 1.15 },
      { type: 'apc', count: 6, interval: 1.35, delayBefore: 0.8, hpMultiplier: 1.28 },
    ],
  },
  {
    waveNumber: 7,
    title: '鋼鉄の縦隊',
    clearBonus: 140,
    groups: [
      { type: 'tank', count: 3, interval: 2.8, delayBefore: 0.6, hpMultiplier: 1.2 },
      { type: 'aegis', count: 2, interval: 2.2, delayBefore: 1.0, hpMultiplier: 1.25 },
      { type: 'apc', count: 5, interval: 1.3, delayBefore: 1.2, hpMultiplier: 1.35 },
    ],
  },
  {
    waveNumber: 8,
    title: '電撃戦術連隊',
    clearBonus: 155,
    groups: [
      { type: 'buggy', count: 14, interval: 0.55, delayBefore: 0.4, hpMultiplier: 1.45 },
      { type: 'aegis', count: 3, interval: 2.0, delayBefore: 0.9, hpMultiplier: 1.35 },
      { type: 'tank', count: 3, interval: 2.6, delayBefore: 1.2, hpMultiplier: 1.35 },
    ],
  },
  {
    waveNumber: 9,
    title: '要塞攻略精鋭軍',
    clearBonus: 175,
    groups: [
      { type: 'apc', count: 8, interval: 1.1, delayBefore: 0.5, hpMultiplier: 1.55 },
      { type: 'tank', count: 4, interval: 2.4, delayBefore: 1.1, hpMultiplier: 1.48 },
      { type: 'aegis', count: 3, interval: 2.0, delayBefore: 0.8, hpMultiplier: 1.45 },
    ],
  },
  {
    waveNumber: 10,
    title: '最終総攻撃：鉄槌作戦',
    clearBonus: 250,
    groups: [
      { type: 'buggy', count: 12, interval: 0.55, delayBefore: 0.5, hpMultiplier: 1.65 },
      { type: 'aegis', count: 3, interval: 1.8, delayBefore: 0.9, hpMultiplier: 1.6 },
      { type: 'tank', count: 6, interval: 2.3, delayBefore: 1.2, hpMultiplier: 1.75 },
    ],
  },
];
