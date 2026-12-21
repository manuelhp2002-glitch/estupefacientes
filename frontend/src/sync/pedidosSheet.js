// =============================================================================
// Lógica PURA de sincronización de pedidos (F4) desde el Sheet compartido
// "ESTUPEFACIENTES REGISTRO PEDIDOS" (pestaña 2026). Sin efectos ni llamadas de red.
// Reutiliza toDate() y estadoPedido() del monolito, INYECTADOS en `deps`, para no
// duplicar su lógica. Se exporta además pareceNombrePersona() (misma regex que el
// Detector) para el guard de privacidad (#1).
// =============================================================================

// Cabecera normalizada: mayúsculas, sin acentos, espacios colapsados.
function headerKey(s) {
  return String(s == null ? "" : s)
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/\s+/g, " ").trim();
}

const COLS = {
  vale: "VALE",
  cn: "CN",
  estupefaciente: "ESTUPEFACIENTE",
  fechaPedido: "FECHA PEDIDO",
  udsPedidas: "UDS PEDIDAS",
  fechaEntrada: "FECHA ENTRADA",
  udsRecibidas: "UDS RECIBIDAS",
  proveedor: "PROVEEDOR",
  farmaceutico: "FARMACEUTICO QUE RECEPCIONA",
  incidencias: "INCIDENCIAS",
};
const OBLIGATORIAS = ["vale", "cn", "fechaPedido", "udsPedidas"];

function mapColumnas(headers) {
  const keys = (headers || []).map(headerKey);
  const idx = {};
  for (const campo in COLS) idx[campo] = keys.indexOf(headerKey(COLS[campo]));
  const faltan = OBLIGATORIAS.filter((c) => idx[c] < 0).map((c) => COLS[c]);
  return { idx, faltan };
}

// Pedidos cancelados (sin distinguir mayúsculas). Se buscan en las columnas de texto
// libre donde la gente lo anota (farmacéutico, incidencias, uds recibidas…).
//   - ANULADO: el vale no llegó a pedirse (mal rellenado, anulado, cancelado).
//   - NO SERVIDO: se pidió pero el proveedor no lo sirve (desabastecimiento).
// Si aparecen los dos, manda «anulado».
const RE_ANULADO = /(anulad|vale\s*nulo|\bnulo\b|cancelad|mal\s*rellenad)/i;
const RE_NO_SERVIDO = /(no\s*lo\s*sirven|no\s*(se\s*)?sirve|no\s*hay\s*stock|sin\s*stock|desabastec|rotura\s*de\s*stock|falta\s*de\s*stock|no\s*servid)/i;
const COLS_MARCA = ["cn", "estupefaciente", "fechaEntrada", "udsRecibidas", "farmaceutico", "incidencias"];
// Mismo patrón "Nombre Apellido" que usa el Detector para posibles nombres de paciente.
const RE_NOMBRE = /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+/;

export function pareceNombrePersona(txt) {
  return RE_NOMBRE.test(String(txt || ""));
}

const p2 = (n) => String(n).padStart(2, "0");

// Parsea dd/mm/aaaa, dd/mm/aa, d/m/aa → { iso } | { iso, corregible, problema } |
// { vacia } | { ilegible }. Normaliza a "YYYY-MM-DD" (el formato que usa F4).
// NOTA (desviación de §4.2 documentada en el PR): para un año de 4+ cifras fuera de
// 2000–2100 se propone el AÑO ACTUAL (no `2000 + año%100`). La fórmula literal daría
// 2006 para «0206», contradiciendo §6 (que espera 2026) y además la fila caería por
// debajo del corte y desaparecería. El año actual conserva día/mes y es lo que la
// fixture y el uso real esperan.
function parseFecha(txt, anioActual) {
  const s = String(txt == null ? "" : txt).trim();
  if (!s) return { vacia: true };
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{1,5})$/);
  if (!m) return { ilegible: true };
  const d = +m[1], mes = +m[2], ytok = m[3];
  if (d < 1 || d > 31 || mes < 1 || mes > 12) return { ilegible: true };
  let year = +ytok, corregible = false, problema = null;
  if (ytok.length <= 2) {
    year = 2000 + year;
  } else if (year < 2000 || year > 2100) {
    const prop = anioActual || new Date().getFullYear();
    problema = `Año «${ytok}» corregido a ${prop}`;
    year = prop;
    corregible = true;
  }
  return { iso: `${year}-${p2(mes)}-${p2(d)}`, corregible, problema };
}

// Igualdad de dos fechas por día usando el toDate() real (el servidor devuelve ISO).
function mismaFecha(toDate, a, b) {
  if ((a == null || a === "") && (b == null || b === "")) return true;
  const da = toDate(a), db = toDate(b);
  if (!da && !db) return true;
  if (!da || !db) return false;
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
}

const CAMPOS_COMPARAR = ["fechaPedido", "udsPedidas", "fechaEntrada", "udsRecibidas", "proveedor", "farmaceutico", "incidencias", "noServido", "anulado"];
const CAMPOS_BOOL = ["noServido", "anulado"];
const RECEPCIONADO = ["Recibido", "Incidencia", "No servido", "Anulado"];
// Datos que se pueden completar solos: si en la app están vacíos y el Sheet ya los
// trae, se rellenan (rellenar un hueco nunca pisa nada).
const CAMPOS_RELLENO = ["cn", "estupefaciente", "fechaPedido", "udsPedidas", "proveedor"];

const vacio = (v) => v === "" || v == null;

// Datos que le faltan a un pedido para estar completo, como texto "cn,udsPedidas".
// Un pedido cancelado (anulado / no servido) no necesita nada más.
// "cn" = no se sabe qué medicamento es (CN vacío o que no está en el catálogo).
export function datosQueFaltan(p) {
  if (!p || p.noServido || p.anulado) return "";
  const f = [];
  if (vacio(p.estupefaciente)) f.push("cn");
  if (vacio(p.fechaPedido)) f.push("fechaPedido");
  if (vacio(p.udsPedidas)) f.push("udsPedidas");
  if (vacio(p.proveedor)) f.push("proveedor");
  return f.join(",");
}

// ¿La fila del Sheet dice que el pedido está cancelado? → { anulado, motivo } | null.
// Una fila con fecha de entrada Y unidades recibidas es una recepción (aunque el texto
// mencione algo de stock): entonces no es una cancelación.
function cancelacion(cell, row) {
  const ue = Number(cell(row, "udsRecibidas"));
  if (cell(row, "fechaEntrada") && Number.isFinite(ue) && ue > 0) return null;
  let anulado = false, noServido = false, celdaMotivo = "";
  for (const c of COLS_MARCA) {
    const t = cell(row, c);
    if (!t) continue;
    if (RE_ANULADO.test(t)) { anulado = true; if (!celdaMotivo) celdaMotivo = t; }
    else if (RE_NO_SERVIDO.test(t)) { noServido = true; if (!celdaMotivo) celdaMotivo = t; }
  }
  if (!anulado && !noServido) return null;
  const motivo = cell(row, "incidencias") || celdaMotivo || (anulado ? "Vale anulado" : "No servido");
  return { anulado, motivo };
}

// planSincronizacion(sheet, pedidosApp, cnCatalogo, catalogo, corteISO, { toDate, estadoPedido })
//   sheet       = { headers:[...], rows:[[...],...] }  (getDisplayValues del Sheet)
//   pedidosApp  = pedidos de la app (estado del servidor)
//   cnCatalogo  = [{ cn, codigoV, proveedor, marca? }]
//   catalogo    = meds [{ codigoV, nombre, grupo, min, max }]
//   corteISO    = "YYYY-MM-DD" (solo filas con FECHA PEDIDO >= corte)
// → { add:[row], upd:[{id, vale, cambios:[{campo,de,a}], row}], rev:[{vale, problemas, corregible, original, row, fechaCorregida}] }
//   o { error } si faltan columnas obligatorias.
export function planSincronizacion(sheet, pedidosApp, cnCatalogo, catalogo, corteISO, deps) {
  const toDate = deps.toDate, estadoPedido = deps.estadoPedido;
  const anioActual = deps.anioActual || new Date().getFullYear();
  const headers = (sheet && sheet.headers) || [];
  const rows = (sheet && sheet.rows) || [];
  const { idx, faltan } = mapColumnas(headers);
  if (faltan.length) return { error: `Faltan columnas obligatorias en el Sheet: ${faltan.join(", ")}` };

  const cnMap = {};
  (cnCatalogo || []).forEach((e) => { if (e && e.cn != null) cnMap[String(e.cn).trim()] = e; });
  const nombrePorV = {};
  (catalogo || []).forEach((m) => { if (m && m.codigoV) nombrePorV[m.codigoV] = m.nombre; });
  const pedidoPorVale = {};
  (pedidosApp || []).forEach((p) => { const v = String(p.vale || "").trim().toLowerCase(); if (v) pedidoPorVale[v] = p; });

  const cell = (row, campo) => (idx[campo] >= 0 ? String(row[idx[campo]] == null ? "" : row[idx[campo]]).trim() : "");

  // Filas dentro del corte (las anteriores no se tocan jamás). El Sheet va en orden
  // cronológico, así que para las filas sin fecha propia (p. ej. «NULO» antiguos) se
  // hereda la fecha de pedido de la fila anterior solo para decidir el corte.
  const OTRAS = ["cn", "estupefaciente", "fechaPedido", "udsPedidas", "fechaEntrada", "udsRecibidas", "proveedor", "farmaceutico", "incidencias"];
  const enAlcance = [];
  let ultimaFecha = null; // última FECHA PEDIDO vista (ISO)
  for (const row of rows) {
    // (1) Vale numerado en blanco: solo VALE relleno, resto vacío → ignorar en silencio.
    if (OTRAS.every((c) => cell(row, c) === "")) continue;

    let fp = parseFecha(cell(row, "fechaPedido"), anioActual);
    if (fp.iso) ultimaFecha = fp.iso;
    // (2) Sin fecha propia pero con contenido: hereda la de la fila anterior (cronológico).
    else if (fp.vacia && ultimaFecha) fp = { iso: ultimaFecha, heredada: true };

    if (fp.iso && corteISO && fp.iso < corteISO) continue;
    enAlcance.push({ row, valeRaw: cell(row, "vale"), fp });
  }
  const conteoVale = {};
  enAlcance.forEach((x) => { const v = x.valeRaw.toLowerCase(); if (v) conteoVale[v] = (conteoVale[v] || 0) + 1; });

  const add = [], upd = [], rev = [];

  for (const { row, valeRaw, fp } of enAlcance) {
    // Problemas que IMPIDEN registrar la fila (van a «Para revisar»). Los datos que
    // simplemente faltan (CN, fecha, unidades, proveedor) NO bloquean: el pedido se
    // añade con un aviso y se completa solo cuando se rellena el Sheet.
    const problemas = [];

    if (!valeRaw) problemas.push("Fila sin nº de vale");
    else if (conteoVale[valeRaw.toLowerCase()] > 1) problemas.push("Nº de vale duplicado dentro del Sheet");

    // La fecha heredada de la fila anterior solo sirve para decidir el corte: no se
    // guarda como fecha del pedido.
    const fechaPedido = fp.heredada ? "" : (fp.iso || "");
    if (fp.ilegible) problemas.push(`Fecha de pedido ilegible: «${cell(row, "fechaPedido")}»`);
    else if (fp.problema) problemas.push(fp.problema);
    const problemaSoloFecha = !!fp.problema;

    // ¿Cancelado? (anulado o no servido por desabastecimiento)
    const canc = cancelacion(cell, row);

    // Medicamento por CN (el texto ESTUPEFACIENTE nunca identifica el fármaco: si no
    // hay CN válido se guarda solo como texto de referencia en `estupefacienteSheet`)
    const cnRaw = cell(row, "cn").replace(/\s+/g, "");
    const cnEntry = cnMap[cnRaw];
    let estupefaciente = "";
    if (cnEntry) {
      const nom = nombrePorV[cnEntry.codigoV] || "";
      estupefaciente = `${cnEntry.codigoV}${nom ? " · " + nom : ""}`;
    }

    // Incidencias + guard de privacidad (#1)
    let incidencias = canc ? canc.motivo : cell(row, "incidencias");
    let nombreDetectado = false;
    if (incidencias && pareceNombrePersona(incidencias)) {
      problemas.push("Posible nombre de paciente en incidencias: revisar en el Sheet");
      incidencias = "";
      nombreDetectado = true;
    }

    // Construcción del pedido destino (todos los campos que usa F4)
    const fe = parseFecha(cell(row, "fechaEntrada"), anioActual);
    const base = {
      vale: valeRaw, cn: cnRaw, estupefaciente,
      estupefacienteSheet: cnEntry ? "" : cell(row, "estupefaciente"),
      proveedor: cell(row, "proveedor") || (cnEntry && cnEntry.proveedor) || "",
      fechaPedido, udsPedidas: cell(row, "udsPedidas"), uds: cell(row, "udsPedidas"),
      incidenciasPrevias: "", avisoLlegada: false, horaAviso: "",
    };
    let destino;
    if (canc) {
      // «Anulado» se guarda como No servido + anulado:true (la BD solo admite los 4
      // estados de siempre en la columna `estado`); estadoPedido() lo muestra como Anulado.
      destino = { ...base, fechaEntrada: "", udsRecibidas: "", farmaceutico: "", noServido: true, anulado: !!canc.anulado, incidencias: incidencias || (canc.anulado ? "Vale anulado" : "No servido"), estado: "No servido" };
    } else {
      destino = { ...base, fechaEntrada: fe.iso || "", udsRecibidas: cell(row, "udsRecibidas"), farmaceutico: cell(row, "farmaceutico"), noServido: false, anulado: false, incidencias };
      destino.estado = estadoPedido(destino);
    }
    destino.syncFaltan = datosQueFaltan(destino);

    // corregible solo si el ÚNICO problema es el año de fecha y no hay nombre
    const corregible = problemaSoloFecha && !nombreDetectado && problemas.length === 1;

    if (problemas.length) {
      rev.push({
        vale: valeRaw, problemas, corregible,
        original: { fechaPedido: cell(row, "fechaPedido"), cn: cnRaw, estupefaciente: cell(row, "estupefaciente"), incidencias: cell(row, "incidencias") },
        row: corregible ? destino : null,
        fechaCorregida: corregible ? fechaPedido : null,
      });
      continue;
    }

    const actual = pedidoPorVale[valeRaw.toLowerCase()];
    if (!actual) { add.push(destino); continue; }

    // Regla de NO-RETROCESO: si la app ya tiene recepción (Recibido/Incidencia/No
    // servido/Anulado) y la fila del Sheet no la refleja (implicaría "Pendiente"), NO se
    // sobrescribe: va a revisar (no corregible) para que una persona lo mire.
    const estadoApp = estadoPedido(actual);
    if (RECEPCIONADO.indexOf(estadoApp) >= 0 && destino.estado === "Pendiente") {
      rev.push({
        vale: valeRaw,
        problemas: ["La app tiene una recepción que no está en el Sheet"],
        corregible: false,
        original: { fechaPedido: cell(row, "fechaPedido"), cn: cnRaw, estupefaciente: cell(row, "estupefaciente"), incidencias: cell(row, "incidencias") },
        row: null, fechaCorregida: null,
      });
      continue;
    }

    const cambios = [];
    // 1) Huecos que el Sheet ya puede rellenar (nunca pisa un dato que la app tenga)
    const rellenados = new Set();
    for (const campo of CAMPOS_RELLENO) {
      if (vacio(actual[campo]) && !vacio(destino[campo])) {
        cambios.push({ campo, de: actual[campo], a: destino[campo], relleno: true });
        rellenados.add(campo);
      }
    }
    // 2) Si la app y el Sheet ya coinciden en que está cancelado (anulado o no servido),
    //    no se compara el estado: no hay nada que decidir.
    const ambosCancelados = (actual.noServido || actual.anulado) && destino.noServido;
    if (!ambosCancelados) {
      for (const campo of CAMPOS_COMPARAR) {
        if (rellenados.has(campo)) continue;
        const de = actual[campo], a = destino[campo];
        // "Vacío del Sheet no sobrescribe": si el Sheet no trae dato y la app sí, se ignora.
        if (vacio(a) && !vacio(de)) continue;
        let dif;
        if (campo === "fechaPedido" || campo === "fechaEntrada") dif = !mismaFecha(toDate, de, a);
        else if (campo === "udsPedidas" || campo === "udsRecibidas") dif = (vacio(de) ? "" : String(Number(de))) !== (vacio(a) ? "" : String(Number(a)));
        else if (CAMPOS_BOOL.indexOf(campo) >= 0) dif = !!de !== !!a;
        else dif = String(vacio(de) ? "" : de).trim() !== String(vacio(a) ? "" : a).trim();
        if (dif) cambios.push({ campo, de, a });
      }
    }

    const merged = { ...actual };
    cambios.forEach((c) => { merged[c.campo] = c.a; });
    if (!vacio(merged.estupefaciente)) merged.estupefacienteSheet = "";
    else if (!vacio(destino.estupefacienteSheet)) merged.estupefacienteSheet = destino.estupefacienteSheet;
    merged.syncFaltan = datosQueFaltan(merged);
    // También se actualiza si solo cambia el aviso de datos que faltan
    const cambiaAviso = String(actual.syncFaltan || "") !== merged.syncFaltan;
    if (cambios.length || cambiaAviso) {
      const estadoMerged = estadoPedido(merged);
      // En la BD «Anulado» se guarda como «No servido» (+ anulado:true)
      merged.estado = estadoMerged === "Anulado" ? "No servido" : estadoMerged;
      if (estadoMerged !== estadoApp) cambios.push({ campo: "estado", de: estadoApp, a: estadoMerged });
      upd.push({ id: actual.id, vale: valeRaw, cambios, row: merged });
    }
  }

  return { add, upd, rev };
}
