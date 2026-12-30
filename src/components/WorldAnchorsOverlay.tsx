import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, Crosshair, Play, Trash2, X } from 'lucide-react';
import { TOWER_BLUEPRINTS, WAVES } from '../game/config';
import {
  calculateEarlyCallBonus,
  cycleTargetPriority,
  getEffectiveStatsForTier,
  getEffectiveTowerStats,
  getNextLevelEffectiveTowerStats,
  getSellValue,
  getUpgradeCost,
  getWaveComposition,
} from '../game/rules';
import {
  PlacedTower,
  RadialAnchorState,
  SpawnGateAnchor,
  TargetPriority,
  TowerType,
  UpgradeLevels,
} from '../game/types';
import { TowerSilhouetteIcon } from './TacticalIcons';

interface WorldAnchorsOverlayProps {
  spawnGate: SpawnGateAnchor;
  radial: RadialAnchorState | null;
  credits: number;
  wave: number;
  waveActive: boolean;
  nextWaveCountdown: number;
  selectedTower: PlacedTower | null;
  upgrades: UpgradeLevels;
  overdriveActive: boolean;
  onCallNextWave: () => void;
  onPreviewRadialTower: (type: TowerType | null) => void;
  onBuildFromRadial: (padId: string, type: TowerType) => void;
  onUpgradeTower: () => void;
  onSellTower: () => void;
  onChangePriority: (priority: TargetPriority) => void;
  onCloseRadial: () => void;
}

const RADIAL_POSITIONS: Array<{ type: TowerType; dx: number; dy: number; shortRole: string }> = [
  { type: 'vulcan', dx: 0, dy: -88, shortRole: '高速連射' },
  { type: 'howitzer', dx: 102, dy: 0, shortRole: '範囲爆撃' },
  { type: 'railgun', dx: 0, dy: 88, shortRole: '装甲貫通' },
  { type: 'cryo', dx: -102, dy: 0, shortRole: '範囲減速' },
];

const PRIORITY_LABEL: Record<TargetPriority, string> = {
  first: '先頭優先',
  strongest: '強敵優先',
  closest: '至近優先',
};

/**
 * World-space diegetic interactive anchors:
 * 1. NW Canyon Gate Wave Launcher with upcoming convoy intel & countdown.
 * 2. Contextual Circular Build Radial Menu with solid high-contrast buttons, role tags & live stat preview.
 * 3. Contextual Turret Command Ring with Before->After upgrade delta preview & 2-step sell confirmation.
 */
export const WorldAnchorsOverlay = React.memo(function WorldAnchorsOverlay({
  spawnGate,
  radial,
  credits,
  wave,
  waveActive,
  nextWaveCountdown,
  selectedTower,
  upgrades,
  overdriveActive,
  onCallNextWave,
  onPreviewRadialTower,
  onBuildFromRadial,
  onUpgradeTower,
  onSellTower,
  onChangePriority,
  onCloseRadial,
}: WorldAnchorsOverlayProps) {
  const [hoveredBuildType, setHoveredBuildType] = useState<TowerType | null>(null);
  const [hoveredUpgrade, setHoveredUpgrade] = useState(false);
  const [confirmSell, setConfirmSell] = useState(false);

  // Reset transient hover/sell-confirm state whenever the anchored pad or tower changes
  useEffect(() => {
    setHoveredBuildType(null);
    setHoveredUpgrade(false);
    setConfirmSell(false);
  }, [radial?.padId, radial?.kind, selectedTower?.id, selectedTower?.level]);

  const nextWaveDef = !waveActive && wave < WAVES.length ? WAVES[wave] : null;
  const composition = nextWaveDef ? getWaveComposition(wave) : [];
  const earlyBonus =
    !waveActive && wave > 0 && nextWaveCountdown > 0
      ? calculateEarlyCallBonus(nextWaveCountdown)
      : 0;

  const towerStats = selectedTower
    ? getEffectiveTowerStats(selectedTower, upgrades, overdriveActive)
    : null;
  const nextTowerStats = selectedTower
    ? getNextLevelEffectiveTowerStats(selectedTower, upgrades, overdriveActive)
    : null;
  const upgradeCost = selectedTower ? getUpgradeCost(selectedTower) : null;
  const sellRefund = selectedTower ? getSellValue(selectedTower) : 0;

  const hoveredBuildStats = hoveredBuildType
    ? getEffectiveStatsForTier(hoveredBuildType, 1, upgrades, overdriveActive)
    : null;

  const currentDps = towerStats ? Math.round(towerStats.damage * towerStats.fireRate) : 0;
  const nextDps = nextTowerStats ? Math.round(nextTowerStats.damage * nextTowerStats.fireRate) : 0;

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none overflow-hidden">
      {/* 1. Diegetic NW Canyon Spawn-Gate Wave Trigger (hidden while a radial menu is open to avoid overlap) */}
      {spawnGate.visible && nextWaveDef && !radial && (
        <div
          style={{
            transform: `translate3d(${spawnGate.screenX}px, ${spawnGate.screenY}px, 0) translate(-50%, -100%)`,
          }}
          className="absolute top-0 left-0 pointer-events-auto"
        >
          <button
            type="button"
            tabIndex={-1}
            data-testid="spawn-gate-launch"
            onClick={(e) => {
              e.currentTarget.blur();
              onCallNextWave();
            }}
            className="group tactical-panel rounded px-3 py-2 border border-[#ea6d47]/85 hover:border-[#fbbf24] hover:bg-[#1e242c] transition-all cursor-pointer flex flex-col items-start gap-1 shadow-xl"
          >
            <div className="flex items-center gap-2 w-full">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-xs bg-[#d95d39] text-white">
                <Play className="w-3 h-3 fill-current" />
              </span>
              <span className="font-tactical-mono text-xs font-black text-[#fef3c7] tracking-wide whitespace-nowrap">
                W{nextWaveDef.waveNumber} 出撃開始
              </span>
              {earlyBonus > 0 && (
                <span className="font-tactical-mono text-[10px] font-bold text-[#facc15] ml-auto whitespace-nowrap">
                  {Math.ceil(nextWaveCountdown)}s · +{earlyBonus}CR
                </span>
              )}
            </div>
            <div className="text-[10px] font-tactical-mono text-[#cbd5e1] whitespace-nowrap">
              {composition.map((c) => `${c.name}×${c.count}`).join(' / ')}
            </div>
          </button>
          <div className="w-0.5 h-4 bg-[#ea6d47]/85 mx-auto" aria-hidden="true" />
        </div>
      )}

      {/* 2. Contextual World-Space Empty-Pad Build Radial Menu */}
      {radial && radial.kind === 'emptyPad' && (
        <div
          data-testid="radial-build-menu"
          style={{
            transform: `translate3d(${radial.screenX}px, ${radial.screenY}px, 0)`,
          }}
          className="absolute top-0 left-0 pointer-events-none"
        >
          {/* Subtle circular tactical ring */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 w-[178px] h-[178px] rounded-full border border-[#e5a93c]/45 bg-[#0d1117]/32"
            aria-hidden="true"
          />

          {/* Hover Tactical Stat Preview Strip above the top node */}
          {hoveredBuildType && hoveredBuildStats && (
            <div
              style={{ transform: 'translate3d(0px, -148px, 0) translate(-50%, -50%)' }}
              className="absolute top-0 left-0 tactical-panel rounded px-3 py-1.5 border border-[#e5a93c]/65 whitespace-nowrap shadow-xl flex items-center gap-2.5 text-[11px]"
            >
              <span className="font-bold text-white">
                {TOWER_BLUEPRINTS[hoveredBuildType].name}
              </span>
              <span className="text-[#94a3b8]">·</span>
              <span className="text-[#cbd5e1]">{TOWER_BLUEPRINTS[hoveredBuildType].role}</span>
              <span className="text-[#94a3b8]">·</span>
              <span className="font-tactical-mono text-[#fde68a]">
                DPS {Math.round(hoveredBuildStats.damage * hoveredBuildStats.fireRate)}
              </span>
              <span className="font-tactical-mono text-[#7dd3fc]">
                射程 {hoveredBuildStats.range.toFixed(1)}m
              </span>
            </div>
          )}

          {/* Center Close Button */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="配備メニューを閉じる"
            onClick={(e) => {
              e.stopPropagation();
              onCloseRadial();
            }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#131820]/96 border border-white/30 text-[#cbd5e1] hover:text-white hover:border-[#e5a93c] flex items-center justify-center cursor-pointer shadow-lg"
          >
            <X className="w-4 h-4" />
          </button>

          {/* 4 Radial Turret Nodes — solid dark background even when unaffordable for crisp legibility */}
          {RADIAL_POSITIONS.map(({ type, dx, dy, shortRole }) => {
            const bp = TOWER_BLUEPRINTS[type];
            const affordable = credits >= bp.cost;
            return (
              <button
                key={type}
                type="button"
                tabIndex={-1}
                data-testid={`radial-build-${type}`}
                aria-disabled={!affordable}
                onMouseEnter={() => {
                  setHoveredBuildType(type);
                  onPreviewRadialTower(type);
                }}
                onMouseLeave={() => {
                  setHoveredBuildType(null);
                  onPreviewRadialTower(null);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  if (!affordable) return;
                  onBuildFromRadial(radial.padId, type);
                }}
                style={{
                  transform: `translate3d(${dx}px, ${dy}px, 0) translate(-50%, -50%)`,
                  borderColor: affordable ? `${bp.accentHex}cc` : 'rgba(148,163,184,0.28)',
                }}
                className={`pointer-events-auto absolute top-0 left-0 w-[104px] px-2 py-1.5 rounded bg-[#11161d]/97 border transition-transform flex flex-col items-center gap-0.5 shadow-2xl ${
                  affordable
                    ? 'cursor-pointer hover:scale-105 hover:bg-[#1c2530]'
                    : 'cursor-not-allowed'
                }`}
              >
                <div className={`flex items-center gap-1.5 ${affordable ? '' : 'opacity-60'}`}>
                  <TowerSilhouetteIcon type={type} className="w-5 h-5 shrink-0" />
                  <span
                    className={`text-[11px] font-bold leading-tight whitespace-nowrap ${
                      affordable ? 'text-white' : 'text-[#94a3b8]'
                    }`}
                  >
                    {bp.name.replace('砲塔', '').replace('妨害塔', '')}
                  </span>
                </div>
                <span className="text-[9px] text-[#9aa5b1] leading-none whitespace-nowrap">
                  {shortRole}
                </span>
                <span
                  className={`font-tactical-mono text-[11px] font-bold leading-none mt-0.5 ${
                    affordable ? 'text-[#f5c25b]' : 'text-[#f87171]'
                  }`}
                >
                  {bp.cost} CR
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 3. Contextual World-Space Turret Command Ring */}
      {radial && radial.kind === 'tower' && selectedTower && towerStats && (
        <div
          data-testid="radial-tower-menu"
          style={{
            transform: `translate3d(${radial.screenX}px, ${radial.screenY}px, 0)`,
          }}
          className="absolute top-0 left-0 pointer-events-none"
        >
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 w-[162px] h-[162px] rounded-full border border-[#38bdf8]/45 bg-[#0d1117]/28"
            aria-hidden="true"
          />

          {/* Top Info Badge (shows Before -> After delta when hovering Upgrade!) */}
          <div
            style={{ transform: 'translate3d(0px, -90px, 0) translate(-50%, -50%)' }}
            className="pointer-events-auto absolute top-0 left-0 tactical-panel rounded px-3 py-1.5 border border-[#38bdf8]/60 flex flex-col items-center whitespace-nowrap shadow-xl"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-white">
                {TOWER_BLUEPRINTS[selectedTower.type].name}
              </span>
              <span className="font-tactical-mono text-[11px] font-bold text-[#e5a93c]">
                Lv.{selectedTower.level}
                {hoveredUpgrade && nextTowerStats ? ` → Lv.${selectedTower.level + 1}` : ''}
              </span>
            </div>
            {hoveredUpgrade && nextTowerStats ? (
              <div className="font-tactical-mono text-[10px] text-[#86efac] flex items-center gap-2 mt-0.5">
                <span>
                  DPS {currentDps} → {nextDps}
                </span>
                <span>
                  射程 {towerStats.range.toFixed(1)} → {nextTowerStats.range.toFixed(1)}m
                </span>
              </div>
            ) : (
              <div className="font-tactical-mono text-[10px] text-[#cbd5e1] flex items-center gap-2 mt-0.5">
                <span>DPS {currentDps}</span>
                <span>射程 {towerStats.range.toFixed(1)}m</span>
                <span>撃破 {selectedTower.kills}</span>
                <span>与ダメ {Math.round(selectedTower.totalDamage)}</span>
              </div>
            )}
          </div>

          {/* Right: Upgrade with live Before->After preview (hover works even when unaffordable) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="radial-upgrade"
            aria-disabled={upgradeCost === null || credits < upgradeCost}
            onMouseEnter={() => {
              if (upgradeCost !== null) setHoveredUpgrade(true);
            }}
            onMouseLeave={() => setHoveredUpgrade(false)}
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              if (upgradeCost === null || credits < upgradeCost) return;
              onUpgradeTower();
            }}
            style={{ transform: 'translate3d(100px, 0px, 0) translate(-50%, -50%)' }}
            className={`pointer-events-auto absolute top-0 left-0 w-[96px] px-2 py-1.5 rounded border flex flex-col items-center gap-0.5 shadow-2xl transition-transform ${
              upgradeCost === null
                ? 'bg-[#141920]/96 border-white/15 text-[#94a3b8] cursor-not-allowed'
                : credits >= upgradeCost
                ? 'bg-[#d6a447] border-[#fde68a] text-[#11151a] cursor-pointer hover:scale-105 hover:bg-[#e7b95f]'
                : 'bg-[#141920]/96 border-white/25 text-[#cbd5e1] cursor-not-allowed'
            }`}
          >
            <ArrowUpCircle className="w-4 h-4" />
            <span className="text-[11px] font-bold leading-none">
              {upgradeCost === null ? 'MAX' : `強化 Lv.${selectedTower.level + 1}`}
            </span>
            {upgradeCost !== null && (
              <span
                className={`font-tactical-mono text-[10px] font-bold ${
                  credits >= upgradeCost ? 'text-[#11151a]' : 'text-[#f87171]'
                }`}
              >
                {upgradeCost} CR
              </span>
            )}
          </button>

          {/* Left: Target Priority Toggle */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="radial-priority"
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onChangePriority(cycleTargetPriority(selectedTower.priority));
            }}
            style={{ transform: 'translate3d(-100px, 0px, 0) translate(-50%, -50%)' }}
            className="pointer-events-auto absolute top-0 left-0 w-[92px] px-2 py-1.5 rounded bg-[#141a22]/97 border border-[#38bdf8]/70 text-[#e0f2fe] hover:bg-[#1e293b] flex flex-col items-center gap-0.5 cursor-pointer shadow-2xl transition-transform hover:scale-105"
          >
            <Crosshair className="w-4 h-4 text-[#38bdf8]" />
            <span className="text-[10px] text-[#94a3b8] leading-none">照準優先</span>
            <span className="text-[11px] font-bold leading-none">
              {PRIORITY_LABEL[selectedTower.priority]}
            </span>
          </button>

          {/* Bottom: 2-Step Confirmation Sell Button (prevents accidental clicks!) */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="radial-sell"
            onClick={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              if (!confirmSell) {
                setConfirmSell(true);
                return;
              }
              onSellTower();
            }}
            style={{ transform: 'translate3d(0px, 84px, 0) translate(-50%, -50%)' }}
            className={`pointer-events-auto absolute top-0 left-0 w-[104px] px-2 py-1.5 rounded border flex flex-col items-center gap-0.5 cursor-pointer shadow-2xl transition-transform hover:scale-105 ${
              confirmSell
                ? 'bg-[#dc2626] border-[#fef08a] text-white'
                : 'bg-[#5c1919]/96 border-[#f87171]/60 text-[#fecaca] hover:bg-[#7f1d1d]'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="text-[11px] font-bold leading-none whitespace-nowrap">
              {confirmSell ? `売却確定 +${sellRefund}` : `売却 +${sellRefund}`}
            </span>
          </button>

          {/* Center Close */}
          <button
            type="button"
            tabIndex={-1}
            aria-label="砲塔メニューを閉じる"
            onClick={(e) => {
              e.stopPropagation();
              onCloseRadial();
            }}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#131820]/96 border border-white/30 text-[#cbd5e1] hover:text-white hover:border-[#38bdf8] flex items-center justify-center cursor-pointer shadow-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
});
