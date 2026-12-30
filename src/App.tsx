/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { EnemyMarkersOverlay } from './components/EnemyMarkersOverlay';
import { StatusModal } from './components/StatusModal';
import { TacticalHud } from './components/TacticalHud';
import { TitleScreen } from './components/TitleScreen';
import { MAX_BASE_HP, STARTING_CREDITS, WAVES } from './game/config';
import { TowerDefenseEngine } from './game/engine';
import { loadRecords } from './game/storage';
import { EnemyScreenMarker, HudSnapshot, TargetPriority, TowerType } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  credits: STARTING_CREDITS,
  baseHp: MAX_BASE_HP,
  maxBaseHp: MAX_BASE_HP,
  score: 0,
  bestScore: 0,
  wave: 0,
  totalWaves: WAVES.length,
  waveActive: false,
  nextWaveCountdown: 0,
  enemiesRemaining: 0,
  kills: 0,
  damageTaken: 0,
  elapsedSeconds: 0,
  speedMultiplier: 1,
  selectedBuildType: 'vulcan',
  selectedTower: null,
  hoveredPadId: null,
  cameraPreset: 'tactical',
  muted: false,
  announcement: null,
  waveTitle: '防衛網構築フェーズ',
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TowerDefenseEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    ...INITIAL_HUD,
    bestScore: typeof window !== 'undefined' ? loadRecords().bestScore : 0,
  }));
  const [markers, setMarkers] = useState<EnemyScreenMarker[]>([]);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  // Mount Three.js WebGLRenderer once in an isolated sibling container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const params = new URLSearchParams(window.location.search);
    const autoStart = params.get('autostart') === '1';

    const engine = new TowerDefenseEngine(
      mount,
      {
        onHudUpdate: (snapshot) => setHud(snapshot),
        onMarkersUpdate: (nextMarkers) => setMarkers(nextMarkers),
      },
      autoStart
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setDockCollapsed(false);
    engineRef.current?.startNewGame();
  }, []);

  const handleTitle = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleTogglePause = useCallback(() => {
    engineRef.current?.togglePause();
  }, []);

  const handleSelectBuildType = useCallback((type: TowerType) => {
    engineRef.current?.selectBuildType(type);
  }, []);

  const handleCallNextWave = useCallback(() => {
    engineRef.current?.callNextWave();
  }, []);

  const handleUpgrade = useCallback(() => {
    engineRef.current?.upgradeSelectedTower();
  }, []);

  const handleSell = useCallback(() => {
    engineRef.current?.sellSelectedTower();
  }, []);

  const handleChangePriority = useCallback((priority: TargetPriority) => {
    engineRef.current?.setSelectedTowerPriority(priority);
  }, []);

  const handleDeselectTower = useCallback(() => {
    engineRef.current?.deselectTower();
  }, []);

  const handleToggleSpeed = useCallback(() => {
    engineRef.current?.toggleSpeed();
  }, []);

  const handleCycleCamera = useCallback(() => {
    engineRef.current?.cycleCameraPreset();
  }, []);

  const handleToggleMute = useCallback(() => {
    engineRef.current?.toggleMute();
  }, []);

  const handleToggleDock = useCallback(() => {
    setDockCollapsed((prev) => !prev);
  }, []);

  // Global keyboard shortcuts (Title start, Turret hotkeys, Wave call, Pause, Speed, HUD collapse)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const phase = document.body.dataset.state;
      if (phase === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStart();
        }
        return;
      }

      if (phase === 'playing' || phase === 'paused') {
        if (e.code === 'KeyP' || e.code === 'Escape') {
          e.preventDefault();
          engineRef.current?.togglePause();
          return;
        }
      }

      if (phase !== 'playing') return;

      switch (e.code) {
        case 'Digit1':
          engineRef.current?.selectBuildType('vulcan');
          break;
        case 'Digit2':
          engineRef.current?.selectBuildType('howitzer');
          break;
        case 'Digit3':
          engineRef.current?.selectBuildType('railgun');
          break;
        case 'Digit4':
          engineRef.current?.selectBuildType('cryo');
          break;
        case 'Space':
          e.preventDefault();
          engineRef.current?.callNextWave();
          break;
        case 'KeyF':
          engineRef.current?.toggleSpeed();
          break;
        case 'KeyC':
          engineRef.current?.cycleCameraPreset();
          break;
        case 'KeyM':
          engineRef.current?.toggleMute();
          break;
        case 'KeyH':
          setDockCollapsed((prev) => !prev);
          break;
        case 'KeyU':
          engineRef.current?.upgradeSelectedTower();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleStart]);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#121518]">
      {/* Isolated WebGL Canvas Mount Container */}
      <div
        ref={canvasMountRef}
        data-testid="game-canvas"
        className="fixed inset-0 w-full h-full"
      />

      {/* Title Screen Overlay */}
      {hud.phase === 'title' && (
        <TitleScreen bestScore={hud.bestScore} onStart={handleStart} />
      )}

      {/* Playing HUD & Isolated Floating Vehicle HP Bar Layer */}
      {hud.phase === 'playing' && (
        <>
          <EnemyMarkersOverlay markers={markers} />
          <TacticalHud
            hud={hud}
            dockCollapsed={dockCollapsed}
            onToggleDock={handleToggleDock}
            onSelectBuildType={handleSelectBuildType}
            onCallNextWave={handleCallNextWave}
            onUpgradeTower={handleUpgrade}
            onSellTower={handleSell}
            onChangePriority={handleChangePriority}
            onDeselectTower={handleDeselectTower}
            onToggleSpeed={handleToggleSpeed}
            onCycleCamera={handleCycleCamera}
            onToggleMute={handleToggleMute}
            onTogglePause={handleTogglePause}
          />
        </>
      )}

      {/* Outcome-Matched Status Modals (Paused, Victory, Defeat) */}
      <StatusModal
        hud={hud}
        onResume={handleTogglePause}
        onRestart={handleStart}
        onTitle={handleTitle}
      />
    </main>
  );
}
