import React from 'react';
import { HudSnapshot } from '../game/types';
import { BastionEmblemSvg } from './TacticalIcons';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function StatusModal({ hud, onResume, onRestart, onTitle }: StatusModalProps) {
  if (hud.phase !== 'paused' && hud.phase !== 'victory' && hud.phase !== 'defeat') {
    return null;
  }

  const isPaused = hud.phase === 'paused';
  const isVictory = hud.phase === 'victory';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/65 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="tactical-panel w-full max-w-md rounded-md p-6 text-[#eef2f5]">
        <div className="flex items-center gap-3.5 pb-4 border-b border-white/10">
          <BastionEmblemSvg className="w-11 h-11 shrink-0" />
          <div>
            <p className="font-display text-xs tracking-widest uppercase text-[#d6a447]">
              {isPaused ? 'TACTICAL PAUSE' : isVictory ? 'SECTOR SECURED' : 'PERIMETER BREACHED'}
            </p>
            <h2 id="status-modal-title" className="text-2xl font-bold tracking-tight text-white">
              {isPaused ? '作戦一時停止' : isVictory ? '拠点防衛成功' : '防衛線陥落'}
            </h2>
          </div>
        </div>

        {/* Outcome-matched telemetry tiles */}
        <div className="grid grid-cols-3 gap-2.5 my-5">
          {isPaused ? (
            <>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">ウェーブ</div>
                <div className="font-tactical-mono text-lg font-bold text-white mt-0.5">
                  {hud.wave}/{hud.totalWaves}
                </div>
              </div>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">拠点耐久</div>
                <div className="font-tactical-mono text-lg font-bold text-[#38bdf8] mt-0.5">
                  {hud.baseHp}/{hud.maxBaseHp}
                </div>
              </div>
              <div className="tactical-surface rounded px-3 py-2.5">
                <div className="text-[11px] text-[#9aa5b1]">スコア</div>
                <div className="font-tactical-mono text-lg font-bold text-[#e5a93c] mt-0.5">
                  {hud.score}
                </div>
              </div>
            </>
          ) : isVictory ? (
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

        <div className="flex flex-col gap-2.5">
          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full py-2.5 px-4 rounded font-bold text-sm bg-[#d6a447] text-[#11151a] hover:bg-[#e4b65c] transition-colors cursor-pointer"
            >
              作戦を再開
            </button>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full py-2.5 px-4 rounded font-bold text-sm bg-[#d6a447] text-[#11151a] hover:bg-[#e4b65c] transition-colors cursor-pointer"
            >
              {isVictory ? 'もう一度プレイ' : '再挑戦する'}
            </button>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            {isPaused && (
              <button
                type="button"
                onClick={onRestart}
                className="py-2 px-3 rounded font-medium text-sm bg-white/10 text-white hover:bg-white/15 transition-colors cursor-pointer"
              >
                最初からやり直す
              </button>
            )}
            <button
              type="button"
              onClick={onTitle}
              className={`py-2 px-3 rounded font-medium text-sm bg-white/8 text-[#cbd5e1] hover:bg-white/14 hover:text-white transition-colors cursor-pointer ${
                isPaused ? '' : 'col-span-2'
              }`}
            >
              タイトルへ戻る
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
