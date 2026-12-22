// =============================================================================
// Previsión: stock ESTIMADO de hoy y fechas de pedido. Lógica pura, sin red.
//
// Reglas acordadas:
//   · El recuento físico es el punto de partida y se actualiza hasta hoy.
//   · Con un informe del SADE posterior al recuento: recuento + lo que haya variado
//     el SADE desde el D07 de ese recuento (así se conserva el descuadre conocido).
//   · Sin recuento, o sin su D07: la foto del SADE tal cual, avisando.
//   · Desde el último dato hasta hoy se resta el consumo medio y se suman los
//     pedidos recibidos después.
//   · Nada de esto modifica los inventarios ni los avisos del inventario semanal.
// =============================================================================

export const VENTANA_DIAS = 62;     // antigüedad máxima de un recuento o de una foto
export const UMBRAL_AMARILLO = 15;  // pedir a laboratorio en menos de 15 días
export const UMBRAL_ROJO = 3;       // pedir a laboratorio en menos de 3 días
export const DESVIO_CONSUMO = 0.25; // aviso si mi cálculo difiere más de un 25 % del SADE
export const DIAS_MIN_CONSUMO = 28; // semanas mínimas de Histórico para calcular el gasto

const DIA = 86400000;
const vacio = (v) => v === "" || v == null;

// "YYYY-MM-DD" se lee como día local (sin desfase de zona horaria)
export function aFecha(v) {
  if (vacio(v)) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const m = String(v).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(v);
  return isNaN(d.getTime()) ? null : d;
}
export function inicioDia(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
export function sumarDias(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
// Días de calendario entre dos fechas (inmune al cambio de hora)
export function diasEntre(a, b) { return Math.round((inicioDia(b) - inicioDia(a)) / DIA); }

const reciente = (fecha, hoy) => { const n = diasEntre(fecha, hoy); return n >= 0 && n <= VENTANA_DIAS; };

// Recuentos físicos de un medicamento: uno por día (gana el último), en orden. Vacío ≠ 0.
export function recuentosDe(codigoV, inventarios, hoy) {
  const porDia = new Map();
  (inventarios || []).forEach((r) => {
    if (r.codigoV !== codigoV || vacio(r.real) || !isFinite(Number(r.real))) return;
    const fecha = aFecha(r.fecha);
    if (!fecha || !reciente(fecha, hoy)) return;
    const d07 = vacio(r.d07) || !isFinite(Number(r.d07)) ? null : Number(r.d07);
    porDia.set(inicioDia(fecha).getTime(), { fecha: inicioDia(fecha), stock: Number(r.real), d07 });
  });
  return [...porDia.values()].sort((a, b) => a.fecha - b.fecha);
}

// Fotos del SADE de un medicamento, en orden.
export function fotosDe(codigoV, fotos, hoy) {
  return (fotos || [])
    .filter((f) => f.codigoV === codigoV && !vacio(f.stock) && isFinite(Number(f.stock)))
    .map((f) => ({ fecha: aFecha(f.fecha), stock: Number(f.stock) }))
    .filter((f) => f.fecha && reciente(f.fecha, hoy))
    .sort((a, b) => a.fecha - b.fecha);
}

// `recepciones`: [{ codigoV, fecha, uds, vale }] — pedidos ya recibidos.
export function estimarStock(codigoV, { inventarios, fotos, recepciones, consumoDiario = 0, hoy = new Date() }) {
  const recuentos = recuentosDe(codigoV, inventarios, hoy);
  const serieSade = fotosDe(codigoV, fotos, hoy);
  const recuento = recuentos[recuentos.length - 1] || null;
  const ultimaFoto = serieSade[serieSade.length - 1] || null;
  // Mismo día: no se sabe qué fue antes, así que manda el recuento
  const foto = ultimaFoto && (!recuento || diasEntre(recuento.fecha, ultimaFoto.fecha) > 0) ? ultimaFoto : null;

  const comun = { recuentos, serieSade, recuento, foto };
  if (!recuento && !foto) return { ...comun, base: null, stock: null };

  let base, partida, desde, variacionSade = null;
  if (recuento && foto && recuento.d07 != null) {
    base = "recuento+sade";
    variacionSade = foto.stock - recuento.d07;
    partida = recuento.stock + variacionSade;
    desde = foto.fecha;
  } else if (foto) {
    base = "sade"; partida = foto.stock; desde = foto.fecha;
  } else {
    base = "recuento"; partida = recuento.stock; desde = recuento.fecha;
  }

  const diasGasto = Math.max(0, diasEntre(desde, hoy));
  const gasto = diasGasto * Math.max(0, consumoDiario || 0);
  const recibidos = (recepciones || []).filter((p) => {
    if (p.codigoV !== codigoV || !(Number(p.uds) > 0)) return false;
    const f = aFecha(p.fecha);
    return f && diasEntre(desde, f) > 0 && diasEntre(f, hoy) >= 0;
  });
  const udsRecibidas = recibidos.reduce((s, p) => s + Number(p.uds), 0);
  return {
    ...comun, base, partida, desde: inicioDia(desde), variacionSade, diasGasto, gasto, recibidos, udsRecibidas,
    stock: Math.max(0, partida - gasto + udsRecibidas),
  };
}

// Fechas en las que el stock de hoy baja de MAX (laboratorio) y de MIN (COFARTE).
/**
 * Los medicamentos de `base` con el máximo y el mínimo de `catalogo` (Configuración).
 * Vacío en Configuración = sin aviso; si el medicamento no está allí, se queda con los de `base`.
 */
export function conUmbrales(base, catalogo) {
  const porCodigo = new Map((catalogo || []).map((m) => [m.codigoV, m]));
  const num = (v) => (vacio(v) || !Number.isFinite(Number(v)) ? "" : Number(v));
  return base.map((m) => { const c = porCodigo.get(m.codigoV); return c ? { ...m, max: num(c.max), min: num(c.min) } : m; });
}

export function proyectar({ stock, consumoSemanal, min, max, hayPedido = false, hoy = new Date() }) {
  const h = inicioDia(hoy);
  const diario = consumoSemanal / 7;
  const tieneUmbrales = !vacio(max) && !vacio(min) && !(Number(max) === 0 && Number(min) === 0);
  const calculable = stock != null && tieneUmbrales && diario > 0;
  const cruce = (umbral) => {
    if (!calculable) return null;
    if (stock <= umbral) return { fecha: h, dias: 0, yaPasado: true };
    const dias = Math.floor((stock - umbral) / diario);
    return { fecha: sumarDias(h, dias), dias, yaPasado: false };
  };
  const cruceLab = cruce(Number(max)), cruceCofarte = cruce(Number(min));

  const proyeccion = [];
  if (stock != null && diario > 0) {
    const semanas = Math.min(Math.max(Math.ceil(stock / Math.max(consumoSemanal, 0.001)) + 1, 5), 26);
    for (let s = 0; s <= semanas; s++) {
      const v = Math.max(0, stock - consumoSemanal * s);
      proyeccion.push({ fecha: sumarDias(h, s * 7), stock: v });
      if (v === 0) break;
    }
  }

  let urgencia;
  if (!calculable) urgencia = "none";
  else if (hayPedido) urgencia = "pedido";
  else if (cruceLab.yaPasado || cruceLab.dias < UMBRAL_ROJO) urgencia = "crit";
  else if (cruceLab.dias < UMBRAL_AMARILLO) urgencia = "warn";
  else urgencia = "ok";
  return { tieneUmbrales, cruceLab, cruceCofarte, proyeccion, urgencia };
}

// Gasto semanal calculado con el Histórico más reciente que cubra al menos 4 semanas.
export function gastoCalculado(codigoV, fotos) {
  const validas = (fotos || [])
    .filter((f) => f.codigoV === codigoV && !vacio(f.consumoSemanal) && isFinite(Number(f.consumoSemanal)))
    .map((f) => ({ semanal: Number(f.consumoSemanal), desde: aFecha(f.desde), hasta: aFecha(f.fecha) }))
    .filter((f) => f.desde && f.hasta)
    .sort((a, b) => a.hasta - b.hasta);
  return validas[validas.length - 1] || null;
}
// Desvío relativo respecto a la media del SADE; `avisa` si supera el 25 %.
export function contrastar(mediaSade, calculado) {
  if (!(mediaSade > 0) || calculado == null) return null;
  const desvio = (calculado - mediaSade) / mediaSade;
  return { desvio, avisa: Math.abs(desvio) > DESVIO_CONSUMO };
}
