// =============================================================================
// Lógica PURA de «pedido en curso» para el Inventario Semanal (F18). Sin efectos
// ni llamadas de red, solo lectura. `extraerCodigoV` y `toDate` se INYECTAN (no se
// duplican): son su única fuente de verdad. Ningún objeto devuelto contiene CN.
// =============================================================================

export const DIAS_RETRASO_PEDIDO = 7;
const DIA_MS = 86400000;

// Clave numérica de día (aaaammdd) para comparar fechas sin que influya la hora.
function claveDia(d) {
  return d ? d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() : null;
}
// Días completos entre dos fechas (hasta − desde), ignorando la hora. null si falta alguna.
function diasEntre(toDate, desde, hasta) {
  const a = toDate(desde), b = toDate(hasta);
  if (!a || !b) return null;
  const a0 = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const b0 = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((b0.getTime() - a0.getTime()) / DIA_MS);
}

// Pedidos «en curso» de un Código V a una fecha de referencia (regla §3.3):
//   1) mismo Código V (por extraerCodigoV, nunca por nombre);
//   2) no «no servido»;
//   3) fechaPedido <= fechaRef (por día);
//   4) no recibido a esa fecha: sin fechaEntrada, o fechaEntrada > fechaRef.
// Devuelve una vista proyectada (SIN CN), ordenada del más reciente al más antiguo.
export function pedidosEnCursoA(codigoV, pedidos, fechaRef, deps) {
  const extraerCodigoV = deps.extraerCodigoV, toDate = deps.toDate;
  const ref = toDate(fechaRef);
  if (!codigoV || !ref) return [];
  const refK = claveDia(ref);
  const lista = (pedidos || []).filter((p) => {
    if (!p || p.noServido) return false;
    if (extraerCodigoV(p.estupefaciente) !== codigoV) return false;
    const fp = toDate(p.fechaPedido);
    if (!fp || claveDia(fp) > refK) return false;          // sin fecha o posterior → no
    const fe = toDate(p.fechaEntrada);
    if (fe && claveDia(fe) <= refK) return false;          // ya recibido a la fecha → no
    return true;
  }).map((p) => ({
    fechaPedido: p.fechaPedido,
    vale: p.vale,
    proveedor: p.proveedor,
    udsPedidas: p.udsPedidas,
    estado: p.avisoLlegada ? "Aviso de llegada" : "Pendiente",
    incidenciasPrevias: p.incidenciasPrevias || "",
    diasDesde: diasEntre(toDate, p.fechaPedido, fechaRef),
  }));
  const ms = (f) => { const d = toDate(f); return d ? d.getTime() : 0; };
  lista.sort((a, b) => {
    const d = ms(b.fechaPedido) - ms(a.fechaPedido);       // más reciente primero
    return d !== 0 ? d : String(b.vale || "").localeCompare(String(a.vale || "")); // desempate estable
  });
  return lista;
}

// Resumen para el chip/popover. `nivelAlerta` ('warn'|'crit') se acepta por firma;
// la nota de COFARTE la decide la UI combinando crit + soloLaboratorio.
export function resumenPedidoEnCurso(lista, fechaRef, nivelAlerta) { // eslint-disable-line no-unused-vars
  const n = (lista || []).length;
  if (!n) return { n: 0, masReciente: null, masAntiguo: null, diasMasAntiguo: null, retrasado: false, soloLaboratorio: false };
  const masReciente = lista[0];
  const masAntiguo = lista[n - 1];
  const diasMasAntiguo = masAntiguo.diasDesde;
  const retrasado = typeof diasMasAntiguo === "number" && diasMasAntiguo > DIAS_RETRASO_PEDIDO;
  const soloLaboratorio = !lista.some((p) => /cofarte/i.test(String(p.proveedor || "")));
  return { n, masReciente, masAntiguo, diasMasAntiguo, retrasado, soloLaboratorio };
}
