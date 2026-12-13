// Service Worker (Manifest V3) - Aviator Risk Manager 2.0
// Funde leituras do frame principal (PremierBet / ElephantBet) e do frame do jogo Aviator.

const FRAME_TTL_MS = 25000;
const SUPPORTED_TAB_URLS = [
  'https://premierbet.co.mz/*',
  'https://www.premierbet.co.mz/*',
  'https://elephantbet.co.mz/*',
  'https://www.elephantbet.co.mz/*'
];

function detectPlatformFromUrl(url) {
  const lower = String(url || '').toLowerCase();
  if (lower.includes('elephantbet.co.mz')) return 'ElephantBet';
  if (lower.includes('premierbet.co.mz')) return 'PremierBet';
  return null;
}

// Abrir o Painel Lateral fixo ao clicar no ícone da extensão
if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(async (details) => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }

  const existing = await chrome.storage.local.get(['arm_settings', 'arm_connection']);
  if (!existing.arm_settings) {
    await chrome.storage.local.set({
      arm_settings: {
        initialBankroll: 1000,
        minBet: 10,
        maxBet: 25,
        maxBetsPerRound: 1,
        sessionLossLimit: 100,
        sessionProfitTarget: 100,
        warningLossThreshold: 50,
        consecutiveLossAlert: 3,
        maxSessionMinutes: 60,
        balanceDropAlertPercent: 10,
        analysisWindow: 50,
        autoPauseLossMinutes: 30,
        autoPauseTargetMinutes: 15,
        dailyLossLimit: 0,
        dailyProfitTarget: 0,
        soundEnabled: true
      }
    });
  }

  // Só limpar ligação/saldo numa instalação nova; em actualizações preservar os dados reais
  if (details.reason === 'install' || !existing.arm_connection) {
    await chrome.storage.local.set({
      arm_connection: {
        status: 'waiting',
        message: 'Recarregue a aba do Aviator (F5)',
        url: null,
        lastPingAt: null,
        lastGameFrameAt: null,
        iframeStatus: 'unknown',
        limitations: []
      }
    });
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return false;

  if (message.type === 'ARM_CONTENT_UPDATE') {
    handleContentUpdate(message.payload, sender)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (message.type === 'ARM_OPEN_DASHBOARD') {
    const dashboardUrl = chrome.runtime.getURL('dashboard/dashboard.html');
    chrome.tabs.query({ url: dashboardUrl }, (tabs) => {
      if (tabs && tabs.length > 0) {
        chrome.tabs.update(tabs[0].id, { active: true });
        if (tabs[0].windowId !== undefined) {
          chrome.windows.update(tabs[0].windowId, { focused: true });
        }
      } else {
        chrome.tabs.create({ url: dashboardUrl });
      }
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});

// Quando o utilizador fecha a aba do Aviator, actualizar imediatamente para Offline
chrome.tabs.onRemoved.addListener(async () => {
  try {
    const tabs = await chrome.tabs.query({
      url: SUPPORTED_TAB_URLS
    });
    const hasAviatorTab = (tabs || []).some((t) => (t.url || '').toLowerCase().includes('aviator'));
    if (!hasAviatorTab) {
      await chrome.storage.local.set({
        arm_connection: {
          status: 'no_data',
          message: 'Offline - abra o jogo Aviator',
          platform: null,
          url: null,
          tabId: null,
          isAviatorPage: false,
          isLoggedOutHint: false,
          iframeStatus: 'none',
          limitations: [],
          lastPingAt: null,
          lastGameFrameAt: null
        }
      });
    }
  } catch (_e) {
    // ignorar
  }
});

async function handleContentUpdate(payload, sender) {
  const now = new Date().toISOString();
  const senderUrl = (sender?.url || '').toLowerCase();
  const isGameFrame = Boolean(
    payload?.isGameFrame ||
    senderUrl.includes('aviator.studio') ||
    senderUrl.includes('spribegaming.com') ||
    senderUrl.includes('spribe.io')
  );
  const tabUrl = sender?.tab?.url || payload?.url || null;

  const data = await chrome.storage.local.get([
    'arm_detected_balance',
    'arm_rounds',
    'arm_balance_history',
    'arm_connection',
    'arm_active_session',
    'arm_settings'
  ]);

  const updates = {};
  const prevBalance = data.arm_detected_balance || null;
  const prevConn = data.arm_connection || {};
  const platform = detectPlatformFromUrl(tabUrl) || payload?.platform || prevConn?.platform || null;
  const platformSwitched = Boolean(prevConn?.platform && platform && prevConn.platform !== platform);

  if (platformSwitched) {
    updates.arm_rounds = [];
    updates.arm_balance_history = [];
  }

  const incomingBalance = payload?.balance;
  const hasIncomingBalance = Boolean(incomingBalance && typeof incomingBalance.value === 'number' && Number.isFinite(incomingBalance.value));
  const hasIncomingRounds = Array.isArray(payload?.rounds) && payload.rounds.length > 0;

  // Não deixar o frame principal (sem saldo visível) sobrescrever um saldo recente do frame do jogo
  const lastSeenRef = prevBalance?.lastSeenAt || prevBalance?.updatedAt;
  const prevBalanceFresh = !platformSwitched && lastSeenRef && (Date.now() - new Date(lastSeenRef).getTime()) < FRAME_TTL_MS;

  if (hasIncomingBalance) {
    const changed = platformSwitched || !prevBalance || prevBalance.value !== incomingBalance.value;
    updates.arm_detected_balance = {
      value: incomingBalance.value,
      currency: incomingBalance.currency || 'MZN',
      rawText: incomingBalance.rawText || '',
      confidence: incomingBalance.confidence || 'high',
      contextLabel: incomingBalance.contextLabel || (isGameFrame ? (platform ? `Aviator · ${platform}` : 'Aviator') : (platform || 'Casa de apostas')),
      confirmed: prevBalance && !changed ? Boolean(prevBalance.confirmed) : false,
      source: isGameFrame ? 'aviator_frame' : 'detected',
      detectedAt: prevBalance?.detectedAt || now,
      updatedAt: changed ? now : (prevBalance?.updatedAt || now),
      lastSeenAt: now,
      previousValue: changed && prevBalance ? prevBalance.value : (prevBalance?.previousValue ?? null),
      candidates: Array.isArray(incomingBalance.candidates) ? incomingBalance.candidates.slice(0, 5) : []
    };

    if (changed) {
      const hist = (!platformSwitched && Array.isArray(data.arm_balance_history)) ? data.arm_balance_history : [];
      hist.push({
        value: incomingBalance.value,
        currency: incomingBalance.currency || 'MZN',
        at: now,
        source: isGameFrame ? 'aviator_frame' : 'detected'
      });
      updates.arm_balance_history = hist.slice(-200);
    }

    // Actualizar referência e sequência automática de perdas/vitórias pelo saldo real
    const activeSession = data.arm_active_session;
    if (activeSession?.active) {
      const nextSession = { ...activeSession };
      let sessionDirty = false;

      if (typeof nextSession.detectedBalanceStart !== 'number') {
        nextSession.detectedBalanceStart = incomingBalance.value;
        sessionDirty = true;
      }

      if (!platformSwitched && changed && prevBalance && typeof prevBalance.value === 'number') {
        if (incomingBalance.value < prevBalance.value) {
          const dropAmount = Math.round((prevBalance.value - incomingBalance.value) * 100) / 100;
          const streak = (Number(nextSession.liveLossStreak) || 0) + 1;
          nextSession.liveLossStreak = streak;
          nextSession.liveMaxLossStreak = Math.max(Number(nextSession.liveMaxLossStreak) || 0, streak);
          nextSession.liveLossCount = (Number(nextSession.liveLossCount) || 0) + 1;
          nextSession.liveTotalPlayed = Math.round(((Number(nextSession.liveTotalPlayed) || 0) + dropAmount) * 100) / 100;
          const prevDrops = Array.isArray(nextSession.recentDrops) ? nextSession.recentDrops : [];
          nextSession.recentDrops = [...prevDrops, { at: now, amount: dropAmount }].slice(-12);
          sessionDirty = true;
        } else if (incomingBalance.value > prevBalance.value) {
          const gainAmount = Math.round((incomingBalance.value - prevBalance.value) * 100) / 100;
          nextSession.liveLossStreak = 0;
          nextSession.liveWinCount = (Number(nextSession.liveWinCount) || 0) + 1;
          nextSession.liveTotalWon = Math.round(((Number(nextSession.liveTotalWon) || 0) + gainAmount) * 100) / 100;
          sessionDirty = true;
        }
      }

      // Activar pausa anti-impulso automaticamente 1x por sessão ao atingir o limite de perda
      const startRef = nextSession.detectedBalanceStart;
      const lossLimit = Number(data.arm_settings?.sessionLossLimit ?? 100);
      const lossPauseMin = Math.max(1, Number(data.arm_settings?.autoPauseLossMinutes ?? 30));
      if (
        typeof startRef === 'number' &&
        lossLimit > 0 &&
        (startRef - incomingBalance.value) >= lossLimit &&
        !nextSession.autoPauseTriggeredForLimit
      ) {
        nextSession.autoPauseTriggeredForLimit = true;
        nextSession.locked = true;
        updates.arm_cooldown_until = Date.now() + lossPauseMin * 60 * 1000;
        sessionDirty = true;
      }

      // Protecção Stop-Win: aviso ao atingir a meta + pausa automática após 2 jogadas sem encerrar
      const profitTarget = Number(data.arm_settings?.sessionProfitTarget ?? 100);
      const targetPauseMin = Math.max(1, Number(data.arm_settings?.autoPauseTargetMinutes ?? 15));
      if (typeof startRef === 'number' && profitTarget > 0) {
        const livePnL = incomingBalance.value - startRef;
        if (!nextSession.profitTargetReachedAt && livePnL >= profitTarget) {
          nextSession.profitTargetReachedAt = now;
          nextSession.playsAfterTarget = 0;
          sessionDirty = true;
        } else if (
          changed &&
          nextSession.profitTargetReachedAt &&
          !nextSession.autoPauseTriggeredForTarget
        ) {
          const plays = (Number(nextSession.playsAfterTarget) || 0) + 1;
          nextSession.playsAfterTarget = plays;
          if (plays >= 2) {
            nextSession.autoPauseTriggeredForTarget = true;
            updates.arm_cooldown_until = Date.now() + targetPauseMin * 60 * 1000;
          }
          sessionDirty = true;
        }
      }

      if (sessionDirty) {
        updates.arm_active_session = nextSession;
      }
    }

    // Padrão automático: Meta = 50% da banca actual | Limite de Perda = 10% (aviso 5%)
    // Respeita sempre qualquer alteração manual feita pelo utilizador (autoProfitTarget/autoLossLimit = false)
    const curSettings = data.arm_settings || {};
    const autoBase = (activeSession?.active && typeof (updates.arm_active_session?.detectedBalanceStart ?? activeSession.detectedBalanceStart) === 'number')
      ? (updates.arm_active_session?.detectedBalanceStart ?? activeSession.detectedBalanceStart)
      : incomingBalance.value;

    if (autoBase > 0) {
      const nextSettings = { ...curSettings };
      let settingsDirty = false;
      const autoProfitEnabled = curSettings.autoProfitTarget !== false;
      const autoLossEnabled = curSettings.autoLossLimit !== false;

      if (autoProfitEnabled) {
        const target = Math.max(1, Math.round(autoBase * 0.5));
        if (nextSettings.sessionProfitTarget !== target) {
          nextSettings.sessionProfitTarget = target;
          nextSettings.autoProfitTarget = true;
          settingsDirty = true;
        }
      }
      if (autoLossEnabled) {
        const lossLim = Math.max(1, Math.round(autoBase * 0.1));
        const warnLim = Math.max(1, Math.round(autoBase * 0.05));
        if (nextSettings.sessionLossLimit !== lossLim || nextSettings.warningLossThreshold !== warnLim) {
          nextSettings.sessionLossLimit = lossLim;
          nextSettings.warningLossThreshold = warnLim;
          nextSettings.autoLossLimit = true;
          settingsDirty = true;
        }
      }
      if (settingsDirty) {
        updates.arm_settings = nextSettings;
      }
    }
  } else if (platformSwitched || !prevBalance || (!isGameFrame && !prevBalanceFresh)) {
    updates.arm_detected_balance = {
      value: platformSwitched ? null : (prevBalance?.value ?? null),
      currency: platformSwitched ? 'MZN' : (prevBalance?.currency || 'MZN'),
      rawText: platformSwitched ? '' : (prevBalance?.rawText || ''),
      confidence: (!platformSwitched && prevBalance?.value != null) ? prevBalance.confidence : 'none',
      confirmed: platformSwitched ? false : Boolean(prevBalance?.confirmed),
      source: platformSwitched ? 'none' : (prevBalance?.source || 'none'),
      detectedAt: platformSwitched ? null : (prevBalance?.detectedAt || null),
      updatedAt: platformSwitched ? now : (prevBalance?.updatedAt || now),
      candidates: Array.isArray(incomingBalance?.candidates) ? incomingBalance.candidates.slice(0, 5) : [],
      error: platformSwitched ? 'Troca de plataforma - a aguardar leitura.' : (incomingBalance?.reason || 'Saldo não detectado.')
    };
  }

  // Guardar valores actuais dos campos de aposta (apenas leitura, sem bloquear botões)
  if (isGameFrame && payload?.stakes && typeof payload.stakes.maxStake === 'number') {
    updates.arm_live_stakes = {
      values: Array.isArray(payload.stakes.values) ? payload.stakes.values : [],
      maxStake: payload.stakes.maxStake,
      updatedAt: now
    };
  }

  // Guardar novos multiplicadores com deduplicação exacta por sobreposição de sequência
  if (hasIncomingRounds) {
    const existingRounds = (!platformSwitched && Array.isArray(data.arm_rounds)) ? data.arm_rounds : [];
    const validIncoming = payload.rounds
      .map((item) => ({
        value: Number(Number(item.value).toFixed(2)),
        detectedAt: item.detectedAt || now,
        context: item.context || (isGameFrame ? 'Aviator' : 'DOM'),
        dedupeKey: item.dedupeKey || ''
      }))
      .filter((item) => Number.isFinite(item.value) && item.value >= 1 && item.value <= 100000);

    if (validIncoming.length > 0) {
      let toAppend = [];

      if (isGameFrame) {
        // Os itens do frame Aviator chegam ordenados do mais antigo -> mais recente.
        // Procuramos a maior sobreposição entre o fim do histórico guardado e o início da nova faixa.
        const maxLook = Math.min(existingRounds.length, validIncoming.length, 40);
        const existingVals = existingRounds.slice(-maxLook).map((r) => r.value.toFixed(2));
        const incomingVals = validIncoming.map((r) => r.value.toFixed(2));

        let overlap = 0;
        for (let k = maxLook; k >= 1; k--) {
          let match = true;
          for (let i = 0; i < k; i++) {
            if (existingVals[existingVals.length - k + i] !== incomingVals[i]) {
              match = false;
              break;
            }
          }
          if (match) {
            overlap = k;
            break;
          }
        }

        // Verificar se a nova leitura é exactamente igual ao fim do histórico (sem novidades)
        const incomingKey = incomingVals.join('|');
        const tailKey = existingRounds.slice(-incomingVals.length).map((r) => r.value.toFixed(2)).join('|');
        if (incomingKey !== tailKey) {
          toAppend = validIncoming.slice(overlap);
        }
      } else {
        const seenKeys = new Set(existingRounds.map((r) => r.dedupeKey).filter(Boolean));
        toAppend = validIncoming.filter((item) => {
          const key = item.dedupeKey || `${item.value.toFixed(2)}_${now}`;
          if (seenKeys.has(key)) return false;
          seenKeys.add(key);
          item.dedupeKey = key;
          return true;
        });
      }

      if (toAppend.length > 0) {
        const added = toAppend.map((item, idx) => ({
          id: `rnd_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          value: item.value,
          detectedAt: item.detectedAt,
          source: 'detected',
          confirmed: false,
          context: item.context,
          dedupeKey: item.dedupeKey || `seq_${Date.now()}_${idx}_${item.value.toFixed(2)}`
        }));
        updates.arm_rounds = [...existingRounds, ...added].slice(-1000);
      }
    }
  }

  // Estado de ligação unificado
  const activeBalance = hasIncomingBalance || (prevBalanceFresh && typeof prevBalance?.value === 'number');
  const activeGameFrame = isGameFrame || (prevConn?.lastGameFrameAt && (Date.now() - new Date(prevConn.lastGameFrameAt).getTime()) < FRAME_TTL_MS);

  let status = 'waiting';
  let message = 'A aguardar dados';
  if (payload?.status === 'error') {
    status = 'error';
    message = payload?.statusMessage || 'Erro na leitura';
  } else if (activeBalance || hasIncomingRounds || activeGameFrame) {
    status = 'connected';
    if (activeBalance) {
      message = platform ? `Ligado ao Aviator · ${platform}` : 'Ligado ao Aviator';
    } else {
      message = platform ? `Ligado à ${platform}` : 'Ligado';
    }
  } else if (payload?.isLoggedOutHint) {
    status = 'no_data';
    message = platform ? `Inicie sessão na ${platform}` : 'Inicie sessão';
  } else {
    status = 'no_data';
    message = 'Sem dados visíveis';
  }

  // Se o frame do jogo já está activo, não mostrar aviso enganador de iframe bloqueado
  const rawLimitations = Array.isArray(payload?.limitations) ? payload.limitations : [];
  const limitations = activeGameFrame
    ? rawLimitations.filter((l) => !String(l).toLowerCase().includes('cross-origin'))
    : rawLimitations;

  updates.arm_connection = {
    status,
    message,
    platform,
    url: tabUrl,
    tabId: sender?.tab?.id ?? prevConn?.tabId ?? null,
    isAviatorPage: Boolean(payload?.isAviatorPage || prevConn?.isAviatorPage || isGameFrame),
    isLoggedOutHint: isGameFrame ? false : Boolean(payload?.isLoggedOutHint),
    iframeStatus: isGameFrame ? 'direct_frame' : (payload?.iframeStatus || prevConn?.iframeStatus || 'none'),
    limitations,
    lastPingAt: now,
    lastGameFrameAt: isGameFrame ? now : (prevConn?.lastGameFrameAt || null)
  };

  await chrome.storage.local.set(updates);
}
