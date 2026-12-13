// services/sessionService.js
// Gestão de sessões, cálculo de desempenho diário e exportação CSV.

import { STORAGE_KEYS, getStorage, setStorage, getSettings, round2 } from './storageService.js';
import { computeSessionMetrics } from './riskManager.js';

export async function startSession(options = {}) {
  const settings = await getSettings();
  const res = await getStorage([STORAGE_KEYS.ACTIVE_SESSION, STORAGE_KEYS.DETECTED_BALANCE, STORAGE_KEYS.CONNECTION]);
  if (res[STORAGE_KEYS.ACTIVE_SESSION]?.active) {
    throw new Error('Já existe uma sessão activa. Encerre-a antes de iniciar outra.');
  }

  const detectedBalance = res[STORAGE_KEYS.DETECTED_BALANCE] || null;
  const connection = res[STORAGE_KEYS.CONNECTION] || null;
  const hasRealBalance = typeof detectedBalance?.value === 'number' && Number.isFinite(detectedBalance.value);
  const initialBankroll = Number.isFinite(Number(options.initialBankroll))
    ? round2(Number(options.initialBankroll))
    : (hasRealBalance ? round2(detectedBalance.value) : settings.initialBankroll);

  const session = {
    id: `ses_${Date.now()}`,
    active: true,
    locked: false,
    platform: connection?.platform || null,
    startedAt: new Date().toISOString(),
    endedAt: null,
    initialBankroll,
    detectedBalanceStart: hasRealBalance ? round2(detectedBalance.value) : null,
    detectedBalanceEnd: null,
    sessionLossLimit: settings.sessionLossLimit,
    warningLossThreshold: settings.warningLossThreshold,
    minBet: settings.minBet,
    maxBet: settings.maxBet,
    bets: [],
    note: ''
  };

  await setStorage({ [STORAGE_KEYS.ACTIVE_SESSION]: session });
  return session;
}

export async function registerBet({ stake, result, multiplier = null, note = '' }) {
  const settings = await getSettings();
  const res = await getStorage([STORAGE_KEYS.ACTIVE_SESSION]);
  const session = res[STORAGE_KEYS.ACTIVE_SESSION];

  if (!session || !session.active) {
    throw new Error('Nenhuma sessão activa. Inicie uma sessão para registar apostas.');
  }

  const preMetrics = computeSessionMetrics(session, settings);
  if (session.locked || preMetrics.accumulatedLoss >= settings.sessionLossLimit) {
    throw new Error('Limite de perda atingido. O registo está bloqueado até iniciar uma nova sessão.');
  }

  const stakeNum = round2(Number(stake));
  if (!Number.isFinite(stakeNum) || stakeNum <= 0) {
    throw new Error('Valor da aposta inválido.');
  }
  if (result !== 'win' && result !== 'loss') {
    throw new Error('Resultado inválido. Escolha Vitória ou Perda.');
  }

  let cashoutMult = null;
  let profit = -stakeNum;

  if (result === 'win') {
    cashoutMult = round2(Number(multiplier));
    if (!Number.isFinite(cashoutMult) || cashoutMult <= 1) {
      throw new Error('Para vitória, indique um multiplicador de cashout superior a 1.00x.');
    }
    profit = round2(stakeNum * (cashoutMult - 1));
  }

  const bet = {
    id: `bet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    stake: stakeNum,
    result,
    multiplier: cashoutMult,
    profit,
    note: String(note || '').trim(),
    exceededMaxBet: stakeNum > settings.maxBet
  };

  const updatedSession = {
    ...session,
    bets: [...session.bets, bet]
  };

  const postMetrics = computeSessionMetrics(updatedSession, settings);
  if (postMetrics.accumulatedLoss >= settings.sessionLossLimit) {
    updatedSession.locked = true;
  }

  await setStorage({ [STORAGE_KEYS.ACTIVE_SESSION]: updatedSession });
  return { session: updatedSession, bet, metrics: postMetrics };
}

export async function undoLastBet() {
  const res = await getStorage([STORAGE_KEYS.ACTIVE_SESSION]);
  const session = res[STORAGE_KEYS.ACTIVE_SESSION];
  if (!session || !session.active || !session.bets.length) {
    throw new Error('Não existem apostas para anular.');
  }
  const settings = await getSettings();
  const bets = session.bets.slice(0, -1);
  const next = { ...session, bets };
  const metrics = computeSessionMetrics(next, settings);
  next.locked = metrics.accumulatedLoss >= settings.sessionLossLimit;
  await setStorage({ [STORAGE_KEYS.ACTIVE_SESSION]: next });
  return { session: next, metrics };
}

export async function endSession(note = '', tag = '') {
  const settings = await getSettings();
  const res = await getStorage([
    STORAGE_KEYS.ACTIVE_SESSION,
    STORAGE_KEYS.SESSIONS,
    STORAGE_KEYS.DETECTED_BALANCE,
    STORAGE_KEYS.CONNECTION
  ]);
  const session = res[STORAGE_KEYS.ACTIVE_SESSION];
  if (!session || !session.active) {
    throw new Error('Não existe sessão activa para encerrar.');
  }

  const detectedBalance = res[STORAGE_KEYS.DETECTED_BALANCE] || null;
  const connection = res[STORAGE_KEYS.CONNECTION] || null;
  const metrics = computeSessionMetrics(session, settings);
  const endBal = typeof detectedBalance?.value === 'number' ? round2(detectedBalance.value) : null;
  const startBal = typeof session.detectedBalanceStart === 'number' ? round2(session.detectedBalanceStart) : null;

  // Se não houve apostas manuais mas existe saldo real de início e fim, gravar o desempenho real
  const useLiveSummary = metrics.betCount === 0 && startBal !== null && endBal !== null;
  const livePnL = useLiveSummary ? round2(endBal - startBal) : metrics.netPnL;
  const liveVarPct = useLiveSummary && startBal > 0 ? round2((livePnL / startBal) * 100) : metrics.variationPercent;

  const archived = {
    ...session,
    active: false,
    platform: session.platform || connection?.platform || null,
    tag: String(tag || '').trim(),
    endedAt: new Date().toISOString(),
    detectedBalanceEnd: endBal,
    note: String(note || session.note || '').trim(),
    summary: {
      initialBankroll: useLiveSummary ? startBal : metrics.initialBankroll,
      finalBankroll: useLiveSummary ? endBal : metrics.currentBankroll,
      netPnL: livePnL,
      variationPercent: liveVarPct,
      totalStaked: useLiveSummary
        ? round2(Number(session.liveTotalPlayed) || 0)
        : metrics.totalStaked,
      totalWins: useLiveSummary
        ? round2(Number(session.liveTotalWon) || 0)
        : metrics.totalWins,
      totalLosses: useLiveSummary
        ? round2(Number(session.liveTotalPlayed) || 0)
        : metrics.totalLosses,
      betCount: useLiveSummary
        ? (Number(session.liveWinCount) || 0) + (Number(session.liveLossCount) || 0)
        : metrics.betCount,
      winCount: useLiveSummary ? (Number(session.liveWinCount) || 0) : metrics.winCount,
      lossCount: useLiveSummary ? (Number(session.liveLossCount) || 0) : metrics.lossCount,
      maxLossStreak: useLiveSummary
        ? (Number(session.liveMaxLossStreak) || 0)
        : metrics.maxLossStreak,
      durationMinutes: metrics.elapsedMinutes,
      source: useLiveSummary ? 'live_balance' : 'manual'
    }
  };

  const sessions = Array.isArray(res[STORAGE_KEYS.SESSIONS]) ? res[STORAGE_KEYS.SESSIONS] : [];
  const nextSessions = [archived, ...sessions].slice(0, 200);

  await setStorage({
    [STORAGE_KEYS.ACTIVE_SESSION]: null,
    [STORAGE_KEYS.SESSIONS]: nextSessions
  });

  return archived;
}

export function computeDailyPnL(sessions, activeSession, settings) {
  const todayStr = new Date().toISOString().slice(0, 10);
  let total = 0;
  let count = 0;

  for (const s of sessions || []) {
    if ((s.startedAt || '').slice(0, 10) === todayStr) {
      total += Number(s.summary?.netPnL ?? 0);
      count += 1;
    }
  }

  if (activeSession?.active && (activeSession.startedAt || '').slice(0, 10) === todayStr) {
    const m = computeSessionMetrics(activeSession, settings);
    total += m.netPnL;
    count += 1;
  }

  return {
    date: todayStr,
    netPnL: round2(total),
    sessionCount: count
  };
}

export function computeDailyReport(sessions, activeSession, settings, detectedBalance) {
  const byDate = new Map();

  function ensureDay(date) {
    if (!byDate.has(date)) {
      byDate.set(date, {
        date,
        sessionCount: 0,
        durationMinutes: 0,
        totalPlayed: 0,
        netPnL: 0,
        winCount: 0,
        lossCount: 0,
        maxLossStreak: 0
      });
    }
    return byDate.get(date);
  }

  for (const s of sessions || []) {
    const date = (s.startedAt || '').slice(0, 10);
    if (!date) continue;
    const sum = s.summary || {};
    const row = ensureDay(date);
    row.sessionCount += 1;
    row.durationMinutes += Number(sum.durationMinutes ?? 0);
    row.totalPlayed = round2(row.totalPlayed + Number(sum.totalStaked ?? 0));
    row.netPnL = round2(row.netPnL + Number(sum.netPnL ?? 0));
    row.winCount += Number(sum.winCount ?? 0);
    row.lossCount += Number(sum.lossCount ?? 0);
    row.maxLossStreak = Math.max(row.maxLossStreak, Number(sum.maxLossStreak ?? 0));
  }

  if (activeSession?.active) {
    const date = (activeSession.startedAt || new Date().toISOString()).slice(0, 10);
    const m = computeSessionMetrics(activeSession, settings);
    const useLive = m.betCount === 0 && typeof activeSession.detectedBalanceStart === 'number' && typeof detectedBalance?.value === 'number';
    const row = ensureDay(date);
    row.sessionCount += 1;
    row.durationMinutes += m.elapsedMinutes;
    row.totalPlayed = round2(row.totalPlayed + (useLive ? (Number(activeSession.liveTotalPlayed) || 0) : m.totalStaked));
    row.netPnL = round2(row.netPnL + (useLive ? (detectedBalance.value - activeSession.detectedBalanceStart) : m.netPnL));
    row.winCount += useLive ? (Number(activeSession.liveWinCount) || 0) : m.winCount;
    row.lossCount += useLive ? (Number(activeSession.liveLossCount) || 0) : m.lossCount;
    row.maxLossStreak = Math.max(row.maxLossStreak, useLive ? (Number(activeSession.liveMaxLossStreak) || 0) : m.maxLossStreak);
  }

  return Array.from(byDate.values()).sort((a, b) => b.date.localeCompare(a.date));
}

export function exportDailyReportToCSV(rows) {
  const headers = [
    'Data',
    'Sessoes',
    'Duracao_Min',
    'Total_Jogado_MZN',
    'Lucro_Prejuizo_MZN',
    'Vitorias',
    'Derrotas',
    'Max_Perdas_Seguidas'
  ];
  const lines = (rows || []).map((r) =>
    [
      r.date,
      r.sessionCount,
      r.durationMinutes,
      r.totalPlayed,
      r.netPnL,
      r.winCount,
      r.lossCount,
      r.maxLossStreak
    ].join(';')
  );
  return '\uFEFF' + [headers.join(';'), ...lines].join('\r\n');
}

export function exportSessionsToCSV(sessions) {
  const headers = [
    'ID_Sessao',
    'Casa',
    'Tag',
    'Inicio',
    'Fim',
    'Duracao_Min',
    'Banca_Inicial_MT',
    'Banca_Final_MT',
    'Lucro_Prejuizo_MT',
    'Variacao_Pct',
    'Total_Apostado_MT',
    'Total_Ganhos_MT',
    'Total_Perdas_MT',
    'Num_Apostas',
    'Vitorias',
    'Derrotas',
    'Max_Perdas_Consecutivas',
    'Saldo_Conta_Inicio',
    'Saldo_Conta_Fim',
    'Nota'
  ];

  const rows = (sessions || []).map((s) => {
    const sum = s.summary || {};
    return [
      s.id,
      s.platform || '',
      csvEscape(s.tag || ''),
      s.startedAt || '',
      s.endedAt || '',
      sum.durationMinutes ?? 0,
      sum.initialBankroll ?? s.initialBankroll ?? 0,
      sum.finalBankroll ?? 0,
      sum.netPnL ?? 0,
      sum.variationPercent ?? 0,
      sum.totalStaked ?? 0,
      sum.totalWins ?? 0,
      sum.totalLosses ?? 0,
      sum.betCount ?? 0,
      sum.winCount ?? 0,
      sum.lossCount ?? 0,
      sum.maxLossStreak ?? 0,
      s.detectedBalanceStart ?? '',
      s.detectedBalanceEnd ?? '',
      csvEscape(s.note || '')
    ].join(';');
  });

  return '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
}

export function exportRoundsToCSV(rounds) {
  const headers = ['ID', 'Multiplicador', 'Data_Hora', 'Origem', 'Confirmado', 'Contexto'];
  const rows = (rounds || []).map((r) =>
    [
      r.id,
      r.value,
      r.detectedAt || '',
      r.source || '',
      r.confirmed ? 'Sim' : 'Não',
      csvEscape(r.context || '')
    ].join(';')
  );
  return '\uFEFF' + [headers.join(';'), ...rows].join('\r\n');
}

function csvEscape(val) {
  const s = String(val).replace(/"/g, '""');
  return `"${s}"`;
}
