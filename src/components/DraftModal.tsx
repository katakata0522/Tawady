import React from 'react';
import {
  Crosshair,
  Eye,
  Flame,
  RefreshCw,
  Satellite,
  Shield,
  Sparkles,
} from 'lucide-react';
import { TOWER_BLUEPRINTS, TOWER_ORDER, WAVES } from '../game/config';
import { getWaveComposition } from '../game/rules';
import {
  DraftState,
  TowerType,
  UpgradeCategory,
  UpgradeId,
  UpgradeLevels,
  UpgradeRarity,
} from '../game/types';
import { SYNERGY_TOWER_MAP, UPGRADE_CATALOG, getRerollCost } from '../game/upgrades';

interface DraftModalProps {
  draft: DraftState;
  credits: number;
  freeRerollsRemaining: number;
  currentWave: number;
  towerCounts: Record<TowerType, number>;
  upgrades: UpgradeLevels;
  pendingDraftCount: number;
  peeking: boolean;
  onSetPeeking: (peeking: boolean) => void;
  onPickUpgrade: (upgradeId: UpgradeId) => void;
  onReroll: () => void;
  onSkip: () => void;
}

const CATEGORY_LABEL: Record<UpgradeCategory, string> = {
  firepower: '火力強化',
  synergy: '戦術シナジー',
  support: '兵站・支援',
  auto: '自動軌道兵器',
};

const RARITY_STYLE: Record<UpgradeRarity, { label: string; color: string }> = {
  common: { label: 'STANDARD', color: '#94a3b8' },
  rare: { label: 'RARE', color: '#38bdf8' },
  epic: { label: 'EPIC', color: '#f59e0b' },
};



function CategoryIcon({ category }: { category: UpgradeCategory }) {
  if (category === 'firepower') return <Crosshair className="w-4 h-4" />;
  if (category === 'synergy') return <Flame className="w-4 h-4" />;
  if (category === 'auto') return <Satellite className="w-4 h-4" />;
  return <Shield className="w-4 h-4" />;
}

/**
 * Vampire Survivors-style 3-Choice Random Roguelike Upgrade Modal:
 * - Displays active turret inventory + owned upgrades context so players never pick blind synergies.
 * - Flags turret-specific upgrades with "配備中と相性◎" or "※未配備".
 * - Shows queued multi-draft progress ("連続強化 1 / 2") when level-up and wave clear overlap.
 * - Peek mode unlocks live battlefield camera + keeps minimal HUD & Citadel HP bar visible.
 */
export const DraftModal = React.memo(function DraftModal({
  draft,
  credits,
  freeRerollsRemaining,
  currentWave,
  towerCounts,
  upgrades,
  pendingDraftCount,
  peeking,
  onSetPeeking,
  onPickUpgrade,
  onReroll,
  onSkip,
}: DraftModalProps) {
  const rerollCost = getRerollCost(freeRerollsRemaining, draft.rerollsUsed);
  const canAffordReroll = credits >= rerollCost;
  const nextWaveIndex = Math.min(WAVES.length - 1, currentWave);
  const nextWaveDef = currentWave < WAVES.length ? WAVES[nextWaveIndex] : null;
  const nextComp = nextWaveDef ? getWaveComposition(nextWaveIndex) : [];
  const totalTowers =
    towerCounts.vulcan + towerCounts.howitzer + towerCounts.railgun + towerCounts.cryo;
  const ownedUpgrades = (Object.entries(upgrades) as Array<[UpgradeId, number]>).filter(
    ([, lv]) => lv > 0
  );

  // Peek mode: collapse modal to a crisp bottom floating button while HUD + Citadel HP + camera remain active
  if (peeking) {
    return (
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-auto">
        <button
          type="button"
          data-testid="draft-resume-from-peek"
          onClick={() => onSetPeeking(false)}
          className="tactical-panel px-5 py-2.5 rounded-md border border-[#e5a93c] text-sm font-bold text-[#fef3c7] hover:bg-[#1f2937] cursor-pointer shadow-2xl flex items-center gap-2.5 whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 text-[#e5a93c]" />
          <span>3択強化の選択へ戻る</span>
          <span className="font-tactical-mono text-[11px] text-[#94a3b8]">[Esc]</span>
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="draft-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/68 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="draft-modal-title"
    >
      <div className="tactical-panel w-full max-w-3xl rounded-md p-5 sm:p-6 text-[#eef2f5]">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="font-display text-xs tracking-[0.2em] uppercase text-[#e5a93c]">
                {draft.source === 'levelup'
                  ? `COMMANDER LEVEL UP · LV.${draft.commanderLevel}`
                  : `WAVE ${draft.waveNumber} CLEARED · TACTICAL UPGRADE`}
              </span>
              {pendingDraftCount > 0 && (
                <span
                  data-testid="draft-queue-indicator"
                  className="font-tactical-mono text-[11px] font-bold text-[#7dd3fc]"
                >
                  · 連続強化 1/{1 + pendingDraftCount}
                </span>
              )}
            </div>
            <h2
              id="draft-modal-title"
              className="text-xl sm:text-2xl font-black tracking-tight text-white mt-0.5"
            >
              強化モジュールを1つ選択せよ
            </h2>
            {nextWaveDef && (
              <div className="text-[11px] font-tactical-mono text-[#cbd5e1] mt-1">
                <span className="text-[#9aa5b1] mr-1.5">
                  次波 W{nextWaveDef.waveNumber}:
                </span>
                <span>{nextComp.map((c) => `${c.name}×${c.count}`).join(' / ')}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="draft-peek-btn"
              onClick={() => onSetPeeking(true)}
              className="px-3 py-1.5 rounded bg-white/10 border border-white/15 hover:bg-white/18 text-xs font-bold text-[#e2e8f0] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <Eye className="w-3.5 h-3.5 text-[#7dd3fc]" />
              <span>戦場を確認</span>
            </button>
            <div className="tactical-surface px-2.5 py-1.5 rounded text-xs font-tactical-mono whitespace-nowrap">
              <span className="text-[#9aa5b1] mr-1">軍資金</span>
              <span className="font-bold text-[#e5a93c]">{credits} CR</span>
            </div>
          </div>
        </div>

        {/* Concise Battlefield Context Strip: Deployed Turrets + Owned Upgrades count */}
        <div
          data-testid="draft-context-strip"
          className="flex flex-wrap items-center justify-between gap-2 py-2 border-b border-white/8 text-[11px] text-[#cbd5e1]"
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="text-[#94a3b8]">配備中:</span>
            {totalTowers === 0 ? (
              <span className="text-[#94a3b8]">砲塔なし</span>
            ) : (
              TOWER_ORDER.map((t) => {
                const count = towerCounts[t];
                const shortName = TOWER_BLUEPRINTS[t].name
                  .replace('砲塔', '')
                  .replace('妨害塔', '');
                return (
                  <span
                    key={t}
                    className={`font-tactical-mono ${
                      count > 0 ? 'text-white font-bold' : 'text-[#64748b]'
                    }`}
                  >
                    {shortName}×{count}
                  </span>
                );
              })
            )}
          </div>
          {ownedUpgrades.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-tactical-mono text-[10px]">
              <span className="text-[#94a3b8]">所持:</span>
              {ownedUpgrades.slice(0, 4).map(([id, lv]) => {
                const def = UPGRADE_CATALOG[id];
                if (!def) return null;
                return (
                  <span key={id} className="text-[#e2e8f0]">
                    <span style={{ color: def.accentHex }}>{def.name}</span>{' '}
                    <span className="text-[#fde68a]">Lv.{lv}</span>
                  </span>
                );
              })}
              {ownedUpgrades.length > 4 && (
                <span className="text-[#94a3b8]">+{ownedUpgrades.length - 4}</span>
              )}
            </div>
          )}
        </div>

        {/* 3 Random Vampire Survivors-style Upgrade Choices */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 my-4">
          {draft.choices.map((offer, idx) => {
            const def = UPGRADE_CATALOG[offer.id];
            if (!def) return null;
            const rarity = RARITY_STYLE[def.rarity];
            const isNew = offer.currentLevel === 0;
            const targetTower = SYNERGY_TOWER_MAP[offer.id];
            const hasSynergyTower = targetTower ? towerCounts[targetTower] > 0 : null;
            const targetShortName = targetTower
              ? TOWER_BLUEPRINTS[targetTower].name.replace('砲塔', '').replace('妨害塔', '')
              : '';

            return (
              <button
                key={offer.id}
                type="button"
                data-testid={`draft-card-${idx}`}
                onClick={() => onPickUpgrade(offer.id)}
                style={{ borderColor: `${def.accentHex}99` }}
                className="group relative overflow-hidden text-left rounded bg-[#151b23] border p-4 hover:bg-[#1d2633] hover:-translate-y-1 transition-all cursor-pointer flex flex-col justify-between gap-3.5 shadow-xl"
              >
                {/* Top Rarity Accent Stripe */}
                <div
                  className="absolute top-0 left-0 right-0 h-1"
                  style={{ backgroundColor: def.accentHex }}
                />

                <div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold"
                      style={{ color: def.accentHex }}
                    >
                      <CategoryIcon category={def.category} />
                      <span>{CATEGORY_LABEL[def.category]}</span>
                    </span>

                    <span
                      className="font-tactical-mono text-xs font-black px-2 py-0.5 rounded-xs border"
                      style={{
                        color: isNew ? '#fde047' : '#7dd3fc',
                        borderColor: isNew ? 'rgba(250,204,21,0.55)' : 'rgba(56,189,248,0.55)',
                        backgroundColor: isNew ? 'rgba(250,204,21,0.12)' : 'rgba(56,189,248,0.12)',
                      }}
                    >
                      {isNew ? 'NEW!' : `LV.${offer.currentLevel} → ${offer.nextLevel}`}
                    </span>
                  </div>

                  <h3 className="text-base font-black text-white mt-2.5 leading-snug">
                    {def.name}
                  </h3>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] mt-1">
                    <span
                      className="font-display tracking-widest font-bold"
                      style={{ color: rarity.color }}
                    >
                      {rarity.label}
                    </span>
                    <span className="text-[#64748b]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#94a3b8]">{def.tag}</span>
                    {hasSynergyTower === true && (
                      <>
                        <span className="text-[#64748b]" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-bold text-[#4ade80]">配備中と相性◎</span>
                      </>
                    )}
                    {hasSynergyTower === false && (
                      <>
                        <span className="text-[#64748b]" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[#fbbf24]">※{targetShortName}未配備</span>
                      </>
                    )}
                  </div>

                  {/* Level Pip Bar (Max 5) */}
                  <div className="flex items-center gap-1 mt-2.5" aria-hidden="true">
                    {Array.from({ length: def.maxLevel }, (_, i) => {
                      const filled = i < offer.currentLevel;
                      const nextSlot = i === offer.currentLevel;
                      return (
                        <span
                          key={i}
                          className="h-1.5 flex-1 rounded-[1px]"
                          style={{
                            backgroundColor: filled
                              ? def.accentHex
                              : nextSlot
                              ? '#fde047'
                              : 'rgba(255,255,255,0.12)',
                          }}
                        />
                      );
                    })}
                  </div>

                  {/* Concrete Next-Level Effect */}
                  <p className="text-xs font-bold text-[#f1f5f9] leading-relaxed mt-3">
                    {def.levelText(offer.nextLevel)}
                  </p>
                  <p className="text-[11px] text-[#9aa5b1] leading-snug mt-1">
                    {def.summary}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2.5 border-t border-white/10 text-[11px]">
                  <span className="font-bold text-[#e5a93c] group-hover:text-[#fde047]">
                    この強化を採用
                  </span>
                  <span className="font-tactical-mono text-[#94a3b8]">[{idx + 1}]</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer: Reroll & Skip (+60 CR) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-white/10">
          <span className="text-xs text-[#9aa5b1]">
            同じ強化を重ねて最大Lv.5までビルドを伸ばせます（キー 1–3 でも即選択可）
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="draft-reroll-btn"
              disabled={!canAffordReroll}
              onClick={onReroll}
              className={`px-3.5 py-2 rounded text-xs font-bold border flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                canAffordReroll
                  ? 'bg-[#1a2736] border-[#38bdf8]/55 text-[#e0f2fe] hover:bg-[#223549] cursor-pointer'
                  : 'bg-[#151a20] border-white/10 text-[#64748b] cursor-not-allowed'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>
                {rerollCost === 0 ? '引き直し（無料）' : `引き直し (${rerollCost} CR)`}
              </span>
            </button>

            <button
              type="button"
              data-testid="draft-skip-btn"
              onClick={onSkip}
              className="px-3.5 py-2 rounded text-xs font-bold bg-white/10 border border-white/15 text-[#e5e7eb] hover:bg-white/18 transition-colors cursor-pointer whitespace-nowrap"
            >
              スキップ (+60 CR)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
