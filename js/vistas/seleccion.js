// Borrar lo seleccionado en cualquier pestaña: resume qué se va a borrar (y qué no se puede), pide confirmación y lo aplica.
import { planBorrado, aplicarBorrado } from '../borrado.js';
import { simularNumeracion, renumerar } from '../facturas.js';
import { store, ui, renderView } from './comun.js';
import { textoRenumeracion } from './facturas.js';

const NOMBRES = {
  sesiones: ['sesión', 'sesiones'], pacientes: ['paciente', 'pacientes'], clinicas: ['clínica', 'clínicas'],
  ingresos: ['ingreso', 'ingresos'], gastos: ['gasto', 'gastos'], recurrentes: ['gasto periódico', 'gastos periódicos'],
  facturas: ['factura', 'facturas'], cuestionarios: ['cuestionario', 'cuestionarios'],
};

export async function borrarSeleccion() {
  const d = store.data;
  const plan = planBorrado(d, [...ui.sel]);
  const b = plan.bloqueados;
  const textoBloqueados = b.length ? `No se pueden borrar (desmarca "Activo" en Editar para archivarlos):\n${
    b.slice(0, 8).map((x) => `· ${x.nombre}: ${x.motivo}`).join('\n')}${b.length > 8 ? `\n· y ${b.length - 8} más` : ''}` : '';
  if (!plan.total) { alert(textoBloqueados || 'No hay nada seleccionado.'); return; }

  const partes = Object.entries(plan.borrar).filter(([, v]) => v.length).map(([k, v]) => `${v.length} ${NOMBRES[k][v.length === 1 ? 0 : 1]}`);
  const cambios = simularNumeracion(d, (c) => aplicarBorrado(c, plan));
  const t = [`Se borrarán definitivamente: ${partes.join(', ')}.`];
  if (plan.facturasTocadas.length) {
    t.push(`Hay sesiones facturadas (${plan.facturasTocadas.map((f) => f.numero).join(', ')}): se quitan de su factura, `
      + 'que se recalcula, o se borra si se queda sin sesiones.');
  }
  if (plan.borrar.facturas.length) t.push('Las sesiones de las facturas borradas quedarán sin facturar.');
  if (cambios.length) {
    t.push(`Las facturas posteriores se renumeran para no dejar huecos. ${textoRenumeracion(cambios, 10)}.\n`
      + 'Si alguna ya estaba enviada, el cliente tendrá el número antiguo.');
  }
  if (textoBloqueados) t.push(textoBloqueados);
  t.push('No se puede deshacer. ¿Borrar?');
  if (!confirm(t.join('\n\n'))) return;
  await store.update((dd) => { if (aplicarBorrado(dd, plan)) renumerar(dd); });
  ui.sel.clear();
  renderView();
}
