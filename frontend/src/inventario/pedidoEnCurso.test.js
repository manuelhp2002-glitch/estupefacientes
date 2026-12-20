import { describe, it, expect } from "vitest";
import { pedidosEnCursoA, resumenPedidoEnCurso, DIAS_RETRASO_PEDIDO } from "./pedidoEnCurso.js";

// Zona horaria de Canarias, como el navegador del servicio
process.env.TZ = "Atlantic/Canary";

// Equivalentes reales del monolito (no mocks frágiles): toDate (l.213) y extraerCodigoV (l.242)
function excelSerialToDate(serial) {
  if (typeof serial !== "number" || isNaN(serial)) return null;
  return new Date(Math.round((serial - 25569) * 86400 * 1000));
}
function toDate(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") return excelSerialToDate(value);
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
const extraerCodigoV = (txt) => (String(txt == null ? "" : txt).match(/([VYT]\d{5})/i) || [])[1]?.toUpperCase() || null;
const deps = { extraerCodigoV, toDate };

const ped = (o) => ({ noServido: false, ...o });
const REF = "2026-12-19";

describe("pedidosEnCursoA — regla §3.3", () => {
  it("Pendiente del mismo Código V → en curso; otro Código V → no; noServido → no", () => {
    const pedidos = [
      ped({ vale: "100", estupefaciente: "V00655 · MORFINA 10", fechaPedido: "2026-12-10" }),
      ped({ vale: "101", estupefaciente: "V00656 · MORFINA 30", fechaPedido: "2026-12-10" }),
      ped({ vale: "102", estupefaciente: "V00655 · MORFINA 10", fechaPedido: "2026-12-10", noServido: true }),
    ];
    const r = pedidosEnCursoA("V00655", pedidos, REF, deps);
    expect(r.map((x) => x.vale)).toEqual(["100"]);
  });

  it("fechaPedido posterior a la referencia → no", () => {
    const pedidos = [ped({ vale: "1", estupefaciente: "V00655 · x", fechaPedido: "2026-12-20" })];
    expect(pedidosEnCursoA("V00655", pedidos, REF, deps)).toHaveLength(0);
  });

  it("recibido antes de la referencia → no; recibido después → sí; fechaEntrada === ref → no", () => {
    const antes = ped({ vale: "a", estupefaciente: "V00655 · x", fechaPedido: "2026-12-01", fechaEntrada: "2026-12-05" });
    const despues = ped({ vale: "b", estupefaciente: "V00655 · x", fechaPedido: "2026-12-01", fechaEntrada: "2026-12-25" });
    const igual = ped({ vale: "c", estupefaciente: "V00655 · x", fechaPedido: "2026-12-01", fechaEntrada: REF });
    expect(pedidosEnCursoA("V00655", [antes], REF, deps)).toHaveLength(0);
    expect(pedidosEnCursoA("V00655", [despues], REF, deps)).toHaveLength(1);
    expect(pedidosEnCursoA("V00655", [igual], REF, deps)).toHaveLength(0);
  });

  it("dos CN distintos del mismo Código V → cuentan los dos", () => {
    const pedidos = [
      ped({ vale: "x1", cn: "945444", estupefaciente: "V04751 · FENTANILO BUCAL 200", fechaPedido: "2026-12-10" }),
      ped({ vale: "x2", cn: "999999", estupefaciente: "V04751 · FENTANILO BUCAL 200", fechaPedido: "2026-12-11" }),
    ];
    expect(pedidosEnCursoA("V04751", pedidos, REF, deps)).toHaveLength(2);
  });

  it("ordena del más reciente al más antiguo y nunca devuelve CN", () => {
    const pedidos = [
      ped({ vale: "viejo", cn: "111", estupefaciente: "V00655 · x", fechaPedido: "2026-12-01" }),
      ped({ vale: "nuevo", cn: "222", estupefaciente: "V00655 · x", fechaPedido: "2026-12-15" }),
    ];
    const r = pedidosEnCursoA("V00655", pedidos, REF, deps);
    expect(r.map((x) => x.vale)).toEqual(["nuevo", "viejo"]);
    r.forEach((x) => expect("cn" in x).toBe(false));
  });

  it("fechas con hora y vacías", () => {
    const conHora = ped({ vale: "h", estupefaciente: "V00655 · x", fechaPedido: "2026-12-10T09:30:00" });
    const sinFecha = ped({ vale: "s", estupefaciente: "V00655 · x", fechaPedido: "" });
    expect(pedidosEnCursoA("V00655", [conHora], REF, deps)).toHaveLength(1);
    expect(pedidosEnCursoA("V00655", [sinFecha], REF, deps)).toHaveLength(0);
  });
});

describe("resumenPedidoEnCurso", () => {
  it("7 días → no retrasado; 8 días → retrasado", () => {
    const d7 = pedidosEnCursoA("V00655", [ped({ vale: "7", estupefaciente: "V00655 · x", fechaPedido: "2026-12-12" })], REF, deps);
    const d8 = pedidosEnCursoA("V00655", [ped({ vale: "8", estupefaciente: "V00655 · x", fechaPedido: "2026-12-11" })], REF, deps);
    expect(resumenPedidoEnCurso(d7, REF, "warn").diasMasAntiguo).toBe(7);
    expect(resumenPedidoEnCurso(d7, REF, "warn").retrasado).toBe(false);
    expect(resumenPedidoEnCurso(d8, REF, "crit").diasMasAntiguo).toBe(8);
    expect(resumenPedidoEnCurso(d8, REF, "crit").retrasado).toBe(true);
    expect(DIAS_RETRASO_PEDIDO).toBe(7);
  });

  it("soloLaboratorio verdadero solo si ninguno es COFARTE", () => {
    const lab = pedidosEnCursoA("V00655", [ped({ vale: "l", estupefaciente: "V00655 · x", fechaPedido: "2026-12-10", proveedor: "KERN PHARMA" })], REF, deps);
    const coop = pedidosEnCursoA("V00655", [
      ped({ vale: "l", estupefaciente: "V00655 · x", fechaPedido: "2026-12-10", proveedor: "KERN PHARMA" }),
      ped({ vale: "c", estupefaciente: "V00655 · x", fechaPedido: "2026-12-11", proveedor: "COFARTE" }),
    ], REF, deps);
    expect(resumenPedidoEnCurso(lab, REF, "crit").soloLaboratorio).toBe(true);
    expect(resumenPedidoEnCurso(coop, REF, "crit").soloLaboratorio).toBe(false);
  });

  it("lista vacía → n 0 y banderas en falso", () => {
    const r = resumenPedidoEnCurso([], REF, "warn");
    expect(r.n).toBe(0);
    expect(r.retrasado).toBe(false);
    expect(r.soloLaboratorio).toBe(false);
  });
});
