// components/alerts.js
// Renderização padronizada dos alertas de risco.

export function renderAlerts(container, alerts, emptyMessage = 'Sem alertas activos. Banca dentro dos parâmetros.') {
  if (!container) return;
  container.innerHTML = '';

  if (!alerts || alerts.length === 0) {
    const ok = document.createElement('div');
    ok.className = 'alert-item alert-ok';
    ok.textContent = emptyMessage;
    container.appendChild(ok);
    return;
  }

  for (const alert of alerts) {
    const item = document.createElement('div');
    const cls = alert.severity === 'critical'
      ? 'critical'
      : alert.severity === 'success'
        ? 'ok'
        : 'warning';
    item.className = `alert-item alert-${cls}`;

    const title = document.createElement('div');
    title.className = 'alert-title';
    title.textContent = alert.title;

    const msg = document.createElement('div');
    msg.className = 'alert-message';
    msg.textContent = alert.message;

    item.appendChild(title);
    item.appendChild(msg);
    container.appendChild(item);
  }
}
