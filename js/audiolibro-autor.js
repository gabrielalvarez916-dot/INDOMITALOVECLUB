// ============================================================
// audiolibro-autor.js — Panel del autor > Campañas activas > 🎧 Crear audiolibro
// Flujo: 1) nombre + autor + manuscrito (.docx/.txt) → se lee y se calcula el precio
//        2) diccionario de pronunciación (palabras difíciles)
//        3) elegir voz y pagar (Mercado Pago ARS / PayPal USD)
// El pedido se da de alta como "pagado" recién cuando se acredita el pago
// (lo hace la función webhook-audiolibro). Todo el backend pasa por la
// Edge Function audiolibro-pedido: el autor no escribe en las tablas.
// Precio, descuento de la feria y pago: Edge Function audiolibro-web.
// Reusa el modal "modal-detalle-campana" y mostrarModal()/cerrarModales().
// ============================================================

const AUDA_ESTADOS = {
  borrador: 'Sin terminar', preparando: 'Leyendo manuscrito', en_revision: 'Falta elegir voz y pagar',
  pendiente_pago: 'Pago pendiente', pagado: 'Pagado, en cola', generando: 'Generando el audio',
  uniendo: 'Armando los capítulos', listo: 'Listo', error: 'Hubo un problema', cancelado: 'Cancelado',
};

let _audA = {};
function _audaNuevo(libro, autor) {
  _audA = { pedido: null, cot: null, nombreLibro: libro, nombreAutor: autor, voces: null, voz: null, tono: 'natural', velocidad: 'normal', filtroAcento: '', filtroGenero: '' };
}
const AUDA_FERIA_URL = 'https://storymatch.indomitastudioeditorial.com.ar/feria';
const AUDA_AYUDAS = {
  manuscrito: 'Un archivo Word (.docx) o de texto (.txt), sin imágenes y de hasta 8 MB. Subí la versión final: el audio se genera con ese texto.',
  capitulos: 'Cada capítulo tiene que empezar con una línea como "Capítulo 1". También sirven "Prólogo" y "Epílogo". Así recibís un audio por capítulo.',
  precio: 'Se calcula con la cantidad exacta de caracteres de tu libro (letras, signos y espacios). Las páginas son aproximadas. El precio incluye la comisión del medio de pago.',
  pronunciacion: 'La voz puede leer mal nombres propios o palabras en otro idioma. Escribí cómo querés que suenen, por ejemplo: Asher, se lee "Ásher". Lo que dejes vacío se lee como está escrito.',
  voz: 'Es la persona que va a narrar todo el libro. Escuchá las muestras antes de elegir.',
  tono: 'Expresiva: más emoción, puede variar un poco entre partes. Natural: equilibrada. Pareja: sobria y estable.',
  velocidad: 'Cambia el ritmo de lectura. Al escuchar las muestras ya suena con la velocidad que elijas.',
  pago: 'Empezamos a generar el audio cuando se acredita el pago. Te avisamos por mail con un botón para descargar todos los capítulos.',
};

function _audaEsc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function _audaNum(n) { return Number(n || 0).toLocaleString('es-AR'); }
function _audaPalabras(chars) { return Math.round((chars || 0) / 6); }

function _audaAyuda(clave) {
  return `<button type="button" class="auda-ayuda" aria-label="Ayuda" onclick="event.preventDefault(); const c = document.getElementById('auda-ay-${clave}'); c.hidden = !c.hidden;">?</button>`;
}
function _audaCaja(clave) { return `<div class="auda-ayuda-caja" id="auda-ay-${clave}" hidden>${AUDA_AYUDAS[clave]}</div>`; }
function _audaPasos(actual) {
  return `<div class="auda-pasos">${['Tu libro', 'Pronunciación', 'La voz', 'Pago'].map((t, i) =>
    `<div class="${i < actual ? 'hecho' : ''}${i === actual ? ' actual' : ''}">${i + 1}. ${t}</div>`).join('')}</div>`;
}
function _audaHero(titulo, texto) { return `<div class="auda-hero"><h4>${titulo}</h4><p>${texto}</p></div>`; }
function _audaUsd(n) { return Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function _audaHtmlPrecio() {
  const q = _audA.cot;
  if (!q) return '';
  if (!q.disponible) return `<div class="auda-precio"><p class="mensaje-error">${_audaEsc(q.motivo)}</p></div>`;
  const hasta = new Date(q.promo_hasta).toLocaleDateString('es-AR', { day: 'numeric', month: 'long', timeZone: 'America/Argentina/Buenos_Aires' });
  return `
    <div class="auda-precio">
      <div class="auda-suave">${_audaNum(q.caracteres)} caracteres · aprox. ${_audaNum(q.paginas)} páginas ${_audaAyuda('precio')}</div>
      ${_audaCaja('precio')}
      ${q.descuento_pct ? `<div class="auda-tachado">USD ${_audaUsd(q.usd_sin_descuento)} · ARS ${_audaNum(q.ars_sin_descuento)}</div>` : ''}
      <div class="auda-monto">USD ${_audaUsd(q.usd)}</div>
      <div class="auda-suave">o ARS ${_audaNum(q.ars)} con Mercado Pago</div>
      <div class="auda-suave">La entrega es de 48 a 96 hs, dependiendo de la extensión del libro.</div>
      ${q.descuento_pct ? `<span class="auda-chip">${q.descuento_pct}% por estar en la Feria Indómita</span>`
        : q.promo_vigente ? `<div class="auda-feria">Cargá este libro en la Feria del Libro Indómita y tenés <strong>${q.promo_pct}% off</strong> hasta el ${hasta}. Usá el mismo mail y el mismo título.
          <a href="${AUDA_FERIA_URL}" target="_blank" rel="noopener">Ir a la feria</a></div>` : ''}
    </div>`;
}
async function _audaCotizar() {
  const { data, error } = await supabaseClient.functions.invoke('audiolibro-web', { body: { accion: 'cotizar', id_pedido: _audA.pedido.id_pedido } });
  if (error || !data || data.error) _audA.cot = { disponible: false, motivo: 'No pudimos calcular el precio. Probá de nuevo.' };
  else _audA.cot = data;
}

function _audaEls() {
  return {
    titulo: document.getElementById('modal-detalle-titulo'),
    body: document.getElementById('modal-detalle-body'),
    footer: document.getElementById('modal-detalle-footer'),
  };
}

async function _audaInvocar(body) {
  const { data, error } = await supabaseClient.functions.invoke('audiolibro-pedido', { body });
  if (error) {
    const msg = await _leerErrorEdgeFunction(error, 'No se pudo completar la acción. Probá de nuevo.');
    throw new Error(msg);
  }
  if (data && (data.ok === false || data.error)) throw new Error(data.error || 'No se pudo completar la acción.');
  return data;
}

function _audaError(msg) {
  const el = document.getElementById('auda-error');
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}

function _audaOcupado(textoBoton, ocupado, idBtn) {
  const b = document.getElementById(idBtn);
  if (!b) return;
  if (ocupado) { b.dataset.txt = b.textContent; b.disabled = true; b.textContent = textoBoton; }
  else { b.disabled = false; b.textContent = b.dataset.txt || textoBoton; }
}

// ────────────────────────────────────────────────────────────
// ENTRADA: botón "Crear audiolibro" de la card de campaña
// ────────────────────────────────────────────────────────────
async function abrirModalAudiolibro(idCampana) {
  const c = (typeof _campañasAutor !== 'undefined' && idCampana) ? _campañasAutor.find(x => x.id === idCampana) : null;
  _audaNuevo(c?.nombreLibro || '', c?.nombreAutor || '');
  document.getElementById('modal-detalle-campana')?.classList.add('auda-modal');
  _audaVigilarCierre();
  mostrarModal('modal-detalle-campana');
  await _audaPantallaInicio();
}

// El modal se comparte con otras pantallas: al cerrarlo se le saca el estilo del asistente.
let _audaObservador = null;
function _audaVigilarCierre() {
  const m = document.getElementById('modal-detalle-campana');
  if (!m || _audaObservador) return;
  _audaObservador = new MutationObserver(() => {
    if (!m.classList.contains('activo') && m.classList.contains('auda-modal')) {
      m.classList.remove('auda-modal');
      m.querySelectorAll('audio').forEach(a => a.pause());
    }
  });
  _audaObservador.observe(m, { attributes: true, attributeFilter: ['class'] });
}

// ────────────────────────────────────────────────────────────
// PANTALLA 0 — datos del libro + mis audiolibros
// ────────────────────────────────────────────────────────────
async function _audaPantallaInicio() {
  const { titulo, body, footer } = _audaEls();
  if (titulo) titulo.textContent = '🎧 Crear audiolibro';
  if (footer) footer.innerHTML = '<button type="button" class="btn-secundario" onclick="cerrarModales()">Cerrar</button>';

  body.innerHTML = `
    ${_audaHero('Tu historia, ahora también se escucha', 'Subís el manuscrito, elegís la voz y recibís tu audiolibro por capítulos. La entrega es de 48 a 96 hs, dependiendo de la extensión del libro.')}
    ${_audaPasos(0)}
    <div class="form-grupo">
      <label class="form-label">Nombre del libro</label>
      <input type="text" id="auda-titulo" class="form-input" maxlength="200" value="${_audaEsc(_audA.nombreLibro)}" />
    </div>
    <div class="form-grupo">
      <label class="form-label">Autor/a</label>
      <input type="text" id="auda-autor" class="form-input" maxlength="200" value="${_audaEsc(_audA.nombreAutor)}" />
    </div>
    <div class="form-grupo">
      <div class="form-label">Manuscrito ${_audaAyuda('manuscrito')}</div>
      ${_audaCaja('manuscrito')}
      <label class="auda-zona" id="auda-zona">
        <input type="file" id="auda-archivo" accept=".docx,.txt" />
        <strong id="auda-zona-texto">Arrastrá tu archivo o tocá acá</strong>
        <span class="auda-suave">Word o texto, hasta 8 MB</span>
      </label>
      <div class="auda-suave">Marcá cada capítulo como "Capítulo 1" ${_audaAyuda('capitulos')}</div>
      ${_audaCaja('capitulos')}
    </div>
    <p id="auda-error" class="mensaje-error" style="display:none;"></p>
    <div id="auda-lista-pedidos"></div>
  `;
  footer.innerHTML = `
    <button type="button" class="btn-secundario" onclick="cerrarModales()">Cerrar</button>
    <button type="button" id="auda-btn-subir" class="btn-primario" onclick="_audaSubirManuscrito()">Subir y ver precio</button>`;

  const zona = document.getElementById('auda-zona');
  const input = document.getElementById('auda-archivo');
  input.onchange = () => { document.getElementById('auda-zona-texto').textContent = input.files[0]?.name || 'Arrastrá tu archivo o tocá acá'; };
  zona.ondragover = e => { e.preventDefault(); };
  zona.ondrop = e => { e.preventDefault(); if (e.dataTransfer.files.length) { input.files = e.dataTransfer.files; input.onchange(); } };

  _audaCargarMisPedidos();
}

async function _audaCargarMisPedidos() {
  const cont = document.getElementById('auda-lista-pedidos');
  if (!cont) return;
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return;
  const { data, error } = await supabaseClient.from('audiolibro_pedidos')
    .select('id, titulo, estado, total_caracteres, created_at, mail_enviado_at, zip_path')
    .eq('id_autor', user.id).neq('estado', 'cancelado').order('created_at', { ascending: false }).limit(30);
  if (error || !data || !data.length) { cont.innerHTML = ''; return; }

  cont.innerHTML = `
    <h4 style="margin:6px 0 8px;">Mis audiolibros</h4>
    ${data.map(p => {
      const entregado = p.estado === 'listo' && p.mail_enviado_at && p.zip_path;
      const etiqueta = p.estado === 'listo' && !entregado ? 'Listo, preparando la entrega' : (AUDA_ESTADOS[p.estado] || p.estado);
      let accion = '';
      if (['borrador', 'en_revision', 'pendiente_pago'].includes(p.estado)) {
        accion = `<button type="button" class="btn-secundario btn-sm" onclick="_audaContinuar('${p.id}')">Continuar</button>`;
      } else if (entregado) {
        accion = `<button type="button" class="btn-primario btn-sm" onclick="_audaDescargar('${p.id}', this)">⬇ Descargar</button>`;
      }
      const etapa = entregado ? 4 : ({ borrador: 0, preparando: 0, en_revision: 1, pendiente_pago: 1, pagado: 2, generando: 2, uniendo: 3, listo: 3, error: 2 }[p.estado] ?? 0);
      return `
        <div class="auda-pedido">
          <div class="auda-pedido-info">
            <strong>${_audaEsc(p.titulo)}</strong>
            <span class="auda-suave">${_audaEsc(etiqueta)}</span>
            <div class="auda-barra"><i style="width:${etapa * 25}%"></i></div>
          </div>
          ${accion}
        </div>`;
    }).join('')}`;
}

async function _audaDescargar(idPedido, btn) {
  if (btn) { btn.disabled = true; btn.textContent = 'Preparando…'; }
  try {
    const r = await _audaInvocar({ accion: 'zip_url', id_pedido: idPedido });
    window.location.href = r.url;
  } catch (e) {
    alert(e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '⬇ Descargar'; }
  }
}

async function _audaContinuar(idPedido) {
  const { body } = _audaEls();
  if (body) body.innerHTML = '<p class="form-hint">Cargando tu pedido...</p>';
  try {
    _audA.pedido = await _audaInvocar({ accion: 'pedido', id_pedido: idPedido });
    await _audaCotizar();
    _audaPantallaResumen();
  } catch (e) {
    await _audaPantallaInicio();
    _audaError(e.message);
  }
}

// ────────────────────────────────────────────────────────────
// Subida del manuscrito → se crea el pedido y se lee el texto
// ────────────────────────────────────────────────────────────
async function _audaSubirManuscrito() {
  _audaError('');
  const titulo = document.getElementById('auda-titulo')?.value.trim();
  const autor = document.getElementById('auda-autor')?.value.trim();
  const archivo = document.getElementById('auda-archivo')?.files?.[0];
  if (!titulo) return _audaError('Poné el nombre del libro.');
  if (!autor) return _audaError('Poné el nombre del autor.');
  if (!archivo) return _audaError('Elegí el archivo del manuscrito.');
  if (!/\.(docx|txt)$/i.test(archivo.name)) return _audaError('El manuscrito tiene que ser .docx o .txt.');
  if (archivo.size > 8 * 1024 * 1024) return _audaError('El archivo pesa más de 8 MB. Revisá que no tenga imágenes pegadas.');

  _audaOcupado('Leyendo tu manuscrito… (puede tardar un poco)', true, 'auda-btn-subir');
  try {
    const fd = new FormData();
    fd.append('accion', 'crear');
    fd.append('titulo', titulo);
    fd.append('autor_libro', autor);
    fd.append('archivo', archivo);
    _audA.pedido = await _audaInvocar(fd);
    _audA.nombreLibro = titulo;
    _audA.nombreAutor = autor;
    await _audaCotizar();
    _audaPantallaResumen();
  } catch (e) {
    _audaOcupado('', false, 'auda-btn-subir');
    _audaError(e.message);
  }
}

// ────────────────────────────────────────────────────────────
// PANTALLA 1 — resumen: caracteres y precio
// ────────────────────────────────────────────────────────────
function _audaPantallaResumen() {
  const { titulo, body, footer } = _audaEls();
  const p = _audA.pedido;
  if (titulo) titulo.textContent = `🎧 ${p.titulo}`;

  const caps = p.capitulos || [];
  const ok = !!_audA.cot?.disponible;
  body.innerHTML = `
    ${_audaPasos(0)}
    ${_audaHtmlPrecio()}
    ${(p.advertencias || []).length ? `
      <div class="auda-feria"><strong>Revisá esto:</strong>
        <ul>${p.advertencias.map(a => `<li>${_audaEsc(a)}</li>`).join('')}</ul>
      </div>` : ''}
    <details style="margin-top:12px;">
      <summary style="cursor:pointer; font-weight:700;">Ver los capítulos que detectamos (${caps.length})</summary>
      <ol class="auda-suave" style="padding-left:20px; margin-top:6px;">
        ${caps.map(c => `<li>${_audaEsc(c.titulo)} (${_audaNum(c.caracteres)} caracteres)</li>`).join('')}
      </ol>
    </details>
    <p id="auda-error" class="mensaje-error" style="display:none;"></p>
  `;
  footer.innerHTML = `
    <button type="button" class="btn-secundario" onclick="_audaPantallaInicio()">Volver</button>
    ${ok ? '<button type="button" class="btn-primario" onclick="_audaPantallaDiccionario()">Seguir con la pronunciación</button>' : ''}`;
}

// ────────────────────────────────────────────────────────────
// PANTALLA 2 — diccionario de pronunciación
// ────────────────────────────────────────────────────────────
function _audaPantallaDiccionario() {
  const { titulo, body, footer } = _audaEls();
  const p = _audA.pedido;
  if (titulo) titulo.textContent = `🎧 ${p.titulo}`;

  // Filas: lo que ya cargó el autor + palabras que parecen nombres o palabras raras
  const yaCargadas = new Set((p.diccionario || []).map(d => d.palabra.toLowerCase()));
  const filas = [
    ...(p.diccionario || []).map(d => ({ palabra: d.palabra, lectura: d.lectura, sospechosa: false })),
    ...(p.palabras || []).filter(w => !yaCargadas.has(String(w.palabra).toLowerCase())).map(w => ({ palabra: w.palabra, lectura: '', sospechosa: !!w.sospechosa, ap: w.apariciones })),
  ];

  body.innerHTML = `
    ${_audaPasos(1)}
    <div class="form-label">¿Cómo se leen estas palabras? ${_audaAyuda('pronunciacion')}</div>
    ${_audaCaja('pronunciacion')}
    <p class="auda-suave">Ejemplo: Liam, se lee "Lian".</p>
    <div id="auda-dic-filas">
      ${filas.length ? filas.map(f => _audaFilaDic(f)).join('') : '<p class="form-hint">No encontramos palabras raras. Si querés, agregá las tuyas abajo.</p>'}
    </div>
    <button type="button" class="btn-secundario btn-sm" style="margin-top:8px;" onclick="_audaAgregarFilaDic()">+ Agregar otra palabra</button>
    <p id="auda-error" class="mensaje-error" style="display:none;"></p>
  `;
  footer.innerHTML = `
    <button type="button" class="btn-secundario" onclick="_audaPantallaResumen()">Volver</button>
    <button type="button" id="auda-btn-dic" class="btn-primario" onclick="_audaGuardarDiccionario()">Guardar y seguir</button>`;
}

function _audaFilaDic(f) {
  return `
    <div class="auda-fila-dic">
      <input type="text" class="form-input auda-dic-palabra" maxlength="60" placeholder="Palabra" value="${_audaEsc(f.palabra || '')}" style="flex:1; min-width:0;" />
      <span style="color:#999;">→</span>
      <input type="text" class="form-input auda-dic-lectura" maxlength="80" placeholder="Se lee como" value="${_audaEsc(f.lectura || '')}" style="flex:1; min-width:0;" />
    </div>`;
}

function _audaAgregarFilaDic() {
  const cont = document.getElementById('auda-dic-filas');
  if (!cont) return;
  cont.querySelectorAll('p.form-hint').forEach(n => n.remove());
  cont.insertAdjacentHTML('beforeend', _audaFilaDic({}));
  const ult = cont.querySelectorAll('.auda-dic-palabra');
  ult[ult.length - 1]?.focus();
}

async function _audaGuardarDiccionario() {
  _audaError('');
  const entradas = [];
  document.querySelectorAll('.auda-fila-dic').forEach(fila => {
    const palabra = fila.querySelector('.auda-dic-palabra')?.value.trim();
    const lectura = fila.querySelector('.auda-dic-lectura')?.value.trim();
    if (palabra && lectura) entradas.push({ palabra, lectura });
  });
  _audaOcupado('Aplicando tus correcciones…', true, 'auda-btn-dic');
  try {
    _audA.pedido = await _audaInvocar({ accion: 'diccionario', id_pedido: _audA.pedido.id_pedido, entradas });
    await _audaPantallaPago();
  } catch (e) {
    _audaOcupado('', false, 'auda-btn-dic');
    _audaError(e.message);
  }
}

// ────────────────────────────────────────────────────────────
// PANTALLA 3 — voz, tono y velocidad
// ────────────────────────────────────────────────────────────
const AUDA_RITMO = { pausada: 0.92, normal: 1, agil: 1.08 };

async function _audaPantallaPago() {
  const { titulo, body, footer } = _audaEls();
  const p = _audA.pedido;
  if (titulo) titulo.textContent = `🎧 ${p.titulo}`;
  body.innerHTML = '<p class="form-hint">Cargando voces...</p>';
  footer.innerHTML = '<button type="button" class="btn-secundario" onclick="_audaPantallaDiccionario()">Volver</button>';

  try {
    if (!_audA.voces) _audA.voces = (await _audaInvocar({ accion: 'voces' })).voces || [];
  } catch (e) {
    body.innerHTML = `<p class="mensaje-error">${_audaEsc(e.message)}</p>`;
    return;
  }
  if (!_audA.voz) _audA.voz = p.voz_id || null;

  const acentos = [...new Set(_audA.voces.map(v => v.acento).filter(Boolean))];
  const filtro = (campo, valor, texto) => `<button type="button" class="auda-opcion ${_audA[campo] === valor ? 'activa' : ''}" data-campo="${campo}" data-valor="${_audaEsc(valor)}" onclick="_audaElegir(this)">${_audaEsc(texto)}</button>`;

  body.innerHTML = `
    ${_audaPasos(2)}
    <div class="form-label">Elegí la voz ${_audaAyuda('voz')}</div>
    ${_audaCaja('voz')}
    <div class="auda-opciones">${filtro('filtroAcento', '', 'Todos los acentos')}${acentos.map(a => filtro('filtroAcento', a, a)).join('')}</div>
    <div class="auda-opciones">${filtro('filtroGenero', '', 'Todas')}${filtro('filtroGenero', 'femenina', 'Femeninas')}${filtro('filtroGenero', 'masculina', 'Masculinas')}</div>
    <div id="auda-voces">
      ${_audA.voces.map(v => `
        <label class="auda-voz ${_audA.voz === v.voz_id ? 'activa' : ''}" data-acento="${_audaEsc(v.acento || '')}" data-genero="${_audaEsc(v.genero || '')}">
          <input type="radio" name="auda-voz" value="${_audaEsc(v.voz_id)}" ${_audA.voz === v.voz_id ? 'checked' : ''} onchange="_audaElegirVoz(this.value)" />
          <strong>${_audaEsc(v.nombre)}</strong>
          <span class="auda-suave">${v.genero === 'femenina' ? 'Femenina' : 'Masculina'}${v.acento ? ' · ' + _audaEsc(v.acento) : ''}</span>
          ${v.descripcion ? `<span class="auda-suave">${_audaEsc(v.descripcion)}</span>` : ''}
          ${v.muestra_url ? `<audio controls preload="none" src="${_audaEsc(v.muestra_url)}" onplay="_audaAlReproducir(this)"></audio>` : ''}
        </label>`).join('')}
    </div>
    <div class="form-label">Tono ${_audaAyuda('tono')}</div>
    ${_audaCaja('tono')}
    <div class="auda-opciones">${filtro('tono', 'expresiva', 'Expresiva')}${filtro('tono', 'natural', 'Natural')}${filtro('tono', 'pareja', 'Pareja')}</div>
    <div class="form-label">Velocidad ${_audaAyuda('velocidad')}</div>
    ${_audaCaja('velocidad')}
    <div class="auda-opciones">${filtro('velocidad', 'pausada', 'Pausada')}${filtro('velocidad', 'normal', 'Normal')}${filtro('velocidad', 'agil', 'Ágil')}</div>
    <p class="auda-suave">Las muestras están grabadas en tono Natural.</p>
    <p id="auda-error" class="mensaje-error" style="display:none;"></p>
  `;
  footer.innerHTML = `
    <button type="button" class="btn-secundario" onclick="_audaPantallaDiccionario()">Volver</button>
    <button type="button" class="btn-primario" onclick="_audaPantallaConfirmar()">Seguir al pago</button>`;
  _audaFiltrarVoces();
}

function _audaElegir(btn) {
  const { campo, valor } = btn.dataset;
  _audA[campo] = valor;
  btn.parentElement.querySelectorAll('.auda-opcion').forEach(b => b.classList.toggle('activa', b === btn));
  if (campo.startsWith('filtro')) _audaFiltrarVoces();
  if (campo === 'velocidad') document.querySelectorAll('#auda-voces audio').forEach(a => { a.playbackRate = AUDA_RITMO[valor]; });
}
function _audaFiltrarVoces() {
  document.querySelectorAll('#auda-voces .auda-voz').forEach(l => {
    l.hidden = (_audA.filtroAcento && l.dataset.acento !== _audA.filtroAcento) || (_audA.filtroGenero && l.dataset.genero !== _audA.filtroGenero);
  });
}
function _audaAlReproducir(audio) {
  audio.playbackRate = AUDA_RITMO[_audA.velocidad];
  document.querySelectorAll('#auda-voces audio').forEach(a => { if (a !== audio) a.pause(); });
}
function _audaElegirVoz(vozId) {
  _audA.voz = vozId;
  document.querySelectorAll('#auda-voces .auda-voz').forEach(l => l.classList.toggle('activa', l.querySelector('input').checked));
}

// ────────────────────────────────────────────────────────────
// PANTALLA 4 — resumen y pago
// ────────────────────────────────────────────────────────────
async function _audaPantallaConfirmar() {
  _audaError('');
  if (!_audA.voz) return _audaError('Elegí una voz para seguir.');
  const { body, footer } = _audaEls();
  body.innerHTML = '<p class="form-hint">Calculando...</p>';
  await _audaCotizar();
  const voz = _audA.voces.find(v => v.voz_id === _audA.voz);
  const q = _audA.cot;
  body.innerHTML = `
    ${_audaPasos(3)}
    <div class="auda-resumen">
      <div><span>Voz</span><strong>${_audaEsc(voz?.nombre || '')}</strong></div>
      <div><span>Tono</span><strong>${{ expresiva: 'Expresiva', natural: 'Natural', pareja: 'Pareja' }[_audA.tono]}</strong></div>
      <div><span>Velocidad</span><strong>${{ pausada: 'Pausada', normal: 'Normal', agil: 'Ágil' }[_audA.velocidad]}</strong></div>
    </div>
    ${_audaHtmlPrecio()}
    <div class="auda-suave" style="margin-top:12px;">¿Qué pasa después de pagar? ${_audaAyuda('pago')}</div>
    ${_audaCaja('pago')}
    <p id="auda-error" class="mensaje-error" style="display:none;"></p>
  `;
  footer.innerHTML = `
    <button type="button" class="btn-secundario" onclick="_audaPantallaPago()">Volver</button>
    ${q.disponible ? `
    <button type="button" id="auda-btn-mp" class="btn-primario" onclick="_audaPagar('mercadopago')">Mercado Pago (ARS ${_audaNum(q.ars)})</button>
    <button type="button" id="auda-btn-pp" class="btn-primario" onclick="_audaPagar('paypal')">PayPal (USD ${_audaUsd(q.usd)})</button>` : ''}`;
}

async function _audaPagar(proveedor) {
  _audaError('');
  if (!_audA.voz) return _audaError('Elegí una voz antes de pagar.');
  const idBtn = proveedor === 'mercadopago' ? 'auda-btn-mp' : 'auda-btn-pp';
  _audaOcupado('Generando link de pago…', true, idBtn);
  try {
    const { data: r, error } = await supabaseClient.functions.invoke('audiolibro-web', { body: {
      accion: 'pagar', id_pedido: _audA.pedido.id_pedido, voz_id: _audA.voz, tono: _audA.tono, velocidad: _audA.velocidad, proveedor } });
    if (error) throw new Error(await _leerErrorEdgeFunction(error, 'No se pudo generar el pago. Probá de nuevo.'));
    if (!r?.linkPago) throw new Error(r?.error || 'No se pudo generar el pago.');
    window.location.href = r.linkPago;   // misma pestaña: al pagar vuelve a /pago-audiolibro
  } catch (e) {
    _audaOcupado('', false, idBtn);
    _audaError(e.message);
  }
}

// Si se llega desde /pago-audiolibro (?audiolibros=1), abre directo "Mis audiolibros"
document.addEventListener('DOMContentLoaded', () => {
  if (new URLSearchParams(window.location.search).get('audiolibros') !== '1') return;
  setTimeout(async () => {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session && typeof abrirModalAudiolibro === 'function') abrirModalAudiolibro(null);
  }, 2500);
});
