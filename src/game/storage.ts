const STORAGE_KEY = 'iron_bastion_3d_records_v1';

export interface PersistentRecords {
  bestScore: number;
  bestWave: number;
  victories: number;
}

const DEFAULT_RECORDS: PersistentRecords = {
  bestScore: 0,
  bestWave: 0,
  victories: 0,
};

export function loadRecords(): PersistentRecords {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDS };
    const parsed = JSON.parse(raw) as Partial<PersistentRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' ? parsed.bestScore : 0,
      bestWave: typeof parsed.bestWave === 'number' ? parsed.bestWave : 0,
      victories: typeof parsed.victories === 'number' ? parsed.victories : 0,
    };
  } catch {
    return { ...DEFAULT_RECORDS };
  }
}

export function saveRunRecord(score: number, wave: number, won: boolean): PersistentRecords {
  const current = loadRecords();
  const updated: PersistentRecords = {
    bestScore: Math.max(current.bestScore, Math.round(score)),
    bestWave: Math.max(current.bestWave, wave),
    victories: current.victories + (won ? 1 : 0),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors in private browsing
  }
  return updated;
}
