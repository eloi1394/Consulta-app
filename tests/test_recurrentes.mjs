// Pruebas de los gastos periódicos (js/calculos.js). Ejecutar: node tests/test_recurrentes.mjs
import { ocurrencias, recurrentesPendientes, proximoCargo, costeAnual } from '../js/calculos.js';
import { migrar } from '../js/store.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };
const fechas = (r, lim) => ocurrencias(r, lim).map((o) => o.fecha).join(' ');

ok(fechas({ frecuencia: 'mensual', desde: '2026-01-31' }, '2026-04-30') === '2026-01-31 2026-02-28 2026-03-31 2026-04-30', 'mensual el día 31: se ajusta a meses cortos');
ok(fechas({ frecuencia: 'trimestral', desde: '2026-01-20' }, '2026-12-31') === '2026-01-20 2026-04-20 2026-07-20 2026-10-20', 'trimestral');
ok(fechas({ frecuencia: 'anual', desde: '2024-03-01' }, '2026-12-31') === '2024-03-01 2025-03-01 2026-03-01', 'anual');
ok(fechas({ frecuencia: 'mensual', desde: '2026-01-05', hasta: '2026-03-10' }, '2026-12-31') === '2026-01-05 2026-02-05 2026-03-05', 'con fecha de fin');
ok(fechas({ frecuencia: 'mensual', desde: '2027-01-05' }, '2026-12-31') === '', 'primer cargo futuro: nada todavía');

const d = migrar({ schema: 6, pacientes: [], sesiones: [], gastos: [], recurrentes: [
  { id: 'r1', concepto: 'Cuota autónomos', importe: 300, frecuencia: 'mensual', desde: '2026-10-28', activo: true, generados: ['2026-10'] },
  { id: 'r2', concepto: 'Colegio', importe: 120, frecuencia: 'semestral', desde: '2026-01-15', activo: false },
] });
ok(d.schema >= 7 && Array.isArray(d.recurrentes), 'migración a schema 7');
const pend = recurrentesPendientes(d, '2026-12-04');
ok(pend.length === 1 && pend[0].clave === '2026-11' && pend[0].fecha === '2026-11-28', 'pendientes: solo lo no creado (octubre ya estaba; diciembre aún no ha llegado)');
ok(!pend.some((p) => p.r.id === 'r2'), 'una plantilla pausada no genera cargos');
ok(proximoCargo(d.recurrentes[0], '2026-12-04') === '2026-12-28', 'próximo cargo');
ok(costeAnual(d.recurrentes[0]) === 3600 && costeAnual(d.recurrentes[1]) === 240, 'coste anual');

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
