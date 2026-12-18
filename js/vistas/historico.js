// Pestaña Histórico: año a año, mes a mes y gráfico de neto.
import { agregarPorMes, nuevoAgr, cerrarAgr, sumarAgr, desglosePorMes, desglosePorAnio } from '../calculos.js';
import {
  store, money, pad, today, esc, MESES, ui, kpi,
  HEAD_DINERO, colsDinero, NOTA_NETO, MES_CORTO, nombreOrigen,
} from './comun.js';

// ---------- histórico ----------

// Totales por mes 'YYYY-MM' (con IRPF, otros ingresos y provisión) y por clínica/empresa y año.
export function agregados() {
  const d = store.data;
  const { porMes } = agregarPorMes(d, today());
  const anios = [...new Set([...Object.keys(porMes).map((k) => k.slice(0, 4)), today().slice(0, 4)])].sort();
  const porClinica = Object.fromEntries(anios.map((y) => [y, desglosePorAnio(d, y, today())]));
  const delAnio = (y) => MES_CORTO.map((_, i) => cerrarAgr(porMes[`${y}-${pad(i + 1)}`] ?? nuevoAgr()));
  return { anios, delAnio, porClinica };
}

// Bruto general = sesiones + otros ingresos (p. ej. una prestación); si hay otros ingresos, se ve de dónde sale.
const desgloseBruto = (t) => (t.otros ? `<small class="muted">${money(t.bruto)} sesiones + ${money(t.otros)} otros ingresos</small>` : '');

export function variacion(actual, previo) {
  if (!previo) return '';
  const pct = Math.round(((actual - previo) / Math.abs(previo)) * 100);
  return `<small class="${pct >= 0 ? 'up' : 'down'}">${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)} % vs año anterior</small>`;
}

export const pasoBonito = (rango) => {
  const bruto = rango / 4 || 1;
  const pot = 10 ** Math.floor(Math.log10(bruto));
  return [1, 2, 2.5, 5, 10].map((f) => f * pot).find((x) => x >= bruto);
};

// Barras de neto (por mes o por año). SVG sin librerías; el detalle sale al pasar el ratón.
//  items: [{ a: agregado, label: 'ene', titulo: 'enero 2025', action, id }]
export function graficoNeto(items, aria) {
  const meses = items.map((it) => it.a);
  const W = 720, H = 240, L = 64, R = 8, T = 12, B = 28;
  const vals = meses.map((m) => m.neto);
  const step = pasoBonito(Math.max(...vals, 0) - Math.min(...vals, 0));
  const max = Math.ceil(Math.max(...vals, 0) / step) * step || step;
  const min = Math.floor(Math.min(...vals, 0) / step) * step;
  const yPx = (v) => T + ((max - v) / (max - min)) * (H - T - B);
  const band = (W - L - R) / items.length;
  const bw = Math.min(band * 0.62, 36);
  const ticks = [];
  for (let v = min; v <= max + 1e-9; v += step) ticks.push(v);
  const eurCorto = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  const barra = (x, v) => {
    const y0 = yPx(0), y1 = yPx(v), h = Math.abs(y1 - y0);
    if (h < 0.5) return '';
    const r = Math.min(4, h, bw / 2);
    return v >= 0
      ? `<path class="bar" d="M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 + r}V${y0}Z"/>`
      : `<path class="bar neg" d="M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + bw - r}Q${x + bw},${y1} ${x + bw},${y1 - r}V${y0}Z"/>`;
  };
  const tip = (m, i) => esc(`<strong>${items[i].titulo}</strong>
    <span>Sesiones</span><b>${m.n}</b><span>Bruto</span><b>${money(m.bruto)}</b><span>Comisiones</span><b>${money(m.comisiones)}</b>
    ${m.otros ? `<span>Otros ingresos</span><b>${money(m.otros)}</b>` : ''}${m.irpfRetenido ? `<span>IRPF retenido</span><b>${money(m.irpfRetenido)}</b>` : ''}
    <span>Gastos</span><b>${money(m.gastos)}</b>${m.provision ? `<span>Provisión</span><b>${money(m.provision)}</b>` : ''}<span>Neto</span><b>${money(m.neto)}</b>`);
  return `
  <div class="chart">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">
      ${ticks.map((v) => `<line class="${v === 0 ? 'zero' : 'grid'}" x1="${L}" x2="${W - R}" y1="${yPx(v)}" y2="${yPx(v)}"/>
        <text class="axis" x="${L - 8}" y="${yPx(v) + 4}" text-anchor="end">${eurCorto.format(v)}</text>`).join('')}
      ${meses.map((m, i) => {
        const x = L + band * i + (band - bw) / 2;
        return `${barra(x, m.neto)}
        <text class="axis" x="${L + band * i + band / 2}" y="${H - 8}" text-anchor="middle">${esc(items[i].label)}</text>
        <rect class="hit" x="${L + band * i}" y="${T}" width="${band}" height="${H - T - B}" data-tip="${tip(m, i)}" data-action="${items[i].action}" data-id="${items[i].id}"/>`;
      }).join('')}
    </svg>
    <div class="tooltip" hidden></div>
  </div>`;
}

export const histModoInput = () => `<span class="seg">
    <button class="${ui.histModo === 'todos' ? '' : 'on'}" data-action="hist-modo" data-id="anio">Un año</button><button class="${ui.histModo === 'todos' ? 'on' : ''}" data-action="hist-modo" data-id="todos">Todos los años</button>
  </span>`;

// Vista anual: un resumen por año, con su evolución y el reparto por clínica.
export function viewHistoricoTodos({ anios, delAnio, porClinica }) {
  const porAnio = anios.map((a) => ({ anio: a, t: sumarAgr(delAnio(a)) }));
  const tot = sumarAgr(porAnio.map((x) => x.t));
  const clinIds = [...new Set(anios.flatMap((a) => Object.keys(porClinica[a] ?? {})))]
    .map((id) => ({ id, nombre: nombreOrigen(id) }))
    .sort((a, b) => (!a.id) - (!b.id) || a.nombre.localeCompare(b.nombre, 'es'));
  const cols = colsDinero;
  return `
  <div class="toolbar"><h2>Histórico · todos los años</h2>${histModoInput()}</div>
  <div class="kpis">
    ${kpi('Años', anios.length)}
    ${kpi('Sesiones', tot.n)}
    ${kpi('Bruto', `${money(tot.bruto + tot.otros)}${desgloseBruto(tot)}`)}
    ${kpi('Comisiones clínicas', money(tot.comisiones))}
    ${kpi('Gastos', money(tot.gastos))}
    ${kpi('IRPF retenido + provisión', money(tot.irpfRetenido + tot.provision))}
    ${kpi('Neto', money(tot.neto), 'accent')}
  </div>
  <section class="card">
    <h3>Neto por año</h3>
    ${graficoNeto(porAnio.map(({ anio, t }) => ({ a: t, label: anio, titulo: anio, action: 'anio', id: anio })), 'Neto por año')}
  </section>
  <section class="card">
    <h3>Año a año</h3>
    <div class="scroll"><table class="historico">
      <thead><tr><th>Año</th>${HEAD_DINERO}<th class="num">vs año anterior</th></tr></thead>
      <tbody>${porAnio.map(({ anio, t }, i) => `
        <tr class="clickable" data-action="anio" data-id="${anio}"><td>${anio}</td>${cols(t)}<td class="num">${i ? variacion(t.neto, porAnio[i - 1].t.neto).replace(' vs año anterior', '') || '—' : '—'}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td>${cols(tot)}<td></td></tr></tfoot>
    </table></div>
    <p class="muted small">Pulsa un año para ver su detalle mes a mes. El año en curso está incompleto. ${NOTA_NETO}</p>
  </section>
  ${clinIds.length ? `<section class="card">
    <h3>Neto por clínica / empresa y año</h3>
    <table><thead><tr><th>Origen</th>${anios.map((a) => `<th class="num">${a}</th>`).join('')}</tr></thead>
    <tbody>${clinIds.map((c) => `<tr><td>${esc(c.nombre)}</td>${anios.map((a) => {
      const x = porClinica[a]?.[c.id];
      return `<td class="num">${x ? `${money(x.bruto - x.comisiones)} <span class="muted small">(${x.n})</span>` : '—'}</td>`;
    }).join('')}</tr>`).join('')}</tbody></table>
    <p class="muted small">Bruto − comisión de todas las sesiones (cobradas o no); entre paréntesis, nº de sesiones.</p>
  </section>` : ''}`;
}

// Desglose de un año: una fila por mes y una columna por clínica/empresa (lo que gana ella, sesiones, bruto y comisión),
// más los gastos del mes por categoría.
function seccionDesglose(y) {
  const meses = desglosePorMes(store.data, y, today());
  const yms = Object.keys(meses).sort();
  if (!yms.length) return '';
  const total = { origenes: {}, gastos: {} };
  for (const ym of yms) {
    for (const [k, o] of Object.entries(meses[ym].origenes)) {
      const t = (total.origenes[k] ??= { n: 0, cobros: 0, bruto: 0, comisiones: 0 });
      for (const c in t) t[c] += o[c];
    }
    for (const [k, v] of Object.entries(meses[ym].gastos)) total.gastos[k] = (total.gastos[k] || 0) + v;
  }
  const claves = Object.keys(total.origenes).sort((a, b) => total.origenes[b].bruto - total.origenes[a].bruto);
  const celda = (o) => (!o ? '<td class="num muted">—</td>' : `<td class="num"><strong>${money(o.bruto - o.comisiones)}</strong>
    <div class="muted small">${o.n} ${o.n === 1 ? 'sesión' : 'sesiones'}</div>
    ${o.comisiones ? `<div class="muted small">${money(o.bruto)} − ${money(o.comisiones)}</div>` : ''}</td>`);
  const celdaGastos = (g) => {
    const cats = Object.entries(g).sort((a, b) => b[1] - a[1]);
    return cats.length ? `<td class="num"><strong>${money(cats.reduce((a, [, v]) => a + v, 0))}</strong>
      ${cats.map(([k, v]) => `<div class="muted small">${esc(k)} ${money(v)}</div>`).join('')}</td>` : '<td class="num muted">—</td>';
  };
  const fila = (x) => `${claves.map((k) => celda(x.origenes[k])).join('')}${celdaGastos(x.gastos)}`;
  return `
  <section class="card">
    <h3>Clínicas, empresas y gastos, mes a mes</h3>
    <div class="scroll"><table class="historico desglose">
      <thead><tr><th></th>${claves.map((k) => `<th class="num">${esc(nombreOrigen(k))}</th>`).join('')}<th class="num">Gastos</th></tr></thead>
      <tbody>${yms.map((ym) => `<tr class="clickable" data-action="ir-mes" data-id="${ym}"><td>${MESES[Number(ym.slice(5)) - 1]}</td>${fila(meses[ym])}</tr>`).join('')}</tbody>
      <tfoot><tr><td>Total ${y}</td>${fila(total)}</tr></tfoot>
    </table></div>
    <p class="muted small">En negrita, lo que ganas: bruto − comisión, esté cobrado o no y antes de IRPF. En las empresas, las sesiones son las de seguimiento de sus pacientes.
      Las canceladas cuentan como sesión, sin importe; las programadas no cuentan hasta su fecha. Los gastos no incluyen la provisión para Hacienda.</p>
  </section>`;
}

export function viewHistorico() {
  const agr = agregados();
  if (ui.histModo === 'todos') return viewHistoricoTodos(agr);
  const { anios, delAnio, porClinica } = agr;
  const y = ui.anio;
  const meses = delAnio(y);
  const tot = sumarAgr(meses);
  const prevY = String(Number(y) - 1);
  const prev = anios.includes(prevY) ? sumarAgr(delAnio(prevY)) : null;
  const cols = colsDinero;
  const head = HEAD_DINERO;
  const filas = [];
  for (let q = 0; q < 4; q++) {
    for (let i = q * 3; i < q * 3 + 3; i++) {
      const m = meses[i];
      filas.push(`<tr class="clickable ${m.bruto || m.n || m.gastos || m.otros ? '' : 'vacio'}" data-action="ir-mes" data-id="${y}-${pad(i + 1)}"><td>${MESES[i]}</td>${cols(m)}</tr>`);
    }
    filas.push(`<tr class="subtotal"><td>${q + 1}º trimestre</td>${cols(sumarAgr(meses.slice(q * 3, q * 3 + 3)))}</tr>`);
  }
  const clin = Object.entries(porClinica[y] ?? {}).map(([id, c]) => ({ id, ...c, nombre: nombreOrigen(id) }))
    .sort((a, b) => b.bruto - a.bruto);
  const idx = anios.indexOf(y);
  return `
  <div class="toolbar">
    <h2>Histórico ${y}</h2>
    ${histModoInput()}
    <span class="stepper">
      <button class="ghost" data-action="anio" data-id="${anios[idx - 1] ?? ''}" ${idx > 0 ? '' : 'disabled'} title="Año anterior">‹</button>
      <select data-bind="anio">${anios.map((a) => `<option ${a === y ? 'selected' : ''}>${a}</option>`).join('')}</select>
      <button class="ghost" data-action="anio" data-id="${anios[idx + 1] ?? ''}" ${idx < anios.length - 1 ? '' : 'disabled'} title="Año siguiente">›</button>
    </span>
  </div>
  <div class="kpis">
    ${kpi('Sesiones', `${tot.n}${variacion(tot.n, prev?.n)}`)}
    ${kpi('Bruto', `${money(tot.bruto + tot.otros)}${desgloseBruto(tot)}${variacion(tot.bruto + tot.otros, prev && prev.bruto + prev.otros)}`)}
    ${kpi('Comisiones clínicas', money(tot.comisiones))}
    ${kpi('Gastos', money(tot.gastos))}
    ${kpi('IRPF retenido + provisión', money(tot.irpfRetenido + tot.provision))}
    ${kpi('Neto', `${money(tot.neto)}${variacion(tot.neto, prev?.neto)}`, 'accent')}
  </div>
  <section class="card">
    <h3>Neto por mes</h3>
    ${tot.bruto || tot.n || tot.gastos || tot.otros ? graficoNeto(meses.map((a, i) => ({ a, label: MES_CORTO[i], titulo: `${MESES[i]} ${y}`, action: 'ir-mes', id: `${y}-${pad(i + 1)}` })), `Neto por mes en ${y}`)
      : `<p class="empty">No hay datos en ${y}.</p>`}
  </section>
  <section class="card">
    <h3>Mes a mes</h3>
    <div class="scroll"><table class="historico">
      <thead><tr><th></th>${head}</tr></thead>
      <tbody>${filas.join('')}</tbody>
      <tfoot><tr><td>Total ${y}</td>${cols(tot)}</tr></tfoot>
    </table></div>
    <p class="muted small">Pulsa un mes para ver su resumen. La provisión se apunta en el último mes de cada trimestre. ${NOTA_NETO}</p>
  </section>
  ${seccionDesglose(y)}
  <div class="grid2">
    <section class="card">
      <h3>Por clínica / empresa en ${y}</h3>
      ${clin.length ? `<table class="ordenable"><thead><tr><th>Origen</th><th class="num">Sesiones</th><th class="num">Bruto</th><th class="num">Comisión</th><th class="num">Neto</th><th class="num">% del bruto</th></tr></thead>
      <tbody>${clin.map((c) => `<tr><td>${esc(c.nombre)}</td><td class="num">${c.n}</td><td class="num">${money(c.bruto)}</td><td class="num">${money(c.comisiones)}</td>
        <td class="num">${money(c.bruto - c.comisiones)}</td><td class="num muted">${tot.bruto ? Math.round((c.bruto / tot.bruto) * 100) : 0} %</td></tr>`).join('')}</tbody></table>`
      : '<p class="empty">Sin sesiones este año.</p>'}
    </section>
    <section class="card">
      <h3>Todos los años</h3>
      <table><thead><tr><th>Año</th><th class="num">Sesiones</th><th class="num">Bruto</th><th class="num">Gastos</th><th class="num">Neto</th></tr></thead>
      <tbody>${anios.slice().reverse().map((a) => { const t = sumarAgr(delAnio(a)); return `
        <tr class="clickable ${a === y ? 'actual' : ''}" data-action="anio" data-id="${a}"><td>${a}</td><td class="num">${t.n}</td><td class="num">${money(t.bruto)}</td><td class="num">${money(t.gastos)}</td><td class="num"><strong>${money(t.neto)}</strong></td></tr>`; }).join('')}
      </tbody></table>
    </section>
  </div>`;
}
