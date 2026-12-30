import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, ChevronUp, Crosshair, Play, Plus, Trash2, X } from 'lucide-react';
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
  CitadelAnchor,
  HoveredEmptyPadAnchor,
  PlacedTower,
  RadialAnchorState,
  SkillAimAnchor,
  SpawnGateAnchor,
  TargetPriority,
  TowerBadgeAnchor,
  TowerType,
  UpgradeLevels,
} from '../game/types';
import { BaseShieldIcon, TowerSilhouetteIcon } from './TacticalIcons';

interface WorldAnchorsOverlayProps {
  spawnGate: SpawnGateAnchor;
  citadel: CitadelAnchor;
  radial: RadialAnchorState | null;
  towerBadges: TowerBadgeAnchor[];
  hoveredEmptyPad: HoveredEmptyPadAnchor | null;
  skillAim: SkillAimAnchor | null;
  baseHp: number;
  maxBaseHp: number;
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

const RADIAL_POSITIONS: Array<{
  type: TowerType;
  dx: number;
  dy: number;
  shortRole: string;
  keyHint: string;
}> = [
  { type: 'vulcan', dx: 0, dy: -86, shortRole: '高速連射', keyHint: 'Z' },
  { type: 'howitzer', dx: 102, dy: 0, shortRole: '範囲爆撃', keyHint: 'X' },
  { type: 'railgun', dx: 0, dy: 86, shortRole: '装甲貫通', keyHint: 'C' },
  { type: 'cryo', dx: -102, dy: 0, shortRole: '範囲減速', keyHint: 'V' },
];

const PRIORITY_LABEL: Record<TargetPriority, string> = {
  first: '先頭優先',
  strongest: '強敵優先',
  closest: '至近優先',
};

/**
 * World-space diegetic interactive anchors:
 * 1. Diegetic Command Citadel Integrity Gauge floating directly above the 3D Fortress (replaces redundant top-HUD text).
 * 2. Compact turret level pips + golden upgrade-ready chevrons above placed turrets & minimal "+ 配備" empty-pad hover cue.
 * 3. Live AOE Target Counter beside the 3D Ground Strike Reticle when aiming skills.
 * 4. NW Canyon Gate Wave Launcher.
 * 5. Contextual Circular Build Radial Menu ([Z]-[V] hotkeys, solid dark contrast, live stat preview).
 * 6. Contextual Turret Command Ring (Before->After delta preview, [U]/[T] hints, 2-step sell confirm).
 */
export const WorldAnchorsOverlay = React.memo(function WorldAnchorsOverlay({
  spawnGate,
  citadel,
  radial,
  towerBadges,
  hoveredEmptyPad,
  skillAim,
  baseHp,
  maxBaseHp,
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

  const citadelRatio = Math.max(0, Math.min(1, baseHp / Math.max(1, maxBaseHp)));
  const citadelBarColor =
    citadelRatio <= 0.35 ? '#ef4444' : citadelRatio <= 0.6 ? '#f59e0b' : '#38bdf8';

  return (
    <div className="fixed inset-0 z-15 pointer-events-none select-none overflow-hidden">
      {/* 1. Diegetic Command Citadel Integrity Bar floating directly above the 3D Citadel */}
      {citadel.visible && (
        <div
          data-testid="citadel-hp-gauge"
          style={{
            transform: `translate3d(${citadel.screenX}px, ${citadel.screenY}px, 0) translate(-50%, -100%)`,
          }}
          className="absolute top-0 left-0 will-change-transform pointer-events-none"
        >
          <div className="bg-[#0e1319]/94 border border-white/22 rounded px-2 py-1 shadow-xl flex items-center gap-1.5">
            <BaseShieldIcon className="w-4 h-4 shrink-0" />
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between gap-2 leading-none">
                <span
                  data-testid="hud-hp"
                  className="font-tactical-mono text-xs font-black leading-none"
                  style={{ color: citadelRatio <= 0.35 ? '#fca5a5' : '#f8fafc' }}
                >
                  {baseHp}
                  <span className="text-[10px] font-semibold text-[#94a3b8]">/{maxBaseHp}</span>
                </span>
              </div>
              <div className="w-20 h-[5px] bg-[#1e2630] rounded-[1px] overflow-hidden">
                <div
                  className="h-full transition-all duration-200"
                  style={{
                    width: `${Math.round(citadelRatio * 100)}%`,
                    backgroundColor: citadelBarColor,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Diegetic Turret Level Pips (Lv.1-3) + Golden Upgrade-Ready Chevron */}
      {towerBadges.map((u) => {
        const isMax = u.level === 3;
        return (
          <div
            key={u.id}
            data-testid={`tower-badge-${u.padId}`}
            data-level={u.level}
            data-upgradeable={u.canUpgrade ? 'true' : 'false'}
            style={{
              transform: `translate3d(${u.screenX}px, ${u.screenY}px, 0) translate(-50%, -100%)`,
            }}
            className="absolute top-0 left-0 will-change-transform pointer-events-none"
          >
            <div
              className={`inline-flex items-center gap-1 px-1.5 py-[3px] rounded-[2px] border shadow-lg ${
                u.canUpgrade
                  ? 'bg-[#1a160c]/94 border-[#f5c25b]/85'
                  : isMax
                  ? 'bg-[#19150c]/92 border-[#fbbf24]/70'
                  : 'bg-[#0e1319]/88 border-white/20'
              }`}
            >
              <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
                {[1, 2, 3].map((tier) => (
                  <span
                    key={tier}
                    className="w-[5px] h-[5px] rounded-[1px]"
                    style={{
                      backgroundColor:
                        tier <= u.level
                          ? isMax
                            ? '#fde047'
                            : '#f5c25b'
                          : 'rgba(148, 163, 184, 0.28)',
                    }}
                  />
                ))}
              </span>
              {u.canUpgrade && (
                <ChevronUp
                  aria-hidden="true"
                  className="w-3 h-3 text-[#fde047] stroke-[3] -mr-0.5"
                />
              )}
            </div>
          </div>
        );
      })}

      {/* 3. Minimal Hover Cue above empty pad ("+ 配備") */}
      {hoveredEmptyPad && (
        <div
          style={{
            transform: `translate3d(${hoveredEmptyPad.screenX}px, ${hoveredEmptyPad.screenY}px, 0) translate(-50%, -100%)`,
          }}
          className="absolute top-0 left-0 will-change-transform pointer-events-none"
        >
          <div className="bg-[#11161d]/94 border border-[#e5a93c]/75 rounded px-2 py-0.5 text-[10px] font-bold text-[#fde68a] shadow-lg flex items-center gap-1 whitespace-nowrap">
            <Plus className="w-3 h-3" />
            <span>配備</span>
            <span className="font-tactical-mono text-[#94a3b8]">{hoveredEmptyPad.label}</span>
          </div>
        </div>
      )}

      {/* 4. Live AOE Target Counter Badge while aiming Airstrike or EMP */}
      {skillAim && (
        <div
          data-testid="skill-aim-counter"
          style={{
            transform: `translate3d(${skillAim.screenX}px, ${skillAim.screenY - 38}px, 0) translate(-50%, -100%)`,
            borderColor: skillAim.count > 0 ? skillAim.accentHex : 'rgba(148,163,184,0.35)',
          }}
          className="absolute top-0 left-0 will-change-transform pointer-events-none bg-[#10151c]/95 border rounded px-2.5 py-1 shadow-xl font-tactical-mono text-xs font-black whitespace-nowrap"
        >
          {skillAim.count > 0 ? (
            <span style={{ color: skillAim.accentHex }}>対象 {skillAim.count}体</span>
          ) : (
            <span className="text-[#94a3b8] font-semibold">範囲内に敵なし</span>
          )}
        </div>
      )}

      {/* 5. Diegetic NW Canyon Spawn-Gate Wave Trigger (hidden while a radial menu is open) */}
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
                <span className="font-tactical-mono text-[10px] font-bold text-[#facc15] ml-auto">
                  +{earlyBonus} CR
                </span>
              )}
            </div>
            <div className="text-[10px] text-[#cbd5e1] font-tactical-mono whitespace-nowrap">
              {composition.map((c) => `${c.name}×${c.count}`).join(' / ')}
            </div>
          </button>
        </div>
      )}

      {/* 6. Contextual World-Space Build Radial Menu (Empty Pad) */}
      {radial && radial.kind === 'emptyPad' && (
        <div
          data-testid="radial-build-menu"
          style={{
            transform: `translate3d(${radial.screenX}px, ${radial.screenY}px, 0)`,
          }}
          className="absolute top-0 left-0 pointer-events-none"
        >
          {/* Connecting Tactical Ring */}
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 w-[170px] h-[170px] rounded-full border border-[#e5a93c]/45 bg-[#0d1117]/28"
            aria-hidden="true"
          />

          {/* Compact Tactical Stat Preview Strip when hovering a turret option */}
          {hoveredBuildType && hoveredBuildStats && (
            <div
              style={{ transform: 'translate3d(0px, -148px, 0) translate(-50%, -50%)' }}
              className="absolute top-0 left-0 tactical-panel rounded px-3 py-1.5 border border-[#e5a93c]/60 shadow-2xl whitespace-nowrap flex items-center gap-2.5 text-[11px]"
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

          {/* 4 Radial Turret Nodes — solid dark background even when unaffordable + [1]-[4] key hints */}
          {RADIAL_POSITIONS.map(({ type, dx, dy, shortRole, keyHint }) => {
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
                className={`pointer-events-auto absolute top-0 left-0 w-[106px] px-2 py-1.5 rounded bg-[#11161d]/97 border transition-transform flex flex-col items-center gap-0.5 shadow-2xl ${
                  affordable
                    ? 'cursor-pointer hover:scale-105 hover:bg-[#1c2530]'
                    : 'cursor-not-allowed'
                }`}
              >
                <span className="absolute top-1 right-1.5 font-tactical-mono text-[9px] font-bold text-[#94a3b8]">
                  {keyHint}
                </span>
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

          {/* Quiet hotkey reminder below the radial ring */}
          <div
            style={{ transform: 'translate3d(0px, 128px, 0) translate(-50%, -50%)' }}
            className="absolute top-0 left-0 font-tactical-mono text-[10px] text-[#cbd5e1] bg-[#0e1319]/92 border border-white/15 rounded px-2 py-0.5 whitespace-nowrap shadow-lg"
          >
            Z–V 即配備 · Esc 閉じる
          </div>
        </div>
      )}

      {/* 7. Contextual World-Space Turret Command Ring */}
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

          {/* Right: Upgrade with live Before->After preview ([U]) */}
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
            className={`pointer-events-auto absolute top-0 left-0 w-[98px] px-2 py-1.5 rounded border flex flex-col items-center gap-0.5 shadow-2xl transition-transform ${
              upgradeCost === null
                ? 'bg-[#141920]/96 border-white/15 text-[#94a3b8] cursor-not-allowed'
                : credits >= upgradeCost
                ? 'bg-[#d6a447] border-[#fde68a] text-[#11151a] cursor-pointer hover:scale-105 hover:bg-[#e7b95f]'
                : 'bg-[#141920]/96 border-white/25 text-[#cbd5e1] cursor-not-allowed'
            }`}
          >
            {upgradeCost !== null && (
              <span
                className={`absolute top-1 right-1.5 font-tactical-mono text-[9px] ${
                  credits >= upgradeCost ? 'text-[#11151a]/70' : 'text-[#64748b]'
                }`}
              >
                U
              </span>
            )}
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

          {/* Left: Target Priority Toggle ([T]) */}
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
            className="pointer-events-auto absolute top-0 left-0 w-[94px] px-2 py-1.5 rounded bg-[#141a22]/97 border border-[#38bdf8]/70 text-[#e0f2fe] hover:bg-[#1e293b] flex flex-col items-center gap-0.5 cursor-pointer shadow-2xl transition-transform hover:scale-105"
          >
            <span className="absolute top-1 right-1.5 font-tactical-mono text-[9px] text-[#64748b]">
              T
            </span>
            <Crosshair className="w-4 h-4 text-[#38bdf8]" />
            <span className="text-[10px] text-[#94a3b8] leading-none">照準優先</span>
            <span className="text-[11px] font-bold leading-none">
              {PRIORITY_LABEL[selectedTower.priority]}
            </span>
          </button>

          {/* Bottom: 2-Step Confirmation Sell Button */}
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
