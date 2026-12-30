export type TowerType = 'vulcan' | 'howitzer' | 'railgun' | 'cryo';

export type EnemyType = 'buggy' | 'apc' | 'tank' | 'aegis';

export type TargetPriority = 'first' | 'strongest' | 'closest';

export type GamePhase = 'title' | 'playing' | 'paused' | 'draft' | 'victory' | 'defeat';

export type CameraPreset = 'tactical' | 'low' | 'overhead';

export type TacticalSkillId = 'airstrike' | 'emp' | 'overdrive';

export type SkillTargetMode = 'ground' | 'instant';

export type UpgradeRarity = 'common' | 'rare' | 'epic';

export type UpgradeCategory = 'firepower' | 'synergy' | 'support' | 'auto';

export type UpgradeId =
  | 'tungsten_rounds'
  | 'autoloader'
  | 'long_range_optics'
  | 'incendiary_cluster'
  | 'cryo_core'
  | 'war_spoils'
  | 'emp_capacitor'
  | 'citadel_nanobots'
  | 'railgun_overcharge'
  | 'vulcan_barrage'
  | 'command_uplink'
  | 'orbital_protocol';

export interface Vec2 {
  x: number;
  z: number;
}

export interface TowerLevelStats {
  damage: number;
  range: number;
  fireRate: number; // shots per second
  splashRadius: number;
  slowFactor: number; // 0..0.75
  slowDuration: number;
  armorPierce: number; // 0..1
  upgradeCost: number; // 0 at max level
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
  speed: number;
  armor: number;
  bounty: number;
  scoreValue: number;
  baseDamage: number;
  radius: number;
  behavior: 'evasive' | 'steady' | 'armored' | 'support';
}

export interface WaveGroupDef {
  type: EnemyType;
  count: number;
  interval: number;
  delayBefore: number;
  hpMultiplier: number;
}

export interface WaveDefinition {
  waveNumber: number;
  title: string;
  clearBonus: number;
  groups: WaveGroupDef[];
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
  totalDamage: number;
  shotCounter: number;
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
  behavior: 'evasive' | 'steady' | 'armored' | 'support';
  pathDist: number;
  lateralOffset: number;
  weavePhase: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  slowTimer: number;
  slowFactor: number;
  burnTimer: number;
  burnDps: number;
  hitFlashTimer: number;
  shieldPulseTimer: number;
  koTimer: number;
  koDuration: number;
  alive: boolean;
  reachedBase: boolean;
  rewarded: boolean;
}

export interface TacticalSkillDefinition {
  id: TacticalSkillId;
  name: string;
  hotkey: string;
  targetMode: SkillTargetMode;
  baseCooldown: number;
  aoeRadius?: number;
  summary: string;
  accentHex: string;
}

export interface TacticalSkillState {
  id: TacticalSkillId;
  cooldownRemaining: number;
  maxCooldown: number;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  englishName: string;
  category: UpgradeCategory;
  rarity: UpgradeRarity;
  maxLevel: number;
  accentHex: string;
  tag: string;
  summary: string;
  levelText: (nextLevel: number) => string;
}

export type UpgradeLevels = Partial<Record<UpgradeId, number>>;

export interface UpgradeChoiceOffer {
  id: UpgradeId;
  currentLevel: number;
  nextLevel: number;
}

export interface DraftState {
  source: 'levelup' | 'wave';
  commanderLevel: number;
  waveNumber: number;
  choices: UpgradeChoiceOffer[];
  rerollsUsed: number;
}

export interface BurnZone {
  id: string;
  x: number;
  z: number;
  radius: number;
  dps: number;
  remaining: number;
  maxDuration: number;
}

export interface EnemyScreenMarker {
  id: string;
  type: EnemyType;
  screenX: number;
  screenY: number;
  hpRatio: number;
  shieldRatio: number;
  isBoss: boolean;
  slowed: boolean;
  burning: boolean;
  targeted: boolean;
}

export type PopupKind =
  | 'mitigated'
  | 'normal'
  | 'pierce'
  | 'blast'
  | 'cryo'
  | 'burn'
  | 'crit'
  | 'credit';

export interface FloatingPopup {
  id: number;
  text: string;
  kind: PopupKind;
  screenX: number;
  screenY: number;
  age: number; // 0..1 normalized
}

export interface RadialAnchorState {
  kind: 'emptyPad' | 'tower';
  padId: string;
  towerId?: string;
  screenX: number;
  screenY: number;
}

export interface SpawnGateAnchor {
  visible: boolean;
  screenX: number;
  screenY: number;
}

export interface CitadelAnchor {
  visible: boolean;
  screenX: number;
  screenY: number;
}

export interface TowerBadgeAnchor {
  id: string;
  padId: string;
  level: 1 | 2 | 3;
  canUpgrade: boolean;
  screenX: number;
  screenY: number;
}

export interface HoveredEmptyPadAnchor {
  padId: string;
  label: string;
  screenX: number;
  screenY: number;
}

export interface SkillAimAnchor {
  screenX: number;
  screenY: number;
  count: number;
  accentHex: string;
}

export interface WorldOverlayState {
  markers: EnemyScreenMarker[];
  popups: FloatingPopup[];
  spawnGate: SpawnGateAnchor;
  citadel: CitadelAnchor;
  radial: RadialAnchorState | null;
  towerBadges: TowerBadgeAnchor[];
  hoveredEmptyPad: HoveredEmptyPadAnchor | null;
  skillAim: SkillAimAnchor | null;
}

export interface MvpTowerSummary {
  type: TowerType;
  level: 1 | 2 | 3;
  kills: number;
  totalDamage: number;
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
  speedMultiplier: 1 | 2 | 3;
  tacticalSlowMo: boolean;
  selectedBuildType: TowerType;
  selectedTower: PlacedTower | null;
  hoveredPadId: string | null;
  radialOpen: boolean;
  radialPadId: string | null;
  showAllRanges: boolean;
  cameraPreset: CameraPreset;
  muted: boolean;
  announcement: string | null;
  waveTitle: string;
  breachFlashTimer: number;
  // Vampire Survivors-style roguelike progression & cooldown tactical skills
  commanderLevel: number;
  xp: number;
  xpToNext: number;
  overdriveTimer: number;
  orbitalCooldown: number;
  orbitalMaxCooldown: number;
  skills: TacticalSkillState[];
  armedSkillId: TacticalSkillId | null;
  upgrades: UpgradeLevels;
  towerCounts: Record<TowerType, number>;
  pendingDraftCount: number;
  freeRerollsRemaining: number;
  draft: DraftState | null;
  mvpTower: MvpTowerSummary | null;
}
