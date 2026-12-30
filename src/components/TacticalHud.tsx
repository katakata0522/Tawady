import React, { useState } from 'react';
import {
  BookOpen,
  Camera,
  Crosshair,
  FastForward,
  Flame,
  Pause,
  Play,
  RotateCcw,
  Satellite,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { ENEMY_BLUEPRINTS, WAVES } from '../game/config';
import { calculateEarlyCallBonus, getWaveComposition } from '../game/rules';
import { EnemyType, HudSnapshot, TacticalSkillId, UpgradeId } from '../game/types';
import { TACTICAL_SKILLS, UPGRADE_CATALOG } from '../game/upgrades';
import { BaseShieldIcon, CreditChipIcon, RadarWaveIcon } from './TacticalIcons';

interface TacticalHudProps {
  hud: HudSnapshot;
  intelOpen: boolean;
  onToggleIntel: () => void;
  onSelectSkill: (skillId: TacticalSkillId) => void;
  onCancelSkill: () => void;
  onCallNextWave: () => void;
  onToggleSpeed: () => void;
  onCycleCamera: () => void;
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
  if (id === 'airstrike') return <Flame className="w-4 h-4" />;
  if (id === 'emp') return <Crosshair className="w-4 h-4" />;
  return <Zap className="w-4 h-4" />;
}

/**
 * High-readability tactical HUD designed to leave >= 88% of the 3D canyon unobstructed:
 * - Top-Left: Citadel HP, Credits, Commander Level + XP bar, Wave, Score & Acquired Upgrades strip
 * - Top-Center: SINGLE-SLOT priority status bar (Aiming Slow-Mo > Pause > Overdrive > Announcement)
 * - Top-Right: Speed (1x/2x/3x), Wave & Enemy Intel toggle, Camera Preset, Camera Reset [R], Audio, Pause
 * - Bottom-Center: Ultra-slim 3-skill Tactical Support Bar + Launch Wave CTA
 */
export const TacticalHud = React.memo(function TacticalHud({
  hud,
  intelOpen,
  onToggleIntel,
  onSelectSkill,
  onCancelSkill,
  onCallNextWave,
  onToggleSpeed,
  onCycleCamera,
  onResetCamera,
  onToggleMute,
  onTogglePause,
  onRestart,
  onTitle,
}: TacticalHudProps) {
  const [hoveredUpgrade, setHoveredUpgrade] = useState<UpgradeId | null>(null);

  const hpRatio = hud.maxBaseHp > 0 ? hud.baseHp / hud.maxBaseHp : 0;
  const hpPips = 5;
  const filledPips = Math.ceil(hpRatio * hpPips);
  const xpPct = Math.min(100, Math.round((hud.xp / Math.max(1, hud.xpToNext)) * 100));

  const earlyBonus =
    !hud.waveActive && hud.wave > 0 && hud.nextWaveCountdown > 0
      ? calculateEarlyCallBonus(hud.nextWaveCountdown)
      : 0;

  const armedSkill = hud.armedSkillId ? TACTICAL_SKILLS[hud.armedSkillId] : null;
  const ownedUpgrades = (Object.entries(hud.upgrades) as Array<[UpgradeId, number]>).filter(
    ([, lv]) => lv > 0
  );
  const orbitalLv = hud.upgrades.orbital_protocol ?? 0;

  // Upcoming 3 waves for the Wave Intel drawer
  const upcomingWaves = WAVES.slice(hud.wave, Math.min(WAVES.length, hud.wave + 3));

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-3.5 select-none">
      {/* Peripheral Red Vignette Flash when Citadel takes damage */}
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

      {/* TOP ROW: Compact Corner Telemetry + Right Utility Controls */}
      <div className="flex items-start justify-between gap-2">
        {/* Top-Left Telemetry & Build Column */}
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="tactical-panel pointer-events-auto rounded px-3 py-2 flex items-center gap-3 sm:gap-4">
            {/* Citadel HP */}
            <div className="flex items-center gap-2">
              <BaseShieldIcon className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-[10px] tracking-wider text-[#9aa5b1] leading-none">
                  拠点耐久
                </div>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span
                    data-testid="hud-hp"
                    className={`hud-numeral text-lg sm:text-xl font-bold leading-none ${
                      hpRatio <= 0.35 ? 'text-[#f87171]' : 'text-white'
                    }`}
                  >
                    {hud.baseHp}
                  </span>
                  <div className="hidden md:flex items-center gap-0.5" aria-hidden="true">
                    {Array.from({ length: hpPips }, (_, i) => (
                      <span
                        key={i}
                        className={`inline-block w-2 h-2 rounded-[1px] ${
                          i < filledPips
                            ? hpRatio <= 0.35
                              ? 'bg-[#ef4444]'
                              : 'bg-[#38bdf8]'
                            : 'bg-white/12'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-white/10" aria-hidden="true" />

            {/* Credits */}
            <div className="flex items-center gap-1.5">
              <CreditChipIcon className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-[10px] tracking-wider text-[#9aa5b1] leading-none">
                  軍資金
                </div>
                <div
                  data-testid="hud-credits"
                  className="hud-numeral text-lg sm:text-xl font-bold text-[#e5a93c] leading-none mt-0.5"
                >
                  {hud.credits}
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-white/10" aria-hidden="true" />

            {/* Commander Level & Vampire Survivors XP Progress Bar */}
            <div
              className="flex items-center gap-2"
              title="敵撃破で経験値を獲得し、レベルアップ時に3択強化が発生します"
            >
              <div className="w-5 h-5 rounded-xs bg-[#182736] border border-[#38bdf8]/75 flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-[#38bdf8]" />
              </div>
              <div className="min-w-[76px] sm:min-w-[96px]">
                <div className="flex items-center justify-between gap-2 text-[10px] leading-none">
                  <span
                    data-testid="hud-level"
                    className="font-tactical-mono font-bold text-[#7dd3fc]"
                  >
                    指揮 LV.{hud.commanderLevel}
                  </span>
                  <span className="font-tactical-mono text-[9px] text-[#9aa5b1]">
                    {xpPct}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-white/10 rounded-[1px] overflow-hidden mt-1.5">
                  <div
                    data-testid="hud-xp-bar"
                    className="h-full bg-[#38bdf8] transition-all duration-200"
                    style={{ width: `${xpPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="h-6 w-px bg-white/10" aria-hidden="true" />

            {/* Wave Counter */}
            <div className="flex items-center gap-1.5">
              <RadarWaveIcon className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-[10px] tracking-wider text-[#9aa5b1] leading-none">
                  ウェーブ
                </div>
                <div
                  data-testid="hud-wave"
                  className="hud-numeral text-lg sm:text-xl font-bold text-white leading-none mt-0.5"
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
              <div className="text-[10px] tracking-wider text-[#9aa5b1] leading-none">
                スコア
              </div>
              <div
                data-testid="hud-score"
                className="hud-numeral text-lg sm:text-xl font-bold text-[#eef2f5] leading-none mt-0.5"
              >
                {hud.score}
              </div>
            </div>
          </div>

          {/* Owned Vampire Survivors Upgrades Build Strip (compact & hoverable) */}
          {ownedUpgrades.length > 0 && (
            <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap max-w-xl relative">
              {ownedUpgrades.map(([id, lv]) => {
                const def = UPGRADE_CATALOG[id];
                if (!def) return null;
                return (
                  <div
                    key={id}
                    onMouseEnter={() => setHoveredUpgrade(id)}
                    onMouseLeave={() => setHoveredUpgrade(null)}
                    className="tactical-panel px-2 py-1 rounded flex items-center gap-1.5 border text-[11px] font-bold text-[#f1f5f9] cursor-default"
                    style={{ borderColor: `${def.accentHex}80` }}
                  >
                    <span
                      className="w-1.5 h-3 rounded-[1px] shrink-0"
                      style={{ backgroundColor: def.accentHex }}
                      aria-hidden="true"
                    />
                    <span className="whitespace-nowrap">{def.name}</span>
                    <span
                      className="font-tactical-mono text-[10px]"
                      style={{ color: def.accentHex }}
                    >
                      Lv.{lv}
                    </span>
                  </div>
                );
              })}

              {hoveredUpgrade && UPGRADE_CATALOG[hoveredUpgrade] && (
                <div className="absolute top-full left-0 mt-1.5 tactical-panel rounded px-3 py-2 border border-white/20 text-xs text-[#e2e8f0] shadow-2xl z-30 max-w-xs">
                  <div className="font-bold text-white">
                    {UPGRADE_CATALOG[hoveredUpgrade].name}{' '}
                    <span className="font-tactical-mono text-[#e5a93c]">
                      Lv.{hud.upgrades[hoveredUpgrade] ?? 1}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#cbd5e1] mt-0.5">
                    {UPGRADE_CATALOG[hoveredUpgrade].levelText(hud.upgrades[hoveredUpgrade] ?? 1)}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Controls + Intel Drawer Anchor */}
        <div className="relative flex items-center gap-1.5 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-speed-btn"
            aria-label="ゲーム速度切替"
            title="ゲーム速度 1x / 2x / 3x [F]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleSpeed();
            }}
            className={`tactical-panel h-9 px-2.5 rounded flex items-center gap-1 font-tactical-mono text-xs font-bold transition-colors cursor-pointer ${
              hud.speedMultiplier > 1
                ? 'bg-[#c2512d]/95 text-white border-[#f29577]/70'
                : 'text-[#e2e8f0] hover:bg-white/10'
            }`}
          >
            <FastForward className="w-3.5 h-3.5" />
            <span>{hud.speedMultiplier}x</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-intel-btn"
            aria-label="ウェーブ予告と敵情報"
            aria-expanded={intelOpen}
            title="ウェーブ予告・敵図鑑 [I]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleIntel();
            }}
            className={`tactical-panel h-9 px-2.5 rounded flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
              intelOpen
                ? 'bg-[#1e3a5f] text-[#7dd3fc] border-[#38bdf8]/75'
                : 'text-[#e2e8f0] hover:bg-white/10'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">敵情報</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="カメラ視点切替"
            title="カメラ視点切替 [C]"
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="tactical-panel w-9 h-9 rounded flex items-center justify-center text-[#e2e8f0] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-camera-reset"
            aria-label="標準視点へ戻す"
            title="標準視点へ戻す [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onResetCamera();
            }}
            className="tactical-panel w-9 h-9 rounded flex items-center justify-center text-[#e2e8f0] hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? '音声オン' : 'ミュート'}
            title="ミュート切替 [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="tactical-panel w-9 h-9 rounded flex items-center justify-center text-[#e2e8f0] hover:bg-white/10 transition-colors cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-[#f87171]" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-pause-btn"
            aria-label={hud.phase === 'paused' ? '戦闘再開' : '戦術ポーズ'}
            title="戦術ポーズ（一時停止中も配備・カメラ操作可）[P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onTogglePause();
            }}
            className={`tactical-panel w-9 h-9 rounded flex items-center justify-center transition-colors cursor-pointer ${
              hud.phase === 'paused'
                ? 'bg-[#d6a447] text-[#11151a] border-[#fde68a]'
                : 'text-[#e2e8f0] hover:bg-white/10'
            }`}
          >
            {hud.phase === 'paused' ? (
              <Play className="w-4 h-4 fill-current" />
            ) : (
              <Pause className="w-4 h-4" />
            )}
          </button>

          {/* Wave Timeline & Enemy Intel Popover */}
          {intelOpen && (
            <div
              data-testid="intel-popover"
              className="absolute top-11 right-0 w-[340px] sm:w-[376px] tactical-panel rounded-md p-3.5 border border-white/20 shadow-2xl z-30 text-[#eef2f5]"
            >
              <div className="flex items-center justify-between pb-2 border-b border-white/10">
                <span className="text-xs font-bold text-[#e5a93c] tracking-wider">
                  今後のウェーブ予告 & 敵車両データ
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

              {/* Quick Camera Controls Hint */}
              <div className="mt-2.5 pt-2 border-t border-white/10 text-[10px] text-[#94a3b8] font-tactical-mono">
                WASD 移動 · Q/E 回転 · 右ドラッグ パン · R 視点リセット · P 戦術ポーズ
              </div>
            </div>
          )}
        </div>
      </div>

      {/* TOP-CENTER SINGLE-SLOT STATUS BANNER (Never stacks two banners!) */}
      <div className="fixed top-[58px] left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none z-25">
        {armedSkill ? (
          <div
            data-testid="skill-aiming-banner"
            className="tactical-panel pointer-events-auto px-3.5 py-1.5 rounded border border-[#38bdf8]/85 flex items-center gap-3 shadow-xl"
          >
            <span className="font-tactical-mono text-xs font-black text-[#38bdf8]">
              {hud.tacticalSlowMo ? '0.2x 戦術スロー' : '照準モード'}
            </span>
            <span className="text-xs font-bold text-white">
              「{armedSkill.name}」— 戦場をクリックして目標地点を指定
            </span>
            <button
              type="button"
              onClick={onCancelSkill}
              className="px-2 py-0.5 rounded bg-white/12 hover:bg-white/22 text-[11px] font-bold text-[#e2e8f0] cursor-pointer flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              <span>解除</span>
            </button>
          </div>
        ) : hud.phase === 'paused' ? (
          <div
            data-testid="tactical-pause-bar"
            className="tactical-panel pointer-events-auto px-4 py-1.5 rounded border border-[#e5a93c]/85 flex items-center gap-3 shadow-xl"
          >
            <span className="text-xs font-bold text-[#fde68a] whitespace-nowrap">
              戦術ポーズ中 — カメラ移動・砲塔配備・強化が可能
            </span>
            <button
              type="button"
              onClick={onTogglePause}
              className="px-2.5 py-1 rounded bg-[#d6a447] text-[#11151a] text-xs font-bold hover:bg-[#e7b95f] cursor-pointer whitespace-nowrap"
            >
              戦闘再開
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="px-2.5 py-1 rounded bg-white/12 text-white text-xs font-semibold hover:bg-white/20 cursor-pointer whitespace-nowrap"
            >
              再挑戦
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="px-2.5 py-1 rounded bg-white/10 text-[#cbd5e1] text-xs hover:bg-white/18 cursor-pointer whitespace-nowrap"
            >
              タイトル
            </button>
          </div>
        ) : hud.overdriveTimer > 0 ? (
          <div className="tactical-panel px-4 py-1.5 rounded border border-[#f59e0b]/85 flex items-center gap-2.5 shadow-xl">
            <Zap className="w-3.5 h-3.5 text-[#fbbf24] fill-[#fbbf24]" />
            <span className="text-xs font-bold text-[#fef3c7] whitespace-nowrap">
              弾薬過給 稼働中 — 全砲塔 連射速度 2.0x
            </span>
            <span className="font-tactical-mono text-xs font-black text-[#fbbf24]">
              {hud.overdriveTimer.toFixed(1)}s
            </span>
          </div>
        ) : hud.announcement ? (
          <div className="tactical-panel px-4 py-1.5 rounded border border-[#d6a447]/60 text-xs sm:text-sm font-bold text-[#fef3c7] tracking-wide shadow-lg whitespace-nowrap">
            {hud.announcement}
          </div>
        ) : null}
      </div>

      {/* BOTTOM-CENTER ULTRA-SLIM FLOATING TACTICAL SUPPORT BAR (Zero pad occlusion!) */}
      <div className="flex justify-center pointer-events-none">
        <div className="tactical-panel pointer-events-auto rounded-md px-2.5 py-2 flex items-center gap-2 shadow-2xl max-w-full overflow-x-auto">
          {/* 3 Cooldown-Based Tactical Support Skills */}
          {hud.skills.map((skill) => {
            const def = TACTICAL_SKILLS[skill.id];
            const ready = skill.cooldownRemaining <= 0.05;
            const isArmed = hud.armedSkillId === skill.id;
            const cdRatio =
              skill.maxCooldown > 0
                ? Math.min(1, skill.cooldownRemaining / skill.maxCooldown)
                : 0;

            return (
              <button
                key={skill.id}
                type="button"
                tabIndex={-1}
                data-testid={`skill-btn-${skill.id}`}
                title={`${def.name} [${def.hotkey}] — ${def.summary}`}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectSkill(skill.id);
                }}
                style={{
                  borderColor: isArmed
                    ? '#38bdf8'
                    : ready
                    ? `${def.accentHex}99`
                    : 'rgba(255,255,255,0.12)',
                }}
                className={`relative overflow-hidden h-11 px-3 rounded border flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                  isArmed
                    ? 'bg-[#1b3044] text-white shadow-[0_0_16px_rgba(56,189,248,0.35)] cursor-pointer'
                    : ready
                    ? 'bg-[#161d26] text-white hover:bg-[#1f2937] cursor-pointer'
                    : 'bg-[#11151b] text-[#94a3b8] cursor-not-allowed'
                }`}
              >
                {/* Cooldown sweep curtain */}
                {!ready && (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-black/55 origin-bottom pointer-events-none"
                    style={{ transform: `scaleY(${cdRatio.toFixed(3)})` }}
                  />
                )}

                <span
                  className="relative z-10 flex items-center justify-center w-6 h-6 rounded-xs bg-black/35"
                  style={{ color: ready || isArmed ? def.accentHex : '#64748b' }}
                >
                  <SkillIcon id={skill.id} />
                </span>

                <div className="relative z-10 text-left">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold leading-none">{def.name}</span>
                    <span className="font-tactical-mono text-[10px] text-[#94a3b8] leading-none">
                      [{def.hotkey}]
                    </span>
                  </div>
                  <div className="font-tactical-mono text-[10px] leading-none mt-1">
                    {isArmed ? (
                      <span className="text-[#38bdf8] font-bold">地点指定中</span>
                    ) : ready ? (
                      <span className="text-[#86efac]">準備完了</span>
                    ) : (
                      <span className="text-[#fbbf24] font-bold">
                        {Math.ceil(skill.cooldownRemaining)}s
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}

          {/* Auto Orbital Satellite Readout (appears once unlocked via 3-Choice Upgrade!) */}
          {orbitalLv > 0 && (
            <div
              title={`軌道レーザー自動照準 Lv.${orbitalLv} — 最強の敵へ自動照射`}
              className="h-11 px-2.5 rounded bg-[#10202b] border border-[#22d3ee]/60 flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Satellite className="w-4 h-4 text-[#22d3ee]" />
              <div>
                <div className="text-[10px] font-bold text-[#cffafe] leading-none">
                  軌道衛星 Lv.{orbitalLv}
                </div>
                <div className="font-tactical-mono text-[10px] text-[#22d3ee] leading-none mt-1">
                  {hud.waveActive ? `自動 ${Math.max(0, hud.orbitalCooldown).toFixed(1)}s` : '待機中'}
                </div>
              </div>
            </div>
          )}

          <div className="h-8 w-px bg-white/12 mx-0.5 shrink-0" aria-hidden="true" />

          {/* Primary Launch Wave / Combat Status CTA */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="hud-launch-wave"
            disabled={hud.waveActive || hud.wave >= hud.totalWaves}
            onClick={(e) => {
              e.currentTarget.blur();
              onCallNextWave();
            }}
            className={`h-11 px-4 rounded font-bold text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
              hud.waveActive || hud.wave >= hud.totalWaves
                ? 'bg-white/8 text-[#cbd5e1] cursor-not-allowed'
                : 'bg-[#d95d39] text-white border border-[#f29577]/55 hover:bg-[#ea6d47] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
            }`}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <div className="text-left">
              <div className="leading-none">
                {hud.waveActive
                  ? `W${hud.wave} 残敵 ${hud.enemiesRemaining}`
                  : hud.wave >= hud.totalWaves
                  ? '防衛完了'
                  : `W${hud.wave + 1} 出撃 [Space]`}
              </div>
              {earlyBonus > 0 && !hud.waveActive && (
                <div className="font-tactical-mono text-[10px] text-[#fef08a] leading-none mt-1">
                  自動開始 {Math.ceil(hud.nextWaveCountdown)}s · +{earlyBonus}CR
                </div>
              )}
            </div>
          </button>
        </div>
      </div>
    </div>
  );
});
