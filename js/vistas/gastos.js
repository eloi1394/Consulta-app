// Pestaña Gastos: gastos, provisión para Hacienda y gastos periódicos.
import {
  agregarPorMes, provisionCfg, FRECUENCIAS, NOMBRE_FRECUENCIA, ocurrencias, recurrentesPendientes, proximoCargo, costeAnual,
} from '../calculos.js';
import {
  store, money, today, fmtDate, esc, num, sum, uid,
  fmtNum, CATEGORIAS, prefijo, nombrePeriodo, periodoInput, findIn,
podarSel, thSel, tdSel, claseSel, barraBorrar, ui,
} from './comun.js';
import { openForm, mostrar } from './formularios.js';

// Provisiones (gasto automático trimestral) que caen dentro del periodo que se está viendo.
export function provisionesDelPeriodo() {
  return agregarPorMes(store.data, today()).provisiones.filter((p) => p.fecha.startsWith(prefijo()));
}
export const descProvision = (cfg) => `${fmtNum(cfg.pct)} % de ${cfg.base === 'beneficio' ? 'beneficio' : 'ingresos'}${cfg.restarIrpf ? ' − IRPF retenido' : ''}`;

// Provisión de un trimestre: provisional (calculada o ajustada a mano) o pagada (importe real pagado a Hacienda).
// Importe vacío y sin marcar como pagada = volver al cálculo automático.
export function formProvision(clave) {
  const p = agregarPorMes(store.data, today()).provisiones.find((x) => x.clave === clave);
  if (!p) return;
  const cfg = provisionCfg(store.data);
  const form = openForm({
    title: `Provisión Hacienda ${p.trimestre}T ${p.anio}`,
    fields: [
      { name: 'calculo', type: 'note' },
      { name: 'importe', label: 'Importe (€) — vacío = usar el cálculo automático' },
      { name: 'pagado', label: 'Ya pagado a Hacienda (el importe es lo que se ha pagado)', type: 'checkbox' },
      { name: 'fechaPago', label: 'Fecha del pago', type: 'date', half: true },
    ],
    values: { importe: p.manual ? fmtNum(p.importe) : '', pagado: p.pagado, fechaPago: p.fechaPago || today() },
    onSave: (v) => {
      const txt = String(v.importe).trim();
      if (txt && !/^\d+([.,]\d{1,2})?$/.test(txt)) throw new Error('Escribe un importe, p. ej. 412,50');
      if (v.pagado && !txt) throw new Error('Escribe el importe que se ha pagado');
      if (v.pagado && !v.fechaPago) throw new Error('Escribe la fecha del pago');
      return store.update((d) => {
        d.ajustes ??= {};
        const m = (d.ajustes.provisionManual ??= {});
        if (txt) m[clave] = { importe: num(txt), pagado: v.pagado, fechaPago: v.pagado ? v.fechaPago : '' };
        else delete m[clave];
      });
    },
  });
  form.querySelector('[data-note=calculo]').innerHTML = `Cálculo automático (${esc(descProvision(cfg))}): <strong>${money(p.calculado)}</strong>`
    + ` · base ${money(p.base)}${p.retenido ? ` · IRPF ya retenido ${money(p.retenido)}` : ''}.<br>`
    + 'Es aproximado (no incluye todos los gastos deducibles). Ajusta el importe si lo sabes y, cuando pagues, márcalo como pagado con lo que se ha pagado.';
  const { pagado } = form.elements;
  const ajustar = () => mostrar(form, 'fechaPago', pagado.checked);
  pagado.onchange = ajustar; ajustar();
}

// Estado de una provisión para mostrar en Gastos.
export const estadoProvision = (p) => (p.pagado ? `<span class="tag ok">pagada ${fmtDate(p.fechaPago)}</span>`
  : `<span class="tag">provisional${p.manual ? ' · ajustada' : ''}${p.enCurso ? ' · en curso' : ''}</span>`);

export function viewGastos() {
  const lista = store.data.gastos.filter((g) => g.fecha.startsWith(prefijo())).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const provs = provisionesDelPeriodo();
  const cfg = provisionCfg(store.data);
  const totProv = provs.reduce((a, p) => a + p.importe, 0);
  // La selección abarca los gastos del periodo y los gastos periódicos (dos tablas, una misma barra en cada una).
  const sel = podarSel([...lista, ...store.data.recurrentes].map((x) => x.id));
  return `
  <div class="toolbar"><h2>Gastos</h2>${periodoInput()}<span class="spacer"></span><button data-action="nuevo-recurrente">+ Gasto periódico</button><button class="primary" data-action="nuevo-gasto">+ Nuevo gasto</button></div>
  <section class="card">
  ${barraBorrar(sel.size)}
  ${lista.length || provs.length ? `<table class="ordenable">
    <thead><tr>${thSel(lista.map((g) => g.id))}<th>Fecha</th><th>Concepto</th><th>Categoría</th><th class="num">Importe</th><th></th></tr></thead>
    <tbody>${provs.map((p) => `
      <tr class="auto" title="Base: ${esc(money(p.base))}${p.retenido ? ` · IRPF retenido: ${esc(money(p.retenido))}` : ''}">
        <td></td><td>${fmtDate(p.fecha)}</td><td>Provisión Hacienda ${p.trimestre}T ${p.anio} ${estadoProvision(p)}</td>
        <td class="muted">${p.manual ? `Calculado: ${money(p.calculado)}` : `Automático · ${descProvision(cfg)}`}</td><td class="num">${money(p.importe)}</td>
        <td class="right"><button class="ghost" data-action="ajustar-provision" data-id="${p.clave}">${p.pagado ? 'Editar' : 'Ajustar / pagar'}</button></td></tr>`).join('')}
    ${lista.map((g) => `
      <tr class="${claseSel(g.id)}">${tdSel(g.id)}<td>${fmtDate(g.fecha)}</td><td>${esc(g.concepto)}${g.recurrenteId ? ' <span class="tag" title="Creado por un gasto periódico">periódico</span>' : ''}</td><td class="muted">${esc(g.categoria)}</td><td class="num">${money(g.importe)}</td>
      <td class="right"><button class="ghost" data-action="editar-gasto" data-id="${g.id}">Editar</button></td></tr>`).join('')}
    </tbody>
    <tfoot><tr><td colspan="4">Total${totProv ? ` (gastos ${money(sum(lista))} + provisión ${money(totProv)})` : ''}</td><td class="num">${money(sum(lista) + totProv)}</td><td></td></tr></tfoot>
  </table>` : `<p class="empty">No hay gastos en ${nombrePeriodo()}.</p>`}
  <p class="muted small">${cfg.activo && cfg.pct
    ? `La provisión para Hacienda (${descProvision(cfg)}) es aproximada y se apunta sola el último día de cada trimestre. `
      + 'Es provisional: con "Ajustar / pagar" puedes corregir el importe y, cuando pagues a Hacienda, marcarla como pagada con lo que se ha pagado. '
      + 'No apuntes además el pago como gasto o contará dos veces.'
    : 'La provisión trimestral para Hacienda está desactivada (Ajustes).'}</p>
  </section>
  ${seccionRecurrentes()}`;
}

// Lista de gastos periódicos (plantillas) con su próximo cargo y lo que suponen al año.
export function seccionRecurrentes() {
  const rs = store.data.recurrentes.slice().sort((a, b) => (b.activo - a.activo) || a.concepto.localeCompare(b.concepto, 'es'));
  const hoy = today();
  const totalAnual = rs.filter((r) => r.activo).reduce((a, r) => a + costeAnual(r), 0);
  return `
  <section class="card">
    <h3>Gastos periódicos</h3>
    ${barraBorrar(ui.sel.size)}
    ${rs.length ? `<table class="ordenable">
      <thead><tr>${thSel(rs.map((r) => r.id))}<th>Concepto</th><th>Categoría</th><th>Frecuencia</th><th class="num">Importe</th><th>Próximo cargo</th><th class="num">Al año</th><th></th></tr></thead>
      <tbody>${rs.map((r) => `
        <tr class="${r.activo ? '' : 'archived'} ${claseSel(r.id)}">
          ${tdSel(r.id)}<td>${esc(r.concepto)}${r.activo ? '' : ' <span class="tag">pausado</span>'}</td><td class="muted">${esc(r.categoria)}</td>
          <td>${NOMBRE_FRECUENCIA[r.frecuencia] || r.frecuencia}</td><td class="num">${money(r.importe)}</td>
          <td>${fmtDate(proximoCargo(r, hoy)) || '<span class="muted">—</span>'}</td><td class="num">${r.activo ? money(costeAnual(r)) : '—'}</td>
          <td class="right"><button class="ghost" data-action="editar-recurrente" data-id="${r.id}">Editar</button></td>
        </tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="6">Total al año (activos)</td><td class="num">${money(totalAnual)}</td><td></td></tr></tfoot>
    </table>` : '<p class="empty">Ninguno todavía. Ejemplos: cuota de autónomos, alquiler de la consulta, colegio profesional, seguro.</p>'}
    <p class="muted small">Cada cargo se apunta solo como gasto cuando llega su fecha. Luego se puede editar o borrar como cualquier gasto
      (un cargo borrado no vuelve a aparecer). Cambiar el importe aquí afecta a los próximos cargos, no a los ya apuntados.</p>
  </section>`;
}

// Crea los cargos de gastos periódicos que ya tocan. Se llama al entrar y al cambiar de pestaña.
export async function aplicarRecurrentes() {
  if (!store.data || !recurrentesPendientes(store.data, today()).length) return 0;
  let n = 0;
  await store.update((d) => {
    const ahora = new Date().toISOString();
    for (const { r, fecha, clave } of recurrentesPendientes(d, today())) {
      d.gastos.push({ id: uid(), creado: ahora, fecha, concepto: r.concepto, categoria: r.categoria, importe: r.importe, recurrenteId: r.id });
      (r.generados ??= []).push(clave);
      n += 1;
    }
  });
  return n;
}

export const fechaRazonable = (f) => /^\d{4}-\d{2}-\d{2}$/.test(f || '') && f >= '2000' && f < '2100';

export function formRecurrente(r) {
  const form = openForm({
    title: r ? 'Editar gasto periódico' : 'Nuevo gasto periódico',
    fields: [
      { name: 'concepto', label: 'Concepto', required: true },
      { name: 'importe', label: 'Importe de cada cargo (€)', type: 'number', required: true, half: true },
      { name: 'frecuencia', label: 'Frecuencia', type: 'select', options: Object.keys(FRECUENCIAS).map((k) => [k, NOMBRE_FRECUENCIA[k]]), half: true },
      { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS },
      { name: 'desde', label: 'Primer cargo', type: 'date', required: true, half: true },
      { name: 'hasta', label: 'Último cargo (vacío = sin fin)', type: 'date', half: true },
      { name: 'activo', label: 'Activo (desmárcalo para pausarlo)', type: 'checkbox' },
      { name: 'resumen', type: 'note' },
      { name: 'notas', label: 'Notas', type: 'textarea' },
    ],
    values: r ?? { categoria: CATEGORIAS[0], frecuencia: 'mensual', desde: today(), activo: true },
    onSave: async (v) => {
      if (!(v.importe > 0)) throw new Error('Escribe el importe');
      if (!fechaRazonable(v.desde) || (v.hasta && !fechaRazonable(v.hasta))) throw new Error('Revisa el año de las fechas');
      if (v.hasta && v.hasta < v.desde) throw new Error('El último cargo no puede ser anterior al primero');
      await store.update((d) => {
        if (r) Object.assign(findIn(d.recurrentes, r.id), v);
        else d.recurrentes.push({ id: uid(), creado: new Date().toISOString(), generados: [], ...v });
      });
      await aplicarRecurrentes();
    },
    onDelete: r && (() => store.update((d) => {
      d.recurrentes = d.recurrentes.filter((x) => x.id !== r.id);
      for (const g of d.gastos) if (g.recurrenteId === r.id) g.recurrenteId = ''; // los cargos ya apuntados se quedan
    })),
  });
  const { importe, frecuencia, desde, hasta, activo } = form.elements;
  const nota = form.querySelector('[data-note=resumen]');
  nota.classList.add('fija'); // alto fijo: que el formulario no salte mientras se escribe
  const pintar = () => {
    const tmp = { importe: num(importe.value), frecuencia: frecuencia.value, desde: desde.value, hasta: hasta.value, activo: activo.checked };
    // Mientras se teclea el año, el navegador da fechas como 0002-01-15: no se calcula nada hasta que sea completa.
    if (!fechaRazonable(tmp.desde)) { nota.textContent = ''; return; }
    if (tmp.hasta && !fechaRazonable(tmp.hasta)) tmp.hasta = '';
    const hechos = new Set(r?.generados ?? []);
    const nuevos = activo.checked ? ocurrencias(tmp, today()).filter((o) => !hechos.has(o.clave)) : [];
    const prox = proximoCargo(tmp, today());
    nota.innerHTML = `${money(costeAnual(tmp))} al año`
      + (prox ? ` · próximo cargo: ${fmtDate(prox)}` : '')
      + (nuevos.length ? `<br>Al guardar se apuntarán <strong>${nuevos.length} ${nuevos.length === 1 ? 'cargo' : 'cargos'}</strong> que ya han pasado`
        + ` (${fmtDate(nuevos[0].fecha)}${nuevos.length > 1 ? ` … ${fmtDate(nuevos.at(-1).fecha)}` : ''}).` : '');
  };
  for (const el of [importe, frecuencia, desde, hasta, activo]) { el.addEventListener('input', pintar); el.addEventListener('change', pintar); }
  pintar();
  if (r) {
    const del = form.querySelector('[data-act=delete]');
    if (del) del.title = 'Los gastos ya apuntados se quedan';
  }
}

export function formGasto(g) {
  openForm({
    title: g ? 'Editar gasto' : 'Nuevo gasto',
    fields: [
      { name: 'fecha', label: 'Fecha', type: 'date', required: true },
      { name: 'concepto', label: 'Concepto', required: true },
      { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS },
      { name: 'importe', label: 'Importe (€)', type: 'number', required: true },
    ],
    values: g ?? { fecha: today(), categoria: CATEGORIAS[0] },
    onSave: (v) => store.update((d) => {
      if (g) Object.assign(findIn(d.gastos, g.id), v);
      else d.gastos.push({ id: uid(), creado: new Date().toISOString(), ...v });
    }),
    onDelete: g && (() => store.update((d) => { d.gastos = d.gastos.filter((x) => x.id !== g.id); })),
  });
}
