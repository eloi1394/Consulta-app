// Pestaña Ingresos (otros ingresos que no son sesiones).
import {
  store, money, today, fmtDate, esc, sum, uid, empresas,
  CATEGORIAS_INGRESO, prefijo, nombrePeriodo, periodoInput, sumIrpf, findIn, podarSel, thSel, tdSel, claseSel, barraBorrar,
} from './comun.js';
import { openForm } from './formularios.js';

export function viewIngresos() {
  const lista = store.data.ingresos.filter((g) => g.fecha.startsWith(prefijo())).sort((a, b) => b.fecha.localeCompare(a.fecha));
  const sel = podarSel(lista.map((g) => g.id));
  return `
  <div class="toolbar"><h2>Otros ingresos</h2>${periodoInput()}<span class="spacer"></span><button class="primary" data-action="nuevo-ingreso">+ Nuevo ingreso</button></div>
  <section class="card">
  ${barraBorrar(sel.size)}
  ${lista.length ? `<table class="ordenable">
    <thead><tr>${thSel(lista.map((g) => g.id))}<th>Fecha</th><th>Concepto</th><th>Categoría</th><th class="num">Importe</th><th class="num">IRPF</th><th class="num">Líquido</th><th></th></tr></thead>
    <tbody>${lista.map((g) => `
      <tr class="${claseSel(g.id)}">${tdSel(g.id)}<td>${fmtDate(g.fecha)}</td><td>${esc(g.concepto)}</td><td class="muted">${esc(g.categoria)}</td><td class="num">${money(g.importe)}</td>
      <td class="num muted">${g.irpf ? money(g.irpf) : '—'}</td><td class="num">${money((g.importe || 0) - (g.irpf || 0))}</td>
      <td class="right"><button class="ghost" data-action="editar-ingreso" data-id="${g.id}">Editar</button></td></tr>`).join('')}
    </tbody>
    <tfoot><tr><td colspan="4">Total</td><td class="num">${money(sum(lista))}</td><td class="num">${money(sumIrpf(lista))}</td><td class="num">${money(sum(lista) - sumIrpf(lista))}</td><td></td></tr></tfoot>
  </table>` : `<p class="empty">No hay otros ingresos en ${nombrePeriodo()}.</p>`}
  <p class="muted small">Ingresos que no son sesiones: talleres, docencia, supervisiones… Las sesiones y los cobros a empresas van en Sesiones.</p>
  </section>`;
}
export function formIngreso(g) {
  openForm({
    title: g ? 'Editar ingreso' : 'Nuevo ingreso',
    fields: [
      { name: 'fecha', label: 'Fecha', type: 'date', required: true },
      { name: 'concepto', label: 'Concepto', required: true },
      { name: 'categoria', label: 'Categoría', type: 'select', options: CATEGORIAS_INGRESO },
      { name: 'importe', label: 'Importe bruto (€)', type: 'number', required: true, half: true },
      { name: 'irpf', label: 'IRPF retenido (€)', type: 'number', half: true },
      { name: 'notas', label: 'Notas', type: 'textarea' },
    ],
    values: g ?? { fecha: today(), categoria: CATEGORIAS_INGRESO[0] },
    onSave: (v) => {
      if (v.irpf > v.importe) throw new Error('El IRPF no puede ser mayor que el importe');
      return store.update((d) => {
        if (g) Object.assign(findIn(d.ingresos, g.id), v);
        else d.ingresos.push({ id: uid(), creado: new Date().toISOString(), ...v });
      });
    },
    onDelete: g && (() => store.update((d) => { d.ingresos = d.ingresos.filter((x) => x.id !== g.id); })),
  });
}
