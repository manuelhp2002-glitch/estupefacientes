import { describe, it, expect } from "vitest";
import { estimarStock, proyectar, conUmbrales, gastoCalculado, recuentosDe } from "./stockEstimado.js";
import { reconocerInforme, leerHistorico, fotosDesdeHistorico, aFechaSade, aNumero } from "./informesSade.js";

process.env.TZ = "Atlantic/Canary";
const V = "V00655";
const HOY = new Date(2026, 11, 22, 11, 0);
const inv = (fecha, real, d07 = "") => ({ codigoV: V, fecha, real, d07 });
const foto = (fecha, stock, o = {}) => ({ codigoV: V, fecha, stock, ...o });
const est = (o) => estimarStock(V, { inventarios: [], fotos: [], recepciones: [], consumoDiario: 2, hoy: HOY, ...o });

describe("stock estimado", () => {
  it("sin informe: recuento menos el consumo de los días pasados (30 − 5×2 = 20)", () => {
    expect(est({ inventarios: [inv("2026-12-17", 30, 32)] })).toMatchObject({ base: "recuento", diasGasto: 5, gasto: 10, stock: 20 });
  });
  it("con informe de hoy: recuento + variación del SADE (30 + 25 − 32 = 23)", () => {
    expect(est({ inventarios: [inv("2026-12-17", 30, 32)], fotos: [foto("2026-12-22", 25)] })).toMatchObject({ base: "recuento+sade", variacionSade: -7, gasto: 0, stock: 23 });
  });
  it("conserva el descuadre conocido (98 real, 100 D07, foto 60 → 58)", () => {
    expect(est({ inventarios: [inv("2026-12-10", 98, 100)], fotos: [foto("2026-12-22", 60)] }).stock).toBe(58);
  });
  it("desde la fecha del informe también descuenta consumo", () => {
    expect(est({ inventarios: [inv("2026-12-10", 98, 100)], fotos: [foto("2026-12-20T18:00:00Z", 60)] }).stock).toBe(54);
  });
  it("suma solo lo recibido después del último dato y hasta hoy", () => {
    const r = (fecha, uds, codigoV = V) => ({ codigoV, fecha, uds });
    const e = est({ inventarios: [inv("2026-12-17", 30)], recepciones: [r("2026-12-17", 100), r("2026-12-19", 40), r("2026-12-24", 500), r("2026-12-19", 7, "V00656")] });
    expect(e.udsRecibidas).toBe(40); expect(e.stock).toBe(60);
  });
  it("sin D07 o sin recuento usa la foto tal cual", () => {
    expect(est({ inventarios: [inv("2026-12-17", 30)], fotos: [foto("2026-12-22", 25)] })).toMatchObject({ base: "sade", stock: 25 });
    expect(est({ fotos: [foto("2026-12-22", 25)] })).toMatchObject({ base: "sade", stock: 25 });
  });
  it("una foto anterior o del mismo día no pisa el recuento", () => {
    expect(est({ inventarios: [inv("2026-12-20", 30, 32)], fotos: [foto("2026-12-15", 90)] }).base).toBe("recuento");
    expect(est({ inventarios: [inv("2026-12-20", 30, 32)], fotos: [foto("2026-12-20T15:00:00Z", 90)] }).base).toBe("recuento");
  });
  it("vacío no es 0, D07 = 0 sí cuenta, y nunca baja de 0", () => {
    expect(recuentosDe(V, [inv("2026-12-20", "")], HOY)).toEqual([]);
    expect(est({ inventarios: [inv("2026-12-20", 5, 0)], fotos: [foto("2026-12-22", 3)] }).stock).toBe(8);
    expect(est({ inventarios: [inv("2026-12-01", 3)] }).stock).toBe(0);
    expect(est({}).stock).toBeNull();
    expect(est({ inventarios: [inv("2026-09-01", 30)] }).stock).toBeNull();
  });
});

describe("fechas de pedido", () => {
  const base = { consumoSemanal: 14, min: 10, max: 20, hoy: HOY };
  it("nunca da fechas pasadas: si el umbral ya se cruzó es «ya»", () => {
    const p = proyectar({ ...base, stock: 8 });
    expect(p.cruceCofarte).toMatchObject({ yaPasado: true, dias: 0 }); expect(p.urgencia).toBe("crit");
  });
  it("calcula los días desde hoy", () => {
    const p = proyectar({ ...base, stock: 40 });
    expect([p.cruceLab.dias, p.cruceCofarte.dias, p.urgencia]).toEqual([10, 15, "warn"]);
  });
  it("pedido en curso, sin umbrales y sin consumo", () => {
    expect(proyectar({ ...base, stock: 5, hayPedido: true }).urgencia).toBe("pedido");
    expect(proyectar({ ...base, stock: 5, min: 0, max: 0 }).urgencia).toBe("none");
    expect(proyectar({ ...base, stock: 5, consumoSemanal: 0 }).urgencia).toBe("none");
  });
});

describe("gasto según el Histórico", () => {
  it("usa el informe más reciente que cubra 4 semanas; uno corto no lo pisa", () => {
    const g = gastoCalculado(V, [foto("2026-12-01", 1, { desde: "2026-11-01", consumoSemanal: 9 }), foto("2026-12-20", 1, { desde: "2026-11-15", consumoSemanal: 13 }), foto("2026-12-21", 1, { desde: "2026-12-20", consumoSemanal: "" })]);
    expect(g.semanal).toBe(13);
    expect(gastoCalculado(V, [])).toBeNull();
  });
});

const CAB = ["Dispensador", "Descripción", "Medicamento", "Medicamento Código", "Fecha", "Tipo", "Suma", "Cantidad", "Cantidad Final", "Cantidad Final Dispensador", "Nota"];
const serie = (y, m, d, h = 0) => Date.UTC(y, m - 1, d, h) / 86400000 + 25569;
const mov = (f, tipo, suma, cant, fin, cod = V, nota = "") => ["ATHOS", "", "MORFINA", cod, f, tipo, suma, cant, 999, fin, nota]; // 999 = saldo del cajón, no se usa
const libro = (rows, cab = CAB) => [{ nombre: "Hoja1", filas: [["Histórico"], [], cab, ...rows] }];
const leer = (rows, cab) => leerHistorico(reconocerInforme(libro(rows, cab)));

describe("lectura de informes", () => {
  it("reconoce cada informe por sus columnas", () => {
    expect(reconocerInforme(libro([]) ).tipo).toBe("historico");
    expect(reconocerInforme([{ nombre: "a", filas: [["Medicamento Código", "Denominación", "Media Semanal"]] }]).tipo).toBe("consumo");
    expect(reconocerInforme([{ nombre: "a", filas: [["Estupefaciente", "Fecha", "Número Vale", "Tipo", "Cantidad", "Cantidad Final"]] }]).tipo).toBe("libro");
    expect(reconocerInforme([{ nombre: "a", filas: [["Cosa", "Otra"]] }])).toBeNull();
  });
  it("el stock es el total del dispensador, no el del cajón", () => {
    const r = leer([mov(serie(2026, 11, 2), "HistoricoDevolucion", "+", 1, 3909), mov(serie(2026, 11, 1), "HistoricoDispensacion", "-", 30, 3908)]);
    expect(r.meds[0]).toMatchObject({ stock: 3909, salidas: 30, devoluciones: 1 });
  });
  it("un movimiento repetido en el export se cuenta una vez", () => {
    const rep = mov(serie(2026, 11, 2), "HistoricoDevolucion", "+", 1, 3909);
    const r = leer([rep, mov(serie(2026, 11, 1), "HistoricoDispensacion", "-", 30, 3908), rep]);
    expect(r.movimientos).toBe(2);
    expect(r.meds[0].devoluciones).toBe(1);
  });
  it("una dispensación grande cuenta entera en el gasto", () => {
    const r = leer([mov(serie(2026, 11, 1), "HistoricoDispensacion", "-", 10, 5000), mov(serie(2026, 11, 14), "HistoricoReposicion", "-", 2000, 3000), mov(serie(2026, 11, 28), "HistoricoDispensacion", "-", 10, 2990)]);
    expect(r.meds[0].consumoSemanal).toBe(505);
  });
  const rows = [
    mov(serie(2026, 11, 1, 9), "HistoricoDispensacion", "-", 10, 90),
    mov(serie(2026, 11, 10, 9), "HistoricoReposicion", "-", 20, 70),
    mov(serie(2026, 11, 12, 9), "HistoricoDevolucion", "+", 5, 75),
    mov(serie(2026, 11, 20, 9), "Carga", "+", 100, 175),
    mov(serie(2026, 11, 28, 9), "HistoricoDispensacion", "-", 15, 160),
  ];
  it("salidas (incluida la reposición a planta) menos devoluciones; las entradas no restan", () => {
    const r = leer(rows);
    expect(r.dias).toBe(28);
    expect(r.meds[0]).toMatchObject({ salidas: 45, devoluciones: 5, entradas: 100, stock: 160, consumoSemanal: 10 });
  });
  it("da lo mismo si el export viene del revés, incluso sin hora", () => {
    expect(leer([...rows].reverse()).meds[0]).toMatchObject({ stock: 160, consumoSemanal: 10 });
    const sinHora = [mov(serie(2026, 11, 2), "HistoricoDispensacion", "-", 1, 8), mov(serie(2026, 11, 2), "HistoricoDispensacion", "-", 1, 9), mov(serie(2026, 11, 1), "HistoricoDispensacion", "-", 1, 10)];
    expect(leer(sinHora).meds[0].stock).toBe(8);
  });
  it("una rotura (devolución + salida al ficticio) no se cuenta dos veces", () => {
    const r = leer([mov(serie(2026, 11, 1), "HistoricoDispensacion", "-", 10, 90), mov(serie(2026, 11, 15), "HistoricoDevolucion", "+", 2, 92), mov(serie(2026, 11, 15), "HistoricoDispensacion", "-", 2, 90), mov(serie(2026, 11, 28), "HistoricoDispensacion", "-", 10, 80)]);
    expect(r.meds[0].consumoSemanal).toBe(5);
  });
  it("con menos de 4 semanas hay foto pero no gasto", () => {
    expect(leer(rows.slice(0, 3)).meds[0]).toMatchObject({ stock: 75, consumoSemanal: null });
  });
  it("la foto lleva la fecha final del informe, aunque el medicamento se moviera antes", () => {
    const r = leer([...rows, mov(serie(2026, 12, 20, 13), "HistoricoDispensacion", "-", 1, 4, "V00656")]);
    const f = fotosDesdeHistorico(r, new Set([V]), "2026-12-22");
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ codigoV: V, stock: 160, fecha: "2026-12-20T13:00:00.000Z", fechaMov: "2026-11-28T09:00:00.000Z" });
    expect(fotosDesdeHistorico(r, new Set([V]), "2026-12-23")[0].id).toBe(f[0].id);
  });
  it("privacidad: excluye notas con posible nombre y no usa ese medicamento", () => {
    const r = leer([...rows, mov(serie(2026, 11, 28, 10), "HistoricoDispensacion", "-", 1, 159, V, "Nombre Apellido")]);
    expect(r.excluidas).toBe(1);
    expect(r.meds[0]).toMatchObject({ incompleto: true, stock: null, consumoSemanal: null });
    expect(JSON.stringify(r)).not.toContain("Apellido");
  });
  it("privacidad: una columna de paciente se detecta y no se lee", () => {
    const r = leer(rows.map((x) => [...x, "Nombre Apellido"]), [...CAB, "Paciente"]);
    expect(r.conPaciente).toBe(true); expect(r.excluidas).toBe(0);
    expect(JSON.stringify(r)).not.toContain("Apellido");
  });
  it("fechas y números en texto", () => {
    expect(aFechaSade("05/08/2026 14:30").fecha).toEqual(new Date(2026, 7, 5, 14, 30));
    expect(aFechaSade(serie(2026, 7, 1, 23)).fecha).toEqual(new Date(2026, 6, 1, 23)); // verano: no salta de día
    expect(aFechaSade("31/02/2026")).toBeNull();
    expect([aNumero("1.250"), aNumero("1.250,5"), aNumero("12.5"), aNumero("")]).toEqual([1250, 1250.5, 12.5, null]);
  });
});

describe("umbrales de Configuración", () => {
  const base = [{ codigoV: "A", nombre: "Uno", max: 100, min: 50 }, { codigoV: "B", nombre: "Dos", max: 80, min: 40 }];
  it("mandan sobre los del catálogo original, también como texto", () => {
    expect(conUmbrales(base, [{ codigoV: "A", max: "200", min: 0 }])).toEqual([{ codigoV: "A", nombre: "Uno", max: 200, min: 0 }, base[1]]);
  });
  it("vacíos en Configuración: no se avisa ni se recupera el original", () => {
    const [m] = conUmbrales(base, [{ codigoV: "A", max: null, min: null }]);
    expect(proyectar({ stock: 10, consumoSemanal: 7, ...m, hoy: HOY })).toMatchObject({ tieneUmbrales: false, urgencia: "none" });
  });
  it("sin catálogo guardado se usan los originales", () => { expect(conUmbrales(base, [])).toEqual(base); });
});
