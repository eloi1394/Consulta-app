// Aviso de versión nueva: compara la versión que se está ejecutando (js/version.js) con la publicada (version.json).
// Se comprueba al entrar, al volver a la ventana y cada 30 minutos. Si hay otra, sale un aviso con "Recargar".
import { VERSION } from './version.js';

let publicada = '';

export async function comprobarVersion() {
  try {
    const r = await fetch('version.json', { cache: 'no-store' });
    if (r.ok) publicada = (await r.json()).version || '';
  } catch { /* sin conexión: se vuelve a intentar más tarde */ }
  pintarAvisoVersion();
}

export function pintarAvisoVersion() {
  const el = document.getElementById('aviso-version');
  if (!el) return;
  const hay = !!publicada && publicada !== VERSION;
  el.hidden = !hay;
  el.innerHTML = hay ? `<span>Hay una versión nueva de la app (${publicada}; esta es la ${VERSION}).</span>
    <button class="primary small" data-action="recargar">Recargar</button>` : '';
}

let iniciado = false;
export function vigilarVersion() {
  if (iniciado) return;
  iniciado = true;
  comprobarVersion();
  setInterval(comprobarVersion, 30 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') comprobarVersion(); });
}
