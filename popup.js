// popup.js - Popup minimalista e claro do Aviator Risk Manager 2.0

import { getAllState, saveSettings, getStorage, setStorage, onStorageChanged, formatMT } from './services/storageService.js';
import { computeStatistics } from './services/statisticsService.js';
import { computeSessionMetrics, evaluateAlerts } from './services/riskManager.js';
import { startSession, endSession } from './services/sessionService.js';
import { getConnectionBadgeInfo, formatShortTime } from './components/cards.js';
import { getMultiplierColor } from './components/charts.js';

const els = {
  statusDot: document.getElementById('statusDot'),
  btnSoundToggle: document.getElementById('btnSoundToggle'),
  connBadge: document.getElementById('connBadge'),
  detectedBalance: document.getElementById('detectedBalance'),
  detectedMeta: document.getElementById('detectedMeta'),
  sessionPnL: document.getElementById('sessionPnL'),
  sessionStatus: document.getElementById('sessionStatus'),
  lossText: document.getElementById('lossText'),
  lossBar: document.getElementById('lossBar'),
  btnEditLoss: document.getElementById('btnEditLoss'),
  lossEditForm: document.getElementById('lossEditForm'),
  lossInput: document.getElementById('lossInput'),
  btnResetLossAuto: document.getElementById('btnResetLossAuto'),
  btnCancelLoss: document.getElementById('btnCancelLoss'),
  profitText: document.getElementById('profitText'),
  btnEditGoal: document.getElementById('btnEditGoal'),
  goalEditForm: document.getElementById('goalEditForm'),
  goalInput: document.getElementById('goalInput'),
  btnResetGoalAuto: document.getElementById('btnResetGoalAuto'),
  btnCancelGoal: document.getElementById('btnCancelGoal'),
  totalPlayedText: document.getElementById('totalPlayedText'),
  conservativeStakeText: document.getElementById('conservativeStakeText'),
  cooldownBanner: document.getElementById('cooldownBanner'),
  cooldownText: document.getElementById('cooldownText'),
  btnCancelCooldown: document.getElementById('btnCancelCooldown'),
  alertBanner: document.getElementById('alertBanner'),
  sessionStatusBanner: document.getElementById('sessionStatusBanner'),
  lastClosedBanner: document.getElementById('lastClosedBanner'),
  lastClosedText: document.getElementById('lastClosedText'),
  btnDismissClosed: document.getElementById('btnDismissClosed'),
  confettiCanvas: document.getElementById('confettiCanvas'),
  statSummary: document.getElementById('statSummary'),
  recentChips: document.getElementById('recentChips'),
  btnToggleSession: document.getElementById('btnToggleSession'),
  endTagPicker: document.getElementById('endTagPicker'),
  btnSkipEndTag: document.getElementById('btnSkipEndTag'),
  btnCooldown: document.getElementById('btnCooldown'),
  pausePicker: document.getElementById('pausePicker'),
  btnCancelPause: document.getElementById('btnCancelPause'),
  pauseCustomForm: document.getElementById('pauseCustomForm'),
  pauseMinutesInput: document.getElementById('pauseMinutesInput'),
  btnForceScan: document.getElementById('btnForceScan'),
  btnOpenDashboard: document.getElementById('btnOpenDashboard')
};

let currentState = null;
let cooldownTimerId = null;
let activePauseMinutes = 5;
let celebratedSessionId = null;
let lastSoundAlertKey = null;

function playAlertTone(kind = 'warning') {
  if (currentState?.settings?.soundEnabled === false) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const tones = kind === 'success'
      ? [523.25, 659.25]
      : kind === 'critical'
        ? [280, 220]
        : [440, 440];
    tones.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.06, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.12);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.13);
    });
    setTimeout(() => ctx.close().catch(() => {}), 500);
  } catch (_e) {
    // ignorar se AudioContext não estiver disponível
  }
}

function launchConfetti() {
  const canvas = els.confettiCanvas;
  if (!canvas) return;
  canvas.classList.remove('hidden');
  canvas.width = window.innerWidth || 320;
  canvas.height = window.innerHeight || 520;
  const ctx = canvas.getContext('2d');
  const colors = ['#22c55e', '#4ade80', '#facc15', '#f59e0b', '#38bdf8', '#f8fafc'];
  const pieces = Array.from({ length: 55 }, () => ({
    x: Math.random() * canvas.width,
    y: -10 - Math.random() * 80,
    w: 5 + Math.random() * 5,
    h: 4 + Math.random() * 5,
    vy: 2.2 + Math.random() * 3.0,
    vx: -1.4 + Math.random() * 2.8,
    rot: Math.random() * Math.PI * 2,
    vrot: -0.12 + Math.random() * 0.24,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));

  const start = Date.now();
  function frame() {
    const elapsed = Date.now() - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vrot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (elapsed < 2600) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.classList.add('hidden');
    }
  }
  requestAnimationFrame(frame);
}

async function updateCooldownUI() {
  const res = await getStorage(['arm_cooldown_until']);
  const until = Number(res.arm_cooldown_until || 0);
  const remainingMs = until - Date.now();

  if (remainingMs > 0) {
    const totalSec = Math.ceil(remainingMs / 1000);
    const hh = Math.floor(totalSec / 3600);
    const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    els.cooldownText.textContent = hh > 0
      ? `Pausa anti-impulso: ${hh}:${mm}:${ss}`
      : `Pausa anti-impulso: ${mm}:${ss}`;
    els.cooldownBanner.classList.remove('hidden');
    if (els.btnCancelCooldown) {
      els.btnCancelCooldown.classList.toggle('hidden', Boolean(currentState?.activeSession?.locked));
    }
    if (els.pausePicker) els.pausePicker.classList.add('hidden');
    els.btnCooldown.disabled = true;
    if (!cooldownTimerId) {
      cooldownTimerId = setInterval(updateCooldownUI, 1000);
    }
  } else {
    els.cooldownBanner.classList.add('hidden');
    els.btnCooldown.disabled = false;
    if (cooldownTimerId) {
      clearInterval(cooldownTimerId);
      cooldownTimerId = null;
    }
  }
}

async function render() {
  const state = await getAllState();
  currentState = state;
  const { settings, connection, detectedBalance, balanceHistory, rounds, activeSession, liveStakes } = state;

  // Estado do botão de som
  if (els.btnSoundToggle) {
    const soundOn = settings.soundEnabled !== false;
    els.btnSoundToggle.textContent = soundOn ? '🔊' : '🔇';
    els.btnSoundToggle.classList.toggle('muted-off', !soundOn);
    els.btnSoundToggle.title = soundOn ? 'Som dos alertas ligado (clique para silenciar)' : 'Som dos alertas silenciado (clique para activar)';
  }

  // Verificar em tempo real se existe uma aba ABERTA NO JOGO AVIATOR (PremierBet ou ElephantBet) e se o ping é recente (< 20s)
  const openTabs = await new Promise((resolve) => {
    chrome.tabs.query({
      url: [
        'https://premierbet.co.mz/*',
        'https://www.premierbet.co.mz/*',
        'https://elephantbet.co.mz/*',
        'https://www.elephantbet.co.mz/*'
      ]
    }, (tabs) => {
      void chrome.runtime.lastError;
      resolve(tabs || []);
    });
  });
  const aviatorTabs = openTabs.filter((t) => (t.url || '').toLowerCase().includes('aviator'));
  const primaryTab = aviatorTabs.find((t) => t.active) || aviatorTabs[0] || openTabs.find((t) => t.active) || openTabs[0] || null;
  const primaryUrl = (primaryTab?.url || '').toLowerCase();
  const activePlatform = primaryUrl.includes('elephantbet.co.mz')
    ? 'ElephantBet'
    : primaryUrl.includes('premierbet.co.mz')
      ? 'PremierBet'
      : (connection?.platform || null);

  const pingFresh = Boolean(connection?.lastPingAt && (Date.now() - new Date(connection.lastPingAt).getTime()) < 20000);
  let effectiveStatus = connection?.status || 'waiting';
  let effectiveMessage = connection?.message || 'Offline - abra o jogo Aviator';

  if (openTabs.length === 0) {
    effectiveStatus = 'no_data';
    effectiveMessage = 'Offline - abra PremierBet ou ElephantBet';
  } else if (aviatorTabs.length === 0) {
    effectiveStatus = 'no_data';
    effectiveMessage = activePlatform
      ? `Offline - abra o Aviator na ${activePlatform}`
      : 'Offline - abra o jogo Aviator';
  } else if (!pingFresh) {
    effectiveStatus = 'waiting';
    effectiveMessage = 'Offline - recarregue o Aviator (F5)';
  } else if (connection?.isLoggedOutHint) {
    effectiveStatus = 'no_data';
    effectiveMessage = activePlatform
      ? `Offline - inicie sessão na ${activePlatform}`
      : 'Offline - inicie sessão';
  }

  // Estado de ligação
  const effectiveConn = { ...connection, status: effectiveStatus, message: effectiveMessage };
  const badge = getConnectionBadgeInfo(effectiveConn);
  const shortLabels = {
    connected: activePlatform ? `Ligado · ${activePlatform}` : 'Ligado',
    waiting: 'Offline',
    no_data: 'Offline',
    error: 'Erro'
  };
  els.connBadge.textContent = shortLabels[effectiveStatus] || badge.label;
  els.connBadge.className = `badge ${badge.className}`;
  els.connBadge.title = effectiveMessage;
  els.statusDot.className = `dot ${effectiveStatus === 'connected' ? 'connected' : effectiveStatus === 'error' ? 'error' : ''}`;

  // Saldo real detectado + última variação automática
  const showLiveBalance = effectiveStatus === 'connected' && detectedBalance && typeof detectedBalance.value === 'number';
  if (showLiveBalance) {
    const cur = detectedBalance.currency || 'MZN';
    els.detectedBalance.textContent = formatMT(detectedBalance.value, cur);
    if (typeof detectedBalance.previousValue === 'number' && detectedBalance.previousValue !== detectedBalance.value) {
      const diff = Math.round((detectedBalance.value - detectedBalance.previousValue) * 100) / 100;
      const dSign = diff > 0 ? '+' : '';
      els.detectedMeta.textContent = `Última: ${dSign}${formatMT(diff, cur)}`;
      els.detectedMeta.className = `sub ${diff > 0 ? 'text-pos' : diff < 0 ? 'text-neg' : ''}`;
    } else {
      els.detectedMeta.textContent = `Actualizado ${formatShortTime(detectedBalance.updatedAt)}`;
      els.detectedMeta.className = 'sub';
    }
  } else {
    els.detectedBalance.textContent = '-';
    els.detectedMeta.textContent = effectiveMessage;
    els.detectedMeta.className = 'sub';
  }

  // Sessão (L/P) - usa apostas manuais se existirem, ou variação automática do Saldo Real
  const metrics = computeSessionMetrics(activeSession, settings);
  const hasLiveDelta = Boolean(
    activeSession?.active &&
    typeof activeSession.detectedBalanceStart === 'number' &&
    typeof detectedBalance?.value === 'number'
  );
  const liveDelta = hasLiveDelta
    ? Math.round((detectedBalance.value - activeSession.detectedBalanceStart) * 100) / 100
    : 0;
  const usingLiveDelta = metrics.betCount === 0 && hasLiveDelta;
  const displayPnL = usingLiveDelta ? liveDelta : metrics.netPnL;
  const displayLoss = usingLiveDelta
    ? (liveDelta < 0 ? Math.abs(liveDelta) : 0)
    : metrics.accumulatedLoss;
  const displayCurrency = usingLiveDelta ? (detectedBalance?.currency || 'MZN') : 'MT';

  const sign = displayPnL > 0 ? '+' : '';
  els.sessionPnL.textContent = `${sign}${formatMT(displayPnL, displayCurrency)}`;
  els.sessionPnL.className = `val-main ${displayPnL > 0 ? 'text-pos' : displayPnL < 0 ? 'text-neg' : ''}`;

  if (activeSession?.active) {
    const locked = activeSession.locked || displayLoss >= settings.sessionLossLimit;
    const maxMin = Number(settings.maxSessionMinutes || 60);
    const todayStr = new Date().toISOString().slice(0, 10);
    const pastTodayMin = (state.sessions || [])
      .filter((s) => (s.startedAt || '').slice(0, 10) === todayStr)
      .reduce((acc, s) => acc + (Number(s.summary?.durationMinutes) || 0), 0);
    const dailyTotalMin = pastTodayMin + metrics.elapsedMinutes;
    const fmtDur = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m` : `${m}m`);
    els.sessionStatus.textContent = locked
      ? 'Limite atingido'
      : `Hoje: ${fmtDur(dailyTotalMin)} (${metrics.elapsedMinutes}/${maxMin}m)`;
    els.sessionStatus.className = `sub ${locked ? 'text-neg' : dailyTotalMin >= 120 ? 'text-neg' : 'text-pos'}`;
    els.btnToggleSession.textContent = 'Terminar';
    els.btnToggleSession.className = 'btn btn-danger';
  } else {
    const todayStr = new Date().toISOString().slice(0, 10);
    const pastTodayMin = (state.sessions || [])
      .filter((s) => (s.startedAt || '').slice(0, 10) === todayStr)
      .reduce((acc, s) => acc + (Number(s.summary?.durationMinutes) || 0), 0);
    const fmtDur = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}m` : `${m}m`);
    els.sessionStatus.textContent = pastTodayMin > 0 ? `Inactiva • Hoje: ${fmtDur(pastTodayMin)}` : 'Inactiva';
    els.sessionStatus.className = 'sub';
    els.btnToggleSession.textContent = 'Iniciar';
    els.btnToggleSession.className = 'btn btn-secondary';
  }

  // Barra limite de perda + Meta (Stop-Win) com moeda consistente
  const ratio = Math.min(100, (displayLoss / Math.max(1, settings.sessionLossLimit)) * 100);
  els.lossText.textContent = `${displayLoss.toFixed(0)} / ${settings.sessionLossLimit} ${displayCurrency}`;
  els.lossBar.style.width = `${ratio}%`;
  els.lossBar.className = 'bar-fill';
  if (displayLoss >= settings.sessionLossLimit) {
    els.lossBar.classList.add('critical');
  } else if (displayLoss >= settings.warningLossThreshold) {
    els.lossBar.classList.add('warning');
  }

  const profitTarget = Number(settings.sessionProfitTarget ?? 100);
  const currentProfit = displayPnL > 0 ? displayPnL : 0;
  els.profitText.textContent = `${currentProfit.toFixed(0)} / ${profitTarget} ${displayCurrency}`;
  els.profitText.className = `mono ${currentProfit >= profitTarget ? 'text-pos' : currentProfit > 0 ? 'text-pos' : ''}`;

  const totalPlayed = metrics.betCount > 0
    ? metrics.totalStaked
    : (Number(activeSession?.liveTotalPlayed) || 0);
  els.totalPlayedText.textContent = formatMT(totalPlayed, displayCurrency);

  // Referência conservadora baseada apenas no saldo real (0,5% e 1% da banca)
  const stakeBase = (typeof detectedBalance?.value === 'number' && detectedBalance.value > 0)
    ? detectedBalance.value
    : null;
  if (stakeBase !== null) {
    const ultra = Math.round(stakeBase * 0.005 * 100) / 100;
    const cons = Math.round(stakeBase * 0.01 * 100) / 100;
    els.conservativeStakeText.textContent = `${ultra.toFixed(2)} – ${cons.toFixed(2)} ${displayCurrency}`;
  } else {
    els.conservativeStakeText.textContent = '-';
  }

  // Alerta (só aparece quando há um alerta real)
  const effectiveMetrics = usingLiveDelta
    ? { ...metrics, netPnL: displayPnL, accumulatedLoss: displayLoss }
    : metrics;
  const { alerts } = evaluateAlerts({
    session: activeSession,
    metrics: effectiveMetrics,
    settings,
    detectedBalance: effectiveStatus === 'connected' ? detectedBalance : null,
    balanceHistory,
    liveStakes: effectiveStatus === 'connected' ? liveStakes : null
  });

  // Alertas de tempo diário acumulado, limite diário e meta diária
  const todayStr = new Date().toISOString().slice(0, 10);
  const pastTodaySessions = (state.sessions || []).filter((s) => (s.startedAt || '').slice(0, 10) === todayStr);
  const pastTodayPnL = pastTodaySessions.reduce((acc, s) => acc + (Number(s.summary?.netPnL) || 0), 0);
  const dailyNetPnL = Math.round((pastTodayPnL + (activeSession?.active ? displayPnL : 0)) * 100) / 100;
  const dailyLossLimit = Number(settings.dailyLossLimit ?? 0);
  const dailyProfitTarget = Number(settings.dailyProfitTarget ?? 0);
  const dailyLossReached = dailyLossLimit > 0 && dailyNetPnL <= -dailyLossLimit;
  const dailyProfitReached = dailyProfitTarget > 0 && dailyNetPnL >= dailyProfitTarget;

  if (dailyLossReached) {
    alerts.push({
      id: 'daily_loss_limit',
      severity: 'critical',
      suggestedPauseMinutes: 60,
      title: `Limite diário atingido (${formatMT(dailyNetPnL, displayCurrency)})`,
      message: `As perdas acumuladas hoje atingiram o limite diário de ${formatMT(dailyLossLimit, displayCurrency)}. Pare por hoje.`
    });
  } else if (dailyProfitReached) {
    alerts.push({
      id: 'daily_profit_target',
      severity: 'success',
      suggestedPauseMinutes: 30,
      title: `Meta diária atingida (+${formatMT(dailyNetPnL, displayCurrency)})`,
      message: `Atingiu a meta de lucro do dia (${formatMT(dailyProfitTarget, displayCurrency)}). Proteja os ganhos e encerre por hoje.`
    });
  }

  if (activeSession?.active) {
    const pastTodayMin = pastTodaySessions
      .reduce((acc, s) => acc + (Number(s.summary?.durationMinutes) || 0), 0);
    const dailyTotalMin = pastTodayMin + metrics.elapsedMinutes;
    if (dailyTotalMin >= 180) {
      alerts.push({
        id: 'daily_time_3h',
        severity: 'critical',
        suggestedPauseMinutes: 60,
        title: `Já jogou ${Math.floor(dailyTotalMin / 60)}h hoje - encerre por hoje`,
        message: 'Tempo diário elevado. Descansar é essencial para o seu bem-estar e banca.'
      });
    } else if (dailyTotalMin >= 120) {
      alerts.push({
        id: 'daily_time_2h',
        severity: 'critical',
        suggestedPauseMinutes: 60,
        title: 'Já jogou 2h hoje - faça uma pausa de 1 hora',
        message: 'Descanse um pouco antes de voltar a decidir sobre a sua banca.'
      });
    } else if (dailyTotalMin >= 60) {
      alerts.push({
        id: 'daily_time_1h',
        severity: 'warning',
        suggestedPauseMinutes: 15,
        title: 'Já jogou 1h hoje - pause 15 minutos',
        message: 'Uma pequena pausa ajuda a manter a calma e evitar decisões por impulso.'
      });
    }
  }
  if (alerts.length > 0) {
    const top = alerts.find((a) => a.severity === 'critical') || alerts[0];
    els.alertBanner.textContent = top.title;
    const sevClass = top.severity === 'critical' ? 'critical' : top.severity === 'success' ? 'success' : 'warning';
    els.alertBanner.className = `alert ${sevClass}`;
    activePauseMinutes = Number(top.suggestedPauseMinutes) || 5;
    els.btnCooldown.textContent = activePauseMinutes >= 60
      ? `Parar ${Math.round(activePauseMinutes / 60)}h`
      : `Pausa ${activePauseMinutes}m`;

    const soundKey = `${activeSession?.id || 'idle'}_${top.id}`;
    if (lastSoundAlertKey !== soundKey) {
      lastSoundAlertKey = soundKey;
      playAlertTone(sevClass);
    }
  } else {
    els.alertBanner.className = 'alert hidden';
    activePauseMinutes = 5;
    els.btnCooldown.textContent = 'Pausa 5m';
  }

  // Mensagem clara em baixo: offline / limite diário / sem saldo / a ganhar / no prejuízo / equilibrado
  if (effectiveStatus !== 'connected') {
    els.sessionStatusBanner.textContent = effectiveMessage;
    els.sessionStatusBanner.className = 'status-msg neutral';
  } else if (dailyLossReached) {
    els.sessionStatusBanner.textContent = `Limite diário atingido (${formatMT(dailyNetPnL, displayCurrency)}) - pare por hoje.`;
    els.sessionStatusBanner.className = 'status-msg loss-high';
  } else if (dailyProfitReached) {
    els.sessionStatusBanner.textContent = `Meta diária atingida (+${formatMT(dailyNetPnL, displayCurrency)}) - proteja o lucro!`;
    els.sessionStatusBanner.className = 'status-msg profit';
  } else if (detectedBalance && typeof detectedBalance.value === 'number' && detectedBalance.value <= 0) {
    els.sessionStatusBanner.textContent = 'Sem saldo disponível - evite depositar por impulso.';
    els.sessionStatusBanner.className = 'status-msg loss-high';
  } else if (!activeSession?.active) {
    els.sessionStatusBanner.textContent = 'Inicie uma sessão para acompanhar ganhos e perdas.';
    els.sessionStatusBanner.className = 'status-msg neutral';
  } else if (displayLoss >= settings.sessionLossLimit) {
    els.sessionStatusBanner.textContent = `Limite atingido (${formatMT(displayPnL, displayCurrency)}) - pare a sessão.`;
    els.sessionStatusBanner.className = 'status-msg loss-high';
  } else if (displayLoss >= settings.warningLossThreshold) {
    els.sessionStatusBanner.textContent = `Atenção: no prejuízo (${formatMT(displayPnL, displayCurrency)}) - perto do limite.`;
    els.sessionStatusBanner.className = 'status-msg loss-high';
  } else if (displayPnL < 0) {
    els.sessionStatusBanner.textContent = `Está no prejuízo (${formatMT(displayPnL, displayCurrency)}) - mantenha o controlo.`;
    els.sessionStatusBanner.className = 'status-msg loss';
  } else if (displayPnL >= profitTarget || activeSession?.profitTargetReachedAt) {
    const playsAfter = Number(activeSession?.playsAfterTarget || 0);
    const left = Math.max(0, 2 - playsAfter);
    const targetPauseMin = Number(settings.autoPauseTargetMinutes ?? 15);
    els.sessionStatusBanner.textContent = activeSession?.autoPauseTriggeredForTarget
      ? `Meta atingida! Pausa de ${targetPauseMin}m activada para proteger o lucro.`
      : `Meta atingida! Clique em Terminar (${left} jogada(s) até pausa auto).`;
    els.sessionStatusBanner.className = 'status-msg profit';
    if (activeSession?.id && celebratedSessionId !== activeSession.id) {
      celebratedSessionId = activeSession.id;
      launchConfetti();
    }
  } else if (displayPnL > 0) {
    els.sessionStatusBanner.textContent = `Está em lucro (+${formatMT(displayPnL, displayCurrency)}) - proteja os ganhos.`;
    els.sessionStatusBanner.className = 'status-msg profit';
  } else {
    els.sessionStatusBanner.textContent = `Sessão equilibrada (${formatMT(0, displayCurrency)}).`;
    els.sessionStatusBanner.className = 'status-msg neutral';
  }

  updateCooldownUI();

  // Últimas 8 rondas + média
  const stats = computeStatistics(rounds, settings.analysisWindow);
  els.statSummary.textContent = stats.total ? `Média ${stats.average.toFixed(2)}x` : 'Média -';

  els.recentChips.innerHTML = '';
  const recent = (rounds || []).slice(-8).reverse();
  if (recent.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'muted';
    empty.textContent = 'Sem rondas';
    els.recentChips.appendChild(empty);
  } else {
    for (const r of recent) {
      const chip = document.createElement('span');
      chip.className = 'mult-chip';
      const color = getMultiplierColor(r.value);
      chip.style.borderColor = color;
      chip.style.color = color;
      chip.textContent = `${r.value.toFixed(2)}x`;
      els.recentChips.appendChild(chip);
    }
  }
}

if (els.btnSoundToggle) {
  els.btnSoundToggle.addEventListener('click', async () => {
    const nextSound = currentState?.settings?.soundEnabled === false;
    await saveSettings({ soundEnabled: nextSound });
    await render();
  });
}

if (els.btnEditLoss) {
  els.btnEditLoss.addEventListener('click', () => {
    els.lossInput.value = currentState?.settings?.sessionLossLimit ?? 100;
    els.lossEditForm.classList.remove('hidden');
    els.lossInput.focus();
    els.lossInput.select();
  });
}

if (els.btnCancelLoss) {
  els.btnCancelLoss.addEventListener('click', () => {
    els.lossEditForm.classList.add('hidden');
  });
}

if (els.btnResetLossAuto) {
  els.btnResetLossAuto.addEventListener('click', async () => {
    const bal = currentState?.activeSession?.active && typeof currentState.activeSession.detectedBalanceStart === 'number'
      ? currentState.activeSession.detectedBalanceStart
      : currentState?.detectedBalance?.value;
    const lossLim = typeof bal === 'number' && bal > 0 ? Math.max(1, Math.round(bal * 0.1)) : 100;
    const warnLim = typeof bal === 'number' && bal > 0 ? Math.max(1, Math.round(bal * 0.05)) : 50;
    await saveSettings({ sessionLossLimit: lossLim, warningLossThreshold: warnLim, autoLossLimit: true });
    els.lossEditForm.classList.add('hidden');
    await render();
  });
}

if (els.lossEditForm) {
  els.lossEditForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const val = Number(els.lossInput.value);
    if (!Number.isFinite(val) || val < 1) return;
    await saveSettings({
      sessionLossLimit: val,
      warningLossThreshold: Math.max(1, Math.round(val * 0.5)),
      autoLossLimit: false
    });
    els.lossEditForm.classList.add('hidden');
    await render();
  });
}

els.btnEditGoal.addEventListener('click', () => {
  els.goalInput.value = currentState?.settings?.sessionProfitTarget ?? 100;
  els.goalEditForm.classList.remove('hidden');
  els.goalInput.focus();
  els.goalInput.select();
});

els.btnCancelGoal.addEventListener('click', () => {
  els.goalEditForm.classList.add('hidden');
});

els.btnResetGoalAuto.addEventListener('click', async () => {
  const bal = currentState?.activeSession?.active && typeof currentState.activeSession.detectedBalanceStart === 'number'
    ? currentState.activeSession.detectedBalanceStart
    : currentState?.detectedBalance?.value;
  const target = typeof bal === 'number' && bal > 0 ? Math.max(1, Math.round(bal * 0.5)) : 100;
  await saveSettings({ sessionProfitTarget: target, autoProfitTarget: true });
  els.goalEditForm.classList.add('hidden');
  await render();
});

els.goalEditForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const val = Number(els.goalInput.value);
  if (!Number.isFinite(val) || val < 1) return;
  await saveSettings({ sessionProfitTarget: val, autoProfitTarget: false });
  els.goalEditForm.classList.add('hidden');
  await render();
});

async function activatePause(minutes) {
  const mins = Math.max(1, Math.min(240, Math.round(Number(minutes) || 5)));
  const until = Date.now() + mins * 60 * 1000;
  if (els.pausePicker) els.pausePicker.classList.add('hidden');
  await setStorage({ arm_cooldown_until: until });
  await updateCooldownUI();
}

els.btnCooldown.addEventListener('click', () => {
  if (!els.pausePicker) return;
  const willOpen = els.pausePicker.classList.contains('hidden');
  els.pausePicker.classList.toggle('hidden');
  if (willOpen && els.pauseMinutesInput) {
    els.pauseMinutesInput.value = activePauseMinutes;
  }
});

if (els.btnCancelCooldown) {
  els.btnCancelCooldown.addEventListener('click', async () => {
    if (currentState?.activeSession?.locked) return;
    await setStorage({ arm_cooldown_until: 0 });
    await updateCooldownUI();
  });
}

if (els.btnCancelPause) {
  els.btnCancelPause.addEventListener('click', () => {
    els.pausePicker.classList.add('hidden');
  });
}

document.querySelectorAll('.pause-preset[data-minutes]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mins = Number(btn.getAttribute('data-minutes'));
    activatePause(mins);
  });
});

if (els.pauseCustomForm) {
  els.pauseCustomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const mins = Number(els.pauseMinutesInput.value);
    if (!Number.isFinite(mins) || mins < 1) return;
    activatePause(mins);
  });
}

els.btnOpenDashboard.addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'ARM_OPEN_DASHBOARD' });
});

els.btnDismissClosed.addEventListener('click', () => {
  els.lastClosedBanner.classList.add('hidden');
});

async function finalizeEndSession(tag = '') {
  try {
    if (els.endTagPicker) els.endTagPicker.classList.add('hidden');
    const archived = await endSession('', tag);
    const sum = archived?.summary || {};
    const pnl = Number(sum.netPnL ?? 0);
    const cur = currentState?.detectedBalance?.currency || 'MZN';
    if (pnl > 0) {
      els.lastClosedText.textContent = `Parabéns! Saiu com +${formatMT(pnl, cur)} de lucro.`;
      els.lastClosedBanner.className = 'summary-toast profit';
      launchConfetti();
    } else if (pnl < 0) {
      els.lastClosedText.textContent = `Sessão encerrada com ${formatMT(pnl, cur)}.`;
      els.lastClosedBanner.className = 'summary-toast loss';
    } else {
      els.lastClosedText.textContent = `Sessão encerrada equilibrada (${formatMT(0, cur)}).`;
      els.lastClosedBanner.className = 'summary-toast';
    }
    await render();
  } catch (err) {
    alert(err.message);
  }
}

document.querySelectorAll('.end-tag-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tag = btn.getAttribute('data-tag') || '';
    finalizeEndSession(tag);
  });
});

if (els.btnSkipEndTag) {
  els.btnSkipEndTag.addEventListener('click', () => finalizeEndSession(''));
}

els.btnToggleSession.addEventListener('click', async () => {
  try {
    if (currentState?.activeSession?.active) {
      if (els.endTagPicker) {
        els.endTagPicker.classList.toggle('hidden');
        return;
      }
      await finalizeEndSession('');
    } else {
      if (els.endTagPicker) els.endTagPicker.classList.add('hidden');
      els.lastClosedBanner.classList.add('hidden');
      celebratedSessionId = null;
      await startSession();
      await render();
    }
  } catch (err) {
    alert(err.message);
  }
});

els.btnForceScan.addEventListener('click', async () => {
  // No refresh, recalcular automaticamente 50% (Meta) e 10% (Limite de Perda) a partir da banca actual
  await saveSettings({ autoProfitTarget: true, autoLossLimit: true });
  chrome.storage.local.remove(['arm_detected_balance'], () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs && tabs.length > 0) {
        chrome.tabs.sendMessage(tabs[0].id, { type: 'ARM_FORCE_SCAN' }, () => {
          void chrome.runtime.lastError;
          setTimeout(render, 450);
        });
      } else {
        render();
      }
    });
  });
});

onStorageChanged(() => render());
setInterval(render, 5000);
render();
