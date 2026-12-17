// Pruebas de js/facturas.js y de la migración a schema 5. Ejecutar: node tests/test_facturas.mjs
import {
  siguienteNumero, ultimoNumeroMigrado, crearFactura, crearRectificativa, cambiosDesdeEmision, problemasFactura, htmlFactura,
  renumerar, simularNumeracion, quitarSesionDeFactura, motivoNoSimplificada, MAX_SIMPLIFICADA,
} from '../js/facturas.js';
import { migrar } from '../js/store.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };

const d = migrar({
  schema: 4, clinicas: [], ingresos: [], gastos: [],
  ajustes: { facturacion: { nombre: 'Emisora Ficticia', nif: '00000000T', direccion: 'C/ Falsa 1', iban: 'ES00 0000' } },
  pacientes: [
    { id: 'p1', tipo: 'particular', nombre: 'Cliente Uno', notas: 'DNI/NIF: 11111111H · Dirección: C/ Uno 1, Lugar' },
    { id: 'e1', tipo: 'empresa', nombre: 'Empresa SL', irpf: 15 },
  ],
  sesiones: [
    { id: 's1', pacienteId: 'p1', fecha: '2026-11-03', importe: 60, irpfPct: 0, notas: 'Factura P2600072' },
    { id: 's2', pacienteId: 'p1', fecha: '2026-11-10', importe: 60, irpfPct: 0 },
    { id: 's3', pacienteId: 'e1', fecha: '2026-11-30', importe: 400, irpfPct: 15, irpf: 60, notas: 'Sesiones de noviembre 2026' },
    { id: 's4', pacienteId: 'p1', fecha: '2026-11-12', importe: 0, seguimiento: true },
  ],
});

ok(d.schema >= 5 && Array.isArray(d.facturas), 'migración a schema 5');
const m6 = migrar({ schema: 5, pacientes: [], sesiones: [{ id: 'x', seguimiento: true, notas: 'trabajado X' }, { id: 'y', notas: 'admin' }] });
ok(m6.schema >= 6 && m6.sesiones[0].notasSeguimiento === 'trabajado X' && m6.sesiones[0].notas === '', 'schema 6: las notas de seguimiento pasan a su campo');
ok(m6.sesiones[1].notas === 'admin' && m6.sesiones[1].notasSeguimiento === '', 'schema 6: las notas administrativas se quedan');
ok(d.pacientes[0].nif === '11111111H' && d.pacientes[0].direccion === 'C/ Uno 1, Lugar', 'NIF y dirección recuperados de las notas');
ok(d.sesiones.every((s) => s.facturaId === ''), 'sesiones sin facturar');

ok(ultimoNumeroMigrado(d, 'P', '2026') === 72, 'último número en notas migradas: 72');
ok(siguienteNumero(d, 'P', '2026').numero === 'P2600001', 'sin mínimo empieza en 1');
d.ajustes.facturacion.minimo = { P2026: 73 };
ok(siguienteNumero(d, 'P', '2026').numero === 'P2600073', 'el mínimo fijado continúa la numeración');

ok(problemasFactura(d, d.pacientes[0], [d.sesiones[3]]).some((p) => /seguimiento/.test(p)), 'no se factura una sesión de seguimiento');
ok(problemasFactura(d, d.pacientes[0], [d.sesiones[0], d.sesiones[2]]).some((p) => /retención/.test(p)), 'no mezclar retenciones distintas');

// Factura de dos sesiones
const f1 = crearFactura(d, { cliente: d.pacientes[0], sesiones: [d.sesiones[1], d.sesiones[0]], fecha: '2026-11-30', id: 'f1' });
ok(f1.numero === 'P2600073' && f1.base === 120 && f1.total === 120 && f1.lineas[0].fecha === '2026-11-03', 'factura particular: número, importes y líneas ordenadas');
ok(f1.cliente.nif === '11111111H' && f1.emisor.nombre === 'Emisora Ficticia', 'copia de cliente y emisor');
d.facturas.push(f1);
d.sesiones[0].facturaId = 'f1'; d.sesiones[1].facturaId = 'f1';
ok(siguienteNumero(d, 'P', '2026').numero === 'P2600074', 'el siguiente número sube');

// Empresa con IRPF
const f2 = crearFactura(d, { cliente: d.pacientes[1], sesiones: [d.sesiones[2]], fecha: '2026-12-01', id: 'f2' });
ok(f2.base === 400 && f2.irpf === 60 && f2.total === 340 && f2.lineas[0].concepto === 'Sesiones de noviembre 2026', 'factura empresa con IRPF y concepto del cobro');

// La factura no cambia si cambian los datos, pero se detecta
d.sesiones[0].importe = 65;
ok(f1.base === 120 && cambiosDesdeEmision(d, f1).length === 1, 'datos cambiados: la factura conserva su copia y se avisa');

// Rectificativa
const r = crearRectificativa(d, f1, { fecha: '2026-12-02', motivo: 'Importe erróneo', id: 'r1' });
ok(r.numero === 'R2600001' && r.tipo === 'rectificativa' && r.rectificaNumero === 'P2600073', 'rectificativa con su serie y referencia');
ok(r.base === -120 && r.total === -120 && r.lineas.every((l) => l.importe < 0), 'rectificativa en negativo');
ok(f1.base === 120 && f1.lineas[0].importe === 60, 'la original no se modifica al crear la rectificativa');

// Documento
const html = htmlFactura(f2);
ok(f2.numero === 'F2600001' && html.includes(f2.numero) && html.includes('Exento') && html.includes('340,00'), 'el documento muestra número, exención y total');
ok(htmlFactura(r).includes('FACTURA RECTIFICATIVA') && htmlFactura(r).includes('P2600073'), 'el documento de la rectificativa cita la original');
ok(!htmlFactura({ ...f1, cliente: { ...f1.cliente, nombre: '<script>x</script>' } }).includes('<script>x'), 'el documento escapa el HTML');

// ---------- numeración en orden de fecha y renumeración ----------
const n = migrar({ schema: 4, pacientes: [{ id: 'c', nombre: 'C' }], sesiones: [], ajustes: { facturacion: { nombre: 'E', nif: 'X', minimo: { P2026: 73 } } } });
const ses = (id, fecha) => { const x = { id, pacienteId: 'c', fecha, importe: 60, irpfPct: 0 }; n.sesiones.push(x); return x; };
const emitir = (id, fecha) => {
  const f = crearFactura(n, { cliente: n.pacientes[0], sesiones: [ses(`s${id}`, fecha)], fecha, id });
  n.facturas.push(f); n.sesiones.at(-1).facturaId = id; renumerar(n); return f;
};
const nums = () => n.facturas.slice().filter((f) => f.serie === 'P').sort((a, b) => a.n - b.n).map((f) => `${f.numero}@${f.fecha}`).join(' ');
emitir('a', '2026-11-03'); emitir('b', '2026-11-10'); emitir('c', '2026-11-20');
ok(nums() === 'P2600073@2026-11-03 P2600074@2026-11-10 P2600075@2026-11-20', 'facturas seguidas desde el primer número');
const aviso = simularNumeracion(n, (c) => c.facturas.push({ id: 'x', serie: 'P', anio: '2026', fecha: '2026-11-05', n: 1e9, tipo: 'ordinaria' }));
ok(aviso.length === 2 && aviso[0].de === 'P2600074' && aviso[0].a === 'P2600075', 'la simulación avisa de qué números cambiarían');
emitir('d', '2026-11-05');
ok(nums() === 'P2600073@2026-11-03 P2600074@2026-11-05 P2600075@2026-11-10 P2600076@2026-11-20', 'factura con fecha anterior: se ordena y renumera');
n.facturas = n.facturas.filter((f) => f.id !== 'a');
const cb = renumerar(n);
ok(nums() === 'P2600073@2026-11-05 P2600074@2026-11-10 P2600075@2026-11-20' && cb.length === 3, 'borrar: se renumeran las posteriores');
const rr = crearRectificativa(n, n.facturas.find((f) => f.id === 'c'), { fecha: '2026-12-01', motivo: 'x', id: 'r' });
n.facturas.push(rr); renumerar(n);
n.facturas = n.facturas.filter((f) => f.id !== 'd'); renumerar(n);
ok(n.facturas.find((f) => f.id === 'r').rectificaNumero === n.facturas.find((f) => f.id === 'c').numero, 'la rectificativa sigue el número nuevo de la original');
ok(quitarSesionDeFactura(n, 'sb') === 'borrada' && !n.facturas.some((f) => f.id === 'b'), 'sesión borrada: su factura (de una sola sesión) también');
const s1 = ses('m1', '2026-12-02'), s2 = ses('m2', '2026-12-03');
const fm = crearFactura(n, { cliente: n.pacientes[0], sesiones: [s1, s2], fecha: '2026-12-03', id: 'm' }); n.facturas.push(fm); renumerar(n);
ok(quitarSesionDeFactura(n, 'm1') === 'recalculada' && fm.lineas.length === 1 && fm.base === 60 && fm.total === 60, 'sesión quitada de una factura de varias: se recalcula');

// ---------- facturas simplificadas ----------
const sd = migrar({ schema: 7, pacientes: [{ id: 'q', nombre: 'Paciente Ficticio', nif: '22222222J' }, { id: 'e', nombre: 'Empresa SL', tipo: 'empresa', irpf: 15 }],
  sesiones: [], ajustes: { facturacion: { nombre: 'Emisora Ficticia', nif: '00000000T', minimo: { P2026: 73 } } } });
const sx = (id, pid, importe, extra = {}) => { const x = { id, pacienteId: pid, fecha: '2026-12-01', importe, irpfPct: 0, ...extra }; sd.sesiones.push(x); return x; };
const q = sd.pacientes[0], emp = sd.pacientes[1];
ok(MAX_SIMPLIFICADA === 400, 'límite 400 €');
ok(motivoNoSimplificada(q, [sx('a1', 'q', 60)]) === '', 'particular de 60 €: se puede');
ok(motivoNoSimplificada(q, [sx('a2', 'q', 200), sx('a3', 'q', 200)]) === '', 'justo 400 €: se puede');
ok(/400/.test(motivoNoSimplificada(q, [sx('a4', 'q', 300), sx('a5', 'q', 150)])), 'más de 400 €: no');
ok(/empresa/.test(motivoNoSimplificada(emp, [sx('a6', 'e', 100)])), 'empresa: no');
ok(/IRPF/.test(motivoNoSimplificada(q, [sx('a7', 'q', 60, { irpfPct: 15, irpf: 9 })])), 'con IRPF: no');
ok(problemasFactura(sd, emp, [sd.sesiones.at(-2)], { simplificada: true }).some((t) => /empresa/.test(t)), 'problemasFactura bloquea la simplificada a empresas');
ok(!problemasFactura(sd, emp, [sd.sesiones.at(-2)]).length, 'la completa a la empresa sí');

const fs1 = crearFactura(sd, { cliente: q, sesiones: [sd.sesiones[0]], fecha: '2026-12-01', id: 'fs1', simplificada: true });
ok(fs1.simplificada && fs1.serie === 'S' && fs1.numero === 'S2600001' && fs1.irpf === 0 && fs1.total === 60, 'simplificada: serie S propia, desde el 1');
sd.facturas.push(fs1); renumerar(sd);
const fc = crearFactura(sd, { cliente: q, sesiones: [sd.sesiones[1]], fecha: '2026-12-01', id: 'fc' });
ok(fc.numero === 'P2600073' && !fc.simplificada, 'la completa sigue su serie sin mezclarse');
const fs2 = crearFactura(sd, { cliente: q, sesiones: [sd.sesiones[2]], fecha: '2026-12-02', id: 'fs2', simplificada: true, conCliente: false });
ok(fs2.cliente.anonimo && fs2.cliente.id === 'q' && !fs2.cliente.nombre, 'sin datos del paciente: solo se guarda su id');
const hs = htmlFactura(fs1);
ok(hs.includes('FACTURA SIMPLIFICADA') && hs.includes('S2600001') && hs.includes('00000000T') && hs.includes('Exento') && hs.includes('art. 20'), 'documento: título, número, NIF emisor, exención');
ok(hs.includes('Paciente Ficticio') && !hs.includes('Base imponible'), 'con paciente y sin desglose de base');
ok(!htmlFactura(fs2).includes('Paciente Ficticio') && !htmlFactura(fs2).includes('Cliente</h3>'), 'sin datos del paciente: no sale');
const rs = crearRectificativa(sd, fs1, { fecha: '2026-12-05', motivo: 'Error', id: 'rs' });
ok(rs.serie === 'RS' && rs.numero === 'RS2600001' && rs.simplificada && rs.total === -60, 'rectificativa de simplificada: serie RS');
ok(htmlFactura(rs).includes('FACTURA SIMPLIFICADA RECTIFICATIVA') && htmlFactura(rs).includes('S2600001'), 'la rectificativa cita la simplificada');

// ---------- serie propia para empresas (F) ----------
{
  const e = migrar({ schema: 4, clinicas: [], ingresos: [], gastos: [], ajustes: { facturacion: { nombre: 'X', nif: '00000000T', serie: 'P', serieRect: 'R', minimo: { P2026: 73 } } },
    pacientes: [{ id: 'p', nombre: 'Paciente', tipo: 'particular' }, { id: 'e', nombre: 'Empresa', tipo: 'empresa' }], sesiones: [] });
  const emitir = (cli, fecha, simplificada = false) => {
    const f = crearFactura(e, { cliente: e.pacientes.find((p) => p.id === cli), sesiones: [{ id: fecha + cli, fecha, importe: 60 }], fecha, id: fecha + cli + simplificada, creado: fecha, simplificada });
    e.facturas.push(f); renumerar(e); return f;
  };
  e.facturas.push({ id: 'vieja', serie: 'P', anio: '2026', n: 73, numero: 'P2600073', fecha: '2026-11-01', tipo: 'ordinaria', estado: 'emitida', cliente: { id: 'e' }, lineas: [] });
  ok(emitir('e', '2027-01-31').numero === 'F2700001' && emitir('p', '2027-01-10').numero === 'P2700001', 'en 2027: empresa F2700001 y paciente P2700001, sin configurar nada');
  ok(emitir('e', '2027-02-28').numero === 'F2700002' && emitir('p', '2027-01-20').numero === 'P2700002', 'cada serie lleva su cuenta');
  ok(emitir('p', '2027-01-21', true).numero === 'S2700001', 'las simplificadas siguen en S');
  ok(e.facturas[0].numero === 'P2600073', 'una factura a empresa ya emitida con P conserva su número');
}

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
