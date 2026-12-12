// Encuestas Delphi-AHP · página del experto.
// Lee la configuración desde Google Sheets (vía Apps Script) y arma el cuestionario.
// Los textos que ve el experto vienen del Sheet; aquí solo hay mensajes técnicos breves.

const UI = {
  es: { cargando: "Cargando…", error_carga: "No se pudo cargar la encuesta. Revise su conexión y recargue la página.",
        enviando: "Enviando sus respuestas…", error_envio: "No se pudieron enviar sus respuestas. Sus respuestas no se han perdido: pulse «Reintentar».",
        reintentar: "Reintentar", no_disponible: "Esta ronda aún no está disponible.", info: "Más información" },
  en: { cargando: "Loading…", error_carga: "The survey could not be loaded. Please check your connection and reload the page.",
        enviando: "Sending your answers…", error_envio: "Your answers could not be sent. They have not been lost: click «Retry».",
        reintentar: "Retry", no_disponible: "This round is not available yet.", info: "More information" },
  pt: { cargando: "Carregando…", error_carga: "Não foi possível carregar o questionário. Verifique sua conexão e recarregue a página.",
        enviando: "Enviando suas respostas…", error_envio: "Não foi possível enviar suas respostas. Elas não foram perdidas: clique em «Tentar novamente».",
        reintentar: "Tentar novamente", no_disponible: "Esta rodada ainda não está disponível.", info: "Mais informações" }
};

const params = new URLSearchParams(location.search);
const CODIGO = (params.get("c") || "").trim().toUpperCase();
let LANG = ["es", "en", "pt"].includes(params.get("lang")) ? params.get("lang") : "es";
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

// ---------------------------------------------------------------- arranque
async function iniciar() {
  msg(UI[LANG].cargando);
  let cfg;
  try {
    const url = `${APPS_SCRIPT_URL}?codigo=${encodeURIComponent(CODIGO)}&lang=${encodeURIComponent(params.get("lang") || "")}`;
    cfg = await (await fetch(url)).json();
  } catch (e) { msg(UI[LANG].error_carga); return; }

  LANG = cfg.idioma || LANG;
  document.documentElement.lang = LANG;
  const T = cfg.textos || {};
  const avisos = { codigo_invalido: "g_enlace_invalido", cerrada: "g_cerrada", ya_respondio: "g_ya_respondio", no_habilitado: "g_no_habilitado" };
  if (cfg.estado !== "ok") { msg(T[avisos[cfg.estado]] || UI[LANG].error_carga); return; }

  let json;
  if (cfg.fase === 1) json = fase1(cfg, T);
  else { msg(UI[LANG].no_disponible); return; }   // Fases 2 y 3: próximas etapas
  lanzar(json, cfg);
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

// ---------------------------------------------------------------- mostrar y enviar
function lanzar(json, cfg) {
  const survey = new Survey.Model(json);
  survey.onTextMarkdown.add((_, o) => { o.html = o.text; });   // permite <b>, <i>, ⓘ en títulos y filas

  // Borrador local: si el experto cierra la pestaña, al volver recupera lo que llevaba.
  const claveBorrador = `borrador_${CODIGO}_f${cfg.fase}`;
  try { const b = localStorage.getItem(claveBorrador); if (b) survey.data = JSON.parse(b); } catch (e) {}
  survey.onValueChanged.add(s => { try { localStorage.setItem(claveBorrador, JSON.stringify(s.data)); } catch (e) {} });

  survey.onComplete.add((s, opciones) => enviar(s.data, opciones, cfg, claveBorrador));
  $estado.style.display = "none";
  survey.render(document.getElementById("encuesta"));
}

async function enviar(datos, opciones, cfg, claveBorrador) {
  $retry.style.display = "none";
  opciones.showSaveInProgress(UI[LANG].enviando);
  try {
    const r = await fetch(APPS_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ codigo: CODIGO, fase: cfg.fase, idioma: LANG, respuestas: datos })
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
