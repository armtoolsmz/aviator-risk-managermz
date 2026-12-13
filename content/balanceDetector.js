// content/balanceDetector.js
// Detector contextual do saldo real (MZN / MT) na PremierBet, ElephantBet e frame do jogo Aviator.
// NÃO recolhe cookies, tokens ou palavras-passe.

(function () {
  const MONEY_REGEX = /(?:(MZN|MT)\s*([0-9]{1,3}(?:[.,\s][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?))|(?:([0-9]{1,3}(?:[.,\s][0-9]{3})*(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)\s*(MZN|MT)\b)/i;

  const POSITIVE_KEYWORDS = ['saldo', 'balance', 'carteira', 'wallet', 'conta', 'account', 'disponível', 'disponivel', 'real'];
  const NEGATIVE_KEYWORDS = [
    'bónus', 'bonus', 'promo', 'jackpot', 'prémio', 'premio', 'aposta', 'bet',
    'mín', 'min', 'máx', 'max', 'stake', 'ganho', 'win', 'depósito', 'deposito',
    'levantamento', 'withdraw', 'odd', 'quota', 'grátis', 'gratis', 'free', 'ticket', 'bilhete'
  ];

  function detectPlatform() {
    const host = (window.location.hostname || '').toLowerCase();
    const ref = (document.referrer || '').toLowerCase();
    if (host.includes('elephantbet.co.mz') || ref.includes('elephantbet.co.mz')) return 'ElephantBet';
    if (host.includes('premierbet.co.mz') || ref.includes('premierbet.co.mz')) return 'PremierBet';
    return null;
  }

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

  function parseAmount(raw) {
    if (!raw) return null;
    const cleaned = String(raw).replace(/\s/g, '');
    let normalized = cleaned;
    if (cleaned.includes(',') && cleaned.includes('.')) {
      normalized = cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
    } else if (cleaned.includes(',')) {
      const parts = cleaned.split(',');
      normalized = parts[1] && parts[1].length <= 2
        ? cleaned.replace(',', '.')
        : cleaned.replace(/,/g, '');
    }
    const num = Number(normalized);
    if (!Number.isFinite(num) || num < 0 || num > 100000000) return null;
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    const style = window.getComputedStyle(el);
    if (!style || style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function detectLoggedInHint() {
    const accountBtn = document.querySelector('header.application__header .user-buttons__account, .app-header .user-buttons__account');
    if (accountBtn) return true;
    const userBtns = document.querySelector('header.application__header .user-buttons, .app-header .user-buttons');
    if (userBtns) {
      const txt = (userBtns.textContent || '').toLowerCase();
      if (txt.includes('depósito') || txt.includes('deposito') || txt.includes('conta')) {
        return true;
      }
    }
    return false;
  }

  function detectLoggedOutHint() {
    // Nunca marcar como "sem sessão" se já existir indicador claro de sessão iniciada
    if (isGameFrame() || detectLoggedInHint()) return false;
    const userBtns = document.querySelector('header.application__header .user-buttons, .app-header .user-buttons');
    if (userBtns) {
      const txt = (userBtns.textContent || '').toLowerCase();
      if (txt.includes('iniciar sessão') || txt.includes('iniciar sessao') || txt.includes('registar')) {
        return true;
      }
    }
    return false;
  }

  function detectFromAviatorFrame() {
    // No ecrã do Aviator (crash.aviator.studio), o saldo real aparece no topo esquerdo
    // num elemento curto (ex.: "0.12 MZN" ou "1 250.50 MZN"), acima da área de apostas/botões.
    const candidates = [];
    const seen = new Set();

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        const tag = node.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'PATH' || tag === 'BUTTON') {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let node;
    while ((node = walker.nextNode())) {
      if (node.children.length > 4) continue;
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (!text || text.length > 32) continue;
      if (!MONEY_REGEX.test(text)) continue;
      if (!isElementVisible(node)) continue;

      const rect = node.getBoundingClientRect();
      // O saldo do Aviator fica sempre na barra superior (top < 110px)
      if (rect.top < 0 || rect.top > 110) continue;

      const lower = text.toLowerCase();
      if (lower.includes('aposta') || lower.includes('bet') || lower.includes('ganho') || lower.includes('win')) {
        continue;
      }

      const match = text.match(MONEY_REGEX);
      const currency = (match[1] || match[4] || 'MZN').toUpperCase();
      const value = parseAmount(match[2] || match[3]);
      if (value === null) continue;

      const key = `${value}_${text}`;
      if (seen.has(key)) continue;
      seen.add(key);

      let score = 60;
      if (rect.left < window.innerWidth * 0.45) score += 25;
      if (rect.top < 60) score += 15;

      candidates.push({
        value,
        currency: currency === 'MZN' ? 'MZN' : 'MT',
        rawText: text,
        score,
        contextLabel: 'Barra superior Aviator'
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length === 0) {
      return {
        value: null,
        currency: 'MZN',
        confidence: 'none',
        isLoggedOutHint: false,
        reason: 'Saldo não encontrado no topo do Aviator.',
        candidates: []
      };
    }

    const best = candidates[0];
    return {
      value: best.value,
      currency: best.currency,
      rawText: best.rawText,
      confidence: 'high',
      contextLabel: best.contextLabel,
      isLoggedOutHint: false,
      candidates: candidates.slice(0, 5)
    };
  }

  function detectFromUserMenuDrawer() {
    // Estrutura real observada no menu lateral "Conta" da PremierBet Moçambique:
    // .user-menu__money-details .money-details -> .money-details__label + .money-details__value
    const rows = document.querySelectorAll('.user-menu__money-details .money-details');
    if (!rows || rows.length === 0) return null;

    let realBalance = null;
    const candidates = [];

    for (const row of rows) {
      const labelEl = row.querySelector('.money-details__label');
      const valueEl = row.querySelector('.money-details__value');
      if (!labelEl || !valueEl) continue;

      const labelText = (labelEl.textContent || '').replace(/\s+/g, ' ').trim();
      const labelLower = labelText.toLowerCase();
      const valueText = (valueEl.textContent || '').replace(/\s+/g, ' ').trim();
      const match = valueText.match(MONEY_REGEX);
      if (!match) continue;

      const currency = (match[1] || match[4] || 'MZN').toUpperCase();
      const value = parseAmount(match[2] || match[3]);
      if (value === null) continue;

      const item = {
        value,
        currency: currency === 'MZN' ? 'MZN' : 'MT',
        rawText: valueText,
        contextLabel: labelText,
        score: labelLower.includes('saldo em dinheiro') ? 100 : 10
      };

      if (labelLower.includes('saldo em dinheiro')) {
        realBalance = item;
      }
      candidates.push(item);
    }

    if (!realBalance) return null;
    return {
      value: realBalance.value,
      currency: realBalance.currency,
      rawText: realBalance.rawText,
      confidence: 'high',
      contextLabel: realBalance.contextLabel,
      isLoggedOutHint: false,
      candidates
    };
  }

  function scoreCandidate(el, rawText) {
    let score = 0;
    const reasons = [];
    const rect = el.getBoundingClientRect();

    if (el.closest('header.application__header, .app-header, header, [role="banner"]')) {
      score += 45;
      reasons.push('cabeçalho');
    }
    if (el.closest('.user-buttons')) {
      score += 35;
      reasons.push('conta');
    }
    if (rect.top >= 0 && rect.top <= 120) score += 15;
    if (el.closest('footer, .footer, .promo, .promotion, .banner, .betslip, .bet-slip')) {
      score -= 60;
    }

    const ctxText = [
      rawText,
      el.getAttribute('aria-label') || '',
      typeof el.className === 'string' ? el.className : '',
      el.parentElement ? (el.parentElement.textContent || '').slice(0, 80) : ''
    ].join(' ').toLowerCase();

    if (POSITIVE_KEYWORDS.some((kw) => ctxText.includes(kw))) score += 20;
    if (NEGATIVE_KEYWORDS.some((kw) => ctxText.includes(kw))) score -= 30;
    if (rawText.length <= 24) score += 10;

    return { score, reasons: reasons.join(', ') || 'contexto' };
  }

  function detectBalance() {
    if (isGameFrame()) {
      return detectFromAviatorFrame();
    }

    if (detectLoggedOutHint()) {
      const platform = detectPlatform();
      return {
        value: null,
        currency: 'MZN',
        confidence: 'none',
        isLoggedOutHint: true,
        reason: platform ? `Inicie sessão na ${platform}.` : 'Inicie sessão.',
        candidates: []
      };
    }

    const drawerBalance = detectFromUserMenuDrawer();
    if (drawerBalance) return drawerBalance;

    const isLoggedIn = detectLoggedInHint();
    const roots = [...document.querySelectorAll('header.application__header, .app-header, header, [role="banner"]')];
    const searchScope = roots.length > 0 ? roots : [document.body];
    const candidates = [];
    const seen = new Set();

    for (const root of searchScope) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
        acceptNode(node) {
          const tag = node.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'PATH') {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      let node;
      while ((node = walker.nextNode())) {
        if (node.children.length > 2) continue;
        const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length > 60 || !MONEY_REGEX.test(text)) continue;
        if (!isElementVisible(node)) continue;

        const match = text.match(MONEY_REGEX);
        const currency = (match[1] || match[4] || 'MZN').toUpperCase();
        const value = parseAmount(match[2] || match[3]);
        if (value === null) continue;

        const key = `${value}_${text}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const { score, reasons } = scoreCandidate(node, text);
        candidates.push({
          value,
          currency: currency === 'MZN' ? 'MZN' : 'MT',
          rawText: text,
          score,
          contextLabel: reasons
        });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    if (candidates.length === 0 || candidates[0].score < 30) {
      return {
        value: null,
        currency: 'MZN',
        confidence: 'none',
        isLoggedOutHint: false,
        reason: isLoggedIn ? 'Abra o menu "Conta" ou o jogo Aviator.' : 'Sem saldo visível.',
        candidates: candidates.slice(0, 5)
      };
    }

    const best = candidates[0];
    return {
      value: best.value,
      currency: best.currency,
      rawText: best.rawText,
      confidence: best.score >= 70 ? 'high' : 'medium',
      contextLabel: best.contextLabel,
      isLoggedOutHint: false,
      candidates: candidates.slice(0, 5)
    };
  }

  function detectActiveStakes() {
    // Leitura estritamente passiva (read-only) dos campos de aposta na parte inferior do Aviator.
    // NÃO altera valores nem bloqueia botões.
    if (!isGameFrame()) return { values: [], maxStake: null };

    const inputs = document.querySelectorAll('input[type="text"], input[type="number"], input:not([type])');
    const values = [];
    const minTop = window.innerHeight * 0.52;

    for (const input of inputs) {
      if (!isElementVisible(input)) continue;
      const rect = input.getBoundingClientRect();
      if (rect.top < minTop) continue;
      const val = parseAmount(input.value);
      if (val === null || val < 0.5 || val > 100000) continue;
      values.push(val);
    }

    const maxStake = values.length > 0 ? Math.max(...values) : null;
    return { values: values.slice(0, 4), maxStake };
  }

  window.ARM_BalanceDetector = {
    detectBalance,
    detectLoggedOutHint,
    detectActiveStakes,
    detectPlatform,
    isGameFrame
  };
})();
