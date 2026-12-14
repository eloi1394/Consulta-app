// Botón 💬 «Enviar incidencia»: formulario guiado que crea una incidencia en el repo privado de datos (ver ../incidencias.js).
// Si no se puede enviar (sin conexión o sin permiso), se guarda en los datos cifrados y se reintenta al entrar en la app.
import { store, modal, esc, ui, VIEWS, uid, renderView } from './comun.js';
import { openForm, mostrar } from './formularios.js';
import {
  TIPOS, IMPORTANCIAS, CAMPOS, PREGUNTA_EJEMPLO, validarIncidencia, construirIssue, describirDispositivo, motivoFallo,
  colaIncidencias,
} from '../incidencias.js';
import { VERSION } from '../version.js';

const pendientes = () => store.data?.ajustes?.incidenciasPendientes ?? [];
export const numPendientes = () => pendientes().length;

/** Envía las incidencias guardadas. Devuelve { enviadas, error }. */
export const enviarPendientes = colaIncidencias({
  pendientes,
  remoto: () => store.remote,
  quitar: (id) => store.update((d) => { d.ajustes.incidenciasPendientes = (d.ajustes.incidenciasPendientes ?? []).filter((x) => x.id !== id); }),
});

const NOMBRE_PANTALLA = { ficha: 'Ficha de paciente', pase: 'Pasar un cuestionario' };
const pantallas = () => [...Object.entries(VIEWS).map(([k, [label]]) => [k, NOMBRE_PANTALLA[k] ?? label]), ['otra', 'Otra / en general']];

export function formIncidencia() {
  // Una pregunta por campo; el mismo nombre (p. ej. «haciendo») cambia de texto según el tipo.
  const textos = [...new Set(Object.values(CAMPOS).flat().map(([n]) => n))];
  const form = openForm({
    title: '💬 Nueva incidencia',
    fields: [
      { name: 'tipo', label: '¿Qué quieres contarnos?', type: 'select', options: Object.entries(TIPOS).map(([k, t]) => [k, t.texto]), half: true },
      { name: 'importancia', label: 'Importancia', type: 'select', options: Object.entries(IMPORTANCIAS), half: true },
      { name: 'titulo', label: 'Resumen en una frase', required: true, half: true },
      { name: 'pantalla', label: '¿En qué pantalla?', type: 'select', options: pantallas(), half: true },
      // «Qué ha pasado» y «Qué esperabas» van lado a lado (en pantallas anchas).
      ...textos.map((n) => ({ name: n, label: n, type: 'textarea', half: n === 'paso' || n === 'esperaba' })),
      { name: 'ejemplo', label: PREGUNTA_EJEMPLO, type: 'textarea' },
      { name: 'aviso', type: 'note' },
    ],
    values: { tipo: 'bug', pantalla: ui.view, importancia: 'molesta' },
    onSave: async (v) => {
      const error = validarIncidencia(v);
      if (error) throw new Error(error);
      const issue = construirIssue(v, {
        version: VERSION,
        pantalla: Object.fromEntries(pantallas())[v.pantalla] ?? v.pantalla,
        fecha: new Date(),
        dispositivo: describirDispositivo(navigator.userAgent, screen.width, screen.height),
        sincronizacion: store.status,
      });
      const id = uid();
      await store.update((d) => { (d.ajustes.incidenciasPendientes ??= []).push({ id, creada: new Date().toISOString(), issue }); });
      const r = await enviarPendientes();
      // Solo se da por enviada si de verdad ya no está pendiente.
      if (pendientes().some((x) => x.id === id)) r.error ??= new Error('No se ha podido enviar.');
      // openForm cierra el diálogo al terminar: el resultado se muestra justo después.
      setTimeout(() => mostrarResultado(r), 0);
    },
  });
  // Ventana más ancha y cuadros de texto más bajos, para que quepa sin tener que desplazarse.
  modal.classList.add('ancho');
  modal.addEventListener('close', () => modal.classList.remove('ancho'), { once: true });
  form.querySelectorAll('textarea').forEach((t) => { t.rows = 2; });
  form.querySelector('button[type=submit]').textContent = 'Enviar';
  form.querySelector('[data-note=aviso]').innerHTML = 'Para pacientes usa <strong>solo iniciales</strong>, nunca nombres completos ni datos clínicos. '
    + 'Lo verá solo quien mantiene la app.';
  const ajustar = () => {
    const campos = CAMPOS[form.elements.tipo.value];
    for (const n of textos) {
      const c = campos.find(([nombre]) => nombre === n);
      mostrar(form, n, !!c);
      if (c) form.querySelector(`label[for=f-${n}]`).textContent = c[1];
    }
  };
  form.elements.tipo.onchange = ajustar;
  ajustar();
}

function mostrarResultado({ enviadas, error }) {
  const [titulo, texto] = error
    ? ['Guardada, pendiente de enviar', `${esc(motivoFallo(error))} La incidencia está guardada y se enviará sola la próxima vez que entres en la app.`]
    : ['¡Gracias!', enviadas > 1 ? `Se han enviado ${enviadas} incidencias.` : 'Incidencia enviada.'];
  modal.innerHTML = `<div class="form"><h3>${titulo}</h3><p>${texto}</p>
    <div class="actions"><span class="spacer"></span><button class="primary" data-act="close">Cerrar</button></div></div>`;
  modal.querySelector('[data-act=close]').onclick = () => modal.close();
  modal.showModal();
  renderView();
}

// Tarjeta en Ajustes: cuántas quedan por enviar y botón para reintentar.
export function seccionIncidencias() {
  const n = numPendientes();
  return `
  <section class="card">
    <h3>Incidencias</h3>
    <p class="muted small">Con el botón 💬 de arriba puedes contar un fallo o pedir una mejora. Llega a quien mantiene la app como una
      incidencia en el repositorio privado de datos (el token necesita el permiso «Issues: Read & write»).</p>
    <p>${n ? `<strong>${n} pendiente${n > 1 ? 's' : ''} de enviar.</strong>` : 'No hay incidencias pendientes de enviar.'}</p>
    <div class="actions">
      <button class="primary" data-action="incidencia">💬 Nueva incidencia</button>
      ${n ? '<button data-action="enviar-incidencias">Enviar ahora</button>' : ''}
    </div>
  </section>`;
}

export async function reintentarIncidencias() {
  const r = await enviarPendientes();
  mostrarResultado(r);
}
