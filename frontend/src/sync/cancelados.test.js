// F22 — Sincronización: pedidos cancelados (anulados / no servidos) y datos que faltan.
// Las filas reproducen las 8 filas reales del Sheet «2026» que salían en «Para revisar»
// (vales 036, 072, 073, 074, 078, 080, 081, 088). Sin datos de pacientes.
import { describe, it, expect } from "vitest";
import { clasificarCambiosSync, idPedidoDesdeVale } from "./clasificarSync.js";
import { planSincronizacion, datosQueFaltan } from "./pedidosSheet.js";

process.env.TZ = "Atlantic/Canary";

// Equivalentes reales del monolito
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

const HEADERS = ["VALE", "CN", "ESTUPEFACIENTE", "FECHA PEDIDO", "UDS PEDIDAS", "FECHA ENTRADA", "UDS RECIBIDAS", "PROVEEDOR", "FARMACÉUTICO QUE RECEPCIONA", "LIBRO ESTUPEFACIENTES APD", "INCIDENCIAS"];
const CN_CAT = [
  { cn: "656757", codigoV: "V19176", proveedor: "COFARTE" },
  { cn: "712749", codigoV: "V04740", proveedor: "COFARTE" },
  { cn: "712751", codigoV: "V04731", proveedor: "FERRER FARMA" },
  { cn: "795062", codigoV: "V02304", proveedor: "KERN PHARMA" },
  { cn: "720313", codigoV: "V02015", proveedor: "BRAUN" },
  { cn: "724843", codigoV: "V02258", proveedor: "FERRER FARMA" },
];
const MEDS = [
  { codigoV: "V19176", nombre: "MORFINA 10 mg/1mL amp 1%" },
  { codigoV: "V04740", nombre: "FENTANILO BUCAL 600 mcg comp" },
  { codigoV: "V04731", nombre: "FENTANILO BUCAL 800 mcg comp" },
  { codigoV: "V02304", nombre: "PETIDINA (MEPERIDINA) 100 mg/2mL amp" },
  { codigoV: "V02015", nombre: "MORFINA 2% 20 mL (400 mg) vial parenteral" },
  { codigoV: "V02258", nombre: "FENTANILO TRANSDÉRMICO 25 mcg/h parche" },
];

// Filas reales del Sheet (getDisplayValues), en su orden
const F071 = ["HA1202300350071", "656757", "MORFINA 10 mg/1mL amp 1%", "04/12/2026", "2000", "15/12/2026", "2000", "BRAUN", "FARMA", "", ""];
const F036 = ["HA1202300350036", "712749", "FENTANILO BUCAL 600 mcg comp (ABFENTIQ)", "26/10/2026", "30", "", "", "COFARTE", "", "", ""];
const F072 = ["HA1202300350072", "", "FENTANILO BUCAL 1200 mcg comp (ABFENTIQ)", "", "", "", "", "", "ANULADO", "", ""];
const F073 = ["HA1202300350073", "", "FENTANILO BUCAL 1200 mcg comp (ABFENTIQ)", "", "", "", "", "", "ANULADO", "", ""];
const F074 = ["HA1202300350074", "712751", "FENTANILO BUCAL 800 mcg comp (ABFENTIQ)", "07/12/2026", "60", "", "", "COFARTE", "NO HAY STOCK", "", ""];
const F078 = ["HA1202300350078", "711531", "FENTANILO BUCAL 800 mcg comp (ACTIQ)", "11/12/2026", "30", "14/12/2026", "30", "COFARTE", "FARMA", "", ""];
const F080 = ["HA1202300350080", "", "PETIDINA (MEPERIDINA) 100 mg/2mL  amp", "15/12/26", "200", "", "", "KERN PHARMA", "", "", ""];
const F081 = ["HA1202300350081", "", "MORFINA 2% 20 ML (400 MG) VIAL PARENTERA", "15/12/26", "40", "", "", "BRAUN", "", "", ""];
const F088 = ["HA1202300350088", "", "FENTANILO, TRANSDERMICO 25 mcg/h parche", "18/12/26", "100", "", "", "FERRER FARMA", "", "", ""];

function sync(filas, pedidos, cnCat = CN_CAT) {
  const plan = planSincronizacion({ headers: HEADERS, rows: filas }, pedidos, cnCat, MEDS, "2026-10-01", deps);
  return { plan, ...clasificarCambiosSync(plan, pedidos, HOY, deps) };
}
const porVale = (lista, sufijo) => lista.find((x) => String(x.vale).endsWith(sufijo));

describe("F22 — las 8 filas reales, sin nada en la app", () => {
  const r = sync([F036, F071, F072, F073, F074, F078, F080, F081, F088], []);

  it("ninguna queda en «Para revisar»", () => {
    expect(r.revisarFilas).toHaveLength(0);
    expect(r.autoAdd).toHaveLength(9);
  });

  it("072 y 073 (ANULADO, sin CN ni fecha) → Anulado, sin aviso de datos", () => {
    for (const v of ["072", "073"]) {
      const p = porVale(r.autoAdd, v);
      expect(estadoPedido(p)).toBe("Anulado");
      expect(p.estado).toBe("No servido"); // lo que se guarda en la BD
      expect(p.noServido).toBe(true);
      expect(p.incidencias).toBe("ANULADO");
      expect(p.fechaPedido).toBe(""); // la fecha heredada de la fila anterior NO se guarda
      expect(p.syncFaltan).toBe("");
      expect(p.estupefaciente).toBe("");
      expect(p.estupefacienteSheet).toMatch(/1200/);
    }
  });

  it("074 (NO HAY STOCK) → No servido con el motivo", () => {
    const p = porVale(r.autoAdd, "074");
    expect(estadoPedido(p)).toBe("No servido");
    expect(p.anulado).toBe(false);
    expect(p.incidencias).toBe("NO HAY STOCK");
    expect(p.farmaceutico).toBe("");
    expect(p.estupefaciente).toMatch(/^V04731/);
  });

  it("080, 081 y 088 (sin CN) → se añaden con aviso «cn» y su fecha", () => {
    expect(porVale(r.autoAdd, "080")).toMatchObject({ syncFaltan: "cn", fechaPedido: "2026-12-15", udsPedidas: "200", estupefaciente: "" });
    expect(porVale(r.autoAdd, "081")).toMatchObject({ syncFaltan: "cn", fechaPedido: "2026-12-15" });
    expect(porVale(r.autoAdd, "088")).toMatchObject({ syncFaltan: "cn", fechaPedido: "2026-12-18" });
  });

  it("078 (CN 711531 sin catálogo) → se añade recibido, con aviso y su CN", () => {
    const p = porVale(r.autoAdd, "078");
    expect(p).toMatchObject({ cn: "711531", estupefaciente: "", syncFaltan: "cn", fechaEntrada: "2026-12-14" });
    expect(estadoPedido(p)).toBe("Recibido");
  });

  it("036 (pendiente y completo) → se añade sin aviso", () => {
    expect(porVale(r.autoAdd, "036")).toMatchObject({ syncFaltan: "", estupefaciente: "V04740 · FENTANILO BUCAL 600 mcg comp" });
  });

  it("ids deterministas", () => {
    expect(porVale(r.autoAdd, "080").id).toBe(idPedidoDesdeVale("HA1202300350080"));
  });
});

const enApp = (fila, o = {}) => {
  const vale = fila[0];
  return { id: idPedidoDesdeVale(vale), vale, cn: fila[1], estupefaciente: "V04731 · FENTANILO BUCAL 800 mcg comp", proveedor: "COFARTE", fechaPedido: "2026-12-07", udsPedidas: "60", fechaEntrada: "", udsRecibidas: "", farmaceutico: "", incidencias: "", noServido: false, avisoLlegada: false, ...o };
};

describe("F22 — cancelados frente a lo que ya hay en la app", () => {
  it("074 Pendiente en la app + NO HAY STOCK en el Sheet → se pasa solo a No servido", () => {
    const r = sync([F074], [enApp(F074)]);
    expect(r.autoUpd).toHaveLength(1);
    expect(r.autoUpd[0].row).toMatchObject({ noServido: true, incidencias: "NO HAY STOCK", estado: "No servido" });
    expect(r.revisarPedido).toHaveLength(0);
  });

  it("074 ya No servido en la app → nada que hacer ni avisar", () => {
    const r = sync([F074], [enApp(F074, { noServido: true, incidencias: "Sin stock en COFARTE", estado: "No servido" })]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(0);
    expect(r.revisarFilas).toHaveLength(0);
  });

  it("vale antiguo guardado como No servido + ANULADO en el Sheet → no se toca", () => {
    const r = sync([F072], [{ id: "x", vale: F072[0], estupefaciente: "", noServido: true, incidencias: "NULO", estado: "No servido" }]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(0);
  });

  it("074 Recibido en la app + NO HAY STOCK en el Sheet → a revisar (discrepancia real)", () => {
    const r = sync([F074], [enApp(F074, { fechaEntrada: "2026-12-15", udsRecibidas: "60", farmaceutico: "FARMA" })]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(1);
  });

  it("036 recepcionado en la app y pendiente en el Sheet → sigue en «Para revisar»", () => {
    const r = sync([F036], [enApp(F036, { fechaEntrada: "2026-11-02", udsRecibidas: "30", farmaceutico: "FARMA" })]);
    expect(r.revisarFilas).toHaveLength(1);
    expect(r.revisarFilas[0].problemas[0]).toMatch(/recepción/);
  });

  it("una recepción con fecha y unidades no es una cancelación aunque hable de stock", () => {
    const f = ["HA9", "712751", "x", "01/12/2026", "60", "10/12/2026", "30", "COFARTE", "FARMA", "", "Resto sin stock"];
    const r = sync([f], []);
    expect(r.autoAdd[0]).toMatchObject({ noServido: false, anulado: false });
    expect(estadoPedido(r.autoAdd[0])).toBe("Incidencia");
  });

  it("motivo con aspecto de nombre de persona → a revisar y sin guardar el texto", () => {
    const f = ["HA9", "712751", "x", "01/12/2026", "60", "", "", "COFARTE", "", "", "Anulado por Juan Pérez"];
    const r = sync([f], []);
    expect(r.autoAdd).toHaveLength(0);
    expect(r.revisarFilas).toHaveLength(1);
  });
});

describe("F22 — datos que faltan: se completan solos", () => {
  const app080 = { id: idPedidoDesdeVale(F080[0]), vale: F080[0], cn: "", estupefaciente: "", estupefacienteSheet: F080[2], proveedor: "KERN PHARMA", fechaPedido: "2026-12-15", udsPedidas: "200", fechaEntrada: "", udsRecibidas: "", farmaceutico: "", incidencias: "", noServido: false, anulado: false, syncFaltan: "cn" };

  it("si el Sheet sigue sin CN → nada cambia", () => {
    const r = sync([F080], [app080]);
    expect(r.autoUpd).toHaveLength(0);
    expect(r.revisarPedido).toHaveLength(0);
  });

  it("cuando se rellena el CN en el Sheet → se completa solo y se quita el aviso", () => {
    const conCn = [...F080]; conCn[1] = "795062";
    const r = sync([conCn], [app080]);
    expect(r.autoUpd).toHaveLength(1);
    expect(r.autoUpd[0].row).toMatchObject({ cn: "795062", estupefaciente: "V02304 · PETIDINA (MEPERIDINA) 100 mg/2mL amp", estupefacienteSheet: "", syncFaltan: "" });
    expect(r.revisarPedido).toHaveLength(0);
  });

  it("cuando se añade el CN al catálogo → se completa solo", () => {
    const app078 = { id: "p78", vale: F078[0], cn: "711531", estupefaciente: "", proveedor: "COFARTE", fechaPedido: "2026-12-11", udsPedidas: "30", fechaEntrada: "2026-12-14", udsRecibidas: "30", farmaceutico: "FARMA", incidencias: "", noServido: false, syncFaltan: "cn" };
    const r = sync([F078], [app078], [...CN_CAT, { cn: "711531", codigoV: "V04731", proveedor: "COFARTE" }]);
    expect(r.autoUpd).toHaveLength(1);
    expect(r.autoUpd[0].row).toMatchObject({ estupefaciente: "V04731 · FENTANILO BUCAL 800 mcg comp", syncFaltan: "" });
  });

  it("rellenar un hueco junto con una recepción limpia → se aplica solo", () => {
    const conCn = [...F080]; conCn[1] = "795062"; conCn[5] = "19/12/2026"; conCn[6] = "200"; conCn[8] = "FARMA";
    const r = sync([conCn], [app080]);
    expect(r.autoUpd).toHaveLength(1);
    expect(estadoPedido(r.autoUpd[0].row)).toBe("Recibido");
  });

  it("si en la app se completó a mano → solo se quita el aviso", () => {
    const r = sync([F080], [{ ...app080, estupefaciente: "V02304 · PETIDINA (MEPERIDINA) 100 mg/2mL amp" }]);
    expect(r.autoUpd).toHaveLength(1);
    expect(r.autoUpd[0].cambios).toHaveLength(0);
    expect(r.autoUpd[0].row.syncFaltan).toBe("");
  });

  it("faltan unidades pedidas → aviso «udsPedidas»", () => {
    const f = [...F088]; f[1] = "724843"; f[4] = "";
    const r = sync([f], []);
    expect(r.autoAdd[0].syncFaltan).toBe("udsPedidas");
  });

  it("datosQueFaltan: un pedido cancelado nunca pide datos", () => {
    expect(datosQueFaltan({ noServido: true, anulado: true })).toBe("");
    expect(datosQueFaltan({ estupefaciente: "", fechaPedido: "", udsPedidas: "", proveedor: "" })).toBe("cn,fechaPedido,udsPedidas,proveedor");
  });
});
