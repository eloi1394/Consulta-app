// Formularios en diálogo: campos, buscador de pacientes (combo) y openForm.
import { modal, esc, num, renderView } from './comun.js';

// ---------- formularios (diálogo) ----------
export function fieldHtml(f, v) {
  const id = `f-${f.name}`;
  const req = f.required ? 'required' : '';
  if (f.type === 'note') return `<p class="muted small note" data-note="${f.name}"></p>`;
  if (f.type === 'checkbox') return `<label class="check"><input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
  let input;
  if (f.type === 'combo') {
    const sel = f.options.find(([val]) => val === v);
    input = `<input id="${id}" type="text" autocomplete="off" placeholder="Escribe para buscar…" value="${esc(sel?.[1] ?? '')}" data-combo="${f.name}">
      <input type="hidden" name="${f.name}" value="${esc(sel ? v : '')}">
      <ul class="combo-list" hidden>${f.options.map(([val, lab]) => `<li data-value="${esc(val)}">${esc(lab)}</li>`).join('')}</ul>`;
  } else if (f.type === 'select') {
    input = `<select id="${id}" name="${f.name}" ${req}>${f.options.map((o) => {
      const [val, lab] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(lab)}</option>`;
    }).join('')}</select>`;
  } else if (f.type === 'textarea') {
    input = `<textarea id="${id}" name="${f.name}" rows="3">${esc(v)}</textarea>`;
  } else {
    // Los importes usan type="text" para aceptar coma decimal ("88,50"), como se escribe en España.
    const isNum = f.type === 'number';
    const extra = isNum ? 'inputmode="decimal" pattern="\\d+([.,]\\d{1,2})?" title="Ej.: 60 o 88,50"' : '';
    const val = isNum && v != null ? String(v).replace('.', ',') : (v ?? '');
    input = `<input id="${id}" name="${f.name}" type="${isNum ? 'text' : (f.type || 'text')}" ${extra} value="${esc(val)}" ${req}>`;
  }
  return `<div class="field${f.half ? ' half' : ''}${f.type === 'combo' ? ' combo' : ''}"><label for="${id}">${esc(f.label)}</label>${input}</div>`;
}

// Sin acentos y en minúsculas, para buscar "eloi" y encontrar "Eloí".
export const norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Cada palabra escrita debe ser el comienzo de alguna palabra del nombre (nombre o apellidos).
export const matches = (nombre, q) => {
  const words = norm(nombre).split(/[\s-]+/);
  return norm(q).split(/\s+/).filter(Boolean).every((t) => words.some((w) => w.startsWith(t)));
};

export function setupCombo(form, name, onPick) {
  const text = form.querySelector(`[data-combo="${name}"]`);
  const hidden = form.elements[name];
  const list = text.parentElement.querySelector('.combo-list');
  const items = [...list.children];
  let active = -1;
  const visible = () => items.filter((li) => !li.hidden);
  const highlight = (i) => {
    const vis = visible();
    active = vis.length ? (i + vis.length) % vis.length : -1;
    items.forEach((li) => li.classList.remove('active'));
    if (active >= 0) { vis[active].classList.add('active'); vis[active].scrollIntoView({ block: 'nearest' }); }
  };
  const filter = (q) => {
    items.forEach((li) => { li.hidden = !!q && !matches(li.textContent, q); });
    list.hidden = false;
    list.classList.toggle('none', !visible().length);
    highlight(0);
  };
  const pick = (li) => {
    text.value = li.textContent;
    hidden.value = li.dataset.value;
    list.hidden = true;
    onPick?.(li.dataset.value);
  };
  text.onfocus = () => { text.select(); filter(''); };
  // Clic en el campo o en la flecha: abre/cierra la lista completa, como un desplegable normal.
  text.onmousedown = () => { if (document.activeElement === text) { if (list.hidden) filter(''); else list.hidden = true; } };
  text.oninput = () => { hidden.value = ''; filter(text.value); };
  text.onblur = () => setTimeout(() => { list.hidden = true; }, 150);
  text.onkeydown = (e) => {
    if (list.hidden && e.key === 'ArrowDown') { filter(hidden.value ? '' : text.value); return; }
    if (list.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); highlight(active + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); highlight(active - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); const li = visible()[active]; if (li) pick(li); }
    else if (e.key === 'Escape') { e.preventDefault(); list.hidden = true; }
  };
  list.onmousedown = (e) => { e.preventDefault(); const li = e.target.closest('li'); if (li) pick(li); };
}

export function openForm({ title, fields, values = {}, onSave, onDelete, deleteLabel = 'Eliminar' }) {
  modal.innerHTML = `
  <form class="form">
    <h3>${esc(title)}</h3>
    ${fields.map((f) => fieldHtml(f, values[f.name])).join('')}
    <p class="error" data-error></p>
    <div class="actions">
      ${onDelete ? `<button type="button" class="danger" data-act="delete">${deleteLabel}</button>` : ''}
      <span class="spacer"></span>
      <button type="button" data-act="cancel">Cancelar</button>
      <button type="submit" class="primary">Guardar</button>
    </div>
  </form>`;
  const form = modal.querySelector('form');
  const showError = (err) => { form.querySelector('[data-error]').textContent = err.message; };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const vals = {};
    for (const f of fields) {
      if (f.type === 'note') continue;
      const el = form.elements[f.name];
      vals[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'number' ? num(el.value) : el.value.trim();
    }
    try { await onSave(vals); modal.close(); renderView(); } catch (err) { showError(err); }
  };
  form.querySelector('[data-act=cancel]').onclick = () => modal.close();
  if (onDelete) {
    form.querySelector('[data-act=delete]').onclick = async () => {
      if (!confirm('¿Seguro que quieres eliminarlo?')) return;
      try { await onDelete(); modal.close(); renderView(); } catch (err) { showError(err); }
    };
  }
  modal.showModal();
  return form;
}

// Muestra u oculta un campo del formulario (con su etiqueta).
export function mostrar(form, name, on) {
  const el = form.elements[name];
  const w = el?.closest?.('.field, .check');
  if (w) w.hidden = !on;
}
export const ponerEtiqueta = (form, name, texto) => { const l = form.querySelector(`label[for=f-${name}]`); if (l) l.textContent = texto; };
