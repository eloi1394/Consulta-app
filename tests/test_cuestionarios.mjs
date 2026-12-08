// Pruebas de los cuestionarios (js/cuestionarios.js y js/catalogo-tests.js). Ejecutar: node tests/test_cuestionarios.mjs
import { puntuar, maximo, caducaEl, caducados, textoBusqueda } from '../js/cuestionarios.js';
import { CATALOGO, getTest } from '../js/catalogo-tests.js';
import { migrar, emptyData } from '../js/store.js';

let fallos = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok' : 'FALLO'} - ${msg}`); if (!cond) fallos += 1; };
const todas = (def, v) => Object.fromEntries(def.items.map((it) => [it.id, v]));

// Catálogo bien formado
const ids = CATALOGO.map((t) => t.id);
ok(new Set(ids).size === ids.length, 'ids de test únicos');
for (const t of CATALOGO) {
  const its = t.items.map((i) => i.id);
  ok(new Set(its).size === its.length, `${t.id}: ids de pregunta únicos`);
  ok(t.rangos.at(-1).max === maximo(t), `${t.id}: el último rango llega a la puntuación máxima (${maximo(t)})`);
  ok((t.alertas ?? []).every((a) => its.includes(a.item)), `${t.id}: las alertas apuntan a preguntas que existen`);
}

// PHQ-9
const phq = getTest('phq9');
ok(maximo(phq) === 27, 'PHQ-9: máximo 27 (la pregunta de dificultad no suma)');
let r = puntuar(phq, todas(phq, 3));
ok(r.total === 27 && r.completo && r.nivel === 'Grave', 'PHQ-9 todo 3: 27, grave');
ok(r.alertas.length === 1, 'PHQ-9: aviso si la pregunta 9 no es "Nunca"');
r = puntuar(phq, { ...todas(phq, 1), 9: 0 });
ok(r.total === 8 && r.nivel === 'Leve' && !r.alertas.length, 'PHQ-9: 8 = leve, sin aviso');
r = puntuar(phq, { ...todas(phq, 1), 9: 0, 5: 3, 6: 3 });
ok(r.total === 12 && r.nivel === 'Moderada' && r.clase === 'warn', 'PHQ-9: 12 = moderada');
r = puntuar(phq, { 1: 2, 2: 2 });
ok(!r.completo && r.total === 4 && r.faltan.length === 7 && r.nivel === '', 'incompleto: suma parcial, sin nivel');
r = puntuar(phq, { ...todas(phq, 0), dificultad: undefined });
ok(r.completo && r.total === 0 && r.nivel === 'Mínima', 'la pregunta de dificultad no es obligatoria');

// GAD-7
const gad = getTest('gad7');
ok(maximo(gad) === 21, 'GAD-7: máximo 21');
ok(puntuar(gad, todas(gad, 2)).total === 14 && puntuar(gad, todas(gad, 2)).nivel === 'Moderada', 'GAD-7 todo 2: 14, moderada');
ok(puntuar(gad, todas(gad, 3)).nivel === 'Grave', 'GAD-7 todo 3: grave');

// WHO-5: más es mejor
const who = getTest('who5');
ok(maximo(who) === 25 && puntuar(who, todas(who, 1)).nivel === 'Bienestar muy bajo' && puntuar(who, todas(who, 4)).nivel === 'Bienestar adecuado', 'WHO-5: 0–25, 5 = muy bajo, 20 = adecuado');

// Rosenberg: 6–10 inversas (Muy de acuerdo con algo negativo = 1 punto)
const ros = getTest('rosenberg');
ok(maximo(ros) === 40, 'Rosenberg: máximo 40');
const rosAlta = Object.fromEntries(ros.items.map((it) => [it.id, it.inverso ? 1 : 4]));
ok(puntuar(ros, rosAlta).total === 40 && puntuar(ros, rosAlta).nivel === 'Autoestima elevada', 'Rosenberg: positivas muy de acuerdo y negativas muy en desacuerdo = 40');
ok(puntuar(ros, todas(ros, 4)).total === 25 && puntuar(ros, todas(ros, 4)).nivel === 'Autoestima baja', 'Rosenberg: todo "muy de acuerdo" = 20 + 5 = 25, baja');

// K10
const k10 = getTest('k10');
ok(puntuar(k10, todas(k10, 1)).total === 10 && puntuar(k10, todas(k10, 1)).nivel === 'Malestar bajo' && puntuar(k10, todas(k10, 5)).total === 50, 'K10: 10–50');

// AUDIT: preguntas 9 y 10 valen 0, 2 o 4
const audit = getTest('audit');
ok(maximo(audit) === 40, 'AUDIT: máximo 40');
ok(puntuar(audit, { ...todas(audit, 0), 1: 2, 2: 1, 3: 1, 10: 2 }).total === 6 && puntuar(audit, { ...todas(audit, 0), 1: 2, 2: 1, 3: 1, 10: 2 }).nivel === 'Riesgo bajo', 'AUDIT: 6, riesgo bajo');
ok(puntuar(audit, { ...todas(audit, 2), 9: 4, 10: 4 }).total === 24 && puntuar(audit, { ...todas(audit, 2), 9: 4, 10: 4 }).nivel === 'Probable dependencia', 'AUDIT: 24, probable dependencia');

// SCOFF: sí/no, 2 o más = positivo
const scoff = getTest('scoff');
ok(puntuar(scoff, { ...todas(scoff, 0), 2: 1 }).nivel === 'Negativo' && puntuar(scoff, { ...todas(scoff, 0), 2: 1, 5: 1 }).nivel.startsWith('Positivo'), 'SCOFF: 1 sí negativo, 2 positivo');

// ASRS: cuenta respuestas en la zona de riesgo (umbral distinto en 1–3 y 4–6)
const asrs = getTest('asrs');
ok(maximo(asrs) === 6, 'ASRS: máximo 6');
ok(puntuar(asrs, todas(asrs, 2)).total === 3 && puntuar(asrs, todas(asrs, 2)).nivel === 'Negativo', 'ASRS: todo "Algunas veces" = 3 (solo 1–3), negativo');
ok(puntuar(asrs, todas(asrs, 3)).total === 6 && puntuar(asrs, todas(asrs, 3)).nivel.startsWith('Positivo'), 'ASRS: todo "Con frecuencia" = 6, positivo');

// Tipos de pregunta
const prueba = {
  opciones: [{ v: 0, t: 'a' }, { v: 1, t: 'b' }, { v: 2, t: 'c' }, { v: 3, t: 'd' }],
  items: [
    { id: 'a' }, { id: 'b', inverso: true }, { id: 'c', tipo: 'sino' },
    { id: 'd', tipo: 'casillas', opciones: [{ v: 1, t: 'x' }, { v: 1, t: 'y' }, { v: 2, t: 'z' }] },
    { id: 'e', tipo: 'texto' },
  ],
  rangos: [{ max: 5, nivel: 'bajo' }, { max: 99, nivel: 'alto' }],
};
ok(maximo(prueba) === 3 + 3 + 1 + 4, 'máximo con inversa, sí/no y casillas');
r = puntuar(prueba, { a: 1, b: 0, c: 1, d: [1, 2], e: 'hola' });
ok(r.total === 1 + 3 + 1 + 3 && r.nivel === 'alto', 'inversa (0 → 3), sí = 1, casillas suman las marcadas, texto no puntúa');
r = puntuar(prueba, { a: 0, b: 3, c: 0 });
ok(r.completo && r.total === 0 && r.nivel === 'bajo', 'casillas sin marcar = 0 y no cuentan como falta');

// Búsqueda
ok(/depresion/.test(textoBusqueda(phq)) && /Ansiedad/.test(textoBusqueda(gad)), 'texto de búsqueda con qué mide y palabras clave');

// Sin paciente: se borran a los 30 días
ok(caducaEl({ creado: '2026-12-08T10:00:00.000Z' }) === '2027-01-07', 'caduca a los 30 días de crearlo');
const d = { cuestionarios: [
  { id: 'a', pacienteId: '', creado: '2026-11-01T09:00:00Z' },
  { id: 'b', pacienteId: 'p1', creado: '2026-11-01T09:00:00Z' },
  { id: 'c', pacienteId: '', creado: '2026-12-01T09:00:00Z' },
] };
ok(caducados(d, '2026-12-08').join() === 'a', 'solo caduca el sin paciente de hace más de 30 días');
ok(caducados(d, '2026-12-01').join() === 'a' && caducados(d, '2026-11-30').join() === '', 'el día 30 justo ya se borra');

// Datos
const m = migrar({ schema: 8, pacientes: [], sesiones: [], gastos: [] });
ok(m.schema === 9 && Array.isArray(m.cuestionarios), 'migración a schema 9');
ok(emptyData().schema === 9 && Array.isArray(emptyData().cuestionarios), 'datos nuevos con cuestionarios');

console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO OK');
process.exit(fallos ? 1 : 0);
