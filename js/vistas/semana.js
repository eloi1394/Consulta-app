// Pestaña Semana: las sesiones de una semana (lunes a domingo) por día y hora. Sirve para ver la agenda y para
// programar sesiones futuras ("+" en cada día). Una sesión futura sin cobrar es "programada" y no cuenta en el dinero
// hasta que llega su fecha (ver calculos.js).
import { esProgramada } from '../calculos.js';
import {
  store, money, today, esc, pad, ui, getPaciente, nombrePaciente, esEmpresa, nombreClinica, kpi, sum,
} from './comun.js';

const DIAS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const aFecha = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
const deFecha = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
export const sumarDias = (iso, n) => { const dt = deFecha(iso); dt.setDate(dt.getDate() + n); return aFecha(dt); };
// Lunes de la semana de una fecha.
export const lunesDe = (iso) => sumarDias(iso, -((deFecha(iso).getDay() + 6) % 7));

const tituloSemana = (lunes) => {
  const dom = sumarDias(lunes, 6);
  const [y1, m1, d1] = lunes.split('-').map(Number);
  const [y2, m2, d2] = dom.split('-').map(Number);
  if (m1 === m2) return `${d1}–${d2} de ${MESES_CORTOS[m1 - 1]} ${y2}`;
  return `${d1} ${MESES_CORTOS[m1 - 1]}${y1 !== y2 ? ` ${y1}` : ''} – ${d2} ${MESES_CORTOS[m2 - 1]} ${y2}`;
};

export function viewSemana() {
  const hoy = today();
  ui.semana ??= lunesDe(hoy);
  const lunes = ui.semana;
  const dias = DIAS.map((nombre, i) => ({ nombre, fecha: sumarDias(lunes, i) }));
  const ses = store.data.sesiones.filter((s) => s.fecha >= lunes && s.fecha <= dias[6].fecha);
  // Sábado y domingo solo salen si tienen sesiones, para dar más espacio a los días laborables.
  const visibles = dias.filter((d, i) => i < 5 || ses.some((s) => s.fecha === d.fecha));
  const delDia = (f) => ses.filter((s) => s.fecha === f)
    .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || (a.creado || '').localeCompare(b.creado || ''));

  const tarjeta = (s) => {
    const p = getPaciente(s.pacienteId);
    const prog = esProgramada(s, hoy);
    const estado = s.cancelada ? '<span class="tag">cancelada</span>' : s.seguimiento ? '' : prog ? '<span class="tag prog">programada</span>'
      : s.pagado ? '<span class="tag ok">cobrada</span>' : '<span class="tag warn">pendiente</span>';
    const origen = esEmpresa(p) ? 'cobro mensual' : s.seguimiento ? `vía ${esc(nombrePaciente(p?.empresaId))}` : esc(nombreClinica(s.clinicaId) || 'Particular');
    return `
      <button class="cita ${s.seguimiento ? 'seguimiento' : ''} ${prog ? 'programada' : ''} ${s.cancelada ? 'cancelada' : ''}" data-action="editar-sesion" data-id="${s.id}">
        <span class="cita-hora">${s.hora ? esc(s.hora) : '<span class="muted">sin hora</span>'}</span>
        <strong>${esc(p?.nombre ?? '—')}</strong>
        <span class="cita-meta">${origen}${s.importe ? ` · ${money(s.importe)}` : ''}</span>
        ${estado}
      </button>`;
  };

  const conDinero = ses.filter((s) => !s.seguimiento && s.importe > 0);
  const hechas = conDinero.filter((s) => !esProgramada(s, hoy));
  const progs = ses.filter((s) => esProgramada(s, hoy));
  const pend = hechas.filter((s) => !s.pagado);
  const esEstaSemana = lunes === lunesDe(hoy);

  return `
  <div class="toolbar">
    <h2>Semana · ${tituloSemana(lunes)}</h2>
    <span class="stepper">
      <button class="ghost" data-action="semana" data-id="-7" title="Semana anterior">‹</button>
      <button class="ghost" data-action="semana" data-id="7" title="Semana siguiente">›</button>
    </span>
    ${esEstaSemana ? '' : '<button data-action="semana" data-id="hoy">Hoy</button>'}
    <span class="spacer"></span>
    <button class="primary" data-action="nueva-sesion-dia" data-id="${esEstaSemana ? hoy : lunes}">+ Nueva sesión</button>
  </div>
  <div class="kpis">
    ${kpi('Sesiones', ses.filter((s) => !esEmpresa(getPaciente(s.pacienteId))).length)}
    ${kpi('Bruto realizado', money(sum(hechas)))}
    ${pend.length ? kpi('Pendiente de cobro', money(sum(pend)), 'warn') : ''}
    ${progs.length ? kpi('Programadas', `${progs.length} <small class="muted">${money(sum(progs))} previstos</small>`) : ''}
  </div>
  <div class="semana" style="--dias: ${visibles.length}">
    ${visibles.map((d) => {
      const lista = delDia(d.fecha);
      const [, m, n] = d.fecha.split('-').map(Number);
      return `
      <section class="dia ${d.fecha === hoy ? 'hoy' : ''} ${d.fecha < hoy ? 'pasado' : ''}">
        <header><span class="dia-nombre">${d.nombre}</span> <strong>${n}</strong> <span class="muted small">${MESES_CORTOS[m - 1]}</span></header>
        <div class="citas">${lista.map(tarjeta).join('') || '<p class="muted small vacio">—</p>'}</div>
        <button class="ghost small anadir" data-action="nueva-sesion-dia" data-id="${d.fecha}" title="Nueva sesión el ${d.nombre} ${n}">+ Añadir</button>
      </section>`;
    }).join('')}
  </div>
  <p class="muted small">Pulsa una sesión para editarla o "+ Añadir" para programar una en ese día. Las sesiones de días que aún no han
    llegado salen como <strong>programadas</strong> y no cuentan como pendientes de cobro ni en los totales hasta su fecha.</p>`;
}
