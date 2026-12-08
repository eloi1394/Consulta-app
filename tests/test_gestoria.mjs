// Pruebas de js/gestoria.js (CSV para la gestoría) y js/orden.js (ordenar tablas). Ejecutar: node tests/test_gestoria.mjs
import { csvGestoria, filasGestoria, trimestreAnterior } from '../js/gestoria.js';
import { valorOrden, compararOrden } from '../js/orden.js';
import { migrar } from '../js/store.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };

// ---------- trimestres ----------
ok(JSON.stringify(trimestreAnterior('2026-12-04')) === '{"anio":"2026","t":3}', 'en diciembre el trimestre anterior es el 3T');
ok(JSON.stringify(trimestreAnterior('2027-02-10')) === '{"anio":"2026","t":4}', 'en febrero es el 4T del año anterior');

// ---------- CSV ----------
const d = migrar({
  schema: 7,
  clinicas: [{ id: 'c1', nombre: 'Clínica Ficticia', tipo: 'porcentaje', valor: 70 }],
  pacientes: [
    { id: 'p1', nombre: 'Paciente; Uno', nif: '11111111H' },
    { id: 'e1', nombre: 'Empresa SL', tipo: 'empresa', irpf: 15, nif: 'B00000000' },
    { id: 'p2', nombre: 'Vía Empresa', empresaId: 'e1' },
  ],
  sesiones: [
    { id: 's1', pacienteId: 'p1', fecha: '2026-10-05', importe: 60, comision: 18, clinicaId: 'c1', pagado: true, facturaId: 'f1' },
    { id: 's2', pacienteId: 'p1', fecha: '2026-11-05', importe: 60, pagado: false },
    { id: 's3', pacienteId: 'p2', fecha: '2026-11-06', importe: 0, seguimiento: true },
    { id: 's4', pacienteId: 'e1', fecha: '2026-11-30', importe: 400, irpfPct: 15, irpf: 60, pagado: true },
    { id: 's5', pacienteId: 'p1', fecha: '2026-09-30', importe: 60, pagado: true }, // 3T: fuera
  ],
  facturas: [{ id: 'f1', numero: 'P2600080', serie: 'P', anio: '2026', fecha: '2026-10-05', lineas: [] }],
  ingresos: [{ id: 'i1', fecha: '2026-12-01', concepto: 'Taller', categoria: 'Talleres y charlas', importe: 100, irpf: 15 }],
  gastos: [{ id: 'g1', fecha: '2026-10-01', concepto: 'Cuota "RETA"', categoria: 'Cuota autónomos', importe: 300 }],
});
const filas = filasGestoria(d, '2026', 4);
ok(filas.length === 5, '4T: 3 sesiones con importe + 1 ingreso + 1 gasto (sin seguimiento ni otros trimestres)');
ok(filas[0].fecha === '2026-10-05' && filas[0].factura === 'P2600080' && filas[0].comision === 18 && filas[0].clinica === 'Clínica Ficticia', 'sesión con factura, comisión y clínica');
ok(filas.find((f) => f.concepto === 'Empresa SL')?.categoria === 'Cobro a empresa', 'cobro a empresa');
ok(filas.at(-1).tipo === 'Gasto', 'los gastos van después de los ingresos');

const csv = csvGestoria(d, '2026', 4);
ok(csv.startsWith('﻿Fecha;Tipo;'), 'BOM y separador ";" para Excel');
ok(csv.includes('"Paciente; Uno"') && csv.includes('"Cuota ""RETA"""'), 'se entrecomillan los textos con ";" o comillas');
ok(csv.includes('05/10/2026;Ingreso;Sesión;"Paciente; Uno";11111111H;P2600080;60,00;0,00;18,00;Clínica Ficticia;Sí'), 'fila de sesión completa');
ok(csv.includes(';Total ingresos;;;;;620,00;75,00;18,00'), 'total de ingresos: 60+60+400+100, IRPF 60+15');
ok(csv.includes(';Total gastos;;;;;300,00'), 'total de gastos');
ok(!csv.includes('Vía Empresa'), 'las sesiones de seguimiento no salen');

// ---------- ordenar ----------
ok(valorOrden('05/11/2026') === 20261105, 'fecha dd/mm/aaaa');
ok(valorOrden('1.234,50 €') === 1234.5 && valorOrden('12.345,00 €') === 12345 && valorOrden('60,00 €') === 60, 'importes en euros');
ok(valorOrden('-18,00 €') === -18 && valorOrden('70 %') === 70, 'negativos y porcentajes');
ok(valorOrden('—') === null && valorOrden('  ') === null, 'vacíos');
ok(valorOrden('Álvarez') === 'álvarez', 'texto');
const orden = ['10,00 €', '—', '9,50 €', '100,00 €'].map(valorOrden).sort(compararOrden);
ok(JSON.stringify(orden) === '[9.5,10,100,null]', 'orden numérico con vacíos al final');
ok(['P2600010', 'P2600009'].map(valorOrden).sort(compararOrden)[0] === 'p2600009', 'números de factura');

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
