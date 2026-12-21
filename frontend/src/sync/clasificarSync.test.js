import { describe, it, expect } from "vitest";
import { clasificarCambiosSync, idPedidoDesdeVale, huellaCambios } from "./clasificarSync.js";
import { planSincronizacion } from "./pedidosSheet.js";

process.env.TZ = "Atlantic/Canary";

// Equivalentes reales del monolito: toDate y estadoPedido
function toDate(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
function estadoPedido(p) {
  if (p.anulado) return "Anulado";
  if (p.noServido) return "No servido";
  if (p.fechaEntrada) {
    if ((Number(p.udsRecibidas) < Number(p.udsPedidas)) || (p.incidencias && p.incidencias.trim())) return "Incidencia";
    return "Recibido";
  }
  return "Pendiente";
}
const deps = { toDate, estadoPedido };
const HOY = "2026-12-21";

// Sheet y catálogos mínimos para pasar por planSincronizacion (el plan real)
const HEADERS = ["VALE", "CN", "ESTUPEFACIENTE", "FECHA PEDIDO", "UDS PEDIDAS", "FECHA ENTRADA", "UDS RECIBIDAS", "PROVEEDOR", "FARMACEUTICO QUE RECEPCIONA", "INCIDENCIAS"];
const CN_CAT = [{ cn: "123456", codigoV: "V00639", proveedor: "COFARTE" }];
const MEDS = [{ codigoV: "V00639", nombre: "METADONA 5 mg comp" }];
// fila: [vale, cn, estup, fPedido, pedidas, fEntrada, recibidas, proveedor, farmaceutico, incidencias]
const fila = (o = {}) => [o.vale ?? "HA1001", o.cn ?? "123456", "Metadona", o.fp ?? "10/12/2026", o.ped ?? "20", o.fe ?? "", o.rec ?? "", o.prov ?? "COFARTE", o.farm ?? "", o.inc ?? ""];
const pedidoApp = (o = {}) => ({
  id: "p1", vale: "HA1001", cn: "123456", estupefaciente: "V00639 · METADONA 5 mg comp", proveedor: "COFARTE",
  fechaPedido: "2026-12-10", udsPedidas: "20", fechaEntrada: "", udsRecibidas: "", farmaceutico: "",
  incidencias: "", noServido: false, avisoLlegada: false, ...o,
});
function clasificar(filas, pedidos) {
  const plan = planSincronizacion({ headers: HEADERS, rows: filas }, pedidos, CN_CAT, MEDS, "2026-10-01", deps);
  return clasificarCambiosSync(plan, pedidos, HOY, deps);
}

describe("clasificarCambiosSync — pedidos nuevos", () => {
  it("pedido nuevo del Sheet → autoAdd con id determinista", () => {
    const r = clasificar([fila()], []);
    expect(r.autoAdd).toHaveLength(1);
    expect(r.autoAdd[0].id).toBe(idPedidoDesdeVale("HA1001"));
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(0);
  });

  it("fila con posible nombre de persona → nunca auto (va a revisarFilas)", () => {
    const r = clasificar([fila({ inc: "Entregado a Juan Pérez" })], []);
    expect(r.autoAdd).toHaveLength(0);
    expect(r.revisarFilas).toHaveLength(1);
  });

  it("fecha ilegible → revisarFilas; CN desconocido → se añade con aviso (F22)", () => {
    const r = clasificar([fila({ vale: "HA1", cn: "999" }), fila({ vale: "HA2", fp: "ayer" })], []);
    expect(r.revisarFilas).toHaveLength(1);
    expect(r.revisarFilas[0].vale).toBe("HA2");
    expect(r.autoAdd).toHaveLength(1);
    expect(r.autoAdd[0].syncFaltan).toBe("cn");
  });
});

describe("clasificarCambiosSync — recepciones", () => {
  it("recepción completa, sin incidencias, en pedido Pendiente → autoUpd", () => {
    const r = clasificar([fila({ fe: "15/12/2026", rec: "20", farm: "MHP" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(1);
    expect(r.autoUpd[0].row.fechaEntrada).toBe("2026-12-15");
    expect(r.revisarPedido).toHaveLength(0);
  });

  it("recepción parcial → revisarPedido", () => {
    const r = clasificar([fila({ fe: "15/12/2026", rec: "10", farm: "MHP" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("recepción con incidencias → revisarPedido", () => {
    const r = clasificar([fila({ fe: "15/12/2026", rec: "20", farm: "MHP", inc: "caja abierta" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("cambio de proveedor → revisarPedido", () => {
    const r = clasificar([fila({ fe: "15/12/2026", rec: "20", farm: "MHP", prov: "SEFLOGIC" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("cambio de unidades pedidas → revisarPedido", () => {
    const r = clasificar([fila({ ped: "30", fe: "15/12/2026", rec: "30", farm: "MHP" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("pedido ya recibido en la app con otros datos de recepción → revisarPedido", () => {
    const app = pedidoApp({ fechaEntrada: "2026-12-14", udsRecibidas: "20", farmaceutico: "KS" });
    const r = clasificar([fila({ fe: "15/12/2026", rec: "20", farm: "MHP" })], [app]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("fechaEntrada anterior a fechaPedido → revisarPedido", () => {
    const r = clasificar([fila({ fe: "05/12/2026", rec: "20", farm: "MHP" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("fechaEntrada futura → revisarPedido", () => {
    const r = clasificar([fila({ fe: "30/12/2026", rec: "20", farm: "MHP" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("vale nulo en el Sheet para un pedido Pendiente → se anula solo (F22)", () => {
    const r = clasificar([fila({ inc: "NULO" })], [pedidoApp()]);
    expect(r.autoUpd).toHaveLength(1);
    expect(r.autoUpd[0].row.anulado).toBe(true);
    expect(r.autoUpd[0].row.estado).toBe("No servido"); // en la BD
    expect(r.revisarPedido).toHaveLength(0);
  });
});

describe("clasificarCambiosSync — «Mantener lo de la app»", () => {
  it("syncIgnorado con la misma huella → no avisa; si el Sheet cambia → vuelve a avisar", () => {
    const filaSheet = fila({ fe: "15/12/2026", rec: "10", farm: "MHP" });
    const primera = clasificar([filaSheet], [pedidoApp()]);
    const huella = primera.revisarPedido[0].huella;

    const ignorado = pedidoApp({ syncIgnorado: huella });
    expect(clasificar([filaSheet], [ignorado]).revisarPedido).toHaveLength(0);

    const cambiada = fila({ fe: "15/12/2026", rec: "12", farm: "MHP" });
    const otra = clasificar([cambiada], [ignorado]);
    expect(otra.revisarPedido).toHaveLength(1);
    expect(otra.revisarPedido[0].huella).not.toBe(huella);
  });

  it("la huella no depende del orden de los cambios ni del estado derivado", () => {
    const a = [{ campo: "udsRecibidas", a: "10" }, { campo: "fechaEntrada", a: "2026-12-15" }, { campo: "estado", a: "Incidencia" }];
    const b = [{ campo: "fechaEntrada", a: "2026-12-15" }, { campo: "udsRecibidas", a: "10" }];
    expect(huellaCambios(a)).toBe(huellaCambios(b));
  });
});

describe("anti-duplicados", () => {
  it("mismo vale → mismo id (mayúsculas y espacios aparte); vales distintos → ids distintos", () => {
    expect(idPedidoDesdeVale(" HA1001 ")).toBe(idPedidoDesdeVale("ha1001"));
    expect(idPedidoDesdeVale("HA/1001")).not.toBe(idPedidoDesdeVale("HA-1001"));
    expect(idPedidoDesdeVale("")).toBe("");
  });

  it("mismo vale añadido dos veces → una sola fila", () => {
    const plan = { add: [{ vale: "HA1001" }, { vale: "ha1001 " }], upd: [], rev: [] };
    const r = clasificarCambiosSync(plan, [], HOY, deps);
    expect(r.autoAdd).toHaveLength(1);
  });

  it("plan con error → nada se aplica", () => {
    const r = clasificarCambiosSync({ error: "Faltan columnas" }, [], HOY, deps);
    expect(r).toEqual({ autoAdd: [], autoUpd: [], revisarPedido: [], revisarFilas: [] });
  });
});
