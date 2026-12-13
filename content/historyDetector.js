// content/historyDetector.js
// Detector do histórico de multiplicadores (suporta "2.58x" e "2.58" na barra superior do Aviator).

(function () {
  const MULT_WITH_X = /^(\d{1,5}(?:[.,]\d{1,2}))\s*x$/i;
  const MULT_PLAIN = /^(\d{1,5}[.,]\d{2})$/;

  function isGameFrame() {
    const host = (window.location.hostname || '').toLowerCase();
    const path = (window.location.pathname || '').toLowerCase();
    if (host.includes('aviator.studio') || host.includes('spribegaming.com') || host.includes('spribe.io')) {
      return true;
    }
    if (host.includes('elephantbet.co.mz') && path.includes('aviator')) {
      return true;
    }
    return window.self !== window.top && !host.includes('premierbet.co.mz') && !host.includes('elephantbet.co.mz');
  }

  function isAviatorUrl() {
    const url = (window.location.href || '').toLowerCase();
    return url.includes('aviator') || isGameFrame();
  }

  function parseMult(text, allowPlain = false) {
    const cleaned = String(text || '').trim().replace(',', '.');
    const matchX = cleaned.match(MULT_WITH_X);
    const match = matchX || (allowPlain ? cleaned.match(MULT_PLAIN) : null);
    if (!match) return null;
    const val = Number(match[1]);
    if (!Number.isFinite(val) || val < 1.0 || val > 100000) return null;
    return Math.round((val + Number.EPSILON) * 100) / 100;
  }

  function inspectGameContainers() {
    const limitations = [];
    let iframeStatus = isGameFrame() ? 'direct_frame' : 'none';

    if (!isGameFrame()) {
      const gameWrapper = document.querySelector('.casino-launched-game__iframe-wrapper, .casino-launched-game, .casino-game-launch-iframe');
      const gameIframes = Array.from(
        document.querySelectorAll('.casino-game-launch-iframe__frame, .casino-launched-game__iframe-wrapper iframe, .casino-launched-game iframe')
      );

      if (gameWrapper && gameIframes.length === 0) {
        iframeStatus = 'empty_wrapper';
      } else if (gameIframes.length > 0) {
        iframeStatus = 'cross_origin';
      }
    }

    return {
      isAviatorPage: isAviatorUrl(),
      isGameFrame: isGameFrame(),
      iframeStatus,
      limitations
    };
  }

  function detectFromGameFrameStrip() {
    // Na barra superior do Aviator (ex.: 1.55  5.74  2.15  1.44  38.07 ... 1.59  1.08)
    // Os multiplicadores podem estar cada um dentro do seu próprio contentor (div > span),
    // por isso agrupamos por linha horizontal no topo (top < 110px) em vez de exigir o mesmo pai directo.
    const rowItems = [];
    const elements = document.querySelectorAll('span, div, button, li, a, p');

    for (const el of elements) {
      if (el.children.length > 0) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 10) continue;
      const val = parseMult(txt, true);
      if (val === null) continue;

      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      // Apenas barra superior (ignora tabela de apostas abaixo)
      if (rect.top < 0 || rect.top > 115) continue;
      // Ignora a área inicial à esquerda antes da barra de histórico (onde está o logo/saldo)
      if (rect.left < window.innerWidth * 0.20) continue;

      rowItems.push({ el, val, left: rect.left, centerY: rect.top + rect.height / 2 });
    }

    if (rowItems.length < 4) return [];

    // Agrupar itens alinhados na mesma linha horizontal (±14px em Y)
    let bestRow = [];
    for (const anchor of rowItems) {
      const sameRow = rowItems.filter((item) => Math.abs(item.centerY - anchor.centerY) <= 14);
      if (sameRow.length > bestRow.length) {
        bestRow = sameRow;
      }
    }

    if (bestRow.length < 4) return [];

    // Remover possíveis duplicados no mesmo X
    bestRow.sort((a, b) => a.left - b.left);
    const deduped = [];
    for (const item of bestRow) {
      if (deduped.length === 0 || Math.abs(item.left - deduped[deduped.length - 1].left) > 8) {
        deduped.push(item);
      }
    }

    if (deduped.length < 4) return [];

    // Ordenar da direita (mais antigo) para a esquerda (mais recente)
    deduped.sort((a, b) => b.left - a.left);
    const nowIso = new Date().toISOString();
    const sig = deduped.slice(-6).map((i) => i.val.toFixed(2)).join('-');

    return deduped.map((item, idx) => ({
      value: item.val,
      detectedAt: nowIso,
      context: 'Aviator',
      signature: `strip_${sig}_${idx}`
    }));
  }

  function detectHistoryRounds() {
    const info = inspectGameContainers();
    if (isGameFrame()) {
      return {
        ...info,
        rounds: detectFromGameFrameStrip()
      };
    }

    // Fallback no documento principal (apenas se houver >= 3 multiplicadores com "x")
    const detected = [];
    const nowIso = new Date().toISOString();
    const candidateParents = new Map();
    const elements = document.querySelectorAll('span, div, button, li, a');

    for (const el of elements) {
      if (el.children.length > 0) continue;
      const txt = (el.textContent || '').trim();
      if (!txt || txt.length > 12) continue;
      const val = parseMult(txt, false);
      if (val === null) continue;
      const parent = el.parentElement;
      if (!parent) continue;
      if (!candidateParents.has(parent)) candidateParents.set(parent, []);
      candidateParents.get(parent).push({ el, val });
    }

    for (const [parent, items] of candidateParents.entries()) {
      if (items.length < 3) continue;
      if ((parent.textContent || '').length > 600) continue;
      const groupSig = items.slice(0, 5).map((i) => i.val.toFixed(2)).join('-');
      items.forEach((item, idx) => {
        detected.push({
          value: item.val,
          detectedAt: nowIso,
          context: 'DOM',
          signature: `${groupSig}_${idx}`
        });
      });
    }

    return {
      ...info,
      rounds: detected
    };
  }

  window.ARM_HistoryDetector = {
    detectHistoryRounds,
    inspectGameContainers
  };
})();
