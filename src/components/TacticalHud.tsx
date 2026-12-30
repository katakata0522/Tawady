import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Crosshair,
  FastForward,
  Flame,
  Pause,
  Play,
  Radar,
  RotateCcw,
  Satellite,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ENEMY_BLUEPRINTS, WAVES, WAVE_PREP_DURATION } from '../game/config';
import { calculateEarlyCallBonus, getWaveComposition } from '../game/rules';
import { EnemyType, HudSnapshot, TacticalSkillId, UpgradeId } from '../game/types';
import { TACTICAL_SKILLS, UPGRADE_CATALOG } from '../game/upgrades';
import { BaseShieldIcon, CreditChipIcon, RadarWaveIcon } from './TacticalIcons';

interface TacticalHudProps {
  hud: HudSnapshot;
  citadelVisible: boolean;
  intelOpen: boolean;
  peeking?: boolean;
  onToggleIntel: () => void;
  onToggleAllRanges: () => void;
  onSelectSkill: (skillId: TacticalSkillId) => void;
  onCancelSkill: () => void;
  onCallNextWave: () => void;
  onToggleSpeed: () => void;
  onResetCamera: () => void;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

const ENEMY_GUIDE: Array<{ type: EnemyType; trait: string; counter: string }> = [
  { type: 'buggy', trait: '高速回避移動・軽装甲', counter: 'バルカン / 榴弾' },
  { type: 'apc', trait: '標準装甲・中耐久', counter: '榴弾 / バルカン' },
  { type: 'aegis', trait: '電磁シールド＆周囲回復', counter: 'EMPパルス / クライオ' },
  { type: 'tank', trait: '超高装甲・拠点ダメ4', counter: 'レールガン / 軌道兵器' },
];

function SkillIcon({ id }: { id: TacticalSkillId }) {
  if (id === 'airstrike') return <Flame className="w-4 h-4 text-[#f97316]" />;
  if (id === 'emp') return <Crosshair className="w-4 h-4 text-[#38bdf8]" />;
  return <Zap className="w-4 h-4 text-[#f59e0b]" />;
}

/**
 * Subtractive Tactical HUD ("引き算の美学"):
 * - Top-Left: Compact icon-led Credits, Commander Level/XP bar, Wave counter (+ safety Citadel HP fallback only when Citadel is panned off-screen).
 * - Top-Right: Streamlined utility controls (Speed, All-Range [Alt], Enemy Intel [I], Camera Reset [R], Mute, Pause).
 * - Bottom-Left (over empty canyon cliff): Non-overlapping Acquired Upgrade strip with hover details.
 * - Bottom-Center: Ultra-slim 3-Skill Cooldown Bar + Launch Wave CTA that auto-retracts while a pad radial menu is open!
 */
export const TacticalHud = React.memo(function TacticalHud({
  hud,
  citadelVisible,
  intelOpen,
  peeking = false,
  onToggleIntel,
  onToggleAllRanges,
  onSelectSkill,
  onCancelSkill,
  onCallNextWave,
  onToggleSpeed,
  onResetCamera,
  onToggleMute,
  onTogglePause,
  onRestart,
  onTitle,
}: TacticalHudProps) {
  const [hoveredUpgrade, setHoveredUpgrade] = useState<UpgradeId | null>(null);
  const ownedUpgrades = useMemo(
    () =>
      (Object.entries(hud.upgrades) as Array<[UpgradeId, number]>).filter(([, lv]) => lv > 0),
    [hud.upgrades]
  );

  const isPlayOrPause = hud.phase === 'playing' || hud.phase === 'paused';
  if (!isPlayOrPause && !(hud.phase === 'draft' && peeking)) {
    return null;
  }

  const hpRatio = hud.baseHp / Math.max(1, hud.maxBaseHp);
  const xpPct = Math.min(100, Math.round((hud.xp / Math.max(1, hud.xpToNext)) * 100));
  const canCallWave =
    hud.phase === 'playing' && !hud.waveActive && hud.wave < hud.totalWaves;
  const earlyBonus =
    canCallWave && hud.wave > 0 && hud.nextWaveCountdown > 0
      ? calculateEarlyCallBonus(hud.nextWaveCountdown)
      : 0;
  const countdownPct =
    canCallWave && hud.wave > 0 && hud.nextWaveCountdown > 0
      ? Math.max(0, Math.min(100, (hud.nextWaveCountdown / WAVE_PREP_DURATION) * 100))
      : 0;

  const armedSkill = hud.armedSkillId ? TACTICAL_SKILLS[hud.armedSkillId] : null;
  const orbitalLv = hud.upgrades.orbital_protocol ?? 0;

  // Upcoming 3 waves for the Intel Popover
  const upcomingStart = hud.waveActive ? hud.wave : Math.max(0, hud.wave);
  const upcomingWaves = WAVES.slice(upcomingStart, upcomingStart + 3);

  // Single-slot top-center status banner priority: Aiming > Pause > Overdrive > Announcement
  const topBannerMode = peeking
    ? 'none'
    : armedSkill
    ? 'aiming'
    : hud.phase === 'paused'
    ? 'paused'
    : hud.overdriveTimer > 0
    ? 'overdrive'
    : hud.announcement
    ? 'announcement'
    : 'none';

  // Retract bottom skill bar while pad radial is open so D1/D3 radials stay anchored with zero collision
  const hideBottomBar = peeking || hud.radialOpen;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between p-2.5 sm:p-3.5">
      {/* Subtle Tactical Pause Perimeter Corner Frame */}
      {hud.phase === 'paused' && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none border-2 border-[#e5a93c]/35"
          style={{
            boxShadow: 'inset 0 0 60px rgba(10, 14, 20, 0.42)',
          }}
        />
      )}

      {/* Citadel Breach Edge Flash */}
      {hud.breachFlashTimer > 0 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none transition-opacity duration-150"
          style={{
            opacity: Math.min(1, hud.breachFlashTimer * 1.5),
            boxShadow: 'inset 0 0 90px rgba(239, 68, 68, 0.65)',
          }}
        />
      )}

      {/* TOP ROW: Subtractive Minimal Corner Telemetry + Compact Right Utility Bar */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Compact Strip: Credits + Commander LV/XP + Wave (+ off-screen Citadel HP fallback) */}
        <div className="tactical-panel pointer-events-auto rounded px-3 py-1.5 flex items-center gap-3">
          {/* Safety fallback only if player pans Citadel off-screen */}
          {!citadelVisible && (
            <>
              <div className="flex items-center gap-1.5" title="拠点耐久（画面外）">
                <BaseShieldIcon className="w-4 h-4 shrink-0" />
                <span
                  data-testid="hud-hp-fallback"
                  className={`hud-numeral text-base font-bold leading-none ${
                    hpRatio <= 0.35 ? 'text-[#f87171]' : 'text-[#38bdf8]'
                  }`}
                >
                  {hud.baseHp}
                </span>
              </div>
              <div className="h-4 w-px bg-white/12" aria-hidden="true" />
            </>
          )}

          {/* Credits (icon + numeral only, zero redundant label) */}
          <div className="flex items-center gap-1.5" title="軍資金 (CR)">
            <CreditChipIcon className="w-4 h-4 shrink-0" />
            <span
              data-testid="hud-credits"
              className="hud-numeral text-lg font-bold text-[#e5a93c] leading-none"
            >
              {hud.credits}
            </span>
          </div>

          <div className="h-4 w-px bg-white/12" aria-hidden="true" />

          {/* Commander Level + Slim XP Gauge */}
          <div
            className="flex items-center gap-2"
            title={`指揮レベル ${hud.commanderLevel} — 敵撃破で経験値獲得、レベルアップで3択強化`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
            <div className="w-[74px] sm:w-[88px]">
              <div className="flex items-center justify-between text-[10px] leading-none">
                <span
                  data-testid="hud-level"
                  className="font-tactical-mono font-bold text-[#e0f2fe]"
                >
                  LV.{hud.commanderLevel}
                </span>
                {orbitalLv > 0 && (
                  <span
                    className="inline-flex items-center gap-0.5 font-tactical-mono text-[9px] text-[#67e8f9]"
                    title={`軌道レーザー自動照準 Lv.${orbitalLv}`}
                  >
                    <Satellite className="w-2.5 h-2.5" />
                    {hud.orbitalCooldown > 0.1 ? `${Math.ceil(hud.orbitalCooldown)}s` : 'OK'}
                  </span>
                )}
              </div>
              <div className="w-full h-1.5 bg-white/12 rounded-[1px] overflow-hidden mt-1">
                <div
                  data-testid="hud-xp-bar"
                  className="h-full bg-[#38bdf8] transition-all duration-200"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="h-4 w-px bg-white/12" aria-hidden="true" />

          {/* Wave Progress (compact W0/10) */}
          <div className="flex items-center gap-1.5" title={`ウェーブ ${hud.wave} / ${hud.totalWaves}`}>
            <RadarWaveIcon className="w-4 h-4 shrink-0" />
            <span
              data-testid="hud-wave"
              className="hud-numeral text-base font-bold text-white leading-none"
            >
              W{hud.wave}
              <span className="text-xs font-medium text-[#9aa5b1]">/{hud.totalWaves}</span>
            </span>
          </div>
        </div>

        {/* Top-Right Streamlined Utility Controls (hidden during Peek mode) */}
        {!peeking && (
          <div className="relative pointer-events-auto flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-speed-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSpeed();
              }}
              title="ゲーム速度切替 (F)"
              aria-label="ゲーム速度切替"
              className={`tactical-panel h-9 px-2.5 rounded flex items-center gap-1 text-xs font-tactical-mono font-bold transition-colors cursor-pointer whitespace-nowrap ${
                hud.speedMultiplier > 1
                  ? 'border-[#e5a93c]/70 text-[#fde68a] bg-[#2a2115]/92'
                  : 'text-[#e2e8f0] hover:border-white/30'
              }`}
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{hud.speedMultiplier}x</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-ranges-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleAllRanges();
              }}
              title="全砲塔の射程を表示 (Alt長押し可)"
              aria-label="全砲塔の射程表示切替"
              className={`tactical-panel h-9 px-2.5 rounded flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                hud.showAllRanges
                  ? 'border-[#e5a93c] text-[#fde68a] bg-[#2a2115]/95'
                  : 'text-[#e2e8f0] hover:border-white/30'
              }`}
            >
              <Radar className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">射程</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-intel-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleIntel();
              }}
              title="ウェーブ予告・敵データ・操作一覧 (I)"
              aria-label="ウェーブ予告と敵情報"
              className={`tactical-panel h-9 px-2.5 rounded flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                intelOpen
                  ? 'border-[#38bdf8] text-[#7dd3fc] bg-[#142536]/95'
                  : 'text-[#e2e8f0] hover:border-white/30'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">敵情報</span>
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-camera-reset"
              onClick={(e) => {
                e.currentTarget.blur();
                onResetCamera();
              }}
              title="標準視点へ戻す (R) / 視点切替 (C)"
              aria-label="標準視点へ戻す"
              className="tactical-panel w-9 h-9 rounded flex items-center justify-center text-[#e2e8f0] hover:border-white/30 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
            </button>

            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              title="ミュート切替 (M)"
              aria-label={hud.muted ? 'ミュート解除' : 'ミュート'}
              className="tactical-panel w-9 h-9 rounded flex items-center justify-center text-[#e2e8f0] hover:border-white/30 transition-colors cursor-pointer"
            >
              {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              tabIndex={-1}
              data-testid="hud-pause-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              title="戦術ポーズ (P)"
              aria-label="戦術ポーズ"
              className={`tactical-panel w-9 h-9 rounded flex items-center justify-center transition-colors cursor-pointer ${
                hud.phase === 'paused'
                  ? 'bg-[#d6a447] text-[#11151a] border-[#fde68a]'
                  : 'text-[#e2e8f0] hover:border-white/30'
              }`}
            >
              {hud.phase === 'paused' ? (
                <Play className="w-4 h-4 fill-current" />
              ) : (
                <Pause className="w-4 h-4" />
              )}
            </button>

            {/* Wave Timeline, Enemy Guide & Quick Keybind Reference Popover */}
            {intelOpen && (
              <div
                data-testid="intel-popover"
                className="absolute top-11 right-0 w-[340px] sm:w-[376px] tactical-panel rounded-md p-3.5 border border-white/20 shadow-2xl z-30 text-[#eef2f5]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-white/10">
                  <span className="text-xs font-bold text-[#e5a93c] tracking-wider">
                    ウェーブ予告 & 敵車両データ
                  </span>
                  <button
                    type="button"
                    onClick={onToggleIntel}
                    aria-label="敵情報を閉じる"
                    className="text-[#94a3b8] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Next 3 Waves */}
                <div className="mt-2.5 space-y-1.5">
                  {upcomingWaves.length === 0 ? (
                    <div className="text-[11px] text-[#86efac]">最終ウェーブ交戦中</div>
                  ) : (
                    upcomingWaves.map((wDef) => {
                      const comp = getWaveComposition(wDef.waveNumber - 1);
                      return (
                        <div
                          key={wDef.waveNumber}
                          className="tactical-surface rounded px-2.5 py-1.5 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-bold text-white">
                            <span>
                              W{wDef.waveNumber} · {wDef.title}
                            </span>
                            <span className="font-tactical-mono text-[10px] text-[#e5a93c]">
                              +{wDef.clearBonus} CR
                            </span>
                          </div>
                          <div className="font-tactical-mono text-[10px] text-[#cbd5e1] mt-0.5">
                            {comp.map((c) => `${c.name}×${c.count}`).join(' / ')}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* 4 Enemy Archetypes Reference */}
                <div className="mt-3 pt-2.5 border-t border-white/10 space-y-1.5">
                  <div className="text-[10px] font-bold text-[#9aa5b1] tracking-wider">
                    敵車両の特性と有効対策
                  </div>
                  {ENEMY_GUIDE.map(({ type, trait, counter }) => {
                    const bp = ENEMY_BLUEPRINTS[type];
                    return (
                      <div
                        key={type}
                        className="flex items-start justify-between gap-2 text-[11px] py-0.5"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white whitespace-nowrap">
                            {bp.name}{' '}
                            <span className="font-tactical-mono text-[10px] font-normal text-[#94a3b8]">
                              HP {bp.maxHp} · 装甲{bp.armor}
                              {bp.maxShield > 0 ? ` · 盾${bp.maxShield}` : ''}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#9aa5b1]">{trait}</div>
                        </div>
                        <span className="text-[10px] font-bold text-[#7dd3fc] whitespace-nowrap shrink-0">
                          {counter}
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3 pt-2 border-t border-white/10 text-[10px] text-[#94a3b8] leading-relaxed">
                  WASD 移動 · Q/E 回転 · 右ドラッグ パン · R 視点リセット · Alt 全射程 · P ポーズ · Z–V リング即配備 · 1–3 戦術支援
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* SINGLE-SLOT TOP-CENTER STATUS BANNER (Never double-stacks!) */}
      <div className="fixed top-[54px] left-1/2 -translate-x-1/2 z-25 pointer-events-none flex justify-center w-full max-w-[92vw]">
        {topBannerMode === 'aiming' && armedSkill && (
          <div
            data-testid="skill-aiming-banner"
            className="tactical-panel pointer-events-auto rounded px-3.5 py-1.5 border border-[#38bdf8]/80 flex items-center gap-3 text-xs shadow-2xl"
          >
            {hud.tacticalSlowMo && (
              <span className="font-tactical-mono font-bold text-[#38bdf8] whitespace-nowrap">
                0.2x 戦術スロー
              </span>
            )}
            <span className="font-bold text-white whitespace-nowrap">
              「{armedSkill.name}」— 目標地点をクリック
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={onCancelSkill}
              className="px-2 py-0.5 rounded bg-white/12 hover:bg-white/22 text-[11px] font-semibold text-[#e2e8f0] cursor-pointer whitespace-nowrap"
            >
              右クリック / Esc 解除
            </button>
          </div>
        )}

        {topBannerMode === 'paused' && (
          <div
            data-testid="tactical-pause-bar"
            className="tactical-panel pointer-events-auto rounded px-3.5 py-1.5 border border-[#e5a93c]/75 flex flex-wrap items-center justify-center gap-2.5 text-xs shadow-2xl"
          >
            <span className="font-bold text-[#fde68a] tracking-wide whitespace-nowrap">
              戦術ポーズ中 — カメラ操作・砲塔配備・強化が可能
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                tabIndex={-1}
                onClick={onTogglePause}
                className="px-3 py-1 rounded bg-[#d6a447] text-[#11151a] font-bold hover:bg-[#e5b85f] cursor-pointer whitespace-nowrap"
              >
                戦闘再開
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={onRestart}
                className="px-2.5 py-1 rounded bg-white/10 text-[#e2e8f0] hover:bg-white/18 cursor-pointer whitespace-nowrap"
              >
                再挑戦
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={onTitle}
                className="px-2.5 py-1 rounded bg-white/10 text-[#cbd5e1] hover:bg-white/18 cursor-pointer whitespace-nowrap"
              >
                タイトル
              </button>
            </div>
          </div>
        )}

        {topBannerMode === 'overdrive' && (
          <div className="tactical-panel rounded px-3.5 py-1.5 border border-[#f59e0b]/75 text-xs font-bold text-[#fde68a] flex items-center gap-2 shadow-xl">
            <Zap className="w-3.5 h-3.5 text-[#f59e0b]" />
            <span>弾薬過給発動中 — 全砲塔 連射2倍</span>
            <span className="font-tactical-mono">{hud.overdriveTimer.toFixed(1)}s</span>
          </div>
        )}

        {topBannerMode === 'announcement' && hud.announcement && (
          <div className="tactical-panel rounded px-4 py-1.5 text-xs sm:text-sm font-bold text-[#f3e5c3] tracking-wide shadow-xl">
            {hud.announcement}
          </div>
        )}
      </div>

      {/* BOTTOM-LEFT ACQUIRED UPGRADES RAIL (Over empty cliff terrain — ZERO overlap with NW Gate or pads!) */}
      {ownedUpgrades.length > 0 && !hud.radialOpen && (
        <div
          data-testid="hud-owned-upgrades"
          className="fixed bottom-3 left-3 z-25 pointer-events-auto max-w-[230px] sm:max-w-[280px] flex flex-col items-start gap-1.5"
        >
          {hoveredUpgrade && UPGRADE_CATALOG[hoveredUpgrade] && (
            <div className="tactical-panel rounded px-2.5 py-1.5 text-[11px] text-[#e2e8f0] border border-white/15 shadow-2xl">
              <div className="font-bold text-white">
                {UPGRADE_CATALOG[hoveredUpgrade].name}{' '}
                <span
                  className="font-tactical-mono"
                  style={{ color: UPGRADE_CATALOG[hoveredUpgrade].accentHex }}
                >
                  Lv.{hud.upgrades[hoveredUpgrade]}
                </span>
              </div>
              <div className="text-[#cbd5e1] mt-0.5 leading-snug">
                {UPGRADE_CATALOG[hoveredUpgrade].levelText(hud.upgrades[hoveredUpgrade] ?? 1)}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1">
            {ownedUpgrades.map(([id, lv]) => {
              const def = UPGRADE_CATALOG[id];
              if (!def) return null;
              return (
                <button
                  key={id}
                  type="button"
                  tabIndex={-1}
                  onMouseEnter={() => setHoveredUpgrade(id)}
                  onMouseLeave={() => setHoveredUpgrade((cur) => (cur === id ? null : cur))}
                  className="tactical-panel px-2 py-1 rounded text-[10px] font-bold text-[#eef2f5] flex items-center gap-1.5 border hover:border-white/35 transition-colors cursor-default"
                  style={{ borderColor: `${def.accentHex}70` }}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-[1px] shrink-0"
                    style={{ backgroundColor: def.accentHex }}
                  />
                  <span className="max-w-[92px] truncate">{def.name}</span>
                  <span className="font-tactical-mono text-[#fde68a]">Lv.{lv}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ULTRA-SLIM FLOATING BOTTOM-CENTER TACTICAL SUPPORT BAR (Auto-retracts when pad radial opens!) */}
      <div
        className={`flex justify-center pb-0.5 transition-all duration-150 ${
          hideBottomBar
            ? 'translate-y-16 opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100 pointer-events-none'
        }`}
      >
        <div className="tactical-panel pointer-events-auto rounded-md px-2 py-1.5 flex items-center gap-1.5 sm:gap-2 shadow-2xl">
          {/* 3 Cooldown Tactical Support Skills with visual cooldown sweep fill */}
          {hud.skills.map((skill) => {
            const def = TACTICAL_SKILLS[skill.id];
            const isArmed = hud.armedSkillId === skill.id;
            const onCd = skill.cooldownRemaining > 0.05;
            const cdRatio = onCd
              ? Math.max(0, Math.min(1, skill.cooldownRemaining / Math.max(0.1, skill.maxCooldown)))
              : 0;
            const readyRatio = 1 - cdRatio;
            const isOverdriveActive = skill.id === 'overdrive' && hud.overdriveTimer > 0;

            return (
              <button
                key={skill.id}
                type="button"
                tabIndex={-1}
                data-testid={`skill-btn-${skill.id}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSkill(skill.id);
                }}
                title={`${def.name} [${def.hotkey}] — ${def.summary}`}
                style={{
                  borderColor: isArmed
                    ? '#38bdf8'
                    : isOverdriveActive
                    ? '#f59e0b'
                    : onCd
                    ? 'rgba(148,163,184,0.22)'
                    : `${def.accentHex}85`,
                }}
                className={`relative overflow-hidden h-11 min-w-[98px] sm:min-w-[116px] px-2.5 rounded border transition-all flex items-center gap-2 text-left ${
                  isArmed
                    ? 'bg-[#172c3f] -translate-y-0.5 shadow-lg cursor-pointer'
                    : onCd
                    ? 'bg-[#12161d]/95 cursor-not-allowed'
                    : 'bg-[#161c24]/95 hover:bg-[#1f2834] cursor-pointer'
                }`}
              >
                {/* Rising visual cooldown fill bar */}
                {onCd && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 transition-all duration-200 pointer-events-none"
                    style={{
                      height: `${Math.round(readyRatio * 100)}%`,
                      backgroundColor: `${def.accentHex}1f`,
                    }}
                  />
                )}

                <span className={`relative z-10 shrink-0 ${onCd ? 'opacity-45' : ''}`}>
                  <SkillIcon id={skill.id} />
                </span>

                <div className="relative z-10 min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1 leading-none">
                    <span
                      className={`text-[11px] font-bold truncate ${
                        onCd ? 'text-[#94a3b8]' : 'text-white'
                      }`}
                    >
                      {def.name}
                    </span>
                    <span className="font-tactical-mono text-[9px] text-[#94a3b8] shrink-0">
                      [{def.hotkey}]
                    </span>
                  </div>
                  <div className="font-tactical-mono text-[10px] leading-none mt-1">
                    {isArmed ? (
                      <span className="text-[#7dd3fc] font-bold">地点指定中</span>
                    ) : isOverdriveActive ? (
                      <span className="text-[#fde047] font-bold">
                        発動中 {hud.overdriveTimer.toFixed(1)}s
                      </span>
                    ) : onCd ? (
                      <span className="text-[#f59e0b] font-bold">
                        {Math.ceil(skill.cooldownRemaining)}s
                      </span>
                    ) : (
                      <span className="text-[#86efac]">準備完了</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          <div className="h-7 w-px bg-white/12 mx-0.5" aria-hidden="true" />

          {/* Primary Wave Launch CTA with live countdown progress bar */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-launch-wave"
            disabled={!canCallWave}
            onClick={(e) => {
              e.currentTarget.blur();
              onCallNextWave();
            }}
            className={`relative overflow-hidden h-11 px-3.5 rounded font-bold text-xs tracking-wide transition-colors flex items-center gap-2 whitespace-nowrap ${
              canCallWave
                ? 'bg-[#d95d39] hover:bg-[#ea6d47] text-white cursor-pointer shadow-lg'
                : 'bg-[#181f27] text-[#9aa5b1] cursor-default border border-white/10'
            }`}
          >
            {/* Shrinking auto-launch countdown gauge along bottom edge */}
            {canCallWave && countdownPct > 0 && (
              <div
                aria-hidden="true"
                className="absolute left-0 bottom-0 h-[3px] bg-[#fde68a] transition-all duration-200"
                style={{ width: `${countdownPct}%` }}
              />
            )}
            <Play className="w-3.5 h-3.5 fill-current shrink-0" />
            {canCallWave ? (
              <span className="flex flex-col items-start leading-tight">
                <span>W{hud.wave + 1} 出撃 [Space]</span>
                {hud.wave > 0 && hud.nextWaveCountdown > 0 && (
                  <span className="font-tactical-mono text-[10px] text-[#fef3c7] font-semibold">
                    早期出撃 +{earlyBonus}CR · {Math.ceil(hud.nextWaveCountdown)}s
                  </span>
                )}
              </span>
            ) : (
              <span className="font-tactical-mono text-xs">
                {hud.waveActive ? `W${hud.wave} 残敵 ${hud.enemiesRemaining}` : '最終波完了'}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
});
