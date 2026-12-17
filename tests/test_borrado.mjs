// Pruebas del borrado en lote (js/borrado.js). Ejecutar: node tests/test_borrado.mjs
import { planBorrado, aplicarBorrado as aplicar, planPaciente, borrarPaciente } from '../js/borrado.js';
import { crearFactura, crearRectificativa, renumerar, simularNumeracion } from '../js/facturas.js';
import { migrar, emptyData } from '../js/store.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };

function datos() {
  const d = migrar(emptyData());
  d.ajustes.facturacion = { nombre: 'Psicóloga Prueba', nif: '00000000T', direccion: 'Calle Falsa 1', serie: 'P', serieRect: 'R', minimo: {} };
  d.clinicas.push({ id: 'c1', nombre: 'Clínica Uno', activo: true }, { id: 'c2', nombre: 'Clínica Vacía', activo: true });
  d.pacientes.push(
    { id: 'p1', nombre: 'Ana Prueba', tipo: 'particular', clinicaId: 'c1', nif: '11111111H', activo: true },
    { id: 'p2', nombre: 'Sin Sesiones', tipo: 'particular', activo: true },
    { id: 'p3', nombre: 'Con Cuestionario', tipo: 'particular', activo: true },
  );
  for (const [id, fecha] of [['s1', '2026-01-10'], ['s2', '2026-01-17'], ['s3', '2026-01-24'], ['s4', '2026-01-31']]) {
    d.sesiones.push({ id, pacienteId: 'p1', clinicaId: 'c1', fecha, importe: 60, comision: 0, pagado: true, irpfPct: 0, irpf: 0, facturaId: '' });
  }
  // Tres facturas: s1, s2+s3 (dos sesiones) y s4.
  const emitir = (ids, fecha, id) => {
    const f = crearFactura(d, { cliente: d.pacientes[0], sesiones: d.sesiones.filter((s) => ids.includes(s.id)), fecha, id, creado: `${fecha}T10:00:00Z` });
    d.facturas.push(f);
    for (const s of d.sesiones) if (ids.includes(s.id)) s.facturaId = f.id;
    renumerar(d);
  };
  emitir(['s1'], '2026-01-10', 'f1');
  emitir(['s2', 's3'], '2026-01-24', 'f2');
  emitir(['s4'], '2026-01-31', 'f3');
  d.ingresos.push({ id: 'i1', fecha: '2026-01-05', concepto: 'Taller', importe: 100 });
  d.recurrentes.push({ id: 'r1', concepto: 'Cuota', importe: 300, frecuencia: 'mensual', desde: '2026-01-28', activo: true, generados: ['2026-01'] });
  d.gastos.push({ id: 'g1', fecha: '2026-01-28', concepto: 'Cuota', importe: 300, recurrenteId: 'r1' }, { id: 'g2', fecha: '2026-01-15', concepto: 'Libro', importe: 20 });
  d.cuestionarios.push({ id: 'q1', testId: 'phq9', pacienteId: 'p3', fecha: '2026-01-10', respuestas: {}, total: 0 }, { id: 'q2', testId: 'gad7', pacienteId: '', fecha: '2026-01-10', respuestas: {}, total: 0 });
  return d;
}
// Como en la app: aplicar y, si ha tocado facturas, renumerar.
const aplicarBorrado = (d, plan) => { if (aplicar(d, plan)) renumerar(d); };
const num = (d, id) => d.facturas.find((f) => f.id === id)?.numero;

// Bloqueos: paciente con sesiones o cuestionarios, clínica con pacientes
let d = datos();
let plan = planBorrado(d, ['p1', 'p2', 'p3', 'c1', 'c2']);
ok(plan.borrar.pacientes.map((p) => p.id).join() === 'p2' && plan.borrar.clinicas.map((c) => c.id).join() === 'c2', 'solo se borran el paciente y la clínica sin nada asociado');
ok(plan.bloqueados.length === 3 && plan.bloqueados.some((b) => b.motivo === 'tiene cuestionarios'), 'los demás salen como bloqueados con el motivo');
aplicarBorrado(d, plan);
ok(d.pacientes.length === 2 && d.clinicas.length === 1, 'aplicado: pacientes y clínicas');

// Sesiones facturadas: la factura de una sola sesión se borra; la de dos se recalcula; se renumera sin huecos
d = datos();
ok(num(d, 'f1') === 'P2600001' && num(d, 'f2') === 'P2600002' && num(d, 'f3') === 'P2600003', 'numeración inicial');
plan = planBorrado(d, ['s1', 's2']);
ok(plan.facturasTocadas.map((f) => f.id).sort().join() === 'f1,f2', 'facturas afectadas por las sesiones');
const cambios = simularNumeracion(d, (c) => aplicar(c, plan));
ok(cambios.length === 2 && num(d, 'f2') === 'P2600002', 'la simulación avisa de la renumeración sin tocar los datos');
aplicarBorrado(d, plan);
ok(!d.facturas.some((f) => f.id === 'f1'), 'la factura que se queda sin sesiones se borra');
const f2 = d.facturas.find((f) => f.id === 'f2');
ok(f2.lineas.length === 1 && f2.total === 60, 'la de dos sesiones se recalcula');
ok(num(d, 'f2') === 'P2600001' && num(d, 'f3') === 'P2600002', 'las posteriores se renumeran sin huecos');
ok(d.sesiones.map((s) => s.id).join() === 's3,s4', 'las sesiones se borran');

// Facturas: sus sesiones quedan sin facturar
d = datos();
aplicarBorrado(d, planBorrado(d, ['f1', 'f3']));
ok(d.facturas.length === 1 && num(d, 'f2') === 'P2600001', 'borrar facturas renumera');
ok(!d.sesiones.find((s) => s.id === 's1').facturaId && !d.sesiones.find((s) => s.id === 's4').facturaId && d.sesiones.find((s) => s.id === 's2').facturaId === 'f2', 'sus sesiones quedan sin facturar; las demás no cambian');

// Rectificativa: al borrarla, la original vuelve a estar vigente; borrando las dos a la vez no queda nada colgado
d = datos();
const r = crearRectificativa(d, d.facturas.find((f) => f.id === 'f3'), { fecha: '2026-02-01', motivo: 'error', id: 'fr', creado: '2026-02-01T10:00:00Z' });
d.facturas.push(r);
const f3 = d.facturas.find((f) => f.id === 'f3'); f3.estado = 'anulada'; f3.anuladaPor = 'fr';
d.sesiones.find((s) => s.id === 's4').facturaId = '';
renumerar(d);
aplicarBorrado(d, planBorrado(d, ['fr']));
ok(f3.estado === 'emitida' && d.sesiones.find((s) => s.id === 's4').facturaId === 'f3', 'borrar la rectificativa deja vigente la original');
d.facturas.push(r); f3.estado = 'anulada'; f3.anuladaPor = 'fr'; renumerar(d);
aplicarBorrado(d, planBorrado(d, ['fr', 'f3']));
ok(!d.facturas.some((f) => f.id === 'f3' || f.id === 'fr') && !d.sesiones.find((s) => s.id === 's4').facturaId, 'borrar original y rectificativa juntas');

// Otros: ingresos, gastos, gastos periódicos (los cargos ya apuntados se quedan), cuestionarios
d = datos();
plan = planBorrado(d, ['i1', 'g2', 'r1', 'q2']);
ok(plan.total === 4 && !plan.bloqueados.length, 'plan de 4 elementos sueltos');
aplicarBorrado(d, plan);
ok(!d.ingresos.length && d.gastos.map((g) => g.id).join() === 'g1' && !d.recurrentes.length && d.cuestionarios.map((c) => c.id).join() === 'q1', 'borrados');
ok(d.gastos[0].recurrenteId === '', 'el cargo de un gasto periódico borrado queda como gasto normal');
ok(d.facturas.length === 3 && num(d, 'f3') === 'P2600003', 'sin tocar facturas no se renumera nada');

// Ids que no existen (p. ej. borrados en otro equipo): no pasa nada
d = datos();
ok(planBorrado(d, ['no-existe']).total === 0, 'ids desconocidos se ignoran');

// Eliminar un paciente con todo lo suyo
{
  const x = datos();
  ok(/facturas emitidas/.test(planPaciente(x, 'p1').motivo), 'paciente con facturas: no se puede eliminar');
  let lanzado = false;
  try { borrarPaciente(x, 'p1'); } catch { lanzado = true; }
  ok(lanzado && x.sesiones.length === 4 && x.pacientes.length === 3, 'y no se toca nada');
  x.sesiones.push({ id: 't1', pacienteId: 'p3', fecha: '2026-01-02', importe: 60, facturaId: '', notas: 'Factura P2600012' }, { id: 't2', pacienteId: 'p3', fecha: '2026-01-03', importe: 60, facturaId: '' });
  const pl = planPaciente(x, 'p3');
  ok(!pl.motivo && pl.sesiones.length === 2 && pl.cuestionarios.length === 1 && pl.facturadasAntes === 1, 'paciente sin facturas: sesiones, cuestionarios y aviso de factura antigua');
  borrarPaciente(x, 'p3');
  ok(!x.pacientes.some((p) => p.id === 'p3') && x.sesiones.length === 4 && x.cuestionarios.length === 1 && x.facturas.length === 3, 'se borra con lo suyo y nada más');
  x.pacientes.push({ id: 'e1', nombre: 'Empresa', tipo: 'empresa' }, { id: 'p9', nombre: 'Vía', tipo: 'particular', empresaId: 'e1' });
  ok(/a través/.test(planPaciente(x, 'e1').motivo), 'empresa con pacientes: no se puede eliminar');
}

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
