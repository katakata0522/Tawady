export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'defeat';

export type TowerType = 'vulcan' | 'howitzer' | 'railgun' | 'cryo';

export type EnemyType = 'buggy' | 'apc' | 'tank' | 'aegis';

export type TargetPriority = 'first' | 'strongest' | 'closest';

export type CameraPreset = 'tactical' | 'low' | 'overhead';

export interface Vec2 {
  x: number;
  z: number;
}

export interface TowerLevelStats {
  damage: number;
  range: number;
  fireRate: number; // shots per second
  splashRadius: number;
  slowFactor: number; // 0 to 0.7 (fraction speed reduction)
  slowDuration: number; // seconds
  armorPierce: number; // 0 to 1 (1 ignores armor completely)
  upgradeCost: number; // cost to reach next level (0 at max)
}

export interface TowerBlueprint {
  type: TowerType;
  name: string;
  englishName: string;
  role: string;
  hotkey: string;
  cost: number;
  accentHex: string;
  levels: [TowerLevelStats, TowerLevelStats, TowerLevelStats];
}

export interface EnemyBlueprint {
  type: EnemyType;
  name: string;
  maxHp: number;
  maxShield: number;
  speed: number; // world meters/sec
  armor: number; // flat damage reduction before pierce
  bounty: number;
  scoreValue: number;
  baseDamage: number;
  radius: number;
  behavior: 'evasive' | 'steady' | 'armored' | 'support';
}

export interface BuildPadDef {
  id: string;
  label: string;
  x: number;
  z: number;
  elevation: number;
}

export interface PlacedTower {
  id: string;
  padId: string;
  type: TowerType;
  level: 1 | 2 | 3;
  x: number;
  z: number;
  elevation: number;
  priority: TargetPriority;
  totalInvested: number;
  cooldown: number;
  yaw: number;
  pitch: number;
  recoil: number;
  spinAngle: number;
  muzzleFlashTimer: number;
  kills: number;
}

export interface EnemyUnit {
  id: string;
  type: EnemyType;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  speed: number;
  armor: number;
  bounty: number;
  scoreValue: number;
  baseDamage: number;
  radius: number;
  behavior: EnemyBlueprint['behavior'];
  pathDist: number; // distance traveled along spline
  lateralOffset: number; // dynamic weave offset
  weavePhase: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  slowTimer: number;
  slowFactor: number;
  hitFlashTimer: number;
  shieldPulseTimer: number;
  koTimer: number; // > 0 when dying/toppling before removal
  koDuration: number;
  alive: boolean;
  reachedBase: boolean;
  rewarded: boolean;
}

export interface WaveSpawnGroup {
  type: EnemyType;
  count: number;
  interval: number;
  delayBefore: number;
  hpMultiplier: number;
}

export interface WaveDefinition {
  waveNumber: number;
  title: string;
  groups: WaveSpawnGroup[];
  clearBonus: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  credits: number;
  baseHp: number;
  maxBaseHp: number;
  score: number;
  bestScore: number;
  wave: number;
  totalWaves: number;
  waveActive: boolean;
  nextWaveCountdown: number;
  enemiesRemaining: number;
  kills: number;
  damageTaken: number;
  elapsedSeconds: number;
  speedMultiplier: 1 | 2;
  selectedBuildType: TowerType;
  selectedTower: PlacedTower | null;
  hoveredPadId: string | null;
  cameraPreset: CameraPreset;
  muted: boolean;
  announcement: string | null;
  waveTitle: string;
}

export interface EnemyScreenMarker {
  id: string;
  screenX: number;
  screenY: number;
  hpRatio: number;
  shieldRatio: number;
  isBoss: boolean;
  slowed: boolean;
}
