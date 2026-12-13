// dashboard/dashboard.js - Lógica completa do Dashboard Aviator Risk Manager 2.0

import {
  getAllState,
  saveSettings,
  addRoundsBulkManual,
  toggleRoundConfirmation,
  deleteRound,
  clearRounds,
  confirmDetectedBalance,
  onStorageChanged,
  formatMT,
  exportFullBackup,
  importFullBackup
} from '../services/storageService.js';
import { computeStatistics } from '../services/statisticsService.js';
import { computeSessionMetrics, evaluateAlerts } from '../services/riskManager.js';
import {
  startSession,
  registerBet,
  undoLastBet,
  endSession,
  computeDailyPnL,
  computeDailyReport,
  exportSessionsToCSV,
  exportRoundsToCSV,
  exportDailyReportToCSV
} from '../services/sessionService.js';
import {
  renderDistributionChart,
  renderMultiplierTimelineChart,
  renderEquityChart,
  getMultiplierColor
} from '../components/charts.js';
import { renderAlerts } from '../components/alerts.js';
import {
  getConnectionBadgeInfo,
  renderMultiplierChips,
  formatShortTime,
  formatDateTime
} from '../components/cards.js';

let appState = null;
let settingsHydrated = false;
let platformFilter = 'all';

function filterSessionsByPlatform(sessions, plat) {
  const list = sessions || [];
  if (!plat || plat === 'all') return list;
  return list.filter((s) => (s.platform || '').toLowerCase() === plat.toLowerCase());
}
let dailyReportRange = '7d';

// Navegação por abas
const navItems = document.querySelectorAll('.nav-item');
const tabPanels = document.querySelectorAll('.tab-panel');
const pageTitle = document.getElementById('pageTitle');
const tabTitles = {
  overview: 'Visão Geral',
  analytics: 'Estatísticas & Rondas',
  sessions: 'Sessões & Banca'
};

navItems.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab;
    navItems.forEach((b) => b.classList.toggle('active', b === btn));
    tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
    pageTitle.textContent = tabTitles[tab] || 'Dashboard';
    // Redesenhar gráficos quando a aba fica visível (dimensões correctas)
    setTimeout(() => {
      if (appState) renderCharts(appState);
    }, 30);
  });
});

// Referências DOM
const els = {
  connBadge: document.getElementById('connBadge'),
  connMessage: document.getElementById('connMessage'),
  btnForceScan: document.getElementById('btnForceScan'),
  dailyPnLBadge: document.getElementById('dailyPnLBadge'),
  btnStartSession: document.getElementById('btnStartSession'),
  btnEndSession: document.getElementById('btnEndSession'),
  limitationsBanner: document.getElementById('limitationsBanner'),
  globalAlerts: document.getElementById('globalAlerts'),

  // Overview KPIs
  ovDetectedBalance: document.getElementById('ovDetectedBalance'),
  ovDetectedMeta: document.getElementById('ovDetectedMeta'),
  btnConfirmBalance: document.getElementById('btnConfirmBalance'),
  btnEditBalance: document.getElementById('btnEditBalance'),
  ovCalculatedBalance: document.getElementById('ovCalculatedBalance'),
  ovPnL: document.getElementById('ovPnL'),
  ovInitialBalance: document.getElementById('ovInitialBalance'),
  ovLossUsed: document.getElementById('ovLossUsed'),
  ovLossBar: document.getElementById('ovLossBar'),
  ovLossLimitText: document.getElementById('ovLossLimitText'),
  ovSessionState: document.getElementById('ovSessionState'),
  ovSessionMeta: document.getElementById('ovSessionMeta'),
  ovStreakMeta: document.getElementById('ovStreakMeta'),

  // Bet form
  betParamsHint: document.getElementById('betParamsHint'),
  betForm: document.getElementById('betForm'),
  betStake: document.getElementById('betStake'),
  betResult: document.getElementById('betResult'),
  betMultiplierWrap: document.getElementById('betMultiplierWrap'),
  betMultiplier: document.getElementById('betMultiplier'),
  betNote: document.getElementById('betNote'),
  btnRegisterBet: document.getElementById('btnRegisterBet'),
  btnUndoBet: document.getElementById('btnUndoBet'),
  betFeedback: document.getElementById('betFeedback'),
  ovTotalStaked: document.getElementById('ovTotalStaked'),
  ovTotalWins: document.getElementById('ovTotalWins'),
  ovTotalLosses: document.getElementById('ovTotalLosses'),
  equityChart: document.getElementById('equityChart'),
  currentBetsCount: document.getElementById('currentBetsCount'),
  currentBetsBody: document.getElementById('currentBetsBody'),

  // Analytics
  windowSelector: document.getElementById('windowSelector'),
  roundsDataQuality: document.getElementById('roundsDataQuality'),
  btnExportRoundsCsv: document.getElementById('btnExportRoundsCsv'),
  btnClearRounds: document.getElementById('btnClearRounds'),
  stTotal: document.getElementById('stTotal'),
  stStored: document.getElementById('stStored'),
  stAvg: document.getElementById('stAvg'),
  stMedian: document.getElementById('stMedian'),
  stMax: document.getElementById('stMax'),
  stMin: document.getElementById('stMin'),
  distributionChart: document.getElementById('distributionChart'),
  timelineChart: document.getElementById('timelineChart'),
  bLow: document.getElementById('bLow'),
  bMidLow: document.getElementById('bMidLow'),
  bMidHigh: document.getElementById('bMidHigh'),
  bHigh: document.getElementById('bHigh'),
  manualRoundForm: document.getElementById('manualRoundForm'),
  manualRoundInput: document.getElementById('manualRoundInput'),
  manualRoundFeedback: document.getElementById('manualRoundFeedback'),
  analyticsChips: document.getElementById('analyticsChips'),
  roundsTableBody: document.getElementById('roundsTableBody'),

  // Sessions & Settings
  settingsForm: document.getElementById('settingsForm'),
  cfgInitialBankroll: document.getElementById('cfgInitialBankroll'),
  cfgMinBet: document.getElementById('cfgMinBet'),
  cfgMaxBet: document.getElementById('cfgMaxBet'),
  cfgWarningLoss: document.getElementById('cfgWarningLoss'),
  cfgLossLimit: document.getElementById('cfgLossLimit'),
  cfgProfitTarget: document.getElementById('cfgProfitTarget'),
  cfgMaxBetsRound: document.getElementById('cfgMaxBetsRound'),
  cfgConsecLoss: document.getElementById('cfgConsecLoss'),
  cfgMaxMinutes: document.getElementById('cfgMaxMinutes'),
  cfgDropPct: document.getElementById('cfgDropPct'),
  cfgAutoPauseLoss: document.getElementById('cfgAutoPauseLoss'),
  cfgAutoPauseTarget: document.getElementById('cfgAutoPauseTarget'),
  cfgDailyLossLimit: document.getElementById('cfgDailyLossLimit'),
  cfgDailyProfitTarget: document.getElementById('cfgDailyProfitTarget'),
  settingsFeedback: document.getElementById('settingsFeedback'),
  platformFilterSelector: document.getElementById('platformFilterSelector'),
  btnExportBackup: document.getElementById('btnExportBackup'),
  btnImportBackup: document.getElementById('btnImportBackup'),
  importBackupInput: document.getElementById('importBackupInput'),
  backupFeedback: document.getElementById('backupFeedback'),
  calcBankroll: document.getElementById('calcBankroll'),
  calcStake: document.getElementById('calcStake'),
  calcTarget: document.getElementById('calcTarget'),
  calcWinProfit: document.getElementById('calcWinProfit'),
  calcRunway: document.getElementById('calcRunway'),
  calcWinsToGoal: document.getElementById('calcWinsToGoal'),
  btnExportSessionsCsv: document.getElementById('btnExportSessionsCsv'),
  dailyFilterSelector: document.getElementById('dailyFilterSelector'),
  btnExportDailyCsv: document.getElementById('btnExportDailyCsv'),
  dailyReportBody: document.getElementById('dailyReportBody'),
  sumTotalSessions: document.getElementById('sumTotalSessions'),
  sumDailyPnL: document.getElementById('sumDailyPnL'),
  sumTotalPnL: document.getElementById('sumTotalPnL'),
  sumWinRate: document.getElementById('sumWinRate'),
  sessionsCount: document.getElementById('sessionsCount'),
  sessionsTableBody: document.getElementById('sessionsTableBody'),

  // Modal Saldo
  balanceModal: document.getElementById('balanceModal'),
  manualBalanceInput: document.getElementById('manualBalanceInput'),
  candidateList: document.getElementById('candidateList'),
  btnSaveManualBalance: document.getElementById('btnSaveManualBalance'),
  btnCloseBalanceModal: document.getElementById('btnCloseBalanceModal')
};

async function renderAll() {
  const state = await getAllState();
  appState = state;
  const { settings, connection, detectedBalance, balanceHistory, rounds, activeSession, sessions, liveStakes } = state;

  // Ligação
  const badge = getConnectionBadgeInfo(connection);
  els.connBadge.textContent = badge.label;
  els.connBadge.className = `status-badge ${badge.className}`;
  els.connMessage.textContent = connection?.message || 'A aguardar ligação a uma aba PremierBet.';

  // Limitações técnicas
  const lims = Array.isArray(connection?.limitations) ? connection.limitations : [];
  if (lims.length > 0) {
    els.limitationsBanner.innerHTML = '';
    const title = document.createElement('strong');
    title.textContent = 'Limitações / Estado de Leitura: ';
    els.limitationsBanner.appendChild(title);
    els.limitationsBanner.appendChild(document.createTextNode(lims.join(' • ')));
    els.limitationsBanner.classList.remove('hidden');
  } else {
    els.limitationsBanner.classList.add('hidden');
  }

  // Métricas da sessão - usa apostas manuais se existirem, ou variação automática do saldo real
  const metrics = computeSessionMetrics(activeSession, settings);
  const hasLiveBalance = Boolean(detectedBalance && typeof detectedBalance.value === 'number');
  const hasLiveDelta = Boolean(
    activeSession?.active &&
    typeof activeSession.detectedBalanceStart === 'number' &&
    hasLiveBalance
  );
  const liveDelta = hasLiveDelta
    ? Math.round((detectedBalance.value - activeSession.detectedBalanceStart) * 100) / 100
    : 0;
  const usingLiveDelta = metrics.betCount === 0 && hasLiveDelta;
  const displayInitial = usingLiveDelta
    ? activeSession.detectedBalanceStart
    : (hasLiveBalance && !activeSession?.active ? detectedBalance.value : metrics.initialBankroll);
  const displayCurrent = usingLiveDelta
    ? detectedBalance.value
    : (hasLiveBalance && !activeSession?.active ? detectedBalance.value : metrics.currentBankroll);
  const displayPnL = usingLiveDelta ? liveDelta : metrics.netPnL;
  const displayLoss = usingLiveDelta
    ? (liveDelta < 0 ? Math.abs(liveDelta) : 0)
    : metrics.accumulatedLoss;
  const displayVarPct = displayInitial > 0
    ? Math.round((displayPnL / displayInitial) * 10000) / 100
    : 0;
  const displayCurrency = (usingLiveDelta || (hasLiveBalance && !activeSession?.active))
    ? (detectedBalance.currency || 'MZN')
    : 'MT';

  const effectiveMetrics = usingLiveDelta
    ? { ...metrics, netPnL: displayPnL, accumulatedLoss: displayLoss, currentBankroll: displayCurrent, initialBankroll: displayInitial, variationPercent: displayVarPct }
    : metrics;

  const { alerts, lockRegistration } = evaluateAlerts({
    session: activeSession,
    metrics: effectiveMetrics,
    settings,
    detectedBalance,
    balanceHistory,
    liveStakes
  });

  renderAlerts(els.globalAlerts, alerts, 'Sem alertas activos. Operação dentro dos parâmetros de risco.');

  // PnL Diário (inclui variação ao vivo da sessão actual)
  const dailyBase = computeDailyPnL(sessions, null, settings);
  const todayStr = new Date().toISOString().slice(0, 10);
  const includeActiveLive = activeSession?.active && (activeSession.startedAt || '').slice(0, 10) === todayStr;
  const daily = {
    date: dailyBase.date,
    netPnL: Math.round((dailyBase.netPnL + (includeActiveLive ? displayPnL : 0)) * 100) / 100,
    sessionCount: dailyBase.sessionCount + (includeActiveLive ? 1 : 0)
  };
  const dp = daily.netPnL > 0 ? '+' : '';
  els.dailyPnLBadge.textContent = `Hoje: ${dp}${formatMT(daily.netPnL, displayCurrency)}`;
  els.dailyPnLBadge.className = `pill-metric ${daily.netPnL > 0 ? 'text-pos' : daily.netPnL < 0 ? 'text-neg' : ''}`;

  // Botões de sessão
  if (activeSession?.active) {
    els.btnStartSession.classList.add('hidden');
    els.btnEndSession.classList.remove('hidden');
  } else {
    els.btnStartSession.classList.remove('hidden');
    els.btnEndSession.classList.add('hidden');
  }

  // Saldo detectado (PremierBet)
  if (detectedBalance && typeof detectedBalance.value === 'number') {
    els.ovDetectedBalance.textContent = formatMT(detectedBalance.value, detectedBalance.currency || 'MT');
    const srcLabel = detectedBalance.confirmed
      ? (detectedBalance.source === 'manual' ? 'Confirmado manual' : 'Confirmado')
      : `Detectado (${detectedBalance.confidence || 'médio'})`;
    els.ovDetectedMeta.textContent = `${srcLabel} • Actualizado ${formatShortTime(detectedBalance.updatedAt)}`;
    els.btnConfirmBalance.disabled = Boolean(detectedBalance.confirmed);
  } else {
    els.ovDetectedBalance.textContent = '-';
    els.ovDetectedMeta.textContent = detectedBalance?.error || 'Não foi possível ler o saldo';
    els.btnConfirmBalance.disabled = true;
  }

  // Saldo da sessão (real quando detectado; nunca placeholder estático enganador)
  if (!hasLiveBalance && !activeSession?.active) {
    els.ovCalculatedBalance.textContent = '-';
    els.ovPnL.textContent = 'A aguardar saldo real';
    els.ovPnL.className = 'kpi-meta';
    els.ovInitialBalance.textContent = '-';
  } else {
    els.ovCalculatedBalance.textContent = formatMT(displayCurrent, displayCurrency);
    const sign = displayPnL > 0 ? '+' : '';
    els.ovPnL.textContent = `L/P: ${sign}${formatMT(displayPnL, displayCurrency)} (${sign}${displayVarPct}%)`;
    els.ovPnL.className = `kpi-meta ${displayPnL > 0 ? 'text-pos' : displayPnL < 0 ? 'text-neg' : ''}`;
    els.ovInitialBalance.textContent = formatMT(displayInitial, displayCurrency);
  }

  // Limite de perda
  els.ovLossUsed.textContent = formatMT(displayLoss, displayCurrency);
  els.ovLossUsed.className = `kpi-value ${displayLoss >= settings.sessionLossLimit ? 'text-neg' : ''}`;
  const pct = Math.min(100, (displayLoss / Math.max(1, settings.sessionLossLimit)) * 100);
  els.ovLossBar.style.width = `${pct}%`;
  els.ovLossBar.className = 'progress-fill';
  if (displayLoss >= settings.sessionLossLimit) els.ovLossBar.classList.add('critical');
  else if (displayLoss >= settings.warningLossThreshold) els.ovLossBar.classList.add('warning');
  els.ovLossLimitText.textContent = `Limite: ${formatMT(settings.sessionLossLimit)} • Aviso: ${formatMT(settings.warningLossThreshold)}`;

  // Estado da sessão
  if (activeSession?.active) {
    els.ovSessionState.textContent = lockRegistration ? 'Bloqueada' : 'Activa';
    els.ovSessionState.className = `kpi-value ${lockRegistration ? 'text-neg' : 'text-pos'}`;
  } else {
    els.ovSessionState.textContent = 'Inactiva';
    els.ovSessionState.className = 'kpi-value';
  }
  els.ovSessionMeta.textContent = `${metrics.betCount} apostas • ${metrics.elapsedMinutes} min`;
  const streakNow = metrics.betCount > 0 ? metrics.currentLossStreak : (Number(activeSession?.liveLossStreak) || 0);
  const streakMax = metrics.betCount > 0 ? metrics.maxLossStreak : (Number(activeSession?.liveMaxLossStreak) || 0);
  els.ovStreakMeta.textContent = `Perdas seguidas: ${streakNow} (máx: ${streakMax})`;

  // Formulário de apostas
  els.betParamsHint.textContent = `${settings.minBet} – ${settings.maxBet} MT • ${settings.maxBetsPerRound} aposta/ronda`;
  const formDisabled = !activeSession?.active || lockRegistration;
  els.betStake.disabled = formDisabled;
  els.betResult.disabled = formDisabled;
  els.betMultiplier.disabled = formDisabled;
  els.betNote.disabled = formDisabled;
  els.btnRegisterBet.disabled = formDisabled;
  els.btnUndoBet.disabled = !activeSession?.active || !activeSession.bets.length;

  const totalStakedDisplay = metrics.betCount > 0
    ? metrics.totalStaked
    : (Number(activeSession?.liveTotalPlayed) || 0);
  const totalWinsDisplay = metrics.betCount > 0
    ? metrics.totalWins
    : (Number(activeSession?.liveTotalWon) || 0);
  const totalLossesDisplay = metrics.betCount > 0
    ? metrics.totalLosses
    : (Number(activeSession?.liveTotalPlayed) || 0);
  els.ovTotalStaked.textContent = formatMT(totalStakedDisplay, displayCurrency);
  els.ovTotalWins.textContent = formatMT(totalWinsDisplay, displayCurrency);
  els.ovTotalLosses.textContent = formatMT(totalLossesDisplay, displayCurrency);

  // Tabela apostas da sessão actual
  renderCurrentBets(activeSession);

  // Estatísticas
  const stats = computeStatistics(rounds, settings.analysisWindow);
  els.windowSelector.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.window) === settings.analysisWindow);
  });
  els.roundsDataQuality.textContent = `${stats.confirmedCount} confirmados • ${stats.detectedCount} detectados`;
  els.stTotal.textContent = stats.total;
  els.stStored.textContent = `Total guardado: ${stats.totalStored}`;
  els.stAvg.textContent = stats.total ? `${stats.average.toFixed(2)}x` : '-';
  els.stMedian.textContent = stats.total ? `Mediana: ${stats.median.toFixed(2)}x` : 'Mediana: -';
  els.stMax.textContent = stats.total ? `${stats.max.toFixed(2)}x` : '-';
  els.stMin.textContent = stats.total ? `${stats.min.toFixed(2)}x` : '-';

  els.bLow.textContent = `${stats.buckets.low.count} (${stats.buckets.low.percent.toFixed(1)}%)`;
  els.bMidLow.textContent = `${stats.buckets.midLow.count} (${stats.buckets.midLow.percent.toFixed(1)}%)`;
  els.bMidHigh.textContent = `${stats.buckets.midHigh.count} (${stats.buckets.midHigh.percent.toFixed(1)}%)`;
  els.bHigh.textContent = `${stats.buckets.high.count} (${stats.buckets.high.percent.toFixed(1)}%)`;

  renderMultiplierChips(els.analyticsChips, rounds, 30);
  renderRoundsTable(rounds);

  // Sessões & Resumo Diário
  const allDailyRows = computeDailyReport(sessions, activeSession, settings, detectedBalance);
  const dailyRows = filterDailyRows(allDailyRows, dailyReportRange);
  if (els.dailyFilterSelector) {
    els.dailyFilterSelector.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.range === dailyReportRange);
    });
  }
  renderDailyReportTable(dailyRows, displayCurrency);
  function updateStakeCalculator() {
  if (!els.calcBankroll || !els.calcStake || !els.calcTarget) return;
  const bankroll = Math.max(1, Number(els.calcBankroll.value) || 0);
  const stake = Math.max(0.5, Number(els.calcStake.value) || 0);
  const target = Math.max(1.01, Number(els.calcTarget.value) || 2);
  const winProfit = Math.round(stake * (target - 1) * 100) / 100;
  const runway = stake > 0 ? Math.floor(bankroll / stake) : 0;
  const profitTarget = Number(appState?.settings?.sessionProfitTarget ?? 100);
  const winsToGoal = winProfit > 0 ? Math.ceil(profitTarget / winProfit) : 0;

  if (els.calcWinProfit) els.calcWinProfit.textContent = `+${formatMT(winProfit)}`;
  if (els.calcRunway) els.calcRunway.textContent = `${runway} rondas`;
  if (els.calcWinsToGoal) els.calcWinsToGoal.textContent = `${winsToGoal}`;
}

[els.calcBankroll, els.calcStake, els.calcTarget].forEach((input) => {
  if (input) input.addEventListener('input', updateStakeCalculator);
});

document.querySelectorAll('.calc-pct-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const pct = Number(btn.getAttribute('data-pct')) || 0.01;
    const bankroll = Math.max(1, Number(els.calcBankroll?.value) || 1000);
    if (els.calcStake) {
      els.calcStake.value = Math.max(1, Math.round(bankroll * pct * 100) / 100);
      updateStakeCalculator();
    }
  });
});

if (els.btnExportBackup) {
  els.btnExportBackup.addEventListener('click', async () => {
    try {
      const backup = await exportFullBackup();
      downloadFile(`aviator-risk-backup-${todayFileStamp()}.json`, JSON.stringify(backup, null, 2), 'application/json');
      if (els.backupFeedback) {
        els.backupFeedback.textContent = 'Backup exportado.';
        els.backupFeedback.className = 'feedback-text text-pos';
      }
    } catch (err) {
      if (els.backupFeedback) {
        els.backupFeedback.textContent = err.message;
        els.backupFeedback.className = 'feedback-text text-neg';
      }
    }
  });
}

if (els.btnImportBackup && els.importBackupInput) {
  els.btnImportBackup.addEventListener('click', () => els.importBackupInput.click());
  els.importBackupInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await importFullBackup(parsed);
      settingsHydrated = false;
      await renderAll();
      if (els.backupFeedback) {
        els.backupFeedback.textContent = `Restaurado: ${res.sessionsCount} sessões, ${res.roundsCount} rondas.`;
        els.backupFeedback.className = 'feedback-text text-pos';
      }
    } catch (err) {
      if (els.backupFeedback) {
        els.backupFeedback.textContent = err.message;
        els.backupFeedback.className = 'feedback-text text-neg';
      }
    } finally {
      els.importBackupInput.value = '';
    }
  });
}

if (els.platformFilterSelector) {
    els.platformFilterSelector.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.platform === platformFilter);
    });
  }
  renderSessionsTable(filterSessionsByPlatform(sessions, platformFilter), daily);

  // Preencher configuração apenas na primeira carga para não interromper edição
  if (!settingsHydrated) {
    hydrateSettingsForm(settings);
    if (els.calcBankroll) {
      const bal = typeof detectedBalance?.value === 'number' && detectedBalance.value > 0
        ? detectedBalance.value
        : settings.initialBankroll;
      els.calcBankroll.value = Math.round(bal);
      if (els.calcStake) els.calcStake.value = Math.max(1, Math.round(bal * 0.01));
    }
    settingsHydrated = true;
  }
  updateStakeCalculator();

  // Gráficos
  renderCharts(state, metrics, stats);
}

function renderCharts(state, preMetrics = null, preStats = null) {
  const metrics = preMetrics || computeSessionMetrics(state.activeSession, state.settings);
  const stats = preStats || computeStatistics(state.rounds, state.settings.analysisWindow);
  const balHist = Array.isArray(state.balanceHistory) ? state.balanceHistory : [];

  if (metrics.equityCurve.length > 1) {
    renderEquityChart(els.equityChart, metrics.equityCurve, metrics.initialBankroll);
  } else if (balHist.length >= 2) {
    const liveCurve = balHist.slice(-40).map((pt, i) => ({
      label: `#${i + 1}`,
      value: pt.value,
      pnl: pt.value - balHist[0].value
    }));
    const baseline = typeof state.activeSession?.detectedBalanceStart === 'number'
      ? state.activeSession.detectedBalanceStart
      : balHist[0].value;
    renderEquityChart(els.equityChart, liveCurve, baseline);
  } else {
    renderEquityChart(els.equityChart, metrics.equityCurve, metrics.initialBankroll);
  }

  renderDistributionChart(els.distributionChart, stats);
  renderMultiplierTimelineChart(els.timelineChart, stats);
}

function renderCurrentBets(activeSession) {
  const bets = activeSession?.bets || [];
  els.currentBetsCount.textContent = `${bets.length} registos`;
  els.currentBetsBody.innerHTML = '';

  if (bets.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'empty-cell';
    td.textContent = activeSession?.active
      ? 'Nenhuma aposta registada nesta sessão ainda.'
      : 'Inicie uma sessão para registar apostas.';
    tr.appendChild(td);
    els.currentBetsBody.appendChild(tr);
    return;
  }

  [...bets].reverse().forEach((b) => {
    const tr = document.createElement('tr');
    const pnlSign = b.profit > 0 ? '+' : '';
    tr.innerHTML = `
      <td>${formatShortTime(b.at)}</td>
      <td>${formatMT(b.stake)}${b.exceededMaxBet ? ' ⚠️' : ''}</td>
      <td><span class="tag ${b.result === 'win' ? 'tag-win' : 'tag-loss'}">${b.result === 'win' ? 'Vitória' : 'Perda'}</span></td>
      <td>${b.multiplier ? `${b.multiplier.toFixed(2)}x` : '-'}</td>
      <td class="${b.profit >= 0 ? 'text-pos' : 'text-neg'}">${pnlSign}${formatMT(b.profit)}</td>
      <td>${escapeHtml(b.note || '-')}</td>
    `;
    els.currentBetsBody.appendChild(tr);
  });
}

function renderRoundsTable(rounds) {
  els.roundsTableBody.innerHTML = '';
  const list = [...(rounds || [])].reverse().slice(0, 120);

  if (list.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.className = 'empty-cell';
    td.textContent = 'Nenhuma ronda registada ainda.';
    tr.appendChild(td);
    els.roundsTableBody.appendChild(tr);
    return;
  }

  for (const r of list) {
    const tr = document.createElement('tr');
    const color = getMultiplierColor(r.value);
    const tdTime = document.createElement('td');
    tdTime.textContent = formatDateTime(r.detectedAt);

    const tdVal = document.createElement('td');
    tdVal.style.color = color;
    tdVal.style.fontWeight = '700';
    tdVal.textContent = `${r.value.toFixed(2)}x`;

    const tdSrc = document.createElement('td');
    tdSrc.textContent = r.source === 'manual' ? 'Manual' : 'Automático';

    const tdState = document.createElement('td');
    const tag = document.createElement('span');
    tag.className = `tag ${r.confirmed ? 'tag-confirmed' : 'tag-detected'}`;
    tag.textContent = r.confirmed ? 'Confirmado' : 'Detectado';
    tdState.appendChild(tag);

    const tdCtx = document.createElement('td');
    tdCtx.textContent = r.context || '-';

    const tdAct = document.createElement('td');
    const btnToggle = document.createElement('button');
    btnToggle.className = 'btn btn-ghost btn-xs';
    btnToggle.textContent = r.confirmed ? 'Desconfirmar' : 'Confirmar';
    btnToggle.addEventListener('click', () => toggleRoundConfirmation(r.id, !r.confirmed));

    const btnDel = document.createElement('button');
    btnDel.className = 'btn btn-ghost btn-xs';
    btnDel.style.marginLeft = '6px';
    btnDel.textContent = '✕';
    btnDel.title = 'Eliminar ronda';
    btnDel.addEventListener('click', () => deleteRound(r.id));

    tdAct.appendChild(btnToggle);
    tdAct.appendChild(btnDel);

    tr.append(tdTime, tdVal, tdSrc, tdState, tdCtx, tdAct);
    els.roundsTableBody.appendChild(tr);
  }
}

function filterDailyRows(rows, range) {
  const list = Array.isArray(rows) ? rows : [];
  if (range === 'all') return list;
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  if (range === 'today') {
    return list.filter((r) => r.date === todayStr);
  }
  // '7d': últimos 7 dias incluindo hoje
  const cutoff = new Date(today.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return list.filter((r) => r.date >= cutoff);
}

function renderDailyReportTable(rows, currency = 'MZN') {
  if (!els.dailyReportBody) return;
  els.dailyReportBody.innerHTML = '';
  if (!rows || rows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'empty-cell';
    td.textContent = 'Sem dados diários ainda.';
    tr.appendChild(td);
    els.dailyReportBody.appendChild(tr);
    return;
  }

  for (const r of rows) {
    const tr = document.createElement('tr');
    const sign = r.netPnL > 0 ? '+' : '';
    const dur = r.durationMinutes >= 60
      ? `${Math.floor(r.durationMinutes / 60)}h ${String(r.durationMinutes % 60).padStart(2, '0')}m`
      : `${r.durationMinutes} min`;
    tr.innerHTML = `
      <td><strong>${r.date}</strong></td>
      <td>${r.sessionCount}</td>
      <td>${dur}</td>
      <td>${formatMT(r.totalPlayed, currency)}</td>
      <td class="${r.netPnL > 0 ? 'text-pos' : r.netPnL < 0 ? 'text-neg' : ''}">${sign}${formatMT(r.netPnL, currency)}</td>
      <td>${r.winCount}V / ${r.lossCount}D</td>
      <td>${r.maxLossStreak}</td>
    `;
    els.dailyReportBody.appendChild(tr);
  }
}

function renderSessionsTable(sessions, daily) {
  const list = sessions || [];
  els.sessionsCount.textContent = `${list.length} sessões`;
  els.sumTotalSessions.textContent = list.length;

  const dpSign = daily.netPnL > 0 ? '+' : '';
  els.sumDailyPnL.textContent = `${dpSign}${formatMT(daily.netPnL)}`;
  els.sumDailyPnL.className = `mini-val ${daily.netPnL > 0 ? 'text-pos' : daily.netPnL < 0 ? 'text-neg' : ''}`;

  let totalPnL = 0;
  let positiveCount = 0;
  for (const s of list) {
    const p = Number(s.summary?.netPnL ?? 0);
    totalPnL += p;
    if (p > 0) positiveCount += 1;
  }

  const tpSign = totalPnL > 0 ? '+' : '';
  els.sumTotalPnL.textContent = `${tpSign}${formatMT(totalPnL)}`;
  els.sumTotalPnL.className = `mini-val ${totalPnL > 0 ? 'text-pos' : totalPnL < 0 ? 'text-neg' : ''}`;
  els.sumWinRate.textContent = list.length ? `${Math.round((positiveCount / list.length) * 100)}%` : '0%';

  els.sessionsTableBody.innerHTML = '';
  if (list.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 10;
    td.className = 'empty-cell';
    td.textContent = 'Nenhuma sessão concluída ainda.';
    tr.appendChild(td);
    els.sessionsTableBody.appendChild(tr);
    return;
  }

  for (const s of list) {
    const sum = s.summary || {};
    const pnl = Number(sum.netPnL ?? 0);
    const sign = pnl > 0 ? '+' : '';
    const tr = document.createElement('tr');
    const pbBalance = s.detectedBalanceEnd != null ? formatMT(s.detectedBalanceEnd) : '-';
    tr.innerHTML = `
      <td>${formatDateTime(s.startedAt)}</td>
      <td>${s.platform || '-'}</td>
      <td>${escapeHtml(s.tag || '-')}</td>
      <td>${sum.durationMinutes ?? 0} min</td>
      <td>${formatMT(sum.initialBankroll ?? s.initialBankroll)}</td>
      <td>${formatMT(sum.finalBankroll ?? s.initialBankroll)}</td>
      <td class="${pnl > 0 ? 'text-pos' : pnl < 0 ? 'text-neg' : ''}">${sign}${formatMT(pnl)}</td>
      <td class="${pnl > 0 ? 'text-pos' : pnl < 0 ? 'text-neg' : ''}">${sign}${sum.variationPercent ?? 0}%</td>
      <td>${sum.betCount ?? 0} (${sum.winCount ?? 0}V/${sum.lossCount ?? 0}D)</td>
      <td>${pbBalance}</td>
    `;
    els.sessionsTableBody.appendChild(tr);
  }
}

function hydrateSettingsForm(s) {
  els.cfgInitialBankroll.value = s.initialBankroll;
  els.cfgMinBet.value = s.minBet;
  els.cfgMaxBet.value = s.maxBet;
  els.cfgWarningLoss.value = s.warningLossThreshold;
  els.cfgLossLimit.value = s.sessionLossLimit;
  els.cfgProfitTarget.value = s.sessionProfitTarget ?? 100;
  els.cfgMaxBetsRound.value = s.maxBetsPerRound;
  els.cfgConsecLoss.value = s.consecutiveLossAlert;
  els.cfgMaxMinutes.value = s.maxSessionMinutes;
  els.cfgDropPct.value = s.balanceDropAlertPercent;
  if (els.cfgAutoPauseLoss) els.cfgAutoPauseLoss.value = s.autoPauseLossMinutes ?? 30;
  if (els.cfgAutoPauseTarget) els.cfgAutoPauseTarget.value = s.autoPauseTargetMinutes ?? 15;
  if (els.cfgDailyLossLimit) els.cfgDailyLossLimit.value = s.dailyLossLimit ?? 0;
  if (els.cfgDailyProfitTarget) els.cfgDailyProfitTarget.value = s.dailyProfitTarget ?? 0;
}

// Event Listeners
els.betResult.addEventListener('change', () => {
  const isWin = els.betResult.value === 'win';
  els.betMultiplierWrap.style.opacity = isWin ? '1' : '0.4';
  els.betMultiplier.disabled = !isWin || !appState?.activeSession?.active;
});

els.betForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.betFeedback.textContent = '';
  try {
    const res = await registerBet({
      stake: els.betStake.value,
      result: els.betResult.value,
      multiplier: els.betResult.value === 'win' ? els.betMultiplier.value : null,
      note: els.betNote.value
    });
    els.betNote.value = '';
    els.betFeedback.textContent = res.bet.exceededMaxBet
      ? 'Aposta registada (atenção: acima do máximo configurado).'
      : 'Aposta registada com sucesso.';
    els.betFeedback.className = `feedback-text ${res.bet.exceededMaxBet ? '' : 'text-pos'}`;
    await renderAll();
  } catch (err) {
    els.betFeedback.textContent = err.message;
    els.betFeedback.className = 'feedback-text text-neg';
  }
});

els.btnUndoBet.addEventListener('click', async () => {
  try {
    await undoLastBet();
    els.betFeedback.textContent = 'Última aposta anulada.';
    els.betFeedback.className = 'feedback-text';
    await renderAll();
  } catch (err) {
    els.betFeedback.textContent = err.message;
    els.betFeedback.className = 'feedback-text text-neg';
  }
});

els.btnStartSession.addEventListener('click', async () => {
  try {
    await startSession();
    await renderAll();
  } catch (err) {
    alert(err.message);
  }
});

els.btnEndSession.addEventListener('click', async () => {
  if (!confirm('Deseja encerrar e guardar a sessão actual?')) return;
  try {
    await endSession();
    await renderAll();
  } catch (err) {
    alert(err.message);
  }
});

els.windowSelector.addEventListener('click', async (e) => {
  const btn = e.target.closest('.seg-btn');
  if (!btn) return;
  await saveSettings({ analysisWindow: Number(btn.dataset.window) });
  await renderAll();
});

els.manualRoundForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const added = await addRoundsBulkManual(els.manualRoundInput.value);
    els.manualRoundInput.value = '';
    els.manualRoundFeedback.textContent = `${added.length} ronda(s) adicionada(s) e confirmada(s).`;
    els.manualRoundFeedback.className = 'feedback-text text-pos';
    await renderAll();
  } catch (err) {
    els.manualRoundFeedback.textContent = err.message;
    els.manualRoundFeedback.className = 'feedback-text text-neg';
  }
});

els.btnClearRounds.addEventListener('click', async () => {
  if (!confirm('Tem a certeza que pretende limpar todo o histórico de rondas?')) return;
  await clearRounds();
  await renderAll();
});

els.btnExportRoundsCsv.addEventListener('click', () => {
  const csv = exportRoundsToCSV(appState?.rounds || []);
  downloadFile(`aviator_rondas_${todayFileStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
});

els.btnExportSessionsCsv.addEventListener('click', () => {
  const csv = exportSessionsToCSV(appState?.sessions || []);
  downloadFile(`aviator_sessoes_${todayFileStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
});

if (els.dailyFilterSelector) {
  els.dailyFilterSelector.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn || !btn.dataset.range) return;
    dailyReportRange = btn.dataset.range;
    renderAll();
  });
}

els.btnExportDailyCsv.addEventListener('click', () => {
  const allRows = computeDailyReport(
    appState?.sessions || [],
    appState?.activeSession || null,
    appState?.settings || {},
    appState?.detectedBalance || null
  );
  const rows = filterDailyRows(allRows, dailyReportRange);
  const csv = exportDailyReportToCSV(rows);
  downloadFile(`aviator_relatorio_diario_${dailyReportRange}_${todayFileStamp()}.csv`, csv, 'text/csv;charset=utf-8;');
});

els.settingsForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const saved = await saveSettings({
      initialBankroll: els.cfgInitialBankroll.value,
      minBet: els.cfgMinBet.value,
      maxBet: els.cfgMaxBet.value,
      warningLossThreshold: els.cfgWarningLoss.value,
      sessionLossLimit: els.cfgLossLimit.value,
      sessionProfitTarget: els.cfgProfitTarget.value,
      maxBetsPerRound: els.cfgMaxBetsRound.value,
      consecutiveLossAlert: els.cfgConsecLoss.value,
      maxSessionMinutes: els.cfgMaxMinutes.value,
      balanceDropAlertPercent: els.cfgDropPct.value,
      autoPauseLossMinutes: els.cfgAutoPauseLoss?.value,
      autoPauseTargetMinutes: els.cfgAutoPauseTarget?.value,
      dailyLossLimit: els.cfgDailyLossLimit?.value,
      dailyProfitTarget: els.cfgDailyProfitTarget?.value
    });
    hydrateSettingsForm(saved);
    els.settingsFeedback.textContent = 'Configuração guardada.';
    els.settingsFeedback.className = 'feedback-text text-pos';
    await renderAll();
  } catch (err) {
    els.settingsFeedback.textContent = err.message;
    els.settingsFeedback.className = 'feedback-text text-neg';
  }
});

els.btnConfirmBalance.addEventListener('click', async () => {
  try {
    await confirmDetectedBalance();
    await renderAll();
  } catch (err) {
    alert(err.message);
  }
});

els.btnEditBalance.addEventListener('click', () => {
  const current = appState?.detectedBalance;
  els.manualBalanceInput.value = typeof current?.value === 'number' ? current.value : '';
  els.candidateList.innerHTML = '';

  const candidates = Array.isArray(current?.candidates) ? current.candidates : [];
  if (candidates.length > 0) {
    const hint = document.createElement('div');
    hint.className = 'meta-text';
    hint.textContent = 'Candidatos detectados na página:';
    els.candidateList.appendChild(hint);

    candidates.forEach((c) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'candidate-btn';
      btn.textContent = `${c.rawText} (${c.contextLabel || 'contexto geral'})`;
      btn.addEventListener('click', () => {
        els.manualBalanceInput.value = c.value;
      });
      els.candidateList.appendChild(btn);
    });
  }

  els.balanceModal.classList.remove('hidden');
});

els.btnCloseBalanceModal.addEventListener('click', () => {
  els.balanceModal.classList.add('hidden');
});

els.btnSaveManualBalance.addEventListener('click', async () => {
  try {
    await confirmDetectedBalance(els.manualBalanceInput.value);
    els.balanceModal.classList.add('hidden');
    await renderAll();
  } catch (err) {
    alert(err.message);
  }
});

function updateStakeCalculator() {
  if (!els.calcBankroll || !els.calcStake || !els.calcTarget) return;
  const bankroll = Math.max(1, Number(els.calcBankroll.value) || 0);
  const stake = Math.max(0.5, Number(els.calcStake.value) || 0);
  const target = Math.max(1.01, Number(els.calcTarget.value) || 2);
  const winProfit = Math.round(stake * (target - 1) * 100) / 100;
  const runway = stake > 0 ? Math.floor(bankroll / stake) : 0;
  const profitTarget = Number(appState?.settings?.sessionProfitTarget ?? 100);
  const winsToGoal = winProfit > 0 ? Math.ceil(profitTarget / winProfit) : 0;

  if (els.calcWinProfit) els.calcWinProfit.textContent = `+${formatMT(winProfit)}`;
  if (els.calcRunway) els.calcRunway.textContent = `${runway} rondas`;
  if (els.calcWinsToGoal) els.calcWinsToGoal.textContent = `${winsToGoal}`;
}

[els.calcBankroll, els.calcStake, els.calcTarget].forEach((input) => {
  if (input) input.addEventListener('input', updateStakeCalculator);
});

document.querySelectorAll('.calc-pct-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const pct = Number(btn.getAttribute('data-pct')) || 0.01;
    const bankroll = Math.max(1, Number(els.calcBankroll?.value) || 1000);
    if (els.calcStake) {
      els.calcStake.value = Math.max(1, Math.round(bankroll * pct * 100) / 100);
      updateStakeCalculator();
    }
  });
});

if (els.btnExportBackup) {
  els.btnExportBackup.addEventListener('click', async () => {
    try {
      const backup = await exportFullBackup();
      downloadFile(`aviator-risk-backup-${todayFileStamp()}.json`, JSON.stringify(backup, null, 2), 'application/json');
      if (els.backupFeedback) {
        els.backupFeedback.textContent = 'Backup exportado.';
        els.backupFeedback.className = 'feedback-text text-pos';
      }
    } catch (err) {
      if (els.backupFeedback) {
        els.backupFeedback.textContent = err.message;
        els.backupFeedback.className = 'feedback-text text-neg';
      }
    }
  });
}

if (els.btnImportBackup && els.importBackupInput) {
  els.btnImportBackup.addEventListener('click', () => els.importBackupInput.click());
  els.importBackupInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await importFullBackup(parsed);
      settingsHydrated = false;
      await renderAll();
      if (els.backupFeedback) {
        els.backupFeedback.textContent = `Restaurado: ${res.sessionsCount} sessões, ${res.roundsCount} rondas.`;
        els.backupFeedback.className = 'feedback-text text-pos';
      }
    } catch (err) {
      if (els.backupFeedback) {
        els.backupFeedback.textContent = err.message;
        els.backupFeedback.className = 'feedback-text text-neg';
      }
    } finally {
      els.importBackupInput.value = '';
    }
  });
}

if (els.platformFilterSelector) {
  els.platformFilterSelector.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    platformFilter = btn.dataset.platform || 'all';
    renderAll();
  });
}

els.btnForceScan.addEventListener('click', () => {
  chrome.tabs.query({
    url: [
      'https://premierbet.co.mz/*',
      'https://www.premierbet.co.mz/*',
      'https://elephantbet.co.mz/*',
      'https://www.elephantbet.co.mz/*'
    ]
  }, (tabs) => {
    if (tabs && tabs.length > 0) {
      chrome.tabs.sendMessage(tabs[0].id, { type: 'ARM_FORCE_SCAN' }, () => {
        void chrome.runtime.lastError;
        setTimeout(renderAll, 450);
      });
    } else {
      renderAll();
    }
  });
});

window.addEventListener('resize', () => {
  if (appState) renderCharts(appState);
});

onStorageChanged(() => {
  renderAll();
});

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function todayFileStamp() {
  return new Date().toISOString().slice(0, 10);
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

renderAll();
