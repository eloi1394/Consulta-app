// Estado compartido y utilidades de la interfaz: datos, estado de la vista, formato y selector de periodo.
import { Store } from '../store.js';
import { valorOrden, compararOrden } from '../orden.js';

export const store = new Store();
export const modal = document.getElementById('modal');

// ---------- utilidades ----------
export const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });
export const money = (n) => eur.format(n || 0);
export const pad = (n) => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const num = (v) => Math.round((parseFloat(String(v).replace(',', '.')) || 0) * 100) / 100;
export const sum = (arr) => arr.reduce((a, x) => a + (x.importe || 0), 0);
export const uid = () => crypto.randomUUID();
export const byName = (a, b) => a.nombre.localeCompare(b.nombre, 'es');
export const getPaciente = (id) => (id ? store.data.pacientes.find((p) => p.id === id) : null);
export const nombrePaciente = (id) => getPaciente(id)?.nombre ?? '—';
// Tipos de cliente: particular (paga cada sesión, puede ir por una clínica) o empresa (se le cobra una vez al mes).
// Un particular con `empresaId` se atiende a través de esa empresa: sus sesiones son solo de seguimiento.
export const esEmpresa = (p) => p?.tipo === 'empresa';
export const empresas = () => store.data.pacientes.filter(esEmpresa).sort(byName);
export const getClinica = (id) => (id ? store.data.clinicas.find((c) => c.id === id) : null);
export const nombreClinica = (id) => getClinica(id)?.nombre ?? '';
export const sumCom = (arr) => arr.reduce((a, x) => a + (x.comision || 0), 0);
export const sumNeto = (arr) => sum(arr) - sumCom(arr);
export const fmtNum = (n) => String(n ?? 0).replace('.', ',');
// Condiciones de cada clínica:
//  - porcentaje: `valor` es lo que se queda ella (70 → ella 70 %, la clínica 30 % de comisión).
//  - fijo: `valor` es la comisión de la clínica en € por sesión.
// Sin `valor` todavía (clínica recién importada): sin comisión.
export const condicion = (c) => {
  if (!c.valor) return '<span class="muted">Condiciones sin definir</span>';
  return c.tipo === 'fijo' ? `Comisión fija ${money(c.valor)} por sesión`
    : `Se queda el ${fmtNum(c.valor)} % · comisión ${fmtNum(Math.round((100 - c.valor) * 100) / 100)} %`;
};

export const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export const nombreMes = (ym) => { const [y, m] = ym.split('-'); return `${MESES[Number(m) - 1]} ${y}`; };

export const METODOS = ['Transferencia', 'Bizum', 'Efectivo', 'Tarjeta'];
export const CATEGORIAS_INGRESO = ['Talleres y charlas', 'Docencia', 'Supervisión', 'Colaboraciones', 'Prestaciones', 'Otros'];
export const CATEGORIAS = ['Cuota autónomos', 'Colegio profesional', 'Alquiler consulta', 'Seguro RC', 'Formación', 'Supervisión', 'Material', 'Software', 'Gestoría', 'Otros'];

export const ui = { view: 'resumen', periodo: 'mes', mes: today().slice(0, 7), anio: today().slice(0, 4), histModo: 'anio', sel: new Set(), buscarPaciente: '', filtroPaciente: '', filtroClinica: '' };
export const STATUS = {
  local: ['Solo en este equipo', 'muted'],
  offline: ['Sin conexión', 'warn'],
  pendiente: ['Guardando…', 'muted'],
  sincronizando: ['Sincronizando…', 'muted'],
  ok: ['Guardado ✓', 'ok'],
  error: ['Error al sincronizar', 'err'],
  conflicto: ['Conflicto — ver Ajustes', 'err'],
};
// Pestañas: { clave: [etiqueta, función que devuelve el HTML, función opcional tras dibujar] }. Las registra app.js.
export const VIEWS = {};
// Funciones que se llaman cada vez que se dibuja una pestaña (p. ej. el aviso de copia).
export const alDibujar = [];

export function renderView() {
  const main = document.getElementById('view');
  if (!main || !store.data) return;
  const [, vista, despues] = VIEWS[ui.view];
  main.innerHTML = vista();
  despues?.();
  ordenarTablas();
  const activa = { ficha: 'pacientes', pase: 'cuestionarios' }[ui.view] ?? ui.view;
  document.querySelectorAll('.nav').forEach((b) => b.classList.toggle('active', b.dataset.id === activa));
  alDibujar.forEach((f) => f());
}

// ---------- tablas ordenables ----------
// Clic en la cabecera de una <table class="ordenable">: ordena las filas ya dibujadas (no cambia los datos).
// El orden se recuerda por pestaña y tabla, y se vuelve a aplicar cada vez que se dibuja la vista.
// Una celda puede llevar data-orden="…" si su texto no sirve para ordenar.
const celdaEnColumna = (tr, col) => {
  let c = 0;
  // Una celda que ocupa varias columnas (p. ej. las notas de una sesión de seguimiento) no tiene valor propio: va al final.
  for (const td of tr.cells) { if (c === col) return td.colSpan > 1 ? null : td; c += td.colSpan; if (c > col) return null; }
  return null;
};
const columnaDe = (th) => [...th.parentElement.cells].slice(0, th.cellIndex).reduce((a, x) => a + x.colSpan, 0);
export function ordenarTablas() {
  ui.orden ??= {};
  document.querySelectorAll('#view table.ordenable').forEach((tabla, i) => {
    const clave = `${ui.view}:${i}`;
    const ths = [...(tabla.tHead?.rows[0]?.cells ?? [])];
    ths.forEach((th) => { if (th.textContent.trim() && !th.classList.contains('sel')) { th.classList.add('orden'); th.dataset.ordenTabla = clave; } });
    const o = ui.orden[clave];
    if (!o || !ths[o.th] || !tabla.tBodies[0]) return;
    ths[o.th].classList.add(o.dir > 0 ? 'asc' : 'desc');
    const col = columnaDe(ths[o.th]);
    const filas = [...tabla.tBodies[0].rows].map((tr, k) => {
      const td = celdaEnColumna(tr, col);
      return { tr, k, v: td ? valorOrden(td.dataset.orden ?? td.textContent) : null };
    });
    filas.sort((a, b) => (a.v === null || b.v === null ? compararOrden(a.v, b.v) : o.dir * compararOrden(a.v, b.v)) || a.k - b.k);
    filas.forEach(({ tr }) => tabla.tBodies[0].appendChild(tr));
  });
}
// Primer clic: ascendente; el siguiente, descendente.
export function clicOrden(th) {
  ui.orden ??= {};
  const clave = th.dataset.ordenTabla;
  const prev = ui.orden[clave];
  ui.orden[clave] = { th: th.cellIndex, dir: prev?.th === th.cellIndex ? -prev.dir : 1 };
  renderView();
}

// ---------- selección múltiple (casillas en las tablas) ----------
// ui.sel guarda los ids marcados. Cada vista olvida lo que ya no se ve (podarSel) y app.js gestiona los clics.
export const podarSel = (ids) => { const v = new Set(ids); ui.sel = new Set([...ui.sel].filter((id) => v.has(id))); return ui.sel; };
export const thSel = (ids) => `<th class="sel"><input type="checkbox" data-sel-todas ${ids.length && ids.every((id) => ui.sel.has(id)) ? 'checked' : ''} aria-label="Seleccionar todas"></th>`;
export const tdSel = (id) => `<td class="sel"><input type="checkbox" data-sel="${id}" ${ui.sel.has(id) ? 'checked' : ''} aria-label="Seleccionar"></td>`;
export const claseSel = (id) => (ui.sel.has(id) ? 'seleccionada' : '');
// Barra que aparece al marcar algo: cuántos y "Borrar".
export const barraBorrar = (n) => (n ? `<div class="barra-sel activa"><strong>${n} ${n === 1 ? 'seleccionado' : 'seleccionados'}</strong>
  <button class="danger" data-action="borrar-sel">Borrar ${n}</button><button class="ghost" data-action="sel-ninguna">Quitar selección</button></div>` : '');

export const kpi = (label, value, cls = '') => `<div class="kpi ${cls}"><span>${label}</span><strong>${value}</strong></div>`;
// Mes en español ("diciembre 2026") sea cual sea el idioma del navegador; al pulsarlo se abre el selector nativo.
export const monthInput = () => `<span class="stepper"><button class="ghost" data-action="mes" data-id="-1" title="Mes anterior">‹</button>
  <label class="mes-picker" title="Elegir mes"><strong>${nombreMes(ui.mes)}</strong><input type="month" data-bind="mes" value="${ui.mes}" aria-label="Elegir mes"></label>
  <button class="ghost" data-action="mes" data-id="1" title="Mes siguiente">›</button></span>`;
// Selector Mes / Año, compartido por Resumen, Sesiones, Clínicas y Gastos.
export const esAnual = () => ui.periodo === 'anio';
export const prefijo = () => (esAnual() ? `${ui.anio}-` : ui.mes);          // fecha.startsWith(prefijo())
export const nombrePeriodo = () => (esAnual() ? `${ui.anio}` : nombreMes(ui.mes));
export const periodoInput = () => `<span class="seg">
    <button class="${esAnual() ? '' : 'on'}" data-action="periodo" data-id="mes">Mes</button><button class="${esAnual() ? 'on' : ''}" data-action="periodo" data-id="anio">Año</button>
  </span>${esAnual() ? `<span class="stepper"><button class="ghost" data-action="anio-delta" data-id="-1" title="Año anterior">‹</button><strong class="anio">${ui.anio}</strong><button class="ghost" data-action="anio-delta" data-id="1" title="Año siguiente">›</button></span>` : monthInput()}`;
export const moverMes = (ym, delta) => {
  const [y, m] = ym.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`;
};
// Columnas de dinero comunes a Resumen e Histórico.
export const HEAD_DINERO = '<th class="num">Sesiones</th><th class="num">Bruto sesiones</th><th class="num">Comisiones</th><th class="num">Pendiente</th>'
  + '<th class="num">Otros ingr.</th><th class="num">IRPF ret.</th><th class="num">Gastos</th><th class="num">Provisión</th><th class="num">Neto</th>';
export const colsDinero = (a) => `<td class="num">${a.n}</td><td class="num">${money(a.bruto)}</td><td class="num">${a.comisiones ? money(a.comisiones) : '—'}</td>
  <td class="num ${a.pendiente > 0 ? 'warn-text' : ''}">${a.pendiente ? money(a.pendiente) : '—'}</td>
  <td class="num">${a.otros ? money(a.otros) : '—'}</td><td class="num">${a.irpfRetenido ? money(a.irpfRetenido) : '—'}</td>
  <td class="num">${money(a.gastos)}</td><td class="num">${a.provision ? money(a.provision) : '—'}</td><td class="num"><strong>${money(a.neto)}</strong></td>`;
export const NOTA_NETO = 'Neto = cobrado − comisiones − IRPF retenido + otros ingresos − gastos − provisión para Hacienda. '
  + 'Bruto incluye lo pendiente de cobro. Es orientativo, no sustituye a la gestoría.';
export const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
// Clave de "por clínica": la clínica de la sesión, 'emp:<id>' para los cobros a empresas, '' para particulares.
export const claveOrigen = (s) => (esEmpresa(getPaciente(s.pacienteId)) ? `emp:${s.pacienteId}` : s.clinicaId || '');
export const nombreOrigen = (k) => (k.startsWith('emp:') ? `${nombrePaciente(k.slice(4))} (empresa)` : k ? nombreClinica(k) || '(clínica eliminada)' : 'Particular');
export const linkFicha = (pid) => `<a href="#" data-action="ver-ficha" data-id="${pid}">${esc(nombrePaciente(pid))}</a>`;
export const recorte = (t, n = 90) => { const x = String(t || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n)}…` : x; };
export const sumIrpf = (arr) => arr.reduce((a, x) => a + (x.irpf || 0), 0);
export const getFactura = (id) => (id ? store.data.facturas.find((f) => f.id === id) : null);
export const findIn = (list, id) => {
  const x = list.find((i) => i.id === id);
  if (!x) throw new Error('Este elemento ya no existe (¿cambió en otro equipo?)');
  return x;
};
export function download(name, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
