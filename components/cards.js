// components/cards.js
// Utilitários de renderização de badges, chips de multiplicadores e estado de ligação.

import { getMultiplierColor } from './charts.js';

export function getConnectionBadgeInfo(connection) {
  const status = connection?.status || 'waiting';
  const map = {
    connected: { label: 'Ligado à PremierBet', className: 'badge-connected' },
    waiting: { label: 'A aguardar dados', className: 'badge-waiting' },
    no_data: { label: 'Sem dados disponíveis', className: 'badge-nodata' },
    error: { label: 'Erro na leitura', className: 'badge-error' }
  };
  return map[status] || map.waiting;
}

export function renderMultiplierChips(container, rounds, maxCount = 20) {
  if (!container) return;
  container.innerHTML = '';

  const list = (rounds || []).slice(-maxCount).reverse();
  if (list.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'muted-text';
    empty.textContent = 'Nenhum multiplicador registado ainda.';
    container.appendChild(empty);
    return;
  }

  for (const r of list) {
    const chip = document.createElement('span');
    chip.className = `mult-chip ${r.confirmed ? 'confirmed' : 'detected'}`;
    chip.style.borderColor = getMultiplierColor(r.value);
    chip.style.color = getMultiplierColor(r.value);
    chip.title = `${r.value.toFixed(2)}x • ${r.confirmed ? 'Confirmado' : 'Detectado (não confirmado)'} • ${formatShortTime(r.detectedAt)}`;
    chip.textContent = `${r.value.toFixed(2)}x${r.confirmed ? '' : '?'}`;
    container.appendChild(chip);
  }
}

export function formatShortTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}
