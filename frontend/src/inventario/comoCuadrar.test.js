import { describe, it, expect } from "vitest";
import { accionesCuadre, fraseAccion, resumenCuadre } from "./comoCuadrar.js";

const fila = (codigoV, real, d07, maestro) => ({ codigoV, nombre: codigoV, real, d07, maestro });

describe("accionesCuadre — reglas §4.2", () => {
  it("Real−D07 = −n → meter n (físico, rd)", () => {
    expect(accionesCuadre([fila("V1", 98, 99, 99)])).toEqual([{ codigoV: "V1", nombre: "V1", tipo: "meter", n: 1, columna: "rd", grande: false }]);
  });
  it("Real−D07 = +n → sacar n (físico, rd)", () => {
    expect(accionesCuadre([fila("V1", 256, 253, 253)])).toEqual([{ codigoV: "V1", nombre: "V1", tipo: "sacar", n: 3, columna: "rd", grande: false }]);
  });
  it("D07−Maestro = −n → dispensación de n (dm)", () => {
    expect(accionesCuadre([fila("V1", 405, 405, 408)])).toEqual([{ codigoV: "V1", nombre: "V1", tipo: "disp", n: 3, columna: "dm", grande: false }]);
  });
  it("D07−Maestro = +n → devolución de n (dm)", () => {
    expect(accionesCuadre([fila("V1", 314, 314, 308)])).toEqual([{ codigoV: "V1", nombre: "V1", tipo: "dev", n: 6, columna: "dm", grande: false }]);
  });
  it("una fila con las dos correcciones → dos movimientos", () => {
    const a = accionesCuadre([fila("V1", 98, 99, 100)]); // rd -1 → meter 1; dm -1 → disp 1
    expect(a).toHaveLength(2);
    expect(a.map((x) => x.tipo)).toEqual(["meter", "disp"]);
  });
  it("descuadre 0 → sin acción; valor vacío → sin acción en esa columna", () => {
    expect(accionesCuadre([fila("V1", 150, 150, 150)])).toEqual([]);
    expect(accionesCuadre([fila("V1", "", 100, 90)])).toEqual([{ codigoV: "V1", nombre: "V1", tipo: "dev", n: 10, columna: "dm", grande: false }]);
    expect(accionesCuadre([fila("V1", 100, 100, "")])).toEqual([]);
  });
  it("grande verdadero solo con n > 10", () => {
    expect(accionesCuadre([fila("V1", 10, 20, 20)])[0].grande).toBe(false); // n=10
    expect(accionesCuadre([fila("V1", 10, 21, 21)])[0].grande).toBe(true);  // n=11
  });
});

describe("al aplicar las acciones, REAL y MAESTRO quedan iguales que D07", () => {
  it("corrige todas las filas hacia D07", () => {
    const filas = [fila("A", 98, 99, 100), fila("B", 416, 413, 425), fila("C", 61, 62, 88)];
    filas.forEach((f) => {
      let real = Number(f.real), maestro = Number(f.maestro);
      accionesCuadre([f]).forEach((a) => {
        if (a.tipo === "meter") real += a.n;
        else if (a.tipo === "sacar") real -= a.n;
        else if (a.tipo === "disp") maestro -= a.n;
        else if (a.tipo === "dev") maestro += a.n;
      });
      expect(real).toBe(Number(f.d07));
      expect(maestro).toBe(Number(f.d07));
    });
  });
});

describe("fixture real validada (orales 19/12/2026) → 16 movimientos en 11 estupefacientes", () => {
  const datos = [
    ["V04751", 150, 150, 150], ["V04718", 405, 405, 408], ["V04740", 62, 62, 62], ["V04731", 116, 116, 116],
    ["V00639", 256, 253, 253], ["V09424", 150, 148, 147], ["V03592", 314, 314, 308], ["V00655", 416, 413, 425],
    ["V00656", 98, 99, 100], ["V00657", 172, 172, 172], ["V45673", 5, 5, 2], ["V29931", 61, 62, 88],
    ["V02175", 383, 383, 385], ["V02208", 135, 136, 143], ["V18636", 12, 12, 13], ["T93631", 100, 100, 100],
  ];
  const acciones = accionesCuadre(datos.map((d) => fila(...d)));
  const res = resumenCuadre(acciones, () => false);

  it("16 movimientos en 11 estupefacientes", () => {
    expect(res.total).toBe(16);
    expect(res.estupefacientes).toBe(11);
  });
  it("desglose por tipo: 3 meter, 3 sacar, 7 disp, 3 dev", () => {
    expect(res.porTipo.meter).toHaveLength(3);
    expect(res.porTipo.sacar).toHaveLength(3);
    expect(res.porTipo.disp).toHaveLength(7);
    expect(res.porTipo.dev).toHaveLength(3);
  });
  it("unidades por tipo: meter 3, sacar 8, disp 52, dev 10", () => {
    const sum = (t) => res.porTipo[t].reduce((s, a) => s + a.n, 0);
    expect(sum("meter")).toBe(3);
    expect(sum("sacar")).toBe(8);
    expect(sum("disp")).toBe(52);
    expect(sum("dev")).toBe(10);
  });
  it("el disp de −26 (V29931) está marcado como grande", () => {
    const g = acciones.find((a) => a.codigoV === "V29931" && a.columna === "dm");
    expect(g.tipo).toBe("disp");
    expect(g.n).toBe(26);
    expect(g.grande).toBe(true);
  });
});

describe("resumenCuadre — hechos", () => {
  it("cuenta hechos por Set de claves y agrupa en orden", () => {
    const acciones = accionesCuadre([fila("A", 98, 99, 100)]); // meter rd + disp dm
    const r = resumenCuadre(acciones, new Set(["A:rd"]));
    expect(r.hechos).toBe(1);
    expect(r.porTipo.meter[0].hecho).toBe(true);
    expect(r.porTipo.disp[0].hecho).toBe(false);
  });
});

describe("fraseAccion", () => {
  it("texto por tipo", () => {
    expect(fraseAccion({ tipo: "meter", n: 2 })).toBe("Meter 2 unidades en el SADE");
    expect(fraseAccion({ tipo: "sacar", n: 1 })).toBe("Sacar 1 unidad del SADE");
    expect(fraseAccion({ tipo: "disp", n: 26 })).toBe("Hacer una dispensación de 26 en Maestro (DRAGO Farma)");
    expect(fraseAccion({ tipo: "dev", n: 3 })).toBe("Hacer una devolución de 3 en Maestro (DRAGO Farma)");
  });
});
