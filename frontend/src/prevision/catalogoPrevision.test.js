import { describe, it, expect } from "vitest";
import { umbralesDe, umbralesDeMed } from "./catalogoPrevision.js";

describe("umbralesDe — el catálogo guardado (Configuración) manda", () => {
  const medByV = {
    V00655: { codigoV: "V00655", nombre: "MORFINA MST 10", max: 599, min: 390 }, // Config, NO el 780 fijo
    V04740: { codigoV: "V04740", max: "", min: "" },        // sin umbrales
    V04741: { codigoV: "V04741", max: 0, min: 0 },          // 0/0 → sin umbrales
    Y99999: { codigoV: "Y99999", max: 50, min: 25 },         // añadido en Config, no está en el fijo
  };

  it("usa el max/min del catálogo guardado (599, no 780)", () => {
    expect(umbralesDe("V00655", medByV)).toEqual({ max: 599, min: 390, tieneUmbrales: true });
  });
  it("max/min vacíos → tieneUmbrales false (no se inventan valores)", () => {
    expect(umbralesDe("V04740", medByV)).toEqual({ max: null, min: null, tieneUmbrales: false });
  });
  it("0/0 → tieneUmbrales false", () => {
    expect(umbralesDe("V04741", medByV).tieneUmbrales).toBe(false);
  });
  it("un medicamento del catálogo guardado (no en el fijo) sí tiene sus umbrales", () => {
    expect(umbralesDe("Y99999", medByV)).toEqual({ max: 50, min: 25, tieneUmbrales: true });
  });
  it("Código V que no está en el catálogo → sin umbrales", () => {
    expect(umbralesDe("ZZZZZ", medByV)).toEqual({ max: null, min: null, tieneUmbrales: false });
  });
  it("tolera strings numéricos del editor de Configuración", () => {
    expect(umbralesDe("V00655", { V00655: { max: "599", min: "390" } })).toEqual({ max: 599, min: 390, tieneUmbrales: true });
  });
});

describe("umbralesDeMed — catálogo vacío usa la semilla que reciba", () => {
  // La semilla (ALL_MEDS) tiene el mismo shape; umbralesDeMed funciona igual con ella.
  it("lee del objeto recibido sea semilla o catálogo guardado", () => {
    expect(umbralesDeMed({ max: 780, min: 390 })).toEqual({ max: 780, min: 390, tieneUmbrales: true });
    expect(umbralesDeMed(undefined)).toEqual({ max: null, min: null, tieneUmbrales: false });
  });
});
