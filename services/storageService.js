// services/storageService.js
// Camada de persistência usando Chrome Storage API (local).

export const STORAGE_KEYS = {
  SETTINGS: 'arm_settings',
  CONNECTION: 'arm_connection',
  DETECTED_BALANCE: 'arm_detected_balance',
  BALANCE_HISTORY: 'arm_balance_history',
  ROUNDS: 'arm_rounds',
  ACTIVE_SESSION: 'arm_active_session',
  SESSIONS: 'arm_sessions',
  LIVE_STAKES: 'arm_live_stakes'
};

export const DEFAULT_SETTINGS = {
  initialBankroll: 1000,
  minBet: 10,
  maxBet: 25,
  maxBetsPerRound: 1,
  sessionLossLimit: 100,
  sessionProfitTarget: 100,
  warningLossThreshold: 50,
  autoLossLimit: true,
  autoProfitTarget: true,
  consecutiveLossAlert: 3,
  maxSessionMinutes: 60,
  balanceDropAlertPercent: 10,
  analysisWindow: 50,
  autoPauseLossMinutes: 30,
  autoPauseTargetMinutes: 15,
  dailyLossLimit: 0,
  dailyProfitTarget: 0,
  soundEnabled: true
};

export async function getStorage(keys) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(result);
      }
    });
  });
}

export async function setStorage(data) {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(data, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve();
      }
    });
  });
}

export async function getSettings() {
  const res = await getStorage([STORAGE_KEYS.SETTINGS]);
  return { ...DEFAULT_SETTINGS, ...(res[STORAGE_KEYS.SETTINGS] || {}) };
}

export async function saveSettings(partial) {
  const current = await getSettings();
  const next = {
    ...current,
    initialBankroll: sanitizePositive(partial.initialBankroll, current.initialBankroll, 1, 100000000),
    minBet: sanitizePositive(partial.minBet, current.minBet, 1, 1000000),
    maxBet: sanitizePositive(partial.maxBet, current.maxBet, 1, 1000000),
    maxBetsPerRound: Math.max(1, Math.min(2, parseInt(partial.maxBetsPerRound ?? current.maxBetsPerRound, 10) || 1)),
    sessionLossLimit: sanitizePositive(partial.sessionLossLimit, current.sessionLossLimit, 1, 10000000),
    sessionProfitTarget: sanitizePositive(partial.sessionProfitTarget, current.sessionProfitTarget ?? 100, 1, 10000000),
    warningLossThreshold: sanitizePositive(partial.warningLossThreshold, current.warningLossThreshold, 1, 10000000),
    autoLossLimit: typeof partial.autoLossLimit === 'boolean'
      ? partial.autoLossLimit
      : (partial.sessionLossLimit !== undefined ? false : Boolean(current.autoLossLimit ?? true)),
    autoProfitTarget: typeof partial.autoProfitTarget === 'boolean'
      ? partial.autoProfitTarget
      : (partial.sessionProfitTarget !== undefined ? false : Boolean(current.autoProfitTarget ?? true)),
    consecutiveLossAlert: Math.max(2, Math.min(20, parseInt(partial.consecutiveLossAlert ?? current.consecutiveLossAlert, 10) || 3)),
    maxSessionMinutes: Math.max(5, Math.min(600, parseInt(partial.maxSessionMinutes ?? current.maxSessionMinutes, 10) || 60)),
    balanceDropAlertPercent: sanitizePositive(partial.balanceDropAlertPercent, current.balanceDropAlertPercent, 1, 100),
    analysisWindow: [20, 50, 100].includes(Number(partial.analysisWindow))
      ? Number(partial.analysisWindow)
      : current.analysisWindow,
    autoPauseLossMinutes: Math.max(1, Math.min(240, parseInt(partial.autoPauseLossMinutes ?? current.autoPauseLossMinutes, 10) || 30)),
    autoPauseTargetMinutes: Math.max(1, Math.min(240, parseInt(partial.autoPauseTargetMinutes ?? current.autoPauseTargetMinutes, 10) || 15)),
    dailyLossLimit: partial.dailyLossLimit !== undefined
      ? Math.max(0, Math.min(10000000, Number(partial.dailyLossLimit) || 0))
      : Number(current.dailyLossLimit ?? 0),
    dailyProfitTarget: partial.dailyProfitTarget !== undefined
      ? Math.max(0, Math.min(10000000, Number(partial.dailyProfitTarget) || 0))
      : Number(current.dailyProfitTarget ?? 0),
    soundEnabled: typeof partial.soundEnabled === 'boolean'
      ? partial.soundEnabled
      : Boolean(current.soundEnabled ?? true)
  };

  if (next.minBet > next.maxBet) {
    next.minBet = next.maxBet;
  }
  if (next.warningLossThreshold > next.sessionLossLimit) {
    next.warningLossThreshold = Math.round(next.sessionLossLimit * 0.5 * 100) / 100;
  }

  await setStorage({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

export async function getAllState() {
  const res = await getStorage(Object.values(STORAGE_KEYS));
  return {
    settings: { ...DEFAULT_SETTINGS, ...(res[STORAGE_KEYS.SETTINGS] || {}) },
    connection: res[STORAGE_KEYS.CONNECTION] || {
      status: 'waiting',
      message: 'A aguardar ligação à PremierBet.',
      url: null,
      lastPingAt: null,
      iframeStatus: 'none',
      limitations: []
    },
    detectedBalance: res[STORAGE_KEYS.DETECTED_BALANCE] || null,
    balanceHistory: Array.isArray(res[STORAGE_KEYS.BALANCE_HISTORY]) ? res[STORAGE_KEYS.BALANCE_HISTORY] : [],
    rounds: Array.isArray(res[STORAGE_KEYS.ROUNDS]) ? res[STORAGE_KEYS.ROUNDS] : [],
    activeSession: res[STORAGE_KEYS.ACTIVE_SESSION] || null,
    sessions: Array.isArray(res[STORAGE_KEYS.SESSIONS]) ? res[STORAGE_KEYS.SESSIONS] : [],
    liveStakes: res[STORAGE_KEYS.LIVE_STAKES] || null
  };
}

export async function addRoundManual(value, confirmed = true, note = '') {
  const num = parseMultiplier(value);
  if (num === null) {
    throw new Error('Multiplicador inválido. Utilize valores como 1.50 ou 2.35x.');
  }
  const res = await getStorage([STORAGE_KEYS.ROUNDS]);
  const rounds = Array.isArray(res[STORAGE_KEYS.ROUNDS]) ? res[STORAGE_KEYS.ROUNDS] : [];
  const now = new Date().toISOString();
  const entry = {
    id: `rnd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    value: num,
    detectedAt: now,
    source: 'manual',
    confirmed: Boolean(confirmed),
    context: note || 'Registo manual',
    dedupeKey: `manual_${Date.now()}_${num.toFixed(2)}_${Math.random().toString(36).slice(2, 5)}`
  };
  const updated = [...rounds, entry].slice(-1000);
  await setStorage({ [STORAGE_KEYS.ROUNDS]: updated });
  return entry;
}

export async function addRoundsBulkManual(text) {
  const tokens = String(text || '')
    .split(/[\s,;|]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    throw new Error('Introduza pelo menos um multiplicador válido.');
  }

  const res = await getStorage([STORAGE_KEYS.ROUNDS]);
  const rounds = Array.isArray(res[STORAGE_KEYS.ROUNDS]) ? res[STORAGE_KEYS.ROUNDS] : [];
  const now = Date.now();
  const added = [];

  tokens.forEach((tok, idx) => {
    const num = parseMultiplier(tok);
    if (num !== null) {
      added.push({
        id: `rnd_${now + idx}_${Math.random().toString(36).slice(2, 7)}`,
        value: num,
        detectedAt: new Date(now + idx).toISOString(),
        source: 'manual',
        confirmed: true,
        context: 'Importação manual',
        dedupeKey: `bulk_${now}_${idx}_${num.toFixed(2)}`
      });
    }
  });

  if (added.length === 0) {
    throw new Error('Nenhum multiplicador válido encontrado no texto.');
  }

  const updated = [...rounds, ...added].slice(-1000);
  await setStorage({ [STORAGE_KEYS.ROUNDS]: updated });
  return added;
}

export async function toggleRoundConfirmation(roundId, confirmed) {
  const res = await getStorage([STORAGE_KEYS.ROUNDS]);
  const rounds = Array.isArray(res[STORAGE_KEYS.ROUNDS]) ? res[STORAGE_KEYS.ROUNDS] : [];
  const updated = rounds.map((r) => (r.id === roundId ? { ...r, confirmed: Boolean(confirmed) } : r));
  await setStorage({ [STORAGE_KEYS.ROUNDS]: updated });
  return updated;
}

export async function deleteRound(roundId) {
  const res = await getStorage([STORAGE_KEYS.ROUNDS]);
  const rounds = Array.isArray(res[STORAGE_KEYS.ROUNDS]) ? res[STORAGE_KEYS.ROUNDS] : [];
  const updated = rounds.filter((r) => r.id !== roundId);
  await setStorage({ [STORAGE_KEYS.ROUNDS]: updated });
  return updated;
}

export async function clearRounds() {
  await setStorage({ [STORAGE_KEYS.ROUNDS]: [] });
}

export async function confirmDetectedBalance(manualValue = null) {
  const res = await getStorage([STORAGE_KEYS.DETECTED_BALANCE, STORAGE_KEYS.BALANCE_HISTORY]);
  const current = res[STORAGE_KEYS.DETECTED_BALANCE] || {};
  const now = new Date().toISOString();

  let value = current.value;
  let source = current.source || 'detected';
  if (manualValue !== null && manualValue !== '') {
    const parsed = parseMoney(manualValue);
    if (parsed === null || parsed < 0) {
      throw new Error('Valor de saldo inválido.');
    }
    value = parsed;
    source = 'manual';
  }

  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('Não existe saldo para confirmar.');
  }

  const updated = {
    ...current,
    value: round2(value),
    currency: current.currency || 'MT',
    confirmed: true,
    confidence: source === 'manual' ? 'manual' : 'confirmed',
    source,
    updatedAt: now,
    detectedAt: current.detectedAt || now
  };

  const hist = Array.isArray(res[STORAGE_KEYS.BALANCE_HISTORY]) ? res[STORAGE_KEYS.BALANCE_HISTORY] : [];
  hist.push({ value: updated.value, currency: updated.currency, at: now, source: updated.source });

  await setStorage({
    [STORAGE_KEYS.DETECTED_BALANCE]: updated,
    [STORAGE_KEYS.BALANCE_HISTORY]: hist.slice(-200)
  });
  return updated;
}

export function onStorageChanged(callback) {
  const handler = (changes, area) => {
    if (area === 'local') callback(changes);
  };
  chrome.storage.onChanged.addListener(handler);
  return () => chrome.storage.onChanged.removeListener(handler);
}

export function parseMultiplier(input) {
  const cleaned = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/x$/i, '')
    .replace(/\s/g, '')
    .replace(',', '.');
  if (!/^\d+(\.\d{1,4})?$/.test(cleaned)) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 1.0 || num > 100000) return null;
  return round2(num);
}

export function parseMoney(input) {
  const cleaned = String(input || '')
    .trim()
    .replace(/mzn|mt/gi, '')
    .replace(/\s/g, '');
  if (!cleaned) return null;

  // Suporta formatos 1.000,50 ou 1,000.50 ou 1000.50
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    normalized = parts[1] && parts[1].length <= 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  }

  const num = Number(normalized);
  if (!Number.isFinite(num)) return null;
  return round2(num);
}

function sanitizePositive(val, fallback, min, max) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return round2(Math.max(min, Math.min(max, num)));
}

export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function formatMT(value, currency = 'MT') {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  return `${value.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

export async function exportFullBackup() {
  const data = await getStorage([
    STORAGE_KEYS.SETTINGS,
    STORAGE_KEYS.SESSIONS,
    STORAGE_KEYS.ROUNDS,
    STORAGE_KEYS.BALANCE_HISTORY
  ]);
  return {
    app: 'Aviator Risk Manager',
    exportedAt: new Date().toISOString(),
    data: {
      arm_settings: data[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS,
      arm_sessions: Array.isArray(data[STORAGE_KEYS.SESSIONS]) ? data[STORAGE_KEYS.SESSIONS] : [],
      arm_rounds: Array.isArray(data[STORAGE_KEYS.ROUNDS]) ? data[STORAGE_KEYS.ROUNDS] : [],
      arm_balance_history: Array.isArray(data[STORAGE_KEYS.BALANCE_HISTORY]) ? data[STORAGE_KEYS.BALANCE_HISTORY] : []
    }
  };
}

export async function importFullBackup(backup) {
  const payload = backup?.data || backup;
  if (!payload || typeof payload !== 'object') {
    throw new Error('Ficheiro de backup inválido.');
  }
  const hasAnyKey =
    payload.arm_settings ||
    Array.isArray(payload.arm_sessions) ||
    Array.isArray(payload.arm_rounds);
  if (!hasAnyKey) {
    throw new Error('O ficheiro JSON não contém dados válidos do Aviator Risk Manager.');
  }

  const updates = {};
  if (payload.arm_settings && typeof payload.arm_settings === 'object') {
    updates[STORAGE_KEYS.SETTINGS] = { ...DEFAULT_SETTINGS, ...payload.arm_settings };
  }
  if (Array.isArray(payload.arm_sessions)) {
    updates[STORAGE_KEYS.SESSIONS] = payload.arm_sessions.slice(0, 500);
  }
  if (Array.isArray(payload.arm_rounds)) {
    updates[STORAGE_KEYS.ROUNDS] = payload.arm_rounds.slice(-1000);
  }
  if (Array.isArray(payload.arm_balance_history)) {
    updates[STORAGE_KEYS.BALANCE_HISTORY] = payload.arm_balance_history.slice(-200);
  }

  await setStorage(updates);
  return {
    sessionsCount: Array.isArray(updates[STORAGE_KEYS.SESSIONS]) ? updates[STORAGE_KEYS.SESSIONS].length : 0,
    roundsCount: Array.isArray(updates[STORAGE_KEYS.ROUNDS]) ? updates[STORAGE_KEYS.ROUNDS].length : 0
  };
}
