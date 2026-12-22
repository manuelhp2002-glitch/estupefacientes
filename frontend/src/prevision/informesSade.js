// =============================================================================
// Lectura de los informes del SADE (Excel). Todo ocurre en el navegador.
// Solo se leen las columnas necesarias: Código V, fecha, tipo, signo y cantidades.
// PRIVACIDAD (CLAUDE.md §1): una columna de paciente no se lee nunca, y las filas cuya
// nota pueda contener un nombre se excluyen del cálculo y se avisa.
// Se trabaja con hojas ya convertidas a filas: [{ nombre, filas: [[celda, …], …] }].
// =============================================================================
import { DIAS_MIN_CONSUMO, diasEntre } from "./stockEstimado.js";

const RE_CODIGO = /([VYT]\d{5})/i;
const RE_NOMBRE = /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+/; // misma heurística del Detector
const norm = (c) => String(c == null ? "" : c).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

export function aNumero(v) {
  if (typeof v === "number") return isFinite(v) ? v : null;
  let s = String(v == null ? "" : v).trim();
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[+-]?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = Number(s);
  return isFinite(n) ? n : null;
}
// Serial de Excel o texto → { fecha, conHora }, en hora local
export function aFechaSade(v) {
  if (v instanceof Date) return isNaN(v) ? null : { fecha: v, conHora: true };
  if (typeof v === "number") {
    if (!isFinite(v) || v < 20000 || v > 80000) return null;
    const u = new Date(Math.round((v - 25569) * 86400) * 1000);
    return { fecha: new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()), conHora: v % 1 !== 0 };
  }
  const s = String(v == null ? "" : v).trim();
  let m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  let p = m && [+m[3], +m[2], +m[1], m[4], m[5], m[6]];
  if (!p) { m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/); p = m && [+m[1], +m[2], +m[3], m[4], m[5], m[6]]; }
  if (!p) return null;
  const d = new Date(p[0], p[1] - 1, p[2], +(p[3] || 0), +(p[4] || 0), +(p[5] || 0));
  return d.getMonth() === p[1] - 1 && d.getDate() === p[2] ? { fecha: d, conHora: p[3] != null } : null;
}

const buscar = (cab, incluye, excluye = []) => cab.findIndex((c) => incluye.every((t) => c.includes(t)) && !excluye.some((t) => c.includes(t)));

// Tipo de informe según sus columnas. null si no se reconoce.
export function reconocerInforme(hojas) {
  let mejor = null;
  (hojas || []).forEach(({ nombre, filas }) => {
    for (let i = 0; i < Math.min(filas.length, 25); i++) {
      const cab = Array.from(filas[i] || [], norm);
      let tipo = null;
      if (buscar(cab, ["medicamento", "codigo"]) >= 0 && buscar(cab, ["media", "semanal"]) >= 0) tipo = "consumo";
      else if (buscar(cab, ["fecha"]) >= 0 && buscar(cab, ["cantidad final"], ["dispensador"]) >= 0) {
        tipo = buscar(cab, ["vale"]) >= 0 && buscar(cab, ["medicamento", "codigo"]) < 0 ? "libro" : "historico";
      }
      if (!tipo) continue;
      const n = filas.length - i - 1;
      if (!mejor || n > mejor.n) mejor = { tipo, hoja: nombre, filas, cabecera: i, n };
      break;
    }
  });
  return mejor;
}

// Informe de consumo medio → [{ codigoV, media, nombre }] (el export repite la primera fila)
export function leerConsumo({ filas, cabecera }) {
  const cab = Array.from(filas[cabecera], norm);
  const cCod = buscar(cab, ["medicamento", "codigo"]), cMedia = buscar(cab, ["media", "semanal"]), cNom = buscar(cab, ["denominaci"]);
  const vistos = new Map();
  filas.slice(cabecera + 1).forEach((r) => {
    const cod = (String((r || [])[cCod] || "").trim().toUpperCase().match(/^[VYT]\d{5}$/) || [])[0];
    const media = aNumero((r || [])[cMedia]);
    if (!cod || media == null || media < 0 || vistos.has(cod)) return;
    vistos.set(cod, { codigoV: cod, media, nombre: cNom >= 0 ? String(r[cNom] || "").trim() : "" });
  });
  return [...vistos.values()];
}

// Signo de un movimiento: primero lo que varió de verdad la Cantidad Final; si no cuadra,
// la columna «Suma»; y si no, el tipo. −1 = sale del SADE, +1 = entra.
function signo(mov, previa) {
  if (previa != null && mov.final != null && Math.abs(mov.final - previa) === mov.cantidad) return Math.sign(mov.final - previa);
  const s = String(mov.suma == null ? "" : mov.suma).trim();
  if (/^[-−–]/.test(s)) return -1;
  if (/^\+/.test(s) || (aNumero(s) || 0) > 0) return 1;
  if (/devoluc/.test(mov.tipo)) return 1;
  if (/carga/.test(mov.tipo) && !/descarga/.test(mov.tipo)) return 1;
  if (/dispensac|reposic|descarga|retirada/.test(mov.tipo)) return -1;
  return 0;
}

// Histórico de movimientos → foto de stock y gasto por Código V
export function leerHistorico({ filas, cabecera }) {
  const cab = Array.from(filas[cabecera], norm);
  const col = {
    cod: buscar(cab, ["medicamento", "codigo"]), med: buscar(cab, ["medicamento"], ["codigo"]),
    fecha: buscar(cab, ["fecha"]), tipo: buscar(cab, ["tipo"]), suma: buscar(cab, ["suma"]),
    cantidad: buscar(cab, ["cantidad"], ["final", "dispensador"]), final: buscar(cab, ["cantidad final"], ["dispensador"]),
  };
  if (col.cod < 0) col.cod = buscar(cab, ["codigo"]);
  if (col.tipo < 0) col.tipo = buscar(cab, ["descripci"]);
  const cNotas = cab.map((c, i) => (/nota|observ/.test(c) ? i : -1)).filter((i) => i >= 0);

  const movs = []; const excluidasPorMed = new Set(); let excluidas = 0, sinDatos = 0;
  filas.slice(cabecera + 1).forEach((r, i) => {
    if (!r || r.every((c) => c === "" || c == null)) return;
    const cod = ((String(r[col.cod] || "").match(RE_CODIGO) || String(r[col.med] || "").match(RE_CODIGO) || [])[1] || "").toUpperCase();
    if (cNotas.some((c) => RE_NOMBRE.test(String(r[c] || "")))) { excluidas++; if (cod) excluidasPorMed.add(cod); return; }
    const f = aFechaSade(r[col.fecha]);
    const cantidad = aNumero(r[col.cantidad]);
    if (!cod || !f) { sinDatos++; return; }
    movs.push({ i, codigoV: cod, fecha: f.fecha, tipo: norm(r[col.tipo]), suma: r[col.suma], cantidad: Math.abs(cantidad || 0), final: aNumero(r[col.final]) });
  });
  if (!movs.length) return { meds: [], excluidas, sinDatos, conPaciente: cab.some((c) => c.includes("paciente")) };

  // El export puede venir del más antiguo al más nuevo o al revés
  const descendente = movs[0].fecha > movs[movs.length - 1].fecha;
  movs.sort((a, b) => a.fecha - b.fecha || (descendente ? b.i - a.i : a.i - b.i));
  const desde = movs[0].fecha, hasta = movs[movs.length - 1].fecha;
  const dias = diasEntre(desde, hasta) + 1;

  const porMed = new Map();
  movs.forEach((m) => {
    if (!porMed.has(m.codigoV)) porMed.set(m.codigoV, { codigoV: m.codigoV, movimientos: 0, salidas: 0, devoluciones: 0, entradas: 0, sinSigno: 0, stock: null, fechaMov: null });
    const a = porMed.get(m.codigoV);
    const s = signo(m, a.stock);
    a.movimientos++;
    if (s < 0) a.salidas += m.cantidad;
    else if (s > 0 && /devoluc/.test(m.tipo)) a.devoluciones += m.cantidad;
    else if (s > 0) a.entradas += m.cantidad;
    else if (m.cantidad) a.sinSigno++;
    if (m.final != null) { a.stock = m.final; a.fechaMov = m.fecha; }
  });
  const meds = [...porMed.values()].map((a) => ({
    ...a,
    // Con filas excluidas la foto y el gasto podrían estar incompletos: no se usan
    incompleto: excluidasPorMed.has(a.codigoV),
    stock: excluidasPorMed.has(a.codigoV) ? null : a.stock,
    consumoSemanal: dias >= DIAS_MIN_CONSUMO && !excluidasPorMed.has(a.codigoV) && !a.sinSigno ? Math.max(0, a.salidas - a.devoluciones) / (dias / 7) : null,
  }));
  return { meds, desde, hasta, dias, movimientos: movs.length, excluidas, sinDatos, conPaciente: cab.some((c) => c.includes("paciente")) };
}

// Fotos listas para guardar. El id sale del contenido: repetir un informe no duplica nada.
export function fotosDesdeHistorico(inf, codigosValidos, hoyISO) {
  const p = (n) => String(n).padStart(2, "0");
  const sello = (d) => `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}`;
  return inf.meds
    .filter((m) => codigosValidos.has(m.codigoV) && m.stock != null)
    .map((m) => ({
      id: `sade-${m.codigoV}-${sello(inf.desde)}-${sello(inf.hasta)}-${m.stock}`,
      codigoV: m.codigoV, stock: m.stock, fecha: inf.hasta.toISOString(), fechaMov: m.fechaMov.toISOString(),
      desde: inf.desde.toISOString(), consumoSemanal: m.consumoSemanal == null ? "" : Math.round(m.consumoSemanal * 100) / 100,
      origen: "historico", fechaCarga: hoyISO,
    }));
}
