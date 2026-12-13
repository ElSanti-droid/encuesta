// Encuestas Delphi-AHP · página del experto.
// Lee la configuración desde Google Sheets (vía Apps Script) y arma el cuestionario.
// Los textos que ve el experto vienen del Sheet; aquí solo hay mensajes técnicos breves.

const UI = {
  es: { cargando: "Cargando…", error_carga: "No se pudo cargar la encuesta. Revise su conexión y recargue la página.",
        enviando: "Enviando sus respuestas…", error_envio: "No se pudieron enviar sus respuestas. Sus respuestas no se han perdido: pulse «Reintentar».",
        reintentar: "Reintentar", no_disponible: "Esta ronda aún no está disponible.", info: "Más información",
        cr_actual: "Consistencia actual de este bloque", cr_ok: "aceptable", cr_alto: "aún por encima del límite", cr_limite: "límite" },
  en: { cargando: "Loading…", error_carga: "The survey could not be loaded. Please check your connection and reload the page.",
        enviando: "Sending your answers…", error_envio: "Your answers could not be sent. They have not been lost: click «Retry».",
        reintentar: "Retry", no_disponible: "This round is not available yet.", info: "More information",
        cr_actual: "Current consistency of this block", cr_ok: "acceptable", cr_alto: "still above the limit", cr_limite: "limit" },
  pt: { cargando: "Carregando…", error_carga: "Não foi possível carregar o questionário. Verifique sua conexão e recarregue a página.",
        enviando: "Enviando suas respostas…", error_envio: "Não foi possível enviar suas respostas. Elas não foram perdidas: clique em «Tentar novamente».",
        reintentar: "Tentar novamente", no_disponible: "Esta rodada ainda não está disponível.", info: "Mais informações",
        cr_actual: "Consistência atual deste bloco", cr_ok: "aceitável", cr_alto: "ainda acima do limite", cr_limite: "limite" }
};

const params = new URLSearchParams(location.search);
const CODIGO = (params.get("c") || "").trim().toUpperCase();
let LANG = ["es", "en", "pt"].includes(params.get("lang")) ? params.get("lang") : "es";
// Idioma elegido por el experto en el selector (se recuerda en este navegador). Si no eligió, manda el del Sheet.
const IDIOMAS = { es: "Español", en: "English", pt: "Português" };
let ELEGIDO = "";
try { ELEGIDO = localStorage.getItem(`idioma_${CODIGO}`) || ""; } catch (e) {}
if (!IDIOMAS[ELEGIDO]) ELEGIDO = "";
if (ELEGIDO) LANG = ELEGIDO;
const $estado = document.getElementById("estado");
const $retry = document.getElementById("reintentar");

function msg(html) { $estado.innerHTML = html; $estado.style.display = "block"; }
function attr(s) { return String(s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function info(texto) {
  if (!texto) return "";
  return ` <span class="info" tabindex="0" role="button" aria-label="${UI[LANG].info}" data-tip="${attr(texto)}">ⓘ</span>`;
}

// ---------------------------------------------------------------- tooltip ⓘ (ratón, teclado y toque)
const $tip = document.getElementById("tooltip");
function mostrarTip(el) {
  $tip.innerHTML = el.getAttribute("data-tip");
  $tip.style.display = "block";
  const r = el.getBoundingClientRect();
  let left = r.left + window.scrollX;
  const maxLeft = window.scrollX + document.documentElement.clientWidth - $tip.offsetWidth - 8;
  $tip.style.left = Math.max(8, Math.min(left, maxLeft)) + "px";
  $tip.style.top = (r.bottom + window.scrollY + 6) + "px";
}
function ocultarTip() { $tip.style.display = "none"; }
document.addEventListener("mouseover", e => { const el = e.target.closest(".info"); if (el) mostrarTip(el); });
document.addEventListener("mouseout", e => { if (e.target.closest(".info")) ocultarTip(); });
document.addEventListener("focusin", e => { const el = e.target.closest(".info"); if (el) mostrarTip(el); });
document.addEventListener("focusout", e => { if (e.target.closest(".info")) ocultarTip(); });
document.addEventListener("click", e => {
  const el = e.target.closest(".info");
  if (el) { e.preventDefault(); e.stopPropagation(); mostrarTip(el); } else if (!e.target.closest("#tooltip")) ocultarTip();
}, true);
window.addEventListener("scroll", ocultarTip, { passive: true });

// ---------------------------------------------------------------- selector de idioma
// Al cambiar: se recuerda la elección, se guarda la página en que iba y se recarga en el nuevo idioma.
// Las respuestas no se pierden (están en el borrador local, que no depende del idioma).
let PAGINA_ACTUAL = null;   // () => número de página actual (lo define lanzar)
function selectorIdioma() {
  const $s = document.getElementById("idiomas");
  if (!$s) return;
  $s.innerHTML = Object.keys(IDIOMAS).map(k => k === LANG ? `<b>${IDIOMAS[k]}</b>`
    : `<a href="#" data-lang="${k}">${IDIOMAS[k]}</a>`).join(" · ");
  $s.style.display = "block";
}
document.addEventListener("click", e => {
  const a = e.target.closest("#idiomas a[data-lang]");
  if (!a) return;
  e.preventDefault();
  try {
    localStorage.setItem(`idioma_${CODIGO}`, a.dataset.lang);
    if (PAGINA_ACTUAL) localStorage.setItem(`pagina_${CODIGO}`, String(PAGINA_ACTUAL()));
  } catch (err) {}
  location.reload();
});

// ---------------------------------------------------------------- arranque
async function iniciar() {
  msg(UI[LANG].cargando);
  let cfg;
  try {
    const url = `${APPS_SCRIPT_URL}?codigo=${encodeURIComponent(CODIGO)}&lang=${encodeURIComponent(ELEGIDO)}`;
    cfg = await (await fetch(url)).json();
  } catch (e) { msg(UI[LANG].error_carga); return; }

  LANG = cfg.idioma || LANG;
  document.documentElement.lang = LANG;
  selectorIdioma();
  const T = cfg.textos || {};
  const avisos = { codigo_invalido: "g_enlace_invalido", cerrada: "g_cerrada", ya_respondio: "g_ya_respondio", no_habilitado: "g_no_habilitado" };
  if (cfg.estado !== "ok") { msg(T[avisos[cfg.estado]] || UI[LANG].error_carga); return; }

  let json, inicial = {};
  if (cfg.fase === 1) json = fase1(cfg, T);
  else if (cfg.fase === 2) json = fase2(cfg, T);
  else if (cfg.fase === 3) { json = fase3(cfg, T); inicial = PREVIO; }
  else { msg(UI[LANG].no_disponible); return; }
  lanzar(json, cfg, inicial);
}

// ---------------------------------------------------------------- Fase 1
function fase1(cfg, T) {
  const opcionesPert = [
    { value: "pertinente", text: T.f1_col_pertinente },
    { value: "no_pertinente", text: T.f1_col_no_pertinente },
    { value: "sin_criterio", text: T.f1_col_sin_criterio }
  ];
  const listaSub = "<ul class='lista-sub'>" + cfg.submodelos.map(s => {
    const vars = cfg.variables.filter(v => v.submodelo_id === s.id).map(v => v.nombre).join(", ");
    return `<li>➤ <b>${s.nombre}</b>${info(s.info)}: ${vars}</li>`;
  }).join("") + "</ul>";

  const paginaConsent = [];
  if (cfg.banner) paginaConsent.push({ type: "image", name: "img_banner", imageLink: cfg.banner, imageHeight: "200", imageWidth: "100%" });
  paginaConsent.push(
    { type: "html", name: "proposito", html: `<p>${T.f1_proposito}</p>` },
    { type: "html", name: "confidencialidad", html: `<p>${T.f1_confidencialidad}</p>` },
    { type: "radiogroup", name: "consentimiento", title: T.f1_consent_pregunta, isRequired: true,
      choices: [{ value: "acepto", text: T.f1_consent_si }, { value: "no_acepto", text: T.f1_consent_no }] }
  );

  return {
    locale: LANG,
    title: T.f1_titulo,
    showProgressBar: true,
    progressBarLocation: "aboveheader",
    completedHtml: `<div class="fin">${T.f1_final}</div>`,
    completedHtmlOnCondition: [{ expression: "{consentimiento} = 'no_acepto'", html: `<div class="fin">${T.f1_final_no_acepta}</div>` }],
    triggers: [{ type: "complete", expression: "{consentimiento} = 'no_acepto'" }],
    pages: [
      { name: "pagina_consentimiento", title: T.f1_consent_titulo, elements: paginaConsent },
      { name: "pagina_perfil", title: T.f1_perfil_titulo, elements: [
        { type: "radiogroup", name: "perfil_experto", title: T.f1_perfil_pregunta, description: T.f1_perfil_desc, isRequired: true,
          choices: [{ value: "ecologia", text: T.f1_perfil_ecologia }, { value: "sig", text: T.f1_perfil_sig }, { value: "ambos", text: T.f1_perfil_ambos }],
          showOtherItem: true, otherText: T.f1_perfil_otra }
      ]},
      { name: "r1_variables", title: T.f1_var_titulo, elements: [
        { type: "html", name: "r1_variables_intro", html: `<p>${T.f1_var_intro}</p><p>${T.g_aviso_info}</p>` },
        { type: "matrix", name: "variables_pertinencia", title: T.f1_var_pregunta, isRequired: true, eachRowRequired: true, alternateRows: true,
          columns: opcionesPert,
          rows: cfg.variables.map(v => ({ value: v.id, text: `${v.nombre}${info(v.info)}<span class="tag">${v.submodelo_nombre}</span>` })) },
        { type: "comment", name: "variables_justificacion", title: T.f1_var_justif, rows: 3 },
        { type: "comment", name: "variables_otras", title: T.f1_var_otras, rows: 3 }
      ]},
      { name: "r1_submodelos", title: T.f1_sub_titulo, elements: [
        { type: "html", name: "r1_submodelos_intro", html: `<p>${T.f1_sub_intro}</p>${listaSub}` },
        { type: "radiogroup", name: "submodelos_util", title: T.f1_sub_util, isRequired: true,
          choices: [{ value: "si", text: T.f1_op_si }, { value: "parcialmente", text: T.f1_op_parcial }, { value: "no", text: T.f1_op_no }] },
        { type: "matrix", name: "submodelos_evaluacion", title: T.f1_sub_eval, isRequired: true, eachRowRequired: true, alternateRows: true,
          columns: [{ value: "adecuado", text: T.f1_col_adecuado }, { value: "ajustar", text: T.f1_col_ajustar },
                    { value: "eliminar", text: T.f1_col_eliminar }, { value: "sin_criterio", text: T.f1_col_sin_criterio }],
          rows: cfg.submodelos.map(s => ({ value: s.id, text: `${s.nombre}${info(s.info)}` })) },
        { type: "comment", name: "submodelos_ajustes", title: T.f1_sub_ajustes, rows: 3 },
        { type: "comment", name: "submodelos_reubicar", title: T.f1_sub_reubicar, rows: 3 },
        { type: "radiogroup", name: "submodelos_agregar", title: T.f1_sub_agregar, isRequired: true, colCount: 2,
          choices: [{ value: "si", text: T.f1_op_si }, { value: "no", text: T.f1_op_no }] },
        { type: "comment", name: "submodelos_nuevo", title: T.f1_sub_nuevo, isRequired: true, visibleIf: "{submodelos_agregar} = 'si'" }
      ]},
      { name: "r1_priorizacion", title: T.f1_cri_titulo, elements: [
        { type: "html", name: "r1_priorizacion_intro", html: `<p>${T.f1_cri_intro}</p><p>${T.g_aviso_info}</p>` },
        { type: "matrix", name: "criterios_pertinencia", title: T.f1_cri_pregunta, isRequired: true, eachRowRequired: true, alternateRows: true,
          columns: opcionesPert,
          rows: cfg.criterios.map(c => ({ value: c.id, text: `${c.nombre}${info(c.info)}` })) },
        { type: "comment", name: "criterios_justificacion", title: T.f1_cri_justif, rows: 3 },
        { type: "comment", name: "criterios_otros", title: T.f1_cri_otros, rows: 3 }
      ]},
      { name: "r1_cierre", title: T.f1_cierre_titulo, elements: [
        { type: "comment", name: "comentarios_finales", title: T.f1_cierre_pregunta }
      ]}
    ]
  };
}

// ---------------------------------------------------------------- Fases 2 y 3: comparaciones pareadas
// Formato: una fila por par. Elemento A a la izquierda, B a la derecha y entre ambos la escala
// 9 8 7 6 5 4 3 2 [1] 2 3 4 5 6 7 8 9. Marcar hacia un lado = ese elemento es más importante.
// Internamente cada par se guarda igual que antes: q{k}_g (a | igual | b) y q{k}_i (2–9).
const ESCALA = {
  es: "<b>Escala:</b> 1 = igual · 3 = moderada · 5 = fuerte · 7 = muy fuerte · 9 = extrema · 2, 4, 6, 8 = intermedios",
  en: "<b>Scale:</b> 1 = equal · 3 = moderate · 5 = strong · 7 = very strong · 9 = extreme · 2, 4, 6, 8 = intermediate",
  pt: "<b>Escala:</b> 1 = igual · 3 = moderada · 5 = forte · 7 = muito forte · 9 = extrema · 2, 4, 6, 8 = intermediários"
};
const UI_AHP = {
  es: { mas: "más importante", falta: "Responda todas las comparaciones de esta página. Las que faltan están marcadas en rojo." },
  en: { mas: "more important", falta: "Please answer all comparisons on this page. Missing ones are marked in red." },
  pt: { mas: "mais importante", falta: "Responda todas as comparações desta página. As que faltam estão marcadas em vermelho." }
};
const VALORES = [-9, -8, -7, -6, -5, -4, -3, -2, 1, 2, 3, 4, 5, 6, 7, 8, 9];   // negativo = lado A
let COMPARACIONES = [];   // [{k, bloque, a, b}] — para convertir las respuestas al enviar
let TABLAS = [];          // [{q: nombre de la pregunta html, bloque, s, marcadas, bloqueo}] — se redibujan con los datos
let SURVEY = null;
let FALTAN = [];          // pares sin responder marcados en rojo

function bloquesAHP(cfg) {
  const B = [];
  cfg.submodelos.forEach(s => {
    const vs = cfg.variables.filter(v => v.submodelo_id === s.id);
    if (vs.length >= 2) B.push({ id: "var:" + s.id, seccion: 1, titulo: s.nombre, info: s.info, elementos: vs, pregunta: "f2_preg_var" });
  });
  if (cfg.submodelos.length >= 2) B.push({ id: "sub", seccion: 2, elementos: cfg.submodelos, pregunta: "f2_preg_sub" });
  if (cfg.criterios.length >= 2) B.push({ id: "cri", seccion: 3, elementos: cfg.criterios, pregunta: "f2_preg_cri" });
  return B;
}
const nombreSeguro = id => id.replace(/[^a-zA-Z0-9]/g, "_");

/** Registra los pares de un bloque y devuelve la pregunta html donde se dibuja su tabla. */
function tablaBloque(bloque, opc) {
  opc = opc || {};
  const els = bloque.elementos;
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    COMPARACIONES.push({ k: COMPARACIONES.length, bloque: bloque.id, a: els[i].id, b: els[j].id,
                         na: els[i].nombre, ia: els[i].info, nb: els[j].nombre, ib: els[j].info });
  }
  const s = nombreSeguro(bloque.id);
  TABLAS.push({ q: `tabla_${s}`, bloque: bloque.id, s, marcadas: opc.marcadas || [], bloqueo: opc.bloqueo || null, el: null });
  // La tabla real se monta en este hueco y se conserva aunque la encuesta redibuje la página (ver montarTablas).
  return { type: "html", name: `tabla_${s}`, html: `<div class="ahp-host" data-t="${s}"></div>` };
}

/** Valor de la escala (−9…−2, 1, 2…9) a partir de lo guardado. */
function valorDe(datos, k) {
  const g = datos[`q${k}_g`], it = Number(datos[`q${k}_i`]);
  if (g === "igual") return 1;
  if ((g === "a" || g === "b") && it >= 2) return g === "a" ? -it : it;
  return null;
}

function cabeceraHTML() {
  const nums = VALORES.map(v => `<span class="${Math.abs(v) % 2 ? "impar" : "par"}${v === 1 ? " uno" : ""}">${Math.abs(v)}</span>`).join("");
  return `<div class="ahp-cab"><div class="ahp-izq">◀ ${UI_AHP[LANG].mas}</div><div class="ahp-esc">${nums}</div>` +
         `<div class="ahp-der">${UI_AHP[LANG].mas} ▶</div></div>`;
}

function filaHTML(c, val, opc) {
  const celdas = VALORES.map(v => {
    const lado = v === 1 ? "uno" : v < 0 ? "lado-a" : "lado-b";
    return `<label class="c ${lado}${Math.abs(v) % 2 ? " impar" : ""}" title="${Math.abs(v)}">` +
           `<input type="radio" name="${opc.nombre || "r" + c.k}" value="${v}" data-k="${c.k}"` +
           `${val === v ? " checked" : ""}${opc.deshabilitado ? " disabled" : ""}><span class="num">${Math.abs(v)}</span></label>`;
  }).join("");
  return `<div class="ahp-fila${opc.marcada ? " alerta" : ""}${opc.falta ? " falta" : ""}" data-k="${c.k}">` +
         `<div class="ahp-izq">${opc.marcada ? "⚠ " : ""}<b>${c.na}</b>${info(c.ia)}</div>` +
         `<div class="ahp-esc">${celdas}</div><div class="ahp-der"><b>${c.nb}</b>${info(c.ib)}</div></div>`;
}

/** Crea (una vez) o actualiza cada tabla: marcado, bloqueo (Fase 3) y filas sin responder. */
function dibujarTablas(survey, soloBloque) {
  const datos = survey.data;
  TABLAS.forEach(t => {
    if (soloBloque && t.bloque !== soloBloque) return;
    const bloqueada = t.bloqueo ? !((datos[t.bloqueo] || []).includes("si")) : false;
    if (!t.el) {
      const filas = COMPARACIONES.filter(c => c.bloque === t.bloque).map(c => filaHTML(c, valorDe(datos, c.k), {
        marcada: t.marcadas.includes(`${c.a}|${c.b}`) || t.marcadas.includes(`${c.b}|${c.a}`)
      })).join("");
      t.el = document.createElement("div");
      t.el.className = "ahp-tabla";
      t.el.innerHTML = cabeceraHTML() + filas;
    }
    t.el.classList.toggle("bloqueada", bloqueada);
    t.el.querySelectorAll("input[data-k]").forEach(i => { i.tabIndex = bloqueada ? -1 : 0; });
    t.el.querySelectorAll(".ahp-fila").forEach(f => f.classList.toggle("falta", FALTAN.includes(Number(f.dataset.k))));
  });
  montarTablas();
}

/** Coloca cada tabla en su hueco. Si la encuesta redibuja la página, la misma tabla (con lo marcado) vuelve a su sitio. */
function montarTablas() {
  document.querySelectorAll(".ahp-host").forEach(h => {
    const t = TABLAS.find(x => x.s === h.dataset.t);
    if (t && t.el && h.firstChild !== t.el) { h.innerHTML = ""; h.appendChild(t.el); }
  });
}
new MutationObserver(() => { if (TABLAS.length) montarTablas(); })
  .observe(document.getElementById("encuesta"), { childList: true, subtree: true });

// Un clic en la escala guarda el valor en la encuesta (y en el borrador).
document.addEventListener("change", e => {
  const el = e.target;
  if (!SURVEY || !el.matches(".ahp-tabla input[data-k]")) return;
  const k = el.getAttribute("data-k"), v = Number(el.value);
  if (el.closest(".bloqueada")) {   // bloque bloqueado (Fase 3): se deja como estaba
    const prev = valorDe(SURVEY.data, Number(k));
    el.closest(".ahp-fila").querySelectorAll("input").forEach(i => { i.checked = Number(i.value) === prev; });
    return;
  }
  FALTAN = FALTAN.filter(x => x !== Number(k));
  const fila = el.closest(".ahp-fila"); if (fila) fila.classList.remove("falta");
  if (v === 1) { SURVEY.setValue(`q${k}_g`, "igual"); SURVEY.clearValue(`q${k}_i`); }
  else { SURVEY.setValue(`q${k}_i`, Math.abs(v)); SURVEY.setValue(`q${k}_g`, v < 0 ? "a" : "b"); }
});

/** Comparaciones sin responder en la página actual. */
function faltantes(survey) {
  const enPagina = TABLAS.filter(t => survey.currentPage && survey.currentPage.getQuestionByName(t.q)).map(t => t.bloque);
  return COMPARACIONES.filter(c => enPagina.includes(c.bloque) && valorDe(survey.data, c.k) === null).map(c => c.k);
}

function introAHP(cfg, T, tituloRes, instrucciones) {
  const intro = [];
  const rp = cfg.resultados_previos;
  if (cfg.banner) intro.push({ type: "image", name: "img_banner", imageLink: cfg.banner, imageHeight: "200", imageWidth: "100%" });
  if (rp && (rp.texto || rp.imagen)) {
    intro.push({ type: "html", name: "resultados_previos", html:
      `<div class="resultados"><h4>${tituloRes}</h4>${rp.texto ? `<p>${rp.texto}</p>` : ""}` +
      `${rp.imagen ? `<img src="${attr(rp.imagen)}" alt="">` : ""}</div>` });
  }
  intro.push({ type: "html", name: "instrucciones", html: `<div class="instr">${instrucciones}</div><p>${T.g_aviso_info}</p>` });
  return intro;
}

/** Ejemplo fijo (no se puede marcar): A es muy fuertemente (7) más importante que B. */
function ejemploHTML() {
  const c = { k: "ej", na: "A", nb: "B" };
  return `<div class="ahp-tabla ejemplo bloqueada">${cabeceraHTML()}${filaHTML(c, -7, { nombre: "ejemplo" })}</div>`;
}

/** Páginas de comparaciones (comunes a las Fases 2 y 3). panel(b) arma el contenido de cada bloque. */
function paginasAHP(B, T, prefijo, panel) {
  const pages = [];
  const escala = `<div class="escala">${ESCALA[LANG]}</div>`;
  const sec = n => B.filter(b => b.seccion === n);
  const preg = n => sec(n).length ? `<p class="preg-sec">${T[sec(n)[0].pregunta] || ""}</p>` : "";
  const s1 = sec(1).map(panel), s2 = sec(2).map(panel), s3 = sec(3).map(panel);
  if (s1.length) pages.push({ name: `${prefijo}_variables`, title: T.f2_sec_var_titulo, description: T.f2_sec_var_desc,
                              elements: [{ type: "html", name: "esc1", html: escala + preg(1) }, ...s1] });
  if (s2.length) pages.push({ name: `${prefijo}_submodelos`, title: T.f2_sec_sub_titulo,
                              elements: [{ type: "html", name: "esc2", html: escala + preg(2) }, ...s2] });
  if (s3.length) pages.push({ name: `${prefijo}_criterios`, title: T.f2_sec_cri_titulo,
                              elements: [{ type: "html", name: "esc3", html: escala + preg(3) }, ...s3] });
  return pages;
}

function textoInstrucciones(txt) {
  return (txt || "").split("{n_comparaciones}").join(COMPARACIONES.length).split("{ejemplo}").join(ejemploHTML());
}

function fase2(cfg, T) {
  COMPARACIONES = []; TABLAS = [];
  const B = bloquesAHP(cfg);
  const panel = b => ({ type: "panel", name: `blq_${nombreSeguro(b.id)}`,
                        title: b.seccion === 1 ? `${b.titulo}${info(b.info)}` : "", elements: [tablaBloque(b)] });
  const paginas = paginasAHP(B, T, "f2", panel);   // primero, para conocer el total de comparaciones
  const intro = introAHP(cfg, T, T.f2_resultados_titulo, textoInstrucciones(T.f2_instrucciones));
  return { locale: LANG, widthMode: "responsive", title: T.f2_titulo, showProgressBar: true, progressBarLocation: "aboveheader",
           completedHtml: `<div class="fin">${T.f2_final}</div>`, pages: [{ name: "f2_intro", elements: intro }, ...paginas] };
}

// ---------------------------------------------------------------- Fase 3 (revisión)
let PREVIO = {};    // respuestas de la Fase 2 del experto, en formato de la página (q0_g, q0_i…)
let BLOQUES3 = [];  // [{id, s, ids:[elementos]}] para recalcular el CR en vivo

function fase3(cfg, T) {
  COMPARACIONES = []; TABLAS = []; BLOQUES3 = []; PREVIO = {};
  const B = bloquesAHP(cfg);
  const prev = (cfg.previas && cfg.previas.respuestas) || {};
  const diag = (cfg.previas && cfg.previas.bloques) || {};

  const panel = b => {
    const s = nombreSeguro(b.id), d = diag[b.id] || {};
    const desbloq = `f3_mod_${s}`;
    const elementos = [];
    if (d.inconsistente) elementos.push({ type: "html", name: `aviso_${s}`, html: `<div class="aviso-cr">⚠ ${T.f3_aviso_cr}</div>` });
    elementos.push({ type: "checkbox", name: desbloq, titleLocation: "hidden", choices: [{ value: "si", text: T.f3_btn_modificar }] });
    if (b.elementos.length >= 3) {
      elementos.push({ type: "html", name: `cr_${s}`, html: "", visibleIf: d.inconsistente ? "true" : `{${desbloq}} contains 'si'` });
    }
    elementos.push(tablaBloque(b, { marcadas: d.marcadas, bloqueo: desbloq }));
    BLOQUES3.push({ id: b.id, s, ids: b.elementos.map(e => e.id) });
    return { type: "panel", name: `blq_${s}`, title: b.seccion === 1 ? `${b.titulo}${info(b.info)}` : "", elements: elementos };
  };
  const paginas = paginasAHP(B, T, "f3", panel);

  // Respuestas de la Fase 2 → valores iniciales de la página
  COMPARACIONES.forEach(c => {
    let r = prev[`${c.a}|${c.b}`], inv = false;
    if (!r && prev[`${c.b}|${c.a}`]) { r = prev[`${c.b}|${c.a}`]; inv = true; }
    if (!r) return;
    let g = r.eleccion;
    if (inv && g !== "igual") g = g === "a" ? "b" : "a";
    PREVIO[`q${c.k}_g`] = g;
    if (g !== "igual" && r.intensidad !== "") PREVIO[`q${c.k}_i`] = Number(r.intensidad);
  });

  const intro = introAHP(cfg, T, T.f3_resultados_titulo, textoInstrucciones(T.f3_instrucciones));
  return { locale: LANG, widthMode: "responsive", title: T.f3_titulo, showProgressBar: true, progressBarLocation: "aboveheader",
           completedHtml: `<div class="fin">${T.f3_final}</div>`, pages: [{ name: "f3_intro", elements: intro }, ...paginas] };
}
// AHP en la página (igual que en el servidor): pesos por vector propio y CR de Saaty.
const RI = [0, 0, 0, 0.58, 0.90, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49, 1.51, 1.48, 1.56, 1.57, 1.59];
function crDeMatriz(M) {
  const n = M.length;
  if (n < 3) return 0;
  let w = M.map(() => 1 / n);
  for (let it = 0; it < 500; it++) {
    const Mw = M.map(f => f.reduce((s, x, j) => s + x * w[j], 0));
    const suma = Mw.reduce((a, b) => a + b, 0);
    const nw = Mw.map(x => x / suma);
    const dif = Math.max(...nw.map((x, i) => Math.abs(x - w[i])));
    w = nw;
    if (dif < 1e-12) break;
  }
  const Mw = M.map(f => f.reduce((s, x, j) => s + x * w[j], 0));
  const lambda = Mw.reduce((s, x, i) => s + x / w[i], 0) / n;
  return ((lambda - n) / (n - 1)) / (RI[n] || RI[RI.length - 1]);
}

function crBloque(bl, datos) {
  const ids = bl.ids;
  const M = ids.map(() => ids.map(() => 1));
  for (const c of COMPARACIONES.filter(c => c.bloque === bl.id)) {
    const g = datos[`q${c.k}_g`], it = Number(datos[`q${c.k}_i`]);
    if (!g || (g !== "igual" && !(it >= 2))) return null;   // aún sin responder
    const v = g === "igual" ? 1 : g === "a" ? it : 1 / it;
    const i = ids.indexOf(c.a), j = ids.indexOf(c.b);
    M[i][j] = v; M[j][i] = 1 / v;
  }
  return crDeMatriz(M);
}

function actualizarCR(survey, umbral) {
  const num = x => (LANG === "en" ? x.toFixed(2) : x.toFixed(2).replace(".", ","));
  BLOQUES3.forEach(bl => {
    const q = survey.getQuestionByName(`cr_${bl.s}`);
    if (!q) return;
    const cr = crBloque(bl, survey.data);
    if (cr === null) { q.html = ""; return; }
    const ok = cr <= umbral;
    q.html = `<div class="cr-actual ${ok ? "ok" : "alto"}">${UI[LANG].cr_actual}: <b>CR = ${num(cr)}</b> ` +
             `${ok ? "✓ " + UI[LANG].cr_ok : "⚠ " + UI[LANG].cr_alto} (${UI[LANG].cr_limite} ${num(umbral)})</div>`;
  });
}

/** Convierte las respuestas de la página (q0_g, q0_i…) en comparaciones con significado.
 *  En la Fase 3 marca además si cada comparación cambió respecto a la Fase 2. */
function respuestasAHP(datos, fase) {
  return COMPARACIONES.map(c => {
    const g = datos[`q${c.k}_g`];
    const it = g === "igual" ? "" : datos[`q${c.k}_i`];
    const r = { bloque: c.bloque, a: c.a, b: c.b, eleccion: g, intensidad: it };
    if (fase === 3) {
      const pg = PREVIO[`q${c.k}_g`], pi = pg === "igual" ? "" : PREVIO[`q${c.k}_i`];
      r.modificada = (g !== pg || String(it) !== String(pi ?? "")) ? "SI" : "NO";
    }
    return r;
  });
}

// ---------------------------------------------------------------- mostrar y enviar
function lanzar(json, cfg, inicial) {
  const survey = new Survey.Model(json);
  survey.onTextMarkdown.add((_, o) => { o.html = o.text; });   // permite <b>, <i>, ⓘ en títulos y filas

  // Valores iniciales (Fase 3: respuestas de la Fase 2) y borrador local:
  // si el experto cierra la pestaña, al volver recupera lo que llevaba.
  const claveBorrador = `borrador_${CODIGO}_f${cfg.fase}`;
  let datos = Object.assign({}, inicial || {});
  try { const b = localStorage.getItem(claveBorrador); if (b) datos = Object.assign(datos, JSON.parse(b)); } catch (e) {}
  survey.data = datos;
  survey.onValueChanged.add(s => { try { localStorage.setItem(claveBorrador, JSON.stringify(s.data)); } catch (e) {} });
  if (cfg.fase === 3) {
    actualizarCR(survey, cfg.umbral_cr || 0.1);
    survey.onValueChanged.add(s => actualizarCR(s, cfg.umbral_cr || 0.1));
  }

  if (cfg.fase >= 2) {
    SURVEY = survey;
    dibujarTablas(survey);
    survey.onAfterRenderPage.add(() => montarTablas());
    // Fase 3: al marcar/desmarcar «Quiero modificar…» se habilita o bloquea la tabla de ese bloque
    survey.onValueChanged.add((s, o) => {
      const t = TABLAS.find(x => x.bloqueo === o.name);
      if (t) dibujarTablas(s, t.bloque);
    });
    // No avanzar ni enviar con comparaciones sin responder
    const revisar = (s, o) => {
      const f = faltantes(s);
      if (!f.length) return;
      o.allow = false;
      FALTAN = f;
      dibujarTablas(s);
      try { s.notify(UI_AHP[LANG].falta, "error"); } catch (e) {}
      setTimeout(() => { const fila = document.querySelector(".ahp-fila.falta"); if (fila) fila.scrollIntoView({ behavior: "smooth", block: "center" }); }, 150);
    };
    survey.onCurrentPageChanging.add((s, o) => { if (o.isNextPage) revisar(s, o); });
    survey.onCompleting.add(revisar);
  }

  survey.onComplete.add((s, opciones) => enviar(s.data, opciones, cfg, claveBorrador));
  $estado.style.display = "none";
  // Si viene de cambiar de idioma, vuelve a la página en que estaba
  PAGINA_ACTUAL = () => survey.currentPageNo;
  try {
    const pg = Number(localStorage.getItem(`pagina_${CODIGO}`));
    localStorage.removeItem(`pagina_${CODIGO}`);
    if (pg > 0 && pg < survey.visiblePageCount) survey.currentPageNo = pg;
  } catch (e) {}
  survey.render(document.getElementById("encuesta"));
}

async function enviar(datos, opciones, cfg, claveBorrador) {
  $retry.style.display = "none";
  opciones.showSaveInProgress(UI[LANG].enviando);
  try {
    const r = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ codigo: CODIGO, fase: cfg.fase, idioma: LANG,
                             respuestas: cfg.fase >= 2 ? { ahp: respuestasAHP(datos, cfg.fase) } : datos })
    });
    const res = await r.json();
    if (res.estado === "guardado" || res.estado === "ya_respondio") {
      opciones.showSaveSuccess("");
      try { localStorage.removeItem(claveBorrador); } catch (e) {}
    } else throw new Error(res.estado + " " + (res.mensaje || ""));
  } catch (e) {
    console.error(e);
    opciones.showSaveError(UI[LANG].error_envio);
    $retry.textContent = UI[LANG].reintentar;
    $retry.style.display = "block";
    $retry.onclick = () => enviar(datos, opciones, cfg, claveBorrador);
  }
}

iniciar();
