// Datos INVENTADOS para enseñar la Previsión en local (abrir con ?demo). Solo en desarrollo:
// no entra en la versión publicada. Las fechas son relativas a hoy. QUITAR AL INCORPORAR.
const hace = (n, h = 0) => { const d = new Date(); d.setHours(h, 0, 0, 0); d.setDate(d.getDate() - n); return d.toISOString(); };

// [código, consumo semanal, recuento de hace 5 días, D07 de ese día, foto SADE de hace 1 día, gasto calculado]
const CASOS = [
  ["V04751", 14, 62, 64, 55, 13.1], ["V04718", 6, 110, 110, 105, 6.2], ["V04731", 2, 34, 34, 33, 2.1],
  ["V00639", 10, 118, 118, 110, 10.4], ["V09424", 21, 96, 98, 82, 20.3], ["V03592", 35, 540, 540, 512, 36],
  ["V00655", 175, 1310, 1304, 1160, 168], ["V00656", 32, 270, 270, 244, 45.5], ["V29931", 9, 44, 44, 38, 9.3],
  ["V02175", 63, 300, 301, 248, 61.6], ["V02208", 12, 170, 170, 161, 11.8], ["V07610", 2100, 14200, 14230, 12700, 2098],
  ["V02227", 35, 330, 330, 304, 33.6], ["V02258", 18, 86, 86, 73, 17.5], ["V19176", 980, 5900, 5900, 5180, 978],
  ["V03200", 5, null, null, 71, 5.2], ["V02304", 7, 260, 260, null, null], ["V19630", 90, 1400, 1400, null, null],
];
export function datosDemo(meds) {
  const de = Object.fromEntries(meds.map((m) => [m.codigoV, m]));
  const casos = CASOS.filter(([cv]) => de[cv]);
  const inventarios = [], fotos = [];
  casos.forEach(([cv, sem, real, d07, foto, calc], i) => {
    if (real != null) for (let s = 5; s >= 0; s--) {
      const r = Math.round(real + sem * s * (1 + 0.12 * Math.sin(i + s * 2)));
      inventarios.push({ id: `demo-${cv}-${s}`, fecha: hace(5 + s * 7), grupo: de[cv].grupo, codigoV: cv, nombre: de[cv].nombre, real: r, d07: r + (d07 - real), maestro: r, descRealD07: real - d07, descD07Maestro: d07 - real });
    }
    if (foto == null) return;
    [[15, Math.round(foto + sem * 2)], [1, foto]].forEach(([n, stock]) => fotos.push({ id: `demo-${cv}-f${n}`, codigoV: cv, stock, fecha: hace(n, 9), fechaMov: hace(n, 9), desde: hace(n + 35, 9), consumoSemanal: calc, origen: "historico", fechaCarga: hace(n) }));
  });
  const ped = (vale, cv, o) => ({ id: "demo-p" + vale, vale, cn: "", estupefaciente: `${cv} · ${de[cv].nombre}`, noServido: false, incidencias: "", avisoLlegada: false, estado: "Pendiente", udsRecibidas: "", fechaEntrada: "", ...o });
  return {
    inventarios, fotos,
    consumos: casos.map(([cv, media]) => ({ id: "demo-c" + cv, codigoV: cv, media, origen: "archivo", fechaCarga: hace(9) })),
    pedidos: [
      ped("901", "V29931", { proveedor: "MUNDIPHARMA", fechaPedido: hace(4), udsPedidas: 60 }),
      ped("902", "V02304", { proveedor: "Otro", fechaPedido: hace(9), udsPedidas: 100, udsRecibidas: 100, fechaEntrada: hace(2), farmaceutico: "—", estado: "Recibido" }),
    ],
  };
}
