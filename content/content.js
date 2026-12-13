// content/content.js
// Orquestrador do Content Script - observa o DOM (PremierBet e frame Aviator)
// e envia actualizações validadas ao service worker.

(function () {
  if (window.__ARM_CONTENT_INITIALIZED__) return;
  window.__ARM_CONTENT_INITIALIZED__ = true;

  let debounceTimer = null;
  let intervalId = null;
  let observer = null;
  let lastPayloadSignature = '';
  let cooldownOverlayEl = null;
  let cooldownTickId = null;

  function isContextValid() {
    try {
      return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
    } catch (_e) {
      return false;
    }
  }

  function removeCooldownOverlay() {
    if (cooldownTickId !== null) {
      clearInterval(cooldownTickId);
      cooldownTickId = null;
    }
    if (cooldownOverlayEl && cooldownOverlayEl.parentNode) {
      cooldownOverlayEl.parentNode.removeChild(cooldownOverlayEl);
    }
    cooldownOverlayEl = null;
  }

  function renderCooldownOverlay(untilMs) {
    // Apenas no frame principal da PremierBet (nunca altera botões do Aviator)
    if (window.self !== window.top) return;

    const remainingMs = Number(untilMs || 0) - Date.now();
    if (remainingMs <= 0) {
      removeCooldownOverlay();
      return;
    }

    if (!cooldownOverlayEl) {
      const overlay = document.createElement('div');
      overlay.id = 'arm-cooldown-overlay';
      overlay.style.cssText = [
        'position:fixed',
        'inset:0',
        'z-index:2147483647',
        'background:rgba(9,11,15,0.88)',
        'backdrop-filter:blur(10px)',
        '-webkit-backdrop-filter:blur(10px)',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'padding:20px',
        'font-family:Inter,Segoe UI,system-ui,sans-serif'
      ].join(';');

      const card = document.createElement('div');
      card.style.cssText = [
        'background:#141820',
        'border:1px solid #262e3c',
        'border-radius:16px',
        'padding:28px 32px',
        'max-width:380px',
        'width:100%',
        'text-align:center',
        'color:#f3f4f6',
        'box-shadow:0 20px 60px rgba(0,0,0,0.6)'
      ].join(';');

      const title = document.createElement('div');
      title.textContent = 'Pausa anti-impulso activa';
      title.style.cssText = 'font-size:18px;font-weight:700;margin-bottom:8px;color:#bfdbfe;';

      const timer = document.createElement('div');
      timer.id = 'arm-cooldown-clock';
      timer.style.cssText = 'font-size:48px;font-weight:800;letter-spacing:0.04em;margin:10px 0;font-variant-numeric:tabular-nums;color:#f8fafc;';

      const sub = document.createElement('p');
      sub.textContent = 'Respire fundo. Afaste-se do ecrã alguns minutos - o jogo volta a ficar visível quando terminar a pausa.';
      sub.style.cssText = 'font-size:12.5px;color:#9ca3af;line-height:1.45;margin:0 0 16px;';

      const tipsBox = document.createElement('div');
      tipsBox.style.cssText = [
        'text-align:left',
        'background:#0f131a',
        'border:1px solid #262e3c',
        'border-radius:10px',
        'padding:12px 14px',
        'display:flex',
        'flex-direction:column',
        'gap:9px',
        'font-size:11.5px',
        'line-height:1.4',
        'color:#d1d5db'
      ].join(';');

      const tipsHeader = document.createElement('div');
      tipsHeader.textContent = 'Dicas de conservação por perfil';
      tipsHeader.style.cssText = 'font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:#93c5fd;';
      tipsBox.appendChild(tipsHeader);

      const tabsRow = document.createElement('div');
      tabsRow.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:2px;';

      const tipDetail = document.createElement('div');
      tipDetail.style.cssText = [
        'background:#141923',
        'border:1px solid #262e3c',
        'border-radius:8px',
        'padding:10px 12px',
        'min-height:66px',
        'font-size:12px',
        'line-height:1.45',
        'color:#e5e7eb'
      ].join(';');

      const profiles = [
        {
          label: '1. Cedo',
          title: 'Tira cedo (1.30x–1.50x)',
          text: 'Use apenas 0,5%–1% da banca por ronda. Uma única queda abaixo do alvo pode apagar vários ganhos pequenos seguidos. Mantenha o limite de perda de 10%.'
        },
        {
          label: '2. Médio',
          title: 'Tira médio (1.80x–2.20x)',
          text: 'Defina um único alvo fixo antes da ronda começar e não mude por impulso. Pare assim que atingir a meta (Stop-Win) ou o limite de perda (10%).'
        },
        {
          label: '3. Altas',
          title: 'Velas altas (5.00x+)',
          text: 'Perfil de risco elevado: muitas rondas seguidas fecham antes de 5.00x. Use uma fracção mínima (≤ 0,5% da banca) e nunca aumente o valor para tentar recuperar.'
        }
      ];

      const tabButtons = [];
      function selectTip(index) {
        tabButtons.forEach((btn, i) => {
          const active = i === index;
          btn.style.background = active ? '#1e3a5f' : '#141923';
          btn.style.borderColor = active ? '#3b82f6' : '#262e3c';
          btn.style.color = active ? '#dbeafe' : '#9ca3af';
        });
        const p = profiles[index];
        tipDetail.innerHTML = '';
        const t = document.createElement('div');
        t.textContent = p.title;
        t.style.cssText = 'font-weight:700;color:#f8fafc;margin-bottom:4px;font-size:12px;';
        const d = document.createElement('div');
        d.textContent = p.text;
        d.style.cssText = 'color:#cbd5e1;font-size:11.5px;';
        tipDetail.append(t, d);
      }

      profiles.forEach((p, idx) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = p.label;
        b.style.cssText = [
          'border:1px solid #262e3c',
          'border-radius:7px',
          'padding:6px 4px',
          'font-size:11.5px',
          'font-weight:700',
          'cursor:pointer',
          'transition:all 0.15s ease'
        ].join(';');
        b.addEventListener('click', () => selectTip(idx));
        tabButtons.push(b);
        tabsRow.appendChild(b);
      });

      selectTip(0);
      tipsBox.append(tabsRow, tipDetail);

      const disclaimer = document.createElement('div');
      disclaimer.textContent = 'Nenhum perfil garante ganho - cada ronda é aleatória e independente.';
      disclaimer.style.cssText = 'font-size:10.5px;color:#6b7280;margin-top:4px;border-top:1px solid #1f2733;padding-top:7px;';
      tipsBox.appendChild(disclaimer);

      card.style.maxWidth = '430px';
      card.append(title, timer, sub, tipsBox);
      overlay.appendChild(card);
      if (document.body) {
        document.body.appendChild(overlay);
      }
      cooldownOverlayEl = overlay;
    }

    const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
    const hh = Math.floor(totalSec / 3600);
    const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, '0');
    const ss = String(totalSec % 60).padStart(2, '0');
    const clockEl = cooldownOverlayEl.querySelector('#arm-cooldown-clock');
    if (clockEl) {
      clockEl.textContent = hh > 0 ? `${hh}:${mm}:${ss}` : `${mm}:${ss}`;
    }

    if (cooldownTickId === null) {
      cooldownTickId = setInterval(() => {
        if (!isContextValid()) {
          cleanup();
          return;
        }
        renderCooldownOverlay(untilMs);
      }, 1000);
    }
  }

  function syncCooldownFromStorage() {
    if (!isContextValid() || window.self !== window.top) return;
    try {
      chrome.storage.local.get(['arm_cooldown_until'], (res) => {
        if (chrome.runtime.lastError) return;
        const until = Number(res?.arm_cooldown_until || 0);
        if (until > Date.now()) {
          renderCooldownOverlay(until);
        } else {
          removeCooldownOverlay();
        }
      });
    } catch (_e) {
      cleanup();
    }
  }

  function cleanup() {
    clearTimeout(debounceTimer);
    if (intervalId !== null) {
      clearInterval(intervalId);
      intervalId = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    removeCooldownOverlay();
  }

  function safeSendMessage(message) {
    if (!isContextValid()) {
      cleanup();
      return;
    }
    try {
      const maybePromise = chrome.runtime.sendMessage(message);
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch(() => {});
      }
    } catch (_e) {
      // Contexto da extensão invalidado após recarregar a extensão em chrome://extensions
      cleanup();
    }
  }

  function scanAndSend(force = false) {
    if (!isContextValid()) {
      cleanup();
      return;
    }

    try {
      const isGameFrame = Boolean(window.ARM_BalanceDetector?.isGameFrame?.());
      const platform = window.ARM_BalanceDetector?.detectPlatform?.() || null;
      const balanceResult = window.ARM_BalanceDetector
        ? window.ARM_BalanceDetector.detectBalance()
        : null;

      const stakesResult = window.ARM_BalanceDetector?.detectActiveStakes
        ? window.ARM_BalanceDetector.detectActiveStakes()
        : { values: [], maxStake: null };

      const historyResult = window.ARM_HistoryDetector
        ? window.ARM_HistoryDetector.detectHistoryRounds()
        : { isAviatorPage: isGameFrame, iframeStatus: 'none', limitations: [], rounds: [] };

      const hasBalance = Boolean(balanceResult && typeof balanceResult.value === 'number');
      const hasRounds = Array.isArray(historyResult.rounds) && historyResult.rounds.length > 0;

      let status = 'waiting';
      let statusMessage = 'A aguardar dados';
      if (hasBalance || hasRounds) {
        status = 'connected';
        if (isGameFrame) {
          statusMessage = platform ? `Ligado ao Aviator · ${platform}` : 'Ligado ao Aviator';
        } else {
          statusMessage = platform ? `Ligado à ${platform}` : 'Ligado ao site';
        }
      } else if (balanceResult?.isLoggedOutHint) {
        status = 'no_data';
        statusMessage = platform ? `Inicie sessão na ${platform}` : 'Inicie sessão';
      } else {
        status = 'no_data';
        statusMessage = 'Sem dados visíveis';
      }

      const signature = JSON.stringify({
        g: isGameFrame,
        p: platform,
        b: balanceResult?.value ?? null,
        st: stakesResult?.maxStake ?? null,
        r: historyResult.rounds.length,
        f: historyResult.rounds[historyResult.rounds.length - 1]?.value ?? null,
        s: status
      });

      if (!force && signature === lastPayloadSignature) return;
      lastPayloadSignature = signature;

      safeSendMessage({
        type: 'ARM_CONTENT_UPDATE',
        payload: {
          url: window.location.href,
          platform,
          isGameFrame,
          status,
          statusMessage,
          isAviatorPage: historyResult.isAviatorPage,
          isLoggedOutHint: Boolean(balanceResult?.isLoggedOutHint),
          iframeStatus: historyResult.iframeStatus,
          limitations: historyResult.limitations || [],
          balance: balanceResult,
          stakes: stakesResult,
          rounds: historyResult.rounds
        }
      });
    } catch (err) {
      if (!isContextValid()) {
        cleanup();
        return;
      }
      safeSendMessage({
        type: 'ARM_CONTENT_UPDATE',
        payload: {
          url: window.location.href,
          status: 'error',
          statusMessage: `Erro: ${err.message}`,
          limitations: [err.message],
          balance: null,
          rounds: []
        }
      });
    }
  }

  function scheduleScan() {
    if (!isContextValid()) {
      cleanup();
      return;
    }
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => scanAndSend(false), 500);
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'ARM_FORCE_SCAN') {
      scanAndSend(true);
      sendResponse({ ok: true });
      return true;
    }
    return false;
  });

  scanAndSend(true);
  syncCooldownFromStorage();

  if (window.self === window.top && isContextValid()) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes.arm_cooldown_until) {
        const nextUntil = Number(changes.arm_cooldown_until.newValue || 0);
        if (cooldownTickId !== null) {
          clearInterval(cooldownTickId);
          cooldownTickId = null;
        }
        if (nextUntil > Date.now()) {
          renderCooldownOverlay(nextUntil);
        } else {
          removeCooldownOverlay();
        }
      }
    });
  }

  observer = new MutationObserver(() => {
    scheduleScan();
  });

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  intervalId = setInterval(() => scanAndSend(false), 5000);
})();
