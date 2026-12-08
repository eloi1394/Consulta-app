// Pestaña Resumen.
import { agregarPorMes, sumarAgr, esProgramada } from '../calculos.js';
import {
  store, money, today, esc, getPaciente, nombrePaciente, esEmpresa, ui,
  kpi, esAnual, nombrePeriodo, periodoInput, HEAD_DINERO, colsDinero, NOTA_NETO,
} from './comun.js';

// ---------- vistas ----------
// Totales de los meses 'YYYY-MM' que cumplan pred (se le pasa 'YYYY-MM-01', así sirve el mismo filtro que para fechas).
export function periodo(pred) {
  const { porMes } = agregarPorMes(store.data, today());
  return sumarAgr(Object.entries(porMes).filter(([ym]) => pred(`${ym}-01`)).map(([, a]) => a));
}

// Cifra secundaria, más pequeña que las principales.
const mini = (label, value) => `<div><span>${label}</span><strong>${value}</strong></div>`;

export function viewResumen() {
  const anual = esAnual();
  const [y, m] = anual ? [Number(ui.anio), 1] : ui.mes.split('-').map(Number);
  const q = Math.ceil(m / 3);
  const enTri = (f, t) => { const [fy, fm] = f.split('-').map(Number); return fy === y && Math.ceil(fm / 3) === t; };
  const anio = periodo((f) => f.startsWith(`${y}-`));
  const mes = anual ? anio : periodo((f) => f.startsWith(ui.mes));

  const pend = {};
  store.data.sesiones.filter((s) => !s.pagado && s.importe > 0 && !esProgramada(s, today())).forEach((s) => {
    pend[s.pacienteId] ??= { n: 0, total: 0 };
    pend[s.pacienteId].n += 1;
    pend[s.pacienteId].total += s.importe || 0;
  });
  const pendRows = Object.entries(pend).sort((a, b) => b[1].total - a[1].total);
  const row = (label, p) => `<tr><td>${label}</td>${colsDinero(p)}</tr>`;

  return `
  <div class="toolbar"><h2>Resumen de ${nombrePeriodo()}</h2>${periodoInput()}</div>
  <div class="kpis kpis-4">
    ${kpi('Sesiones', mes.n)}
    ${kpi('Cobrado', money(mes.cobrado))}
    ${kpi('Pendiente de cobro', money(mes.pendiente), mes.pendiente > 0 ? 'warn' : '')}
    ${kpi('Neto', money(mes.neto), 'accent')}
  </div>
  <div class="kpis-mini">
    ${mini('Comisiones clínicas', money(mes.comisiones))}
    ${mes.otros ? mini('Otros ingresos', money(mes.otros)) : ''}
    ${mini('Gastos', money(mes.gastos))}
    ${mini('IRPF retenido + provisión', money(mes.irpfRetenido + mes.provision))}
    ${mes.programadas ? mini('Programadas', `${mes.programadas}${mes.previsto ? ` · ${money(mes.previsto)}` : ''}`) : ''}
  </div>
  <section class="card">
      <h3>Periodos</h3>
      <div class="scroll"><table><thead><tr><th></th>${HEAD_DINERO}</tr></thead>
      <tbody>${anual
        ? [1, 2, 3, 4].map((t) => row(`${t}T ${y}`, periodo((f) => enTri(f, t)))).join('') + row(`<strong>Año ${y}</strong>`, anio)
        : row('Mes', mes) + row(`${q}T ${y}`, periodo((f) => enTri(f, q))) + row(`Año ${y}`, anio)}</tbody></table></div>
      <p class="muted small">${NOTA_NETO}</p>
  </section>
  <section class="card">
      <h3>Pendiente de cobro (todas las fechas)</h3>
      ${pendRows.length ? `<table><tbody>${pendRows.map(([id, p]) => `
        <tr class="clickable" data-action="ver-paciente" data-id="${id}"><td>${esc(nombrePaciente(id))}</td><td class="num">${p.n} ${esEmpresa(getPaciente(id)) ? (p.n === 1 ? 'cobro' : 'cobros') : (p.n === 1 ? 'sesión' : 'sesiones')}</td><td class="num"><strong>${money(p.total)}</strong></td></tr>`).join('')}
      </tbody></table>` : '<p class="empty">Nada pendiente 🎉</p>'}
  </section>`;
}
