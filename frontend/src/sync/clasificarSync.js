// =============================================================================
// Lógica PURA de la sincronización AUTOMÁTICA de pedidos (F21). Sin efectos ni red.
// Parte del plan que ya calcula planSincronizacion() (no lo cambia) y decide qué se
// aplica solo y qué necesita a una persona:
//   - autoAdd       pedidos nuevos del Sheet (sin problemas) → se añaden solos
//   - autoUpd       «recepciones limpias» de pedidos Pendientes → se actualizan solas
//   - revisarPedido cualquier otro cambio en un pedido existente → aviso en el pedido
//   - revisarFilas  filas con problemas (plan.rev) → aviso general en F4
// `estadoPedido` y `toDate` se INYECTAN (única fuente de verdad en el monolito).
// =============================================================================

// Campos que una recepción limpia puede cambiar (además del `estado` derivado).
const CAMPOS_RECEPCION = ["fechaEntrada", "udsRecibidas", "farmaceutico"];

// Id determinista para un pedido que llega del Sheet: el mismo vale da siempre el
// mismo id, así dos equipos que lo añaden a la vez caen en la MISMA fila (la capa de
// datos ignora el segundo insert). Se compara el vale igual que planSincronizacion
// (trim + minúsculas) y se codifica para que dos vales distintos nunca colisionen.
export function idPedidoDesdeVale(vale) {
  const v = String(vale == null ? "" : vale).trim().toLowerCase();
  return v ? "ped-" + encodeURIComponent(v) : "";
}

// Huella de los valores que propone el Sheet para un pedido (para «Mantener lo de la
// app»): mientras el Sheet no cambie esa fila, la huella es la misma y no se avisa.
export function huellaCambios(cambios) {
  const norm = (v) => (v === "" || v == null ? "" : String(v).trim());
  const txt = (cambios || [])
    .filter((c) => c && c.campo !== "estado")
    .map((c) => `${c.campo}=${norm(c.a)}`)
    .sort()
    .join("|");
  let h = 5381; // djb2
  for (let i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) >>> 0;
  return "h" + h.toString(36);
}

function claveDia(d) {
  return d ? d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() : null;
}

const esVacio = (v) => v === "" || v == null;

// ¿Es este elemento de plan.upd una «recepción limpia» (§5.3)? Devuelve true/false.
function esRecepcionLimpia(u, actual, hoyK, deps) {
  if (!actual) return false;
  // 1) En la app está Pendiente
  if (deps.estadoPedido(actual) !== "Pendiente") return false;
  // 2) Solo cambian fechaEntrada/udsRecibidas/farmaceutico (+ estado derivado). Los demás
  //    campos comparados (fechaPedido, udsPedidas, proveedor, incidencias, noServido)
  //    tienen que ser idénticos; vale/CN/estupefaciente nunca se tocan en `row`.
  const campos = (u.cambios || []).map((c) => c.campo).filter((c) => c !== "estado");
  if (!campos.length || campos.some((c) => CAMPOS_RECEPCION.indexOf(c) < 0)) return false;
  if (campos.indexOf("fechaEntrada") < 0) return false; // sin fecha de entrada no es una recepción
  const row = u.row || {};
  // 3) Recibidas = pedidas
  if (esVacio(row.udsRecibidas) || esVacio(row.udsPedidas)) return false;
  if (Number(row.udsRecibidas) !== Number(row.udsPedidas)) return false;
  // 4) Sin incidencias ni nulo / no servido
  if (row.noServido) return false;
  if (String(row.incidencias == null ? "" : row.incidencias).trim()) return false;
  // 5) fechaEntrada válida, no anterior a fechaPedido y no futura
  const fe = deps.toDate(row.fechaEntrada), fp = deps.toDate(row.fechaPedido);
  if (!fe || !fp) return false;
  if (claveDia(fe) < claveDia(fp)) return false;
  if (hoyK != null && claveDia(fe) > hoyK) return false;
  // El estado resultante tiene que ser «Recibido»
  return deps.estadoPedido(row) === "Recibido";
}

// clasificarCambiosSync(plan, pedidosApp, hoy, { estadoPedido, toDate })
//   plan       = salida de planSincronizacion() → { add, upd, rev }
//   pedidosApp = pedidos de la app (estado del servidor), para leer `syncIgnorado`
//   hoy        = fecha de hoy (ISO o Date), para descartar recepciones futuras
// → { autoAdd, autoUpd, revisarPedido:[{ id, vale, cambios, row, huella }], revisarFilas }
export function clasificarCambiosSync(plan, pedidosApp, hoy, deps) {
  const vacio = { autoAdd: [], autoUpd: [], revisarPedido: [], revisarFilas: [] };
  if (!plan || plan.error) return vacio;
  const hoyK = claveDia(deps.toDate(hoy));
  const porId = {};
  (pedidosApp || []).forEach((p) => { if (p && p.id != null) porId[String(p.id)] = p; });

  // Pedidos nuevos: id determinista y sin repetir id dentro del mismo lote.
  const vistos = new Set();
  const autoAdd = [];
  (plan.add || []).forEach((r) => {
    const id = idPedidoDesdeVale(r.vale);
    if (!id || vistos.has(id)) return;
    vistos.add(id);
    autoAdd.push({ ...r, id });
  });

  const autoUpd = [], revisarPedido = [];
  (plan.upd || []).forEach((u) => {
    const actual = porId[String(u.id)];
    if (esRecepcionLimpia(u, actual, hoyK, deps)) { autoUpd.push(u); return; }
    const huella = huellaCambios(u.cambios);
    if (actual && actual.syncIgnorado === huella) return; // «Mantener lo de la app» ya decidido
    revisarPedido.push({ id: u.id, vale: u.vale, cambios: u.cambios, row: u.row, huella });
  });

  return { autoAdd, autoUpd, revisarPedido, revisarFilas: plan.rev || [] };
}
