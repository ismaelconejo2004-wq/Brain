// Sintaxis · analizador de oraciones (web independiente dentro del repositorio de Brain).
// Reutiliza el motor de ../js/sintaxis.js (análisis con IA + dibujo como en los apuntes).
// Lo que se guarda (clave, historial) se queda en este navegador (localStorage).

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
}

// ------------------------------------------------------------------ Almacenamiento
var Guardado = {
  K: "sintaxis-web-v1",
  leer: function () {
    try { var d = JSON.parse(localStorage.getItem(this.K) || "{}"); return { clave: d.clave || "", servidor: d.servidor || "", historial: d.historial || [] }; }
    catch (e) { return { clave: "", servidor: "", historial: [] }; }
  },
  escribir: function (d) { try { localStorage.setItem(this.K, JSON.stringify(d)); } catch (e) { /* sin almacenamiento: la web sigue funcionando */ } }
};
var D = Guardado.leer();
function guardar() { Guardado.escribir(D); }

// ------------------------------------------------------------------ IA (el motor llama a IA.pedir)
var IA = {
  MODELO: "claude-opus-5-5",
  _sdk: null,
  config: function () {
    var servidor = D.servidor || (window.CONFIG && CONFIG.IA_SERVIDOR) || "";
    if (D.clave) return { apiKey: D.clave };
    if (servidor) return { apiKey: "servidor", baseURL: servidor };
    return null;
  },
  activa: function () { return !!this.config(); },
  pedir: async function (sistema, contenido, esquema, caracteres, esfuerzo) {
    var cfg = this.config();
    if (!cfg) throw new Error("Falta conectar la IA: pon tu clave de Anthropic en «Ajustes de la IA».");
    if (!this._sdk) {
      try { this._sdk = await import("https://esm.sh/@anthropic-ai/sdk"); }
      catch (e) { throw new Error("No se pudo cargar la librería de la IA. Revisa tu conexión."); }
    }
    var Sdk = this._sdk.default;
    var client = new Sdk(Object.assign({ dangerouslyAllowBrowser: true, maxRetries: 2 }, cfg));
    var params = {
      model: this.MODELO, max_tokens: 16000, system: sistema,
      messages: [{ role: "user", content: contenido }],
      output_config: { effort: esfuerzo || "medium" },
      betas: ["server-side-fallback-2026-07-01"], fallbacks: "default"
    };
    if (esquema) params.output_config.format = { type: "json_schema", schema: esquema };
    var r;
    try { r = await client.beta.messages.create(params); }
    catch (e) {
      if (e instanceof Sdk.AuthenticationError) throw new Error("La clave de la IA no es válida.");
      if (e instanceof Sdk.RateLimitError) throw new Error("La IA está ocupada. Prueba de nuevo en un minuto.");
      if (e instanceof Sdk.APIConnectionError) throw new Error("No hay conexión con la IA.");
      throw new Error("La IA ha fallado (" + (e.status || e.message) + ").");
    }
    if (r.stop_reason === "refusal") throw new Error("La IA no ha querido analizar esa frase. Prueba con otra.");
    if (r.stop_reason === "max_tokens") throw new Error("La oración es demasiado larga para analizarla de una vez. Prueba con una más corta.");
    var texto = r.content.filter(function (b) { return b.type === "text"; }).map(function (b) { return b.text; }).join("");
    try { return esquema ? JSON.parse(texto) : texto; }
    catch (e) { throw new Error("La IA ha devuelto un análisis incompleto. Vuelve a intentarlo."); }
  }
};

// ------------------------------------------------------------------ Guía rápida (método + trucos)
var GUIA =
  '<dl class="guia">' +
  '<dt>Método (siempre en este orden)</dt><dd><ol>' +
  "<li><b>Categoría de cada palabra</b> (N, V, D, P, Adj, Adv, Pro, Conj).</li>" +
  "<li><b>Sujeto omitido:</b> si no hay sujeto, pon Ø (Pro) antes del verbo.</li>" +
  "<li><b>Construye de dentro afuera:</b> cada palabra forma un sintagma con su núcleo (D→SD, N→SN, P→SP…) y la flecha va del complemento al núcleo.</li>" +
  "<li><b>Subordinadas:</b> mira si hay un verbo conjugado (o infinitivo/participio) dentro de otro; se analiza aparte, entre corchetes.</li>" +
  "<li><b>Predicado en capas:</b> SV₁ = verbo + complementos que pide (CD, CI, CRV, Atr, C.Adv. regido). Los circunstanciales (CCT, CCL, CCM…) van fuera → SV₂.</li>" +
  "<li><b>Cierra:</b> Sujeto + Predicado = Oración (simple o compuesta).</li></ol></dd>" +
  "<dt>Trucos para reconocer funciones</dt>" +
  "<dd><b>Sujeto:</b> concuerda con el verbo en número y persona; pon el verbo en plural y ve qué cambia.<br>" +
  "<b>CD:</b> se sustituye por «lo/la/los/las»; en pasiva pasa a sujeto.<br>" +
  "<b>CI:</b> se sustituye por «le/les»; suele llevar «a/para».<br>" +
  "<b>Atributo:</b> con verbos copulativos (ser, estar, parecer); se sustituye por «lo».<br>" +
  "<b>CRV (= CP):</b> preposición fija que pide el verbo («depender DE», «confiar EN»); no se puede quitar.<br>" +
  "<b>C.Adv. regido locativo:</b> verbos como guardar, poner, vivir: piden un lugar; se sustituye por «allí».<br>" +
  "<b>CC (tiempo, lugar, modo…):</b> se puede quitar sin romper la oración; responde a cuándo/dónde/cómo/por qué.<br>" +
  "<b>CN:</b> complemento de un nombre; especificativo (de lana) o explicativo (entre comas).<br>" +
  "<b>Subordinada sustantiva:</b> se sustituye por «eso». <b>Adjetiva (relativa):</b> por un adjetivo. <b>Adverbial:</b> por un adverbio.<br>" +
  "<b>M.O. (modificador oracional):</b> adverbio como «probablemente» que opina sobre toda la oración; va fuera de ella.</dd>" +
  "<dt>Abreviaturas</dt><dd>SD sintagma determinante · SN nominal · SP preposicional · SAdj adjetival · SAdv adverbial · SPro pronominal · SV verbal · T.P término de preposición · EOB estructura oracional básica.</dd>" +
  "</dl>";

// ------------------------------------------------------------------ Estado y pantalla
var tmp = { oracion: "", cargando: false, error: "", actual: null, ver: null };
var $app = document.getElementById("app");

function fechaCorta(iso) { try { return new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" }); } catch (e) { return ""; } }
function uid() { return Math.random().toString(36).slice(2, 10); }

function vistaResultado(a) {
  var r = a.r, html = "";
  html += '<section class="pila"><h2 class="sx-frase">' + esc(a.oracion) + "</h2>" +
    '<div class="fila"><span class="pildora">' + esc(r.tipo) + "</span>" + (a.ejemplo ? '<span class="nota">Ejemplo de clase</span>' : "") + "</div>" +
    (r.eob ? '<p><span class="fuerte">EOB:</span> ' + esc(r.eob) + "</p>" : "") +
    '<div class="caja sx-lienzo">' + Sintaxis.dibujar(r) + "</div>" +
    '<p class="nota">Toca una palabra, un sintagma (SN, SP…) o una función entre paréntesis para ver su explicación.</p>' +
    '<div class="aviso"><span>' + esc(r.resumen) + "</span></div></section>";
  html += '<section><h2>Paso a paso: qué es cada cosa y por qué</h2><div class="pila">' + Sintaxis.explicaciones(r).map(function (n) {
    return '<div class="caja sx-exp' + (tmp.ver === n.id ? " on" : "") + '" id="sx-' + esc(n.id) + '" style="margin-left:' + Math.min(n.nivel, 4) * 10 + 'px">' +
      '<div class="fila"><span class="sx-eti">' + esc(n.d.cat) + (n.d.fun ? " (" + esc(n.d.fun) + ")" : "") + '</span><span class="trozo">' + esc(n.trozo) + "</span></div>" +
      (n.d.nombre ? '<div class="nombre">' + esc(n.d.nombre) + "</div>" : "") +
      "<p>" + esc(n.d.explicacion) + "</p>" +
      (n.d.truco ? '<div class="truco"><span class="fuerte">Truco:</span> ' + esc(n.d.truco) + "</div>" : "") + "</div>";
  }).join("") + "</div></section>";
  html += '<details class="caja"><summary>Categoría de cada palabra</summary><div class="sx-pals">' + r.palabras.map(function (p, i) {
    return '<div class="it" id="sx-p' + i + '"><span class="sx-eti">' + esc(p.cat) + '</span><span class="fuerte">' + esc(p.texto) + '</span><span class="suave">' + esc(p.explicacion) + "</span></div>";
  }).join("") + "</div></details>";
  if (!a.ejemplo) {
    html += '<section class="caja pila"><h2>¿No te cuadra con lo que dijo el profesor?</h2>' +
      '<p class="nota">Cuéntalo con tus palabras («el profesor lo pondría como CRV», «yo vi dos oraciones») y se rehace teniéndolo en cuenta.</p>' +
      '<textarea id="comentario" rows="2" placeholder="Ej.: mi profesor dice que «en el armario» es complemento regido"></textarea>' +
      '<div class="fila"><button class="sec" data-a="rehacer"' + (tmp.cargando ? " disabled" : "") + ">" + (tmp.cargando ? "Rehaciendo…" : "Rehacer el análisis") + "</button></div>" +
      (tmp.error ? '<div class="aviso error">' + esc(tmp.error) + "</div>" : "") +
      '<p class="nota">El análisis lo genera una IA: puede equivocarse en casos dudosos. Contrástalo siempre con tus apuntes.</p></section>';
  }
  return html;
}

function pintar() {
  var ejemplos = Sintaxis.EJEMPLOS || [], h = "";
  h += '<header class="cabecera"><div><h1>Sintaxis</h1><p class="suave">Escribe una oración y te la analizo como en clase, explicando qué es cada cosa y por qué.</p></div>' +
    '<a class="volver" href="../">← Brain</a></header>';
  h += '<section class="caja pila"><label for="oracion" class="fuerte">Oración</label>' +
    '<textarea id="oracion" rows="3" placeholder="Ej.: Ayer guardé los guantes de lana marrones en el armario.">' + esc(tmp.oracion) + "</textarea>" +
    '<div class="fila"><button data-a="analizar"' + (tmp.cargando ? " disabled" : "") + ">" + (tmp.cargando && !tmp.actual ? "Analizando…" : "Analizar") + "</button></div>" +
    (tmp.cargando && !tmp.actual ? '<p class="nota">Puede tardar entre 10 y 40 segundos: la IA razona la oración entera.</p>' : "") +
    (!IA.activa() ? '<div class="aviso">Para analizar tus propias oraciones, conecta la IA en «Ajustes de la IA» (abajo). Los ejemplos de clase se ven sin ella.</div>' : "") +
    (tmp.error && !tmp.actual ? '<div class="aviso error">' + esc(tmp.error) + "</div>" : "") + "</section>";
  h += '<section class="pila"><h2>Ejemplos de clase (resueltos)</h2><div class="fila">' + ejemplos.map(function (e, i) {
    return '<button class="chip" data-a="ejemplo" data-i="' + i + '">' + esc(e.oracion) + "</button>";
  }).join("") + "</div></section>";
  if (tmp.actual) h += vistaResultado(tmp.actual);
  if (D.historial.length) {
    h += '<section class="caja"><h2>Análisis anteriores</h2><div class="hist">' + D.historial.slice(0, 30).map(function (a) {
      return '<a href="#" data-a="abrir" data-id="' + a.id + '">' + esc(a.oracion) + ' <span class="nota">· ' + esc(fechaCorta(a.fecha)) + "</span></a>";
    }).join("") + '</div><div class="fila" style="margin-top:10px"><button class="sec peq" data-a="borrar-todo">Borrar historial</button></div></section>';
  }
  h += '<details class="caja"><summary>Guía: cómo se analiza una oración</summary>' + GUIA + "</details>";
  h += '<details class="caja"' + (IA.activa() ? "" : " open") + '><summary>Ajustes de la IA</summary><div class="pila">' +
    '<p class="nota">La IA es Claude (Anthropic). Pega tu clave de la API de console.anthropic.com. Se guarda solo en este navegador y se envía únicamente a Anthropic.</p>' +
    '<input id="clave" type="password" autocomplete="off" placeholder="sk-ant-…" value="' + esc(D.clave) + '">' +
    '<div class="fila"><button class="sec peq" data-a="guardar-clave">Guardar clave</button>' + (D.clave ? '<button class="sec peq" data-a="quitar-clave">Quitar clave</button>' : "") + "</div></div></details>";
  $app.innerHTML = h;
}

// Pinta sin perder lo que se está escribiendo
function repintar() {
  var o = document.getElementById("oracion"); if (o) tmp.oracion = o.value;
  var y = window.scrollY; pintar(); window.scrollTo(0, y);
}

function guardarAnalisis(a) {
  D.historial = [a].concat(D.historial.filter(function (x) { return x.oracion !== a.oracion; })).slice(0, 60);
  guardar();
}

var Acc = {
  analizar: function () {
    var o = document.getElementById("oracion").value.replace(/\s+/g, " ").trim();
    tmp.oracion = o; tmp.error = "";
    if (!o) { tmp.error = "Escribe primero una oración."; return repintar(); }
    if (o.length > 600) { tmp.error = "Es muy larga: prueba con una oración o un periodo (máx. 600 caracteres)."; return repintar(); }
    if (!IA.activa()) { tmp.error = "Falta conectar la IA (Ajustes de la IA, abajo)."; return repintar(); }
    tmp.cargando = true; tmp.actual = null; repintar();
    Sintaxis.analizar(o).then(function (r) {
      var a = { id: uid(), oracion: o, fecha: new Date().toISOString(), r: r };
      guardarAnalisis(a); tmp.actual = a; tmp.ver = null;
    }).catch(function (e) { tmp.error = e.message; })
      .then(function () { tmp.cargando = false; repintar(); });
  },
  rehacer: function () {
    var c = (document.getElementById("comentario").value || "").trim(), a = tmp.actual;
    if (!a) return;
    if (!c) { tmp.error = "Escribe qué es lo que no cuadra."; return repintar(); }
    tmp.cargando = true; tmp.error = ""; repintar();
    Sintaxis.analizar(a.oracion, a.r, c).then(function (r) { a.r = r; a.fecha = new Date().toISOString(); guardarAnalisis(a); })
      .catch(function (e) { tmp.error = e.message; })
      .then(function () { tmp.cargando = false; repintar(); });
  },
  ejemplo: function (el) {
    var e = Sintaxis.EJEMPLOS[+el.dataset.i];
    tmp.actual = { id: "ej" + el.dataset.i, oracion: e.oracion, r: e.r, ejemplo: true }; tmp.oracion = e.oracion; tmp.error = ""; tmp.ver = null;
    repintar(); document.querySelector(".sx-frase").scrollIntoView({ behavior: "smooth", block: "start" });
  },
  abrir: function (el) {
    var a = D.historial.find(function (x) { return x.id === el.dataset.id; });
    if (!a) return;
    tmp.actual = a; tmp.oracion = a.oracion; tmp.error = ""; tmp.ver = null;
    repintar(); document.querySelector(".sx-frase").scrollIntoView({ behavior: "smooth", block: "start" });
  },
  "borrar-todo": function () { if (confirm("¿Borrar todo el historial de análisis?")) { D.historial = []; guardar(); repintar(); } },
  "guardar-clave": function () { D.clave = document.getElementById("clave").value.trim(); guardar(); tmp.error = ""; repintar(); },
  "quitar-clave": function () { D.clave = ""; guardar(); repintar(); },
  "sx-ver": function (el) {
    tmp.ver = el.dataset.n;
    document.querySelectorAll(".sx-exp.on").forEach(function (c) { c.classList.remove("on"); });
    var c = document.getElementById("sx-" + el.dataset.n);
    if (c) { c.classList.add("on"); c.scrollIntoView({ behavior: "smooth", block: "center" }); }
  },
  "sx-pal": function (el) {
    var it = document.getElementById("sx-p" + el.dataset.i);
    if (!it) return;
    it.closest("details").open = true;
    document.querySelectorAll(".sx-pals .on").forEach(function (c) { c.classList.remove("on"); });
    it.classList.add("on"); it.scrollIntoView({ behavior: "smooth", block: "center" });
  }
};

document.addEventListener("click", function (ev) {
  var el = ev.target.closest("[data-a]");
  if (!el || !Acc[el.dataset.a]) return;
  ev.preventDefault();
  Acc[el.dataset.a](el);
});

pintar();
