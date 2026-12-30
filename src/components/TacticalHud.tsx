import React from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  FastForward,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TOWER_BLUEPRINTS, TOWER_ORDER, WAVES } from '../game/config';
import {
  calculateEarlyCallBonus,
  calculateTowerDps,
  getSellValue,
  getTowerStats,
  getUpgradeCost,
  getWaveComposition,
} from '../game/rules';
import {
  HudSnapshot,
  TargetPriority,
  TowerType,
} from '../game/types';
import {
  BaseShieldIcon,
  CreditChipIcon,
  RadarWaveIcon,
  TowerSilhouetteIcon,
} from './TacticalIcons';

interface TacticalHudProps {
  hud: HudSnapshot;
  dockCollapsed: boolean;
  onToggleDock: () => void;
  onSelectBuildType: (type: TowerType) => void;
  onCallNextWave: () => void;
  onUpgradeTower: () => void;
  onSellTower: () => void;
  onChangePriority: (priority: TargetPriority) => void;
  onDeselectTower: () => void;
  onToggleSpeed: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
}

const PRIORITY_OPTIONS: Array<{ value: TargetPriority; label: string }> = [
  { value: 'first', label: '先頭優先' },
  { value: 'strongest', label: '強敵優先' },
  { value: 'closest', label: '至近優先' },
];

export const TacticalHud = React.memo(function TacticalHud({
  hud,
  dockCollapsed,
  onToggleDock,
  onSelectBuildType,
  onCallNextWave,
  onUpgradeTower,
  onSellTower,
  onChangePriority,
  onDeselectTower,
  onToggleSpeed,
  onCycleCamera,
  onToggleMute,
  onTogglePause,
}: TacticalHudProps) {
  const hpCritical = hud.baseHp <= Math.ceil(hud.maxBaseHp * 0.3);
  const earlyBonus =
    !hud.waveActive && hud.wave > 0 && hud.nextWaveCountdown > 0
      ? calculateEarlyCallBonus(hud.nextWaveCountdown)
      : 0;

  // 5 discrete vitality sockets (full / damaged / empty)
  const sockets = Array.from({ length: 5 }, (_, idx) => {
    const chunk = hud.maxBaseHp / 5;
    const min = idx * chunk;
    const max = (idx + 1) * chunk;
    if (hud.baseHp >= max) return 'full';
    if (hud.baseHp > min) return 'damaged';
    return 'empty';
  });

  const selectedTower = hud.selectedTower;
  const selectedBp = selectedTower ? TOWER_BLUEPRINTS[selectedTower.type] : null;
  const selectedStats = selectedTower
    ? getTowerStats(selectedTower.type, selectedTower.level)
    : null;
  const selectedNextStats =
    selectedTower && selectedTower.level < 3
      ? getTowerStats(selectedTower.type, (selectedTower.level + 1) as 2 | 3)
      : null;
  const selectedDps = selectedTower
    ? calculateTowerDps(selectedTower.type, selectedTower.level)
    : 0;
  const upgradeCost = selectedTower ? getUpgradeCost(selectedTower) : null;
  const sellRefund = selectedTower ? getSellValue(selectedTower) : 0;

  const nextWaveIndex = hud.wave;
  const nextWaveDef = !hud.waveActive && nextWaveIndex < WAVES.length ? WAVES[nextWaveIndex] : null;
  const nextWaveComposition = nextWaveDef ? getWaveComposition(nextWaveIndex) : [];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden">
      {/* Subtle critical low-HP peripheral vignette */}
      {hpCritical && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            boxShadow: 'inset 0 0 95px rgba(220, 38, 38, 0.42)',
          }}
        />
      )}

      {/* Top Perimeter Bar: Left Readout Cluster + Right Compact Utility Buttons */}
      <div className="flex items-start justify-between gap-3 p-3 sm:p-4">
        {/* Top-Left Tactical Telemetry Strip */}
        <div
          className="tactical-panel pointer-events-auto rounded px-2.5 sm:px-3.5 py-2 flex flex-nowrap items-center gap-3 sm:gap-5"
          data-testid="hud-telemetry"
        >
          {/* Base HP + Vitality Sockets */}
          <div className="flex items-center gap-2">
            <BaseShieldIcon className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-[10px] tracking-wider uppercase text-[#9aa5b1] leading-none">
                拠点耐久
              </div>
              <div className="flex items-center gap-2 mt-0.5">
                <span
                  data-testid="hud-base-hp"
                  className={`hud-numeral text-xl font-bold leading-none ${
                    hpCritical ? 'text-[#f87171]' : 'text-white'
                  }`}
                >
                  {hud.baseHp}
                </span>
                <div className="hidden sm:flex items-center gap-0.5" aria-hidden="true">
                  {sockets.map((state, idx) => (
                    <span
                      key={idx}
                      className={`inline-block w-2.5 h-2 rounded-[1px] border ${
                        state === 'full'
                          ? 'bg-[#38bdf8] border-[#7dd3fc]'
                          : state === 'damaged'
                          ? 'bg-[#f59e0b] border-[#fcd34d]'
                          : 'bg-transparent border-[#475569]'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-white/10" aria-hidden="true" />

          {/* Credits */}
          <div className="flex items-center gap-2">
            <CreditChipIcon className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-[10px] tracking-wider uppercase text-[#9aa5b1] leading-none">
                軍資金
              </div>
              <div
                data-testid="hud-credits"
                className="hud-numeral text-xl font-bold text-[#e5a93c] leading-none mt-0.5"
              >
                {hud.credits}
              </div>
            </div>
          </div>

          <div className="h-6 w-px bg-white/10" aria-hidden="true" />

          {/* Wave Counter */}
          <div className="flex items-center gap-2">
            <RadarWaveIcon className="w-5 h-5 shrink-0" />
            <div>
              <div className="text-[10px] tracking-wider uppercase text-[#9aa5b1] leading-none">
                ウェーブ
              </div>
              <div
                data-testid="hud-wave"
                className="hud-numeral text-xl font-bold text-white leading-none mt-0.5"
              >
                {hud.wave}
                <span className="text-xs text-[#9aa5b1] font-normal ml-0.5">
                  /{hud.totalWaves}
                </span>
              </div>
            </div>
          </div>

          <div className="hidden md:block h-6 w-px bg-white/10" aria-hidden="true" />

          {/* Score */}
          <div className="hidden md:block">
            <div className="text-[10px] tracking-wider uppercase text-[#9aa5b1] leading-none">
              スコア
            </div>
            <div
              data-testid="hud-score"
              className="hud-numeral text-xl font-bold text-[#eef2f5] leading-none mt-0.5"
            >
              {hud.score}
            </div>
          </div>
        </div>

        {/* Top-Right Compact Utility Icon Buttons */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.speedMultiplier === 2 ? '通常速度に戻す (F)' : '2倍速にする (F)'}
            title="ゲーム速度切替 (F)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSpeed();
            }}
            className={`h-10 px-2.5 rounded flex items-center gap-1 text-xs font-tactical-mono font-bold transition-colors cursor-pointer ${
              hud.speedMultiplier === 2
                ? 'bg-[#e5a93c] text-[#11151a] border border-[#f3c76b] shadow-md'
                : 'tactical-panel text-[#eef2f5] hover:bg-white/12'
            }`}
          >
            <FastForward className="w-4 h-4" />
            <span>{hud.speedMultiplier}x</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="カメラ視点切替 (C)"
            title="カメラ視点切替 (C)"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="tactical-panel w-10 h-10 rounded flex items-center justify-center text-[#eef2f5] hover:bg-white/12 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? '音声オン (M)' : '音声ミュート (M)'}
            title="音声ミュート切替 (M)"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="tactical-panel w-10 h-10 rounded flex items-center justify-center text-[#eef2f5] hover:bg-white/12 transition-colors cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-[#f87171]" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="一時停止 (P)"
            title="一時停止 (P)"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className="tactical-panel w-10 h-10 rounded flex items-center justify-center text-[#eef2f5] hover:bg-white/12 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Transient Tactical Announcement Banner (top-center, unobtrusive) */}
      {hud.announcement && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 pointer-events-none z-20">
          <div className="tactical-panel px-4 py-1.5 rounded text-xs sm:text-sm font-bold tracking-wide text-[#f4d182] whitespace-nowrap">
            {hud.announcement}
          </div>
        </div>
      )}

      {/* Unified Collapsible Bottom Tactical Dock (Zero Viewport Center Occlusion) */}
      <div
        className={`fixed bottom-3 left-1/2 -translate-x-1/2 w-[min(940px,96vw)] flex flex-col items-center pointer-events-none transition-transform duration-200 ${
          dockCollapsed ? 'translate-y-[calc(100%-26px)]' : 'translate-y-0'
        }`}
      >
        {/* Collapse / Expand Handle */}
        <button
          type="button"
          tabIndex={-1}
          aria-label={dockCollapsed ? '操作パネルを表示 (H)' : '操作パネルを隠す (H)'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDock();
          }}
          className="pointer-events-auto tactical-panel border-b-0 rounded-t px-3.5 py-1 text-[11px] font-medium text-[#cbd5e1] hover:text-white flex items-center gap-1.5 cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3.5 h-3.5" />
              <span>操作パネルを表示</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3.5 h-3.5" />
              <span>操作パネルを隠す</span>
            </>
          )}
        </button>

        {/* Main Dock Body */}
        <div className="pointer-events-auto tactical-panel w-full rounded px-3 py-2.5 sm:px-4 sm:py-3">
          {selectedTower && selectedBp && selectedStats ? (
            /* Selected Tower Command Inspector */
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="tactical-surface w-11 h-11 rounded flex items-center justify-center shrink-0">
                  <TowerSilhouetteIcon type={selectedTower.type} className="w-8 h-8" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm sm:text-base text-white truncate">
                      {selectedBp.name}
                    </span>
                    <span className="font-tactical-mono text-xs font-bold text-[#e5a93c]">
                      Lv.{selectedTower.level}
                    </span>
                  </div>
                  <div className="text-xs text-[#9aa5b1] font-tactical-mono mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>
                      威力 {selectedStats.damage}
                      {selectedNextStats && (
                        <span className="text-[#86efac] ml-0.5">
                          (+{selectedNextStats.damage - selectedStats.damage})
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>DPS {selectedDps}</span>
                    <span aria-hidden="true">·</span>
                    <span>射程 {selectedStats.range.toFixed(1)}m</span>
                    <span aria-hidden="true">·</span>
                    <span>撃破 {selectedTower.kills}</span>
                  </div>
                </div>
              </div>

              {/* Target Priority Segmented Control */}
              <div className="flex items-center gap-1 bg-black/35 p-1 rounded border border-white/10 shrink-0">
                {PRIORITY_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangePriority(opt.value);
                    }}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded-xs transition-colors whitespace-nowrap cursor-pointer ${
                      selectedTower.priority === opt.value
                        ? 'bg-[#38bdf8] text-[#0c1117] font-bold'
                        : 'text-[#cbd5e1] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Upgrade / Sell / Close Actions */}
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={upgradeCost === null || hud.credits < upgradeCost}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpgradeTower();
                  }}
                  className={`px-3.5 py-2 rounded text-xs font-bold whitespace-nowrap transition-colors ${
                    upgradeCost === null
                      ? 'bg-white/8 text-[#94a3b8] cursor-not-allowed'
                      : hud.credits >= upgradeCost
                      ? 'bg-[#d6a447] text-[#11151a] hover:bg-[#e7b95f] cursor-pointer'
                      : 'bg-white/10 text-[#94a3b8] cursor-not-allowed'
                  }`}
                >
                  {upgradeCost === null ? '最大強化済' : `強化 ${upgradeCost} CR`}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSellTower();
                  }}
                  className="px-3 py-2 rounded text-xs font-bold whitespace-nowrap bg-[#7f1d1d]/85 text-[#fecaca] hover:bg-[#991b1b] transition-colors cursor-pointer"
                >
                  売却 +{sellRefund}
                </button>

                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="砲塔選択を閉じる"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onDeselectTower();
                  }}
                  className="w-8 h-8 rounded flex items-center justify-center bg-white/8 text-[#cbd5e1] hover:bg-white/16 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ) : (
            /* Turret Build Selection Bar + Send Wave CTA + Unboxed Next Wave Intel */
            <div className="flex flex-col gap-2">
              <div
                className="flex items-center justify-between gap-3 text-[11px] text-[#9aa5b1] border-b border-white/8 pb-1.5"
                data-testid="hud-wave-intel"
              >
                {hud.waveActive ? (
                  <div className="flex items-center gap-2 min-w-0 truncate">
                    <span className="font-tactical-mono font-bold text-[#e5a93c] shrink-0">
                      W{hud.wave} 交戦中
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#d5dee7] truncate">{hud.waveTitle}</span>
                  </div>
                ) : nextWaveDef ? (
                  <div className="flex items-center gap-2 min-w-0 flex-wrap">
                    <span className="font-tactical-mono font-bold text-[#e5a93c] shrink-0">
                      次波予告 W{nextWaveDef.waveNumber}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#d5dee7] shrink-0">{nextWaveDef.title}</span>
                    <span className="hidden sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="hidden sm:inline font-tactical-mono text-[#cbd5e1] truncate">
                      {nextWaveComposition
                        .map((entry) => `${entry.name} ×${entry.count}`)
                        .join(' · ')}
                    </span>
                  </div>
                ) : (
                  <span className="font-tactical-mono text-[#86efac]">全ウェーブ撃退完了</span>
                )}
                <span className="hidden md:inline font-tactical-mono text-[10px] text-[#9aa5b1] shrink-0">
                  空パッドをクリックして建設
                </span>
              </div>

              <div className="flex flex-col md:flex-row md:items-center gap-2.5">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 flex-1">
                  {TOWER_ORDER.map((type) => {
                    const bp = TOWER_BLUEPRINTS[type];
                    const isSelected = hud.selectedBuildType === type;
                    const affordable = hud.credits >= bp.cost;
                    return (
                      <button
                        key={type}
                        type="button"
                        tabIndex={-1}
                        aria-pressed={isSelected}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectBuildType(type);
                        }}
                        className={`text-left px-2.5 py-2 rounded transition-all flex items-center gap-2.5 cursor-pointer border ${
                          isSelected
                            ? 'bg-[#2a333e] border-[#e5a93c] shadow-[inset_0_1px_0_rgba(245,205,121,0.22)]'
                            : 'bg-[#1a2028]/90 border-white/10 hover:border-white/25'
                        } ${!affordable ? 'opacity-60' : ''}`}
                      >
                        <TowerSilhouetteIcon type={type} className="w-7 h-7 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-bold text-white truncate">
                              {bp.name}
                            </span>
                            <span className="font-tactical-mono text-[10px] text-[#9aa5b1]">
                              [{bp.hotkey}]
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-1 mt-0.5">
                            <span className="text-[10px] text-[#9aa5b1] truncate">
                              {bp.role}
                            </span>
                            <span
                              className={`font-tactical-mono text-xs font-bold shrink-0 ${
                                affordable ? 'text-[#e5a93c]' : 'text-[#f87171]'
                              }`}
                            >
                              {bp.cost}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Primary Send Wave Action Button */}
                <button
                  type="button"
                  tabIndex={-1}
                  disabled={hud.waveActive || hud.wave >= hud.totalWaves}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCallNextWave();
                  }}
                  className={`px-4 py-2.5 rounded font-bold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors ${
                    hud.waveActive || hud.wave >= hud.totalWaves
                      ? 'bg-white/10 text-[#9aa5b1] cursor-not-allowed'
                      : 'bg-[#d95d39] text-white border border-[#f29577]/45 hover:bg-[#ea6d47] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
                  }`}
                >
                  <Play className="w-4 h-4 fill-current" />
                  {hud.waveActive ? (
                    <span className="font-tactical-mono">
                      交戦中 (残 {hud.enemiesRemaining})
                    </span>
                  ) : hud.wave >= hud.totalWaves ? (
                    <span>最終波完了</span>
                  ) : earlyBonus > 0 ? (
                    <span>
                      次波出撃 ({Math.ceil(hud.nextWaveCountdown)}s · +{earlyBonus})
                    </span>
                  ) : (
                    <span>ウェーブ {hud.wave + 1} 出撃</span>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
