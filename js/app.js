// Interfaz de usuario: pantalla de bloqueo, menú y eventos. Cada pestaña está en js/vistas/.
import {
  store, modal, today, esc, empresas, ui, STATUS, VIEWS, alDibujar, renderView, clicOrden,
  moverMes, getFactura, findIn, download,
} from './vistas/comun.js';
import { viewResumen } from './vistas/resumen.js';
import { viewSemana, sumarDias, lunesDe } from './vistas/semana.js';
import { viewHistorico } from './vistas/historico.js';
import { viewSesiones, formSesion } from './vistas/actividad.js';
import { viewFacturas, formFactura, formLote, formAnular, borrarFactura, verFactura } from './vistas/facturas.js';
import { viewFicha, viewPacientes, filtrarPacientes, formPaciente } from './vistas/pacientes.js';
import { viewClinicas, formClinica } from './vistas/clinicas.js';
import {
  viewCuestionarios, viewPase, pasarTest, abrirCuestionario, salirPase, guardarPase, borrarPase, cambiarPacientePase, purgarCuestionarios,
} from './vistas/cuestionarios.js';
import { viewIngresos, formIngreso } from './vistas/ingresos.js';
import { formProvision, viewGastos, aplicarRecurrentes, formRecurrente, formGasto } from './vistas/gastos.js';
import {
  viewAjustes, saveFacturacion, saveProvision, configFormHtml, saveConfig, anadirJson, importJson,
  descargarCsvGestoria, marcarCopia, posponerCopia, pintarAvisoCopia, cambiarPassword,
} from './vistas/ajustes.js';

import { VERSION } from './version.js';
import { vigilarVersion, pintarAvisoVersion } from './actualizacion.js';
import { problemaPassword } from './password.js';
import { borrarSeleccion } from './vistas/seleccion.js';
import { formIncidencia, enviarPendientes, reintentarIncidencias } from './vistas/incidencias.js';

const $app = document.getElementById('app');

Object.assign(VIEWS, {
  resumen: ['Resumen', viewResumen],
  semana: ['Semana', viewSemana],
  historico: ['Histórico', viewHistorico],
  sesiones: ['Actividad', viewSesiones],
  facturas: ['Facturas', viewFacturas],
  pacientes: ['Pacientes', viewPacientes, () => filtrarPacientes(ui.buscarPaciente)],
  cuestionarios: ['Cuestionarios', viewCuestionarios],
  clinicas: ['Clínicas', viewClinicas],
  ingresos: ['Ingresos', viewIngresos],
  gastos: ['Gastos', viewGastos],
  ajustes: ['Ajustes', viewAjustes],
  ficha: ['Ficha', viewFicha],
  pase: ['Cuestionario', viewPase],
});
alDibujar.push(pintarAvisoCopia, pintarAvisoVersion, ajustarMenu);

// ---------- menú en ventanas estrechas ----------
// Si no caben las pestañas, el menú se desplaza de lado: con el ratón (rueda), el trackpad o el dedo.
// Los bordes se difuminan cuando hay pestañas ocultas por ese lado, y la pestaña activa se deja siempre a la vista.
function bordesMenu(nav) {
  const max = nav.scrollWidth - nav.clientWidth;
  nav.classList.toggle('mas-izda', nav.scrollLeft > 2);
  nav.classList.toggle('mas-dcha', nav.scrollLeft < max - 2);
}
function ajustarMenu() {
  const nav = document.querySelector('.topbar nav');
  if (!nav) return;
  if (!nav.dataset.listo) {
    nav.dataset.listo = '1';
    nav.addEventListener('scroll', () => bordesMenu(nav), { passive: true });
    nav.addEventListener('wheel', (e) => {
      if (nav.scrollWidth <= nav.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      e.preventDefault();
      nav.scrollLeft += e.deltaY;
    }, { passive: false });
  }
  const activa = nav.querySelector('.nav.active');
  if (activa) {
    const a = activa.offsetLeft - nav.offsetLeft;
    if (a < nav.scrollLeft || a + activa.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = a - (nav.clientWidth - activa.offsetWidth) / 2;
    }
  }
  bordesMenu(nav);
}
window.addEventListener('resize', ajustarMenu);

// Vistas que no salen en el menú (se abren desde otra).
const OCULTAS = new Set(['ficha', 'pase']);

store.on((ev) => {
  if (!store.data) return;
  if (ev === 'status') renderStatus();
  if (ev === 'data' || (ev === 'status' && ui.view === 'ajustes')) renderView();
});

// ---------- pantalla de bloqueo ----------
function renderLock(msg = '') {
  const nuevo = !store.hasLocalData() && !store.remote;
  $app.innerHTML = `
  <div class="lock"><div class="card lock-card">
    <div class="logo">◐</div>
    <h1>Consulta</h1>
    <p class="muted">${nuevo
      ? 'Primera vez: elige una contraseña. <strong>Apúntala en un lugar seguro</strong>: sin ella no se pueden recuperar los datos.'
      : 'Introduce tu contraseña'}</p>
    <form id="lock-form">
      <input type="password" name="pw" placeholder="Contraseña" autocomplete="current-password" required autofocus>
      ${nuevo ? '<input type="password" name="pw2" placeholder="Repite la contraseña" autocomplete="new-password" required>' : ''}
      <button class="primary" type="submit">Entrar</button>
      <p class="error">${esc(msg)}</p>
    </form>
    <p class="muted small"><a href="#" data-action="setup-remote">Conexión con GitHub</a> · v${VERSION}</p>
  </div></div>`;
  const form = document.getElementById('lock-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const pw = form.pw.value;
    const debil = nuevo && problemaPassword(pw);
    if (debil) return renderLock(debil);
    if (form.pw2 && form.pw2.value !== pw) return renderLock('Las contraseñas no coinciden');
    const btn = form.querySelector('button');
    btn.disabled = true; btn.textContent = 'Abriendo…';
    try { await store.unlock(pw); renderMain(); }
    catch (err) { renderLock(err.message); }
  };
}

// ---------- estructura principal ----------
function renderMain() {
  $app.innerHTML = `
  <header class="topbar">
    <div class="brand">◐ Consulta</div>
    <nav>${Object.entries(VIEWS).filter(([k]) => !OCULTAS.has(k) && k !== 'ajustes').map(([k, [label]]) => `<button class="nav" data-action="nav" data-id="${k}">${label}</button>`).join('')}</nav>
    <div class="status" id="status"></div>
    <button class="ghost" data-action="incidencia" title="Avisar de un fallo, pedir una mejora o preguntar una duda">💬</button>
    <button class="nav nav-ajustes" data-action="nav" data-id="ajustes" title="Ajustes">⚙ <span>Ajustes</span></button>
    <button class="ghost" data-action="lock" title="Bloquear">🔒</button>
  </header>
  <div id="aviso-version" class="aviso-copia" hidden></div>
  <div id="aviso-copia" class="aviso-copia" hidden></div>
  <main id="view"></main>`;
  renderStatus();
  renderView();
  vigilarVersion();
  // Al entrar: apuntar los cargos de gastos periódicos que hayan llegado desde la última vez.
  aplicarRecurrentes().then((n) => { if (n) renderView(); }).catch(console.warn);
  // Y borrar los cuestionarios sin paciente que llevan más de 30 días sin asignarse.
  purgarCuestionarios().then((n) => { if (n) renderView(); }).catch(console.warn);
  // Y enviar las incidencias que no se pudieron enviar (sin conexión o sin permiso); si siguen sin poder, esperan.
  enviarPendientes().then((r) => { if (r.enviadas) renderView(); if (r.error) console.warn(r.error); });
}

function renderStatus() {
  const el = document.getElementById('status');
  if (!el) return;
  const [label, cls] = STATUS[store.status] || [store.status, 'muted'];
  el.className = `status ${cls}`;
  el.textContent = label;
  el.title = store.statusMsg || '';
}

// ---------- eventos (delegados) ----------
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  e.preventDefault();
  const { action, id } = el.dataset;
  const d = store.data;
  switch (action) {
    case 'nav':
      if (ui.view === 'pase' && ui.pase?.sucio && !confirm('Hay respuestas sin guardar. ¿Salir sin guardarlas?')) break;
      if (ui.view === 'pase') ui.pase = null;
      if (ui.view !== id) ui.sel.clear();
      ui.view = id; renderView(); if (await aplicarRecurrentes()) renderView(); break;
    case 'nuevo-recurrente': formRecurrente(); break;
    case 'editar-recurrente': formRecurrente(d.recurrentes.find((r) => r.id === id)); break;
    case 'mes': ui.mes = moverMes(ui.mes, Number(id)); ui.anio = ui.mes.slice(0, 4); renderView(); break;
    case 'anio': if (id) { ui.anio = id; ui.histModo = 'anio'; renderView(); } break;
    case 'anio-delta': ui.anio = String(Number(ui.anio) + Number(id)); renderView(); break;
    case 'periodo':
      // Al cambiar de modo se mantiene el año que se estaba viendo.
      if (id === 'anio') ui.anio = ui.mes.slice(0, 4);
      else if (!ui.mes.startsWith(ui.anio)) ui.mes = `${ui.anio}-${ui.anio === today().slice(0, 4) ? today().slice(5, 7) : '01'}`;
      ui.periodo = id; renderView(); break;
    case 'hist-modo': ui.histModo = id; renderView(); break;
    case 'ir-mes': ui.mes = id; ui.anio = id.slice(0, 4); ui.periodo = 'mes'; ui.view = 'resumen'; renderView(); break;
    case 'lock': await store.lock(); renderLock(); break;
    case 'nueva-sesion': formSesion(); break;
    case 'nueva-sesion-dia': formSesion(null, { fecha: id }); break;
    case 'semana': ui.semana = id === 'hoy' ? lunesDe(today()) : sumarDias(ui.semana ?? lunesDe(today()), Number(id)); renderView(); break;
    case 'editar-sesion': formSesion(d.sesiones.find((s) => s.id === id)); break;
    case 'toggle-pago': await store.update((dd) => { const s = findIn(dd.sesiones, id); s.pagado = !s.pagado; }); renderView(); break;
    case 'nuevo-paciente': formPaciente(); break;
    case 'editar-paciente': formPaciente(d.pacientes.find((p) => p.id === id)); break;
    case 'ver-ficha': ui.fichaId = id; ui.view = 'ficha'; renderView(); window.scrollTo(0, 0); break;
    case 'nueva-sesion-ficha': formSesion(null, { pacienteId: id }); break;
    case 'ver-paciente': ui.filtroPaciente = id; ui.filtroClinica = ''; ui.view = 'sesiones'; renderView(); break;
    case 'pasar-test': pasarTest(id); break;
    case 'abrir-cuest': abrirCuestionario(id); break;
    case 'cuest-paciente': ui.cuestPaciente = id; ui.view = 'cuestionarios'; renderView(); window.scrollTo(0, 0); break;
    case 'cuest-sin-preset': ui.cuestPaciente = ''; renderView(); break;
    case 'salir-pase': salirPase(); break;
    case 'guardar-cuest': await guardarPase(); break;
    case 'borrar-cuest': await borrarPase(); break;
    case 'cambiar-paciente-cuest': cambiarPacientePase(); break;
    case 'imprimir': window.print(); break;
    case 'nueva-clinica': formClinica(); break;
    case 'editar-clinica': formClinica(d.clinicas.find((c) => c.id === id)); break;
    case 'ver-clinica': ui.filtroClinica = id; ui.filtroPaciente = ''; ui.view = 'sesiones'; renderView(); break;
    case 'nuevo-cobro': { const e = empresas().filter((x) => x.activo); formSesion(null, { pacienteId: e.length === 1 ? e[0].id : '' }); break; }
    case 'nueva-empresa': formPaciente(null, { tipo: 'empresa' }); break;
    case 'nuevo-ingreso': formIngreso(); break;
    case 'editar-ingreso': formIngreso(d.ingresos.find((g) => g.id === id)); break;
    case 'ajustar-provision': formProvision(id); break;
    case 'nueva-factura': formFactura(); break;
    case 'lote-facturar': formLote(); break;
    case 'lote-pagado': await store.update((dd) => { for (const s of dd.sesiones) if (ui.sel.has(s.id) && s.importe > 0) s.pagado = id === '1'; }); renderView(); break;
    case 'sel-ninguna': ui.sel.clear(); renderView(); break;
    case 'borrar-sel': await borrarSeleccion(); break;
    case 'sel-sin-facturar': {
      for (const tr of document.querySelectorAll('#view [data-sel]')) {
        const s = d.sesiones.find((x) => x.id === tr.dataset.sel);
        if (s && !s.facturaId && !s.seguimiento && s.importe > 0) ui.sel.add(s.id);
      }
      renderView(); break;
    }
    case 'facturar-sesion': { const s = d.sesiones.find((x) => x.id === id); formFactura({ clienteId: s.pacienteId, sesionIds: [s.id] }); break; }
    case 'ver-factura': verFactura(getFactura(id)); break;
    case 'anular-factura': formAnular(getFactura(id)); break;
    case 'borrar-factura': await borrarFactura(getFactura(id)); break;
    case 'nuevo-gasto': formGasto(); break;
    case 'editar-gasto': formGasto(d.gastos.find((g) => g.id === id)); break;
    case 'sync': await store.syncNow(); break;
    case 'resolver': await store.resolveConflict(id); renderView(); break;
    case 'descargar-enc': download(`consulta-${today()}.enc.json`, await store.exportEncrypted()); marcarCopia(); renderView(); break;
    case 'exportar-json': download(`consulta-${today()}.json`, JSON.stringify(d, null, 2)); marcarCopia(); renderView(); break;
    case 'recargar': location.reload(); break;
    case 'posponer-copia': posponerCopia(); pintarAvisoCopia(); break;
    case 'csv-gestoria': descargarCsvGestoria(); break;
    case 'importar-json': importJson(); break;
    case 'anadir-json': anadirJson(); break;
    case 'incidencia': formIncidencia(); break;
    case 'enviar-incidencias': await reintentarIncidencias(); break;
    case 'setup-remote':
      modal.innerHTML = `<div class="form"><h3>Conexión con GitHub</h3>${configFormHtml(store.config)}
        <div class="actions"><span class="spacer"></span><button data-act="close">Cerrar</button></div></div>`;
      modal.querySelector('[data-act=close]').onclick = () => { modal.close(); renderLock(); };
      modal.showModal();
      break;
    default: break;
  }
});

document.addEventListener('change', (e) => {
  const key = e.target.dataset?.bind;
  if (!key || (key === 'mes' && !e.target.value)) return;
  ui[key] = e.target.value;
  if (key === 'mes') ui.anio = ui.mes.slice(0, 4);
  renderView();
});

// Selección en Actividad. Las casillas no llevan data-action para que el clic no se anule.
document.addEventListener('click', (e) => {
  const todas = e.target.closest?.('[data-sel-todas]');
  if (todas) {
    // Solo las filas de esa tabla que se ven (p. ej. no las ocultas por la búsqueda de pacientes).
    const ids = [...todas.closest('table').querySelectorAll('[data-sel]')].filter((c) => !c.closest('tr')?.hidden).map((c) => c.dataset.sel);
    ids.forEach((id) => (todas.checked ? ui.sel.add(id) : ui.sel.delete(id)));
    renderView(); return;
  }
  const c = e.target.closest?.('[data-sel]');
  if (!c) return;
  const ids = [...c.closest('table').querySelectorAll('[data-sel]')].filter((x) => !x.closest('tr')?.hidden).map((x) => x.dataset.sel);
  const i = ids.indexOf(c.dataset.sel);
  const j = e.shiftKey && ui.selUltima ? ids.indexOf(ui.selUltima) : -1;
  const rango = j >= 0 ? ids.slice(Math.min(i, j), Math.max(i, j) + 1) : [c.dataset.sel];
  for (const id of rango) { if (c.checked) ui.sel.add(id); else ui.sel.delete(id); }
  ui.selUltima = c.dataset.sel;
  const y = window.scrollY;
  renderView();
  window.scrollTo(0, y);
});

// Selector de mes: el texto abre el calendario nativo del navegador.
document.addEventListener('click', (e) => {
  const l = e.target.closest?.('.mes-picker');
  if (!l) return;
  e.preventDefault();
  const i = l.querySelector('input');
  try { i.showPicker(); } catch { i.focus(); }
});

// Ordenar tablas al pulsar su cabecera.
document.addEventListener('click', (e) => { const th = e.target.closest?.('th.orden'); if (th) clicOrden(th); });

// Tooltip de los gráficos: sigue al ratón dentro del gráfico.
document.addEventListener('mousemove', (e) => {
  const chart = e.target.closest?.('.chart');
  document.querySelectorAll('.chart .tooltip').forEach((t) => { if (!chart || !chart.contains(t)) t.hidden = true; });
  if (!chart) return;
  const tip = chart.querySelector('.tooltip');
  const hit = e.target.closest('[data-tip]');
  chart.querySelectorAll('.hit.on').forEach((h) => h !== hit && h.classList.remove('on'));
  if (!hit) { tip.hidden = true; return; }
  hit.classList.add('on');
  tip.innerHTML = hit.dataset.tip;
  tip.hidden = false;
  const box = chart.getBoundingClientRect();
  const x = e.clientX - box.left, y = e.clientY - box.top;
  tip.style.left = `${Math.min(x + 14, box.width - tip.offsetWidth - 4)}px`;
  tip.style.top = `${Math.max(y - tip.offsetHeight - 10, 0)}px`;
});

document.addEventListener('submit', (e) => {
  if (e.target.id === 'config-form') { e.preventDefault(); saveConfig(e.target); }
  if (e.target.id === 'provision-form') { e.preventDefault(); saveProvision(e.target); }
  if (e.target.id === 'facturacion-form') { e.preventDefault(); saveFacturacion(e.target); }
  if (e.target.id === 'password-form') { e.preventDefault(); cambiarPassword(e.target); }
});

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(console.warn);
}

renderLock();
