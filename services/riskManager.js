// services/riskManager.js
// Regras de gestão de banca e geração de alertas de risco.
// Não bloqueia nem controla botões de aposta na PremierBet.

import { round2, formatMT } from './storageService.js';

export function computeSessionMetrics(session, settings) {
  const initialBankroll = Number(session?.initialBankroll ?? settings?.initialBankroll ?? 1000);
  const bets = Array.isArray(session?.bets) ? session.bets : [];

  let totalStaked = 0;
  let totalWins = 0;
  let totalLosses = 0;
  let winCount = 0;
  let lossCount = 0;
  let currentLossStreak = 0;
  let maxLossStreak = 0;
  let maxStakeUsed = 0;
  let runningBankroll = initialBankroll;

  const equityCurve = [{ label: 'Início', value: round2(initialBankroll), pnl: 0 }];

  bets.forEach((bet, idx) => {
    const stake = Number(bet.stake) || 0;
    const profit = Number(bet.profit) || 0; // negativo em perda, positivo em ganho
    totalStaked += stake;
    if (stake > maxStakeUsed) maxStakeUsed = stake;

    runningBankroll += profit;
    if (bet.result === 'win') {
      totalWins += profit;
      winCount += 1;
      currentLossStreak = 0;
    } else if (bet.result === 'loss') {
      totalLosses += Math.abs(profit);
      lossCount += 1;
      currentLossStreak += 1;
      if (currentLossStreak > maxLossStreak) maxLossStreak = currentLossStreak;
    }

    equityCurve.push({
      label: `#${idx + 1}`,
      value: round2(runningBankroll),
      pnl: round2(runningBankroll - initialBankroll)
    });
  });

  const netPnL = round2(runningBankroll - initialBankroll);
  const accumulatedLoss = netPnL < 0 ? round2(Math.abs(netPnL)) : 0;
  const variationPercent = initialBankroll > 0 ? round2((netPnL / initialBankroll) * 100) : 0;
  const elapsedMinutes = session?.startedAt
    ? Math.max(0, Math.floor((Date.now() - new Date(session.startedAt).getTime()) / 60000))
    : 0;

  return {
    initialBankroll: round2(initialBankroll),
    currentBankroll: round2(runningBankroll),
    netPnL,
    accumulatedLoss,
    totalStaked: round2(totalStaked),
    totalWins: round2(totalWins),
    totalLosses: round2(totalLosses),
    winCount,
    lossCount,
    betCount: bets.length,
    currentLossStreak,
    maxLossStreak,
    maxStakeUsed: round2(maxStakeUsed),
    variationPercent,
    elapsedMinutes,
    equityCurve
  };
}

export function evaluateAlerts({ session, metrics, settings, detectedBalance, balanceHistory, liveStakes }) {
  const alerts = [];
  const warningThreshold = Number(settings?.warningLossThreshold ?? 50);
  const lossLimit = Number(settings?.sessionLossLimit ?? 100);
  const profitTarget = Number(settings?.sessionProfitTarget ?? 100);
  const maxStreak = Number(settings?.consecutiveLossAlert ?? 3);
  const maxBet = Number(settings?.maxBet ?? 25);
  const maxMinutes = Number(settings?.maxSessionMinutes ?? 60);
  const dropPctLimit = Number(settings?.balanceDropAlertPercent ?? 10);

  let lockRegistration = false;

  if (session?.active) {
    if (metrics.accumulatedLoss >= lossLimit) {
      lockRegistration = true;
      alerts.push({
        id: 'loss_limit_reached',
        severity: 'critical',
        title: `Limite de perda atingido (${formatMT(metrics.accumulatedLoss)})`,
        message: `A perda acumulada atingiu ou ultrapassou o limite configurado de ${formatMT(lossLimit)}. Recomenda-se encerrar a sessão. O registo de novas apostas neste painel está desactivado até iniciar nova sessão.`
      });
    } else if (metrics.accumulatedLoss >= warningThreshold) {
      alerts.push({
        id: 'loss_warning',
        severity: 'warning',
        title: `Alerta de perda acumulada (${formatMT(metrics.accumulatedLoss)})`,
        message: `Aproximação ao limite da sessão. Atingiu o patamar de aviso de ${formatMT(warningThreshold)} (limite máximo: ${formatMT(lossLimit)}).`
      });
    } else if (profitTarget > 0 && metrics.netPnL >= profitTarget) {
      alerts.push({
        id: 'profit_target_reached',
        severity: 'success',
        title: `Meta atingida (+${formatMT(metrics.netPnL)}) - considere parar`,
        message: `Atingiu a sua meta de lucro de ${formatMT(profitTarget)}. Proteja os ganhos encerrando a sessão.`
      });
    }

    const effectiveStreak = metrics.betCount > 0
      ? metrics.currentLossStreak
      : (Number(session.liveLossStreak) || 0);

    // Detecção de comportamento impulsivo (ritmo acelerado / escalada de perdas)
    const recentDrops = Array.isArray(session.recentDrops) ? session.recentDrops : [];
    const twoMinAgo = Date.now() - 2 * 60 * 1000;
    const rapidDropsCount = recentDrops.filter((d) => new Date(d.at).getTime() >= twoMinAgo).length;

    if (recentDrops.length >= 2) {
      const last = recentDrops[recentDrops.length - 1];
      const prev = recentDrops[recentDrops.length - 2];
      const isCloseInTime = (new Date(last.at).getTime() - new Date(prev.at).getTime()) < 90 * 1000;
      if (isCloseInTime && prev.amount >= 2 && last.amount >= prev.amount * 1.4) {
        alerts.push({
          id: 'impulse_chasing',
          severity: 'critical',
          suggestedPauseMinutes: 30,
          title: 'Possível aposta impulsiva (perda a aumentar)',
          message: `A última queda (${formatMT(last.amount)}) foi bem maior que a anterior (${formatMT(prev.amount)}). Evite tentar recuperar de imediato - recomenda-se uma pausa de 30 minutos.`
        });
      }
    }

    if (rapidDropsCount >= 4) {
      alerts.push({
        id: 'impulse_rapid',
        severity: 'warning',
        suggestedPauseMinutes: 15,
        title: `Ritmo acelerado (${rapidDropsCount} quedas em 2 min)`,
        message: 'Está a apostar com demasiada rapidez. Respire fundo e faça uma pausa de pelo menos 15 minutos.'
      });
    }

    if (effectiveStreak >= maxStreak) {
      const severeStreak = effectiveStreak >= maxStreak + 2;
      alerts.push({
        id: 'consecutive_losses',
        severity: severeStreak ? 'critical' : 'warning',
        suggestedPauseMinutes: severeStreak ? 60 : 5,
        title: severeStreak
          ? `${effectiveStreak} perdas seguidas - pare por 1 hora ou hoje`
          : `${effectiveStreak} perdas consecutivas`,
        message: severeStreak
          ? `Foram detectadas ${effectiveStreak} perdas seguidas. Insistir agora aumenta o risco de perder o controlo. Afaste-se do jogo por 1 hora ou encerre por hoje.`
          : `Foram detectadas ${effectiveStreak} perdas seguidas (limite de alerta: ${maxStreak}). Considere fazer uma pausa de 5 minutos.`
      });
    }

    if (metrics.maxStakeUsed > maxBet) {
      alerts.push({
        id: 'max_bet_exceeded',
        severity: 'warning',
        title: 'Aposta acima do máximo configurado',
        message: `Registou uma aposta de ${formatMT(metrics.maxStakeUsed)}, superior ao máximo habitual de ${formatMT(maxBet)}.`
      });
    }

    if (metrics.elapsedMinutes >= maxMinutes) {
      alerts.push({
        id: 'session_time_exceeded',
        severity: 'warning',
        title: 'Tempo máximo de sessão ultrapassado',
        message: `A sessão está activa há ${metrics.elapsedMinutes} min (limite configurado: ${maxMinutes} min).`
      });
    }

    if (session.locked) {
      lockRegistration = true;
    }
  }

  // Redução significativa no saldo detectado da conta PremierBet
  if (detectedBalance && typeof detectedBalance.value === 'number' && Array.isArray(balanceHistory) && balanceHistory.length >= 2) {
    const startVal = session?.detectedBalanceStart ?? balanceHistory[0]?.value;
    if (typeof startVal === 'number' && startVal > 0) {
      const drop = startVal - detectedBalance.value;
      const dropPct = (drop / startVal) * 100;
      if (drop > 0 && dropPct >= dropPctLimit) {
        alerts.push({
          id: 'account_balance_drop',
          severity: dropPct >= dropPctLimit * 2 ? 'critical' : 'warning',
          title: `Redução significativa no saldo detectado (-${round2(dropPct)}%)`,
          message: `O saldo lido na PremierBet desceu de ${formatMT(startVal, detectedBalance.currency)} para ${formatMT(detectedBalance.value, detectedBalance.currency)}.`
        });
      }
    }
  }

  // Alerta de saldo zero ou saldo insuficiente para o valor no campo de aposta
  if (detectedBalance && typeof detectedBalance.value === 'number') {
    const cur = detectedBalance.currency || 'MZN';
    if (detectedBalance.value <= 0) {
      alerts.push({
        id: 'zero_balance',
        severity: 'critical',
        suggestedPauseMinutes: 30,
        title: `Sem saldo disponível (${formatMT(0, cur)})`,
        message: 'A sua conta está sem saldo. Evite depositar por impulso - considere encerrar ou fazer uma pausa.'
      });
    } else if (liveStakes && typeof liveStakes.maxStake === 'number' && liveStakes.maxStake > detectedBalance.value) {
      alerts.push({
        id: 'insufficient_balance_stake',
        severity: 'critical',
        suggestedPauseMinutes: 15,
        title: `Saldo insuficiente (${formatMT(detectedBalance.value, cur)} < ${formatMT(liveStakes.maxStake, cur)})`,
        message: 'O valor no campo de aposta é superior ao seu saldo real actual.'
      });
    }
  }

  // Aviso de leitura passiva se o campo de aposta no Aviator ultrapassar o máximo configurado ou 2% da banca
  if (liveStakes && typeof liveStakes.maxStake === 'number' && liveStakes.maxStake > maxBet) {
    const isRiskyState =
      metrics.accumulatedLoss >= warningThreshold ||
      (Number(session?.liveLossStreak) || 0) >= maxStreak ||
      metrics.currentLossStreak >= maxStreak ||
      alerts.some((a) => a.id === 'impulse_chasing' || a.id === 'impulse_rapid');
    const cur = detectedBalance?.currency || 'MZN';
    alerts.push({
      id: 'live_stake_exceeded',
      severity: isRiskyState ? 'critical' : 'warning',
      suggestedPauseMinutes: isRiskyState ? 15 : 5,
      title: `Aposta acima do limite (${formatMT(liveStakes.maxStake, cur)} > ${formatMT(maxBet, cur)})`,
      message: isRiskyState
        ? 'Está a tentar apostar acima do limite habitual num momento de perda ou impulso. Reduza o valor ou faça uma pausa.'
        : 'O valor no campo de aposta do Aviator está acima do máximo habitual configurado.'
    });
  } else if (
    liveStakes &&
    typeof liveStakes.maxStake === 'number' &&
    detectedBalance &&
    typeof detectedBalance.value === 'number' &&
    detectedBalance.value > 0 &&
    liveStakes.maxStake > Math.max(10, round2(detectedBalance.value * 0.02))
  ) {
    const cur = detectedBalance.currency || 'MZN';
    const pct = round2((liveStakes.maxStake / detectedBalance.value) * 100);
    alerts.push({
      id: 'live_stake_pct_exceeded',
      severity: 'warning',
      suggestedPauseMinutes: 5,
      title: `Aposta alta para a banca (${pct}% do saldo)`,
      message: `O valor no campo de aposta (${formatMT(liveStakes.maxStake, cur)}) representa ${pct}% da banca actual. O recomendado é 0,5%–1%.`
    });
  }

  return {
    alerts,
    lockRegistration
  };
}
