import React, { useMemo } from 'react';
import { Award } from 'lucide-react';
import { TOWER_BLUEPRINTS } from '../game/config';
import { HudSnapshot, UpgradeId } from '../game/types';
import { UPGRADE_CATALOG } from '../game/upgrades';
import { BastionEmblemSvg } from './TacticalIcons';

interface StatusModalProps {
  hud: HudSnapshot;
  onRestart: () => void;
  onTitle: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const StatusModal = React.memo(function StatusModal({
  hud,
  onRestart,
  onTitle,
}: StatusModalProps) {
  const ownedUpgrades = useMemo(
    () =>
      (Object.entries(hud.upgrades) as Array<[UpgradeId, number]>).filter(([, lv]) => lv > 0),
    [hud.upgrades]
  );

  if (hud.phase !== 'victory' && hud.phase !== 'defeat') {
    return null;
  }

  const isVictory = hud.phase === 'victory';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/68 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="tactical-panel w-full max-w-lg rounded-md p-6 text-[#eef2f5]">
        <div className="flex items-center gap-3.5 pb-4 border-b border-white/10">
          <BastionEmblemSvg className="w-11 h-11 shrink-0" />
          <div>
            <p className="font-display text-xs tracking-widest uppercase text-[#d6a447]">
              {isVictory ? 'SECTOR SECURED' : 'PERIMETER BREACHED'}
            </p>
            <h2 id="status-modal-title" className="text-2xl font-bold tracking-tight text-white">
              {isVictory ? '拠点防衛成功' : '防衛線陥落'}
            </h2>
          </div>
        </div>

        {/* Outcome-matched telemetry tiles */}
        <div className="grid grid-cols-3 gap-2.5 my-4">
          {isVictory ? (
            <>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">クリア時間</div>
                <div className="font-tactical-mono text-lg font-bold text-white mt-0.5">
                  {formatDuration(hud.elapsedSeconds)}
                </div>
              </div>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">残存耐久</div>
                <div className="font-tactical-mono text-lg font-bold text-[#38bdf8] mt-0.5">
                  {hud.baseHp}/{hud.maxBaseHp}
                </div>
              </div>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">最終スコア</div>
                <div className="font-tactical-mono text-lg font-bold text-[#e5a93c] mt-0.5">
                  {hud.score}
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">到達ウェーブ</div>
                <div className="font-tactical-mono text-lg font-bold text-[#f87171] mt-0.5">
                  {hud.wave}/{hud.totalWaves}
                </div>
              </div>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">撃破車両数</div>
                <div className="font-tactical-mono text-lg font-bold text-white mt-0.5">
                  {hud.kills}
                </div>
              </div>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">ハイスコア</div>
                <div className="font-tactical-mono text-lg font-bold text-[#e5a93c] mt-0.5">
                  {hud.bestScore}
                </div>
              </div>
            </>
          )}
        </div>

        {/* MVP Turret & Final Build Summary */}
        {hud.mvpTower && (
          <div className="tactical-surface rounded px-3.5 py-2.5 mb-3 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <Award className="w-4 h-4 text-[#e5a93c] shrink-0" />
              <span className="text-[#9aa5b1]">MVP砲塔</span>
              <span className="font-bold text-white">
                {TOWER_BLUEPRINTS[hud.mvpTower.type].name} Lv.{hud.mvpTower.level}
              </span>
            </div>
            <div className="font-tactical-mono text-[#fde68a]">
              与ダメ {hud.mvpTower.totalDamage} · {hud.mvpTower.kills}撃破
            </div>
          </div>
        )}

        {ownedUpgrades.length > 0 && (
          <div className="mb-4">
            <div className="text-[11px] text-[#9aa5b1] mb-1.5">
              獲得した強化ビルド（指揮 LV.{hud.commanderLevel}）
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {ownedUpgrades.map(([id, lv]) => {
                const def = UPGRADE_CATALOG[id];
                if (!def) return null;
                return (
                  <span
                    key={id}
                    className="tactical-surface px-2 py-1 rounded font-semibold text-[#e2e8f0]"
                  >
                    {def.name}{' '}
                    <span className="font-tactical-mono" style={{ color: def.accentHex }}>
                      Lv.{lv}
                    </span>
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded font-bold text-sm bg-[#d6a447] text-[#11151a] hover:bg-[#e4b65c] transition-colors cursor-pointer"
          >
            {isVictory ? 'もう一度プレイ' : '再挑戦する'}
          </button>

          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2 px-3 rounded font-medium text-sm bg-white/8 text-[#cbd5e1] hover:bg-white/14 hover:text-white transition-colors cursor-pointer"
          >
            タイトルへ戻る
          </button>
        </div>
      </div>
    </div>
  );
});
