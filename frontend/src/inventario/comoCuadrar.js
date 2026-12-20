// =============================================================================
// Lógica PURA de «Cómo cuadrar» los descuadres (F19). Sin efectos ni red.
// Regla de oro: D07 (ATHOS SADE) es la referencia; REAL y MAESTRO se corrigen hacia
// D07, y D07 nunca se toca. Calcula a partir de REAL, D07 y MAESTRO guardados.
// =============================================================================

export const ORDEN_TIPO = ["meter", "sacar", "disp", "dev"];

// Valor presente (no vacío) y numérico. Vacío ("", null, no número) → sin dato.
function tiene(v) { return v !== "" && v != null && !Number.isNaN(Number(v)); }

function accion(f, tipo, n, columna) {
  return { codigoV: f.codigoV, nombre: f.nombre, tipo, n, columna, grande: n > 10 };
}

// Lista de movimientos para cuadrar un inventario (una o dos acciones por fila).
//   Real−D07 = −n (D07 tiene n más)   → meter n en el SADE        (físico, columna 'rd')
//   Real−D07 = +n (REAL tiene n más)  → sacar n del SADE          (físico, columna 'rd')
//   D07−Maestro = −n (MAESTRO n más)  → dispensación de n (DRAGO)  (columna 'dm')
//   D07−Maestro = +n (MAESTRO n menos)→ devolución de n (DRAGO)    (columna 'dm')
export function accionesCuadre(filas) {
  const out = [];
  (filas || []).forEach((f) => {
    if (tiene(f.real) && tiene(f.d07)) {
      const rd = Number(f.real) - Number(f.d07);
      if (rd < 0) out.push(accion(f, "meter", -rd, "rd"));
      else if (rd > 0) out.push(accion(f, "sacar", rd, "rd"));
    }
    if (tiene(f.d07) && tiene(f.maestro)) {
      const dm = Number(f.d07) - Number(f.maestro);
      if (dm < 0) out.push(accion(f, "disp", -dm, "dm"));
      else if (dm > 0) out.push(accion(f, "dev", dm, "dm"));
    }
  });
  return out;
}

// Frase legible de una acción.
export function fraseAccion(a) {
  const u = `${a.n} unidad${a.n === 1 ? "" : "es"}`;
  switch (a.tipo) {
    case "meter": return `Meter ${u} en el SADE`;
    case "sacar": return `Sacar ${u} del SADE`;
    case "disp": return `Hacer una dispensación de ${a.n} en Maestro (DRAGO Farma)`;
    case "dev": return `Hacer una devolución de ${a.n} en Maestro (DRAGO Farma)`;
    default: return "";
  }
}

// Resumen para la lista. `hechos` puede ser una función (accion)->bool o un Set de
// claves "<codigoV>:<columna>". Cuenta MOVIMIENTOS (no estupefacientes).
export function resumenCuadre(acciones, hechos) {
  const esHecho = typeof hechos === "function"
    ? hechos
    : (a) => !!(hechos && typeof hechos.has === "function" && hechos.has(`${a.codigoV}:${a.columna}`));
  const estup = new Set();
  const porTipo = { meter: [], sacar: [], disp: [], dev: [] };
  let nHechos = 0;
  (acciones || []).forEach((a) => {
    estup.add(a.codigoV);
    const hecho = esHecho(a);
    if (hecho) nHechos++;
    porTipo[a.tipo].push({ ...a, hecho });
  });
  return { total: (acciones || []).length, hechos: nHechos, estupefacientes: estup.size, porTipo };
}
