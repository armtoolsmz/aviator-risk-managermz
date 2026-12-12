// components/charts.js
// Gráficos leves e responsivos em Canvas 2D (100% compatíveis com CSP do Manifest V3, sem CDNs externos).

function prepareCanvas(canvas) {
  if (!canvas) return null;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(240, Math.floor(rect.width || canvas.width || 400));
  const height = Math.max(150, Math.floor(rect.height || canvas.height || 200));

  canvas.width = width * dpr;
  canvas.height = height * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

export function renderDistributionChart(canvas, stats) {
  const prep = prepareCanvas(canvas);
  if (!prep) return;
  const { ctx, width, height } = prep;

  const buckets = [
    { key: 'low', label: '< 1.50x', color: '#ef4444', ...stats.buckets.low },
    { key: 'midLow', label: '1.50–2.00x', color: '#f59e0b', ...stats.buckets.midLow },
    { key: 'midHigh', label: '2.00–5.00x', color: '#3b82f6', ...stats.buckets.midHigh },
    { key: 'high', label: '≥ 5.00x', color: '#22c55e', ...stats.buckets.high }
  ];

  const pad = { top: 26, right: 16, bottom: 40, left: 40 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  if (!stats.total) {
    drawEmptyState(ctx, width, height, 'Sem rondas registadas para distribuição.');
    return;
  }

  const maxPct = Math.max(25, ...buckets.map((b) => b.percent)) * 1.15;

  // Linhas de grelha
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.fillStyle = '#9ca3af';
  ctx.font = '11px Inter, system-ui, sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const val = (maxPct / 4) * i;
    const y = pad.top + plotH - (val / maxPct) * plotH;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(val)}%`, pad.left - 8, y + 4);
  }

  const barGap = 18;
  const barW = Math.min(72, (plotW - barGap * (buckets.length - 1)) / buckets.length);
  const startX = pad.left + (plotW - (barW * buckets.length + barGap * (buckets.length - 1))) / 2;

  buckets.forEach((b, idx) => {
    const x = startX + idx * (barW + barGap);
    const h = Math.max(2, (b.percent / maxPct) * plotH);
    const y = pad.top + plotH - h;

    // Barra arredondada
    ctx.fillStyle = b.color;
    roundRect(ctx, x, y, barW, h, 6);
    ctx.fill();

    // Valor percentual + contagem
    ctx.fillStyle = '#f3f4f6';
    ctx.textAlign = 'center';
    ctx.font = '600 12px Inter, system-ui, sans-serif';
    ctx.fillText(`${b.percent.toFixed(1)}%`, x + barW / 2, y - 7);

    // Rótulo eixo X
    ctx.fillStyle = '#9ca3af';
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillText(b.label, x + barW / 2, height - 18);
    ctx.fillStyle = '#6b7280';
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.fillText(`(${b.count})`, x + barW / 2, height - 5);
  });
}

export function renderMultiplierTimelineChart(canvas, stats) {
  const prep = prepareCanvas(canvas);
  if (!prep) return;
  const { ctx, width, height } = prep;

  const series = stats.series || [];
  if (series.length === 0) {
    drawEmptyState(ctx, width, height, 'Sem rondas para apresentar na linha temporal.');
    return;
  }

  const pad = { top: 20, right: 16, bottom: 28, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Escala visual limitada a 10x para manter legibilidade (valores acima ficam no topo)
  const cap = 10;
  const yFor = (val) => {
    const clamped = Math.min(cap, Math.max(1, val));
    return pad.top + plotH - ((clamped - 1) / (cap - 1)) * plotH;
  };

  // Linhas de referência
  const refs = [1.5, 2, 5, 10];
  ctx.font = '10px Inter, system-ui, sans-serif';
  refs.forEach((r) => {
    const y = yFor(r);
    ctx.strokeStyle = r === 2 ? 'rgba(59,130,246,0.35)' : r === 5 ? 'rgba(34,197,94,0.3)' : 'rgba(255,255,255,0.08)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#9ca3af';
    ctx.textAlign = 'right';
    ctx.fillText(`${r}${r === 10 ? '+' : ''}x`, pad.left - 6, y + 3);
  });

  const stepX = series.length > 1 ? plotW / (series.length - 1) : 0;

  // Linha conectora subtil
  ctx.strokeStyle = 'rgba(148,163,184,0.45)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  series.forEach((pt, idx) => {
    const x = series.length > 1 ? pad.left + idx * stepX : pad.left + plotW / 2;
    const y = yFor(pt.value);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Pontos coloridos por faixa
  series.forEach((pt, idx) => {
    const x = series.length > 1 ? pad.left + idx * stepX : pad.left + plotW / 2;
    const y = yFor(pt.value);
    ctx.fillStyle = getMultiplierColor(pt.value);
    ctx.beginPath();
    ctx.arc(x, y, series.length > 60 ? 2.5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#6b7280';
  ctx.textAlign = 'left';
  ctx.fillText('Mais antiga', pad.left, height - 8);
  ctx.textAlign = 'right';
  ctx.fillText('Mais recente (escala máx. 10x)', width - pad.right, height - 8);
}

export function renderEquityChart(canvas, equityCurve, initialBankroll) {
  const prep = prepareCanvas(canvas);
  if (!prep) return;
  const { ctx, width, height } = prep;

  const points = Array.isArray(equityCurve) ? equityCurve : [];
  if (points.length <= 1) {
    drawEmptyState(ctx, width, height, 'Inicie uma sessão e registe apostas para ver a evolução da banca.');
    return;
  }

  const pad = { top: 20, right: 16, bottom: 26, left: 56 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const values = points.map((p) => p.value);
  const minVal = Math.min(...values, initialBankroll);
  const maxVal = Math.max(...values, initialBankroll);
  const span = Math.max(20, maxVal - minVal);
  const yMin = minVal - span * 0.12;
  const yMax = maxVal + span * 0.12;

  const yFor = (v) => pad.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const xFor = (i) => pad.left + (i / (points.length - 1)) * plotW;

  // Linha de base (banca inicial)
  const baseY = yFor(initialBankroll);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pad.left, baseY);
  ctx.lineTo(width - pad.right, baseY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Rótulos Y
  ctx.fillStyle = '#9ca3af';
  ctx.font = '10px Inter, system-ui, sans-serif';
  ctx.textAlign = 'right';
  [yMin, initialBankroll, yMax].forEach((val) => {
    ctx.fillText(`${Math.round(val)}`, pad.left - 8, yFor(val) + 3);
  });

  const last = points[points.length - 1];
  const isPositive = last.value >= initialBankroll;
  const strokeColor = isPositive ? '#22c55e' : '#ef4444';

  // Área preenchida
  ctx.beginPath();
  points.forEach((pt, idx) => {
    const x = xFor(idx);
    const y = yFor(pt.value);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xFor(points.length - 1), pad.top + plotH);
  ctx.lineTo(xFor(0), pad.top + plotH);
  ctx.closePath();
  ctx.fillStyle = isPositive ? 'rgba(34,197,94,0.14)' : 'rgba(239,68,68,0.14)';
  ctx.fill();

  // Linha principal
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  points.forEach((pt, idx) => {
    const x = xFor(idx);
    const y = yFor(pt.value);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  // Ponto final
  ctx.fillStyle = strokeColor;
  ctx.beginPath();
  ctx.arc(xFor(points.length - 1), yFor(last.value), 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#6b7280';
  ctx.textAlign = 'left';
  ctx.fillText('Início', pad.left, height - 8);
  ctx.textAlign = 'right';
  ctx.fillText(`${points.length - 1} apostas`, width - pad.right, height - 8);
}

export function getMultiplierColor(val) {
  if (val < 1.5) return '#ef4444';
  if (val < 2.0) return '#f59e0b';
  if (val < 5.0) return '#3b82f6';
  return '#22c55e';
}

function drawEmptyState(ctx, width, height, message) {
  ctx.fillStyle = '#6b7280';
  ctx.font = '12px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(message, width / 2, height / 2);
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
