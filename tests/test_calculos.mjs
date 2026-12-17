// Pruebas de js/calculos.js y de la migración a schema 4. Ejecutar: node tests/test_calculos.mjs
import { agregarPorMes, calcularProvision, finTrimestre, irpfDe, sumarAgr, PROVISION_DEF, esProgramada, seguimientoDeEmpresa, recuentoPaciente, desglosePorMes, desglosePorAnio, porOrigen } from '../js/calculos.js';
import { migrar, comisionDe, comisionPct } from '../js/store.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };
const cerrarPend = (a) => a.bruto - a.cobrado;
const igual = (a, b, msg) => ok(Math.abs(a - b) < 0.005, `${msg} (${a} = ${b})`);

// --- utilidades
igual(irpfDe(400, 15), 60, 'IRPF 15 % de 400');
ok(finTrimestre('2024', 1) === '2024-03-31' && finTrimestre('2025', 2) === '2025-06-30' && finTrimestre('2025', 4) === '2025-12-31', 'fin de trimestre');

// --- comisión de clínica en euros enteros
ok(comisionDe({ tipo: 'porcentaje', valor: 66.6 }, 66) === 22, 'comisión 66 € al 66,6 % = 22 € (entera)');
ok(comisionDe({ tipo: 'porcentaje', valor: 70 }, 60) === 18 && comisionPct(66, 60) === 20, 'comisión por porcentaje redondeada');
ok(comisionDe({ tipo: 'fijo', valor: 12.5 }, 60) === 12.5, 'comisión fija respeta los céntimos');

// --- datos de prueba: 1T 2026
const d = migrar({
  schema: 3,
  clinicas: [{ id: 'c1', nombre: 'Clínica', tipo: 'porcentaje', valor: 70 }],
  pacientes: [
    { id: 'p1', nombre: 'Particular' },
    { id: 'e1', nombre: 'Empresa', tipo: 'empresa', irpf: 15 },
    { id: 'p2', nombre: 'Paciente vía empresa', empresaId: 'e1' },
  ],
  sesiones: [
    { id: 's1', pacienteId: 'p1', fecha: '2026-01-10', importe: 60, comision: 0, pagado: true },
    { id: 's2', pacienteId: 'p1', fecha: '2026-02-10', importe: 60, comision: 18, pagado: true },
    { id: 's3', pacienteId: 'p1', fecha: '2026-03-10', importe: 60, comision: 0, pagado: false }, // pendiente
    { id: 's4', pacienteId: 'p2', fecha: '2026-01-15', importe: 0, seguimiento: true, pagado: true },
    { id: 's5', pacienteId: 'e1', fecha: '2026-01-31', importe: 400, irpfPct: 15, irpf: 60, pagado: true },
  ],
  ingresos: [{ id: 'i1', fecha: '2026-02-20', concepto: 'Taller', importe: 100, irpf: 15 }],
  gastos: [{ id: 'g1', fecha: '2026-03-01', concepto: 'Colegio', importe: 50 }],
});

ok(d.schema >= 4, 'migración a schema 4 o posterior');
ok(d.pacientes[0].tipo === 'particular' && d.pacientes[0].irpf === 0 && d.pacientes[0].empresaId === '', 'pacientes con tipo, irpf y empresaId por defecto');
ok(d.pacientes[1].tipo === 'empresa' && d.pacientes[1].irpf === 15, 'la migración respeta los valores existentes');
ok(Array.isArray(d.ingresos) && typeof d.ajustes === 'object', 'ingresos y ajustes');

// Sin provisión
d.ajustes.provision = { activo: false };
let { porMes } = agregarPorMes(d, '2026-12-01');
let t = sumarAgr(Object.values(porMes));
ok(t.n === 4, 'sesiones: 3 particulares + 1 de seguimiento; el cobro a la empresa no cuenta como sesión');
igual(t.bruto, 580, 'bruto = sesiones + cobro empresa (incluido lo pendiente)');
igual(t.cobrado, 520, 'cobrado');
igual(t.pendiente, 60, 'pendiente');
igual(t.irpfRetenido, 75, 'IRPF retenido (empresa + taller)');
// 520 − 18 − 60 + 100 − 15 − 50 = 477
igual(t.neto, 477, 'neto sin provisión');

// Provisión 20 % de ingresos, descontando IRPF: ingresos 620 → 124 − 75 = 49
d.ajustes.provision = { ...PROVISION_DEF };
({ porMes } = agregarPorMes(d, '2026-12-01'));
igual(porMes['2026-03'].provision, 49, 'provisión 1T en marzo: 20 % de 620 − 75');
igual(sumarAgr(Object.values(porMes)).neto, 477 - 49, 'el neto descuenta la provisión');

// Base beneficio: 620 − 18 − 50 = 552 → 110,40 − 75 = 35,40
d.ajustes.provision = { activo: true, pct: 20, base: 'beneficio', restarIrpf: true };
igual(agregarPorMes(d, '2026-12-01').porMes['2026-03'].provision, 35.4, 'provisión sobre beneficio');

// Sin restar IRPF
d.ajustes.provision = { activo: true, pct: 20, base: 'bruto', restarIrpf: false };
igual(agregarPorMes(d, '2026-12-01').porMes['2026-03'].provision, 124, 'provisión sin descontar IRPF');

// Trimestres futuros no se calculan
const { provisiones } = agregarPorMes(d, '2025-12-31');
ok(provisiones.length === 0, 'no hay provisión de trimestres posteriores a hoy');
const enCurso = agregarPorMes(d, '2026-02-15').provisiones;
ok(enCurso.length === 1 && enCurso[0].enCurso, 'la provisión del trimestre actual se marca "en curso"');

// Nunca negativa
igual(calcularProvision({ cobrado: 100, otros: 0, comCobradas: 0, gastos: 500, irpfCobrado: 0, irpfOtros: 0 },
  { activo: true, pct: 20, base: 'beneficio', restarIrpf: true }).importe, 0, 'con pérdidas la provisión es 0');

// Importe final a mano: sustituye al cálculo y el neto lo usa
d.ajustes.provision = { ...PROVISION_DEF };
d.ajustes.provisionManual = { '2026-1': 30 };
let r = agregarPorMes(d, '2026-12-01');
const p1 = r.provisiones.find((x) => x.clave === '2026-1');
ok(p1.manual && p1.importe === 30 && p1.calculado === 49, 'provisión manual: 30 en lugar de 49 calculado');
igual(sumarAgr(Object.values(r.porMes)).neto, 477 - 30, 'el neto usa el importe manual');
d.ajustes.provisionManual = { '2026-1': 0 };
r = agregarPorMes(d, '2026-12-01');
ok(r.provisiones.find((x) => x.clave === '2026-1')?.importe === 0, 'un 0 manual también cuenta (no hay que provisionar)');
d.ajustes.provisionManual = { '2026-1': { importe: 41.2, pagado: true, fechaPago: '2026-04-20' } };
r = agregarPorMes(d, '2026-12-01');
const pp = r.provisiones.find((x) => x.clave === '2026-1');
ok(pp.pagado && pp.importe === 41.2 && pp.fechaPago === '2026-04-20', 'provisión pagada: importe real y fecha');
igual(sumarAgr(Object.values(r.porMes)).neto, 477 - 41.2, 'el neto usa lo realmente pagado');
d.ajustes.provisionManual = {};
ok(agregarPorMes(d, '2026-12-01').provisiones.find((x) => x.clave === '2026-1')?.importe === 49, 'sin importe manual vuelve al cálculo');
delete d.ajustes.provisionManual;
d.ajustes.provision = { activo: true, pct: 20, base: 'bruto', restarIrpf: false };

// Sesiones programadas (futuras sin cobrar): no cuentan en sesiones, bruto ni pendiente hasta su fecha
const prog = migrar({ schema: 7, pacientes: [{ id: 'p', nombre: 'P' }], sesiones: [
  { id: 'a', pacienteId: 'p', fecha: '2026-12-01', importe: 60, pagado: true },
  { id: 'b', pacienteId: 'p', fecha: '2026-12-15', importe: 60, pagado: false },          // programada
  { id: 'c', pacienteId: 'p', fecha: '2026-12-22', importe: 60, pagado: true },           // pagada por adelantado
  { id: 'e', pacienteId: 'p', fecha: '2026-12-03', importe: 60, pagado: false },          // pasada sin cobrar
] });
ok(prog.schema >= 8 && prog.sesiones.every((x) => x.hora === ''), 'schema 8: hora vacía por defecto');
ok(esProgramada(prog.sesiones[1], '2026-12-08') && !esProgramada(prog.sesiones[2], '2026-12-08') && !esProgramada(prog.sesiones[3], '2026-12-08'), 'qué es programada');
ok(esProgramada({ fecha: '2026-12-20', seguimiento: true, pagado: true }, '2026-12-08'), 'una de seguimiento futura también');
prog.ajustes.provision = { activo: false };
const dic = agregarPorMes(prog, '2026-12-08').porMes['2026-12'];
ok(dic.n === 3 && dic.bruto === 180 && dic.cobrado === 120 && cerrarPend(dic) === 60, 'la programada no cuenta; la pagada por adelantado sí');
ok(dic.programadas === 1 && dic.previsto === 60, 'programadas y previsto');
ok(agregarPorMes(prog, '2026-12-31').porMes['2026-12'].programadas === 0, 'al llegar su fecha deja de estar programada');

// Idempotente
const antes = JSON.stringify(d);
migrar(d);
ok(JSON.stringify(d) === antes, 'migrar dos veces no cambia nada');

// --- recuentos: sesiones de seguimiento de una empresa y columnas Sesiones / Cobros de Pacientes
{
  const emp = { id: 'E', tipo: 'empresa' };
  const a = { id: 'A', tipo: 'particular', empresaId: 'E' };
  const b = { id: 'B', tipo: 'particular', empresaId: 'E' };
  const part = { id: 'P', tipo: 'particular', empresaId: '' };
  const ses = (id, pacienteId, fecha, extra = {}) => ({ id, pacienteId, fecha, importe: 0, ...extra });
  const dd = {
    pacientes: [emp, a, b, part],
    sesiones: [
      ses('1', 'A', '2026-06-03', { seguimiento: true }), ses('2', 'B', '2026-06-20', { seguimiento: true }),
      ses('3', 'A', '2026-07-01', { seguimiento: true }),
      ses('c6', 'E', '2026-06-29', { importe: 759 }), ses('c7', 'E', '2026-07-30', { importe: 400 }),
      ses('p1', 'P', '2026-06-10', { importe: 60 }), ses('p2', 'P', '2026-06-17', { importe: 60 }),
      ses('x', 'P', '2026-06-24', { seguimiento: true }), // seguimiento de un particular: no es de la empresa
    ],
  };
  ok(seguimientoDeEmpresa(dd, 'E', '2026-06') === 2, 'empresa: 2 sesiones de seguimiento en junio');
  ok(seguimientoDeEmpresa(dd, 'E', '2026-07') === 1 && seguimientoDeEmpresa(dd, 'E') === 3, 'empresa: por mes y en total');
  ok(seguimientoDeEmpresa(dd, 'E', '2026-08') === 0, 'mes sin sesiones: 0');
  const re = recuentoPaciente(dd, emp);
  ok(re.sesiones === 3 && re.cobros === 2, `empresa: 3 sesiones de sus pacientes y 2 cobros mensuales (${JSON.stringify(re)})`);
  const rp = recuentoPaciente(dd, part);
  ok(rp.sesiones === 3 && rp.cobros === 2, 'particular: cuenta sus sesiones; solo las de pago como cobros');
  const ra = recuentoPaciente(dd, a);
  ok(ra.sesiones === 2 && ra.cobros === 0, 'paciente vía empresa: sus sesiones, ningún cobro propio');
}

// --- sesiones canceladas y desglose por mes
{
  const dd = {
    ajustes: { provision: { activo: false } }, ingresos: [],
    pacientes: [{ id: 'E', tipo: 'empresa' }, { id: 'A', tipo: 'particular', empresaId: 'E' }, { id: 'P', tipo: 'particular' }],
    sesiones: [
      { id: '1', pacienteId: 'P', clinicaId: 'K', fecha: '2026-06-01', importe: 60, comision: 20, pagado: true },
      { id: '2', pacienteId: 'P', clinicaId: 'K', fecha: '2026-06-08', importe: 0, comision: 0, pagado: true, cancelada: true },
      { id: '3', pacienteId: 'P', clinicaId: '', fecha: '2026-07-08', importe: 70, pagado: false },
      { id: '4', pacienteId: 'A', fecha: '2026-06-02', importe: 0, pagado: true, seguimiento: true },
      { id: '5', pacienteId: 'A', fecha: '2026-06-09', importe: 0, pagado: true, seguimiento: true, cancelada: true },
      { id: '6', pacienteId: 'E', fecha: '2026-06-30', importe: 400, pagado: true },
      { id: '7', pacienteId: 'P', clinicaId: 'K', fecha: '2026-12-30', importe: 60, pagado: false },
    ],
    gastos: [{ fecha: '2026-06-05', categoria: 'Formación', importe: 50 }, { fecha: '2026-06-06', categoria: 'Formación', importe: 25.5 }, { fecha: '2025-06-06', categoria: 'Otros', importe: 9 }],
  };
  const hoy = '2026-12-15';
  const jun = agregarPorMes(dd, hoy).porMes['2026-06'];
  ok(jun.n === 4 && jun.bruto === 460 && jun.cobrado === 460, 'canceladas: cuentan en las sesiones del mes, no en el dinero');
  const r = recuentoPaciente(dd, dd.pacientes[2]);
  ok(r.sesiones === 4 && r.cobros === 3, 'canceladas: sí cuentan en las sesiones del paciente, no en sus cobros');
  ok(seguimientoDeEmpresa(dd, 'E', '2026-06') === 2 && seguimientoDeEmpresa(dd, 'E', '2026-06', true) === 1, 'canceladas: cuentan en las sesiones de la empresa y se saben cuántas son');
  ok(!esProgramada({ fecha: '2027-01-01', pagado: true, seguimiento: true, cancelada: true }, hoy), 'una cancelada futura no es programada');
  const x = desglosePorMes(dd, '2026', hoy);
  ok(Object.keys(x).sort().join() === '2026-06,2026-07', 'desglose: solo meses con datos, sin programadas ni otros años');
  ok(JSON.stringify(x['2026-06'].origenes.K) === '{"n":2,"cobros":0,"bruto":60,"comisiones":20}', 'desglose: clínica');
  ok(JSON.stringify(x['2026-06'].origenes['emp:E']) === '{"n":2,"cobros":1,"bruto":400,"comisiones":0}', 'desglose: empresa = seguimiento + cobro');
  const a = desglosePorAnio(dd, '2026', hoy);
  ok(a['emp:E'].n === Object.values(x).reduce((t, m) => t + (m.origenes['emp:E']?.n ?? 0), 0) && a['emp:E'].n >= 2 && a['emp:E'].cobros === 1, 'desglose anual: las sesiones de la empresa son las de seguimiento, no los cobros');
  ok(x['2026-07'].origenes[''].bruto === 70 && x['2026-06'].gastos['Formación'] === 75.5, 'desglose: particular y gastos por categoría');
}

// --- pestaña Clínicas: cada empresa en su fila, fuera de Particular
{
  const dd = {
    pacientes: [{ id: 'E', tipo: 'empresa', activo: true }, { id: 'pe', empresaId: 'E', activo: true }, { id: 'pk', clinicaId: 'K', activo: true },
      { id: 'pp', activo: true }, { id: 'viejo', activo: false }],
    sesiones: [
      { pacienteId: 'E', fecha: '2026-06-30', importe: 400 },
      { pacienteId: 'pe', fecha: '2026-06-01', importe: 0, seguimiento: true },
      { pacienteId: 'pe', fecha: '2026-06-08', importe: 0, seguimiento: true, cancelada: true },
      { pacienteId: 'pk', clinicaId: 'K', fecha: '2026-06-02', importe: 60 },
      { pacienteId: 'pp', fecha: '2026-06-03', importe: 70 },
      { pacienteId: 'pp', fecha: '2026-07-03', importe: 70 },
    ],
  };
  const o = porOrigen(dd, '2026-06');
  const ver = (k) => `${o[k].pacientes}/${o[k].n}/${o[k].movs.reduce((a, s) => a + s.importe, 0)}`;
  ok(ver('emp:E') === '1/2/400', 'clínicas: la empresa cuenta sus pacientes y sesiones, y el cobro solo suma importe');
  ok(ver('') === '1/1/70' && ver('K') === '1/1/60', 'clínicas: particular y clínica sin nada de la empresa');
}

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
