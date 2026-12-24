// =============================================================================
// Lógica PURA de la elección de umbrales de la Previsión (fix F22).
// Los umbrales de pedido (max = laboratorio, min = COFARTE) SIEMPRE salen del
// catálogo guardado en Configuración (el medByV del estado), nunca de un valor
// fijo del código. Sin efectos ni red; ningún objeto devuelto contiene CN.
// =============================================================================

// A número, o null si está vacío ("", null, undefined) o no es un número.
function numUmbral(v) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

// Umbrales de un objeto de medicamento del catálogo guardado.
// tieneUmbrales = false si falta max o min, o si ambos son 0 (igual que la app).
export function umbralesDeMed(med) {
  const max = med ? numUmbral(med.max) : null;
  const min = med ? numUmbral(med.min) : null;
  const tieneUmbrales = max != null && min != null && !(max === 0 && min === 0);
  return { max, min, tieneUmbrales };
}

// Umbrales de un Código V según el catálogo guardado (medByV de Configuración).
export function umbralesDe(codigoV, medByV) {
  return umbralesDeMed((medByV || {})[codigoV]);
}
