import React, { useState, useEffect, useMemo, useRef, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion, animate } from "motion/react";
import { ResponsiveContainer, ComposedChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceArea, ReferenceLine } from "recharts";
import * as XLSX from "xlsx";
import { planSincronizacion } from "./sync/pedidosSheet.js";
import { clasificarCambiosSync, idPedidoDesdeVale } from "./sync/clasificarSync.js";
import { makeSupabaseApi } from "./api/supabaseApi.js";
import { nombreSinCodigoV, numeroAlbaran, filtrarParaAlbaran } from "./albaran/albaran.js";
import { invRowId, tieneValor, soloEnteroNoNeg, estadoInventario, nivelEstado, borradorKey } from "./inventario/inventarioRapido.js";
import { pedidosEnCursoA, resumenPedidoEnCurso, DIAS_RETRASO_PEDIDO } from "./inventario/pedidoEnCurso.js";
import { accionesCuadre, fraseAccion, resumenCuadre, ORDEN_TIPO } from "./inventario/comoCuadrar.js";
import { estimarStock, proyectar, conUmbrales, gastoCalculado, contrastar, UMBRAL_AMARILLO, DESVIO_CONSUMO, DIAS_MIN_CONSUMO } from "./prevision/stockEstimado.js";
import { reconocerInforme, leerConsumo, leerHistorico, fotosDesdeHistorico } from "./prevision/informesSade.js";
import {
  Home, ClipboardList, History, ShieldAlert, PackageSearch, CalendarX,
  AlertTriangle, Plus, Save, X, Upload, Search, CheckCircle2, Clock,
  Settings, RefreshCw, Cloud, CloudOff, Truck, FileSpreadsheet, Trash2,
  ChevronRight, Info, Pill, Syringe, Filter, ArrowRight, ListChecks, Bell, Menu, Pencil,
  TrendingDown, ArrowLeft, Siren, PackageCheck, Database, BellRing, Check, ClipboardCheck,
  Smartphone, Lock, ChevronLeft
} from "lucide-react";

/* ============================================================================
   GESTOR DE ESTUPEFACIENTES — HUNSC
   Prototipo funcional con las 6 funcionalidades de EstupeFarma.
   Base de datos: Google Sheets vía Google Apps Script (ver Code.gs).
   Regla ABSOLUTA: nunca se manejan nombres de pacientes.
   ============================================================================ */

/* ---------------------------------------------------------------------------
   CONFIGURACIÓN — la URL del Web App de Apps Script se resuelve por prioridad:
   localStorage (lo pegado en Ajustes, persistente) → variable de entorno
   VITE_APPS_SCRIPT_URL (definida en Vercel) → "" (modo local con persistencia
   en este equipo). Ver resolveInitialUrl() más abajo.
--------------------------------------------------------------------------- */

/* ---------------------------------------------------------------------------
   PALETA / ESTILOS
--------------------------------------------------------------------------- */
const C = {
  // Paleta de siempre (CLAUDE.md §13): índigo oscuro + acento violeta
  indigo: "#1E1B4B",
  indigo2: "#312E81",
  accent: "#6366F1",
  accentTint: "#EEF0FF",
  bg: "#F5F6FA",
  card: "#FFFFFF",
  raised: "#EEF0F6",
  border: "#E5E7EB",
  text: "#1F2937",
  sub: "#6B7280",
  muted: "#8A8F9C",
  // Código de colores de estado: el de siempre (CLAUDE.md §13), sin tocar
  green: "#16A34A",
  greenBg: "#DCFCE7",
  yellow: "#CA8A04",
  yellowBg: "#FEF9C3",
  orange: "#EA580C",
  orangeBg: "#FFEDD5",
  red: "#DC2626",
  redBg: "#FEE2E2",
};
const FONT_MONO = "var(--ef-mono)";

const dotPattern = {
  backgroundColor: C.indigo,
  backgroundImage: "radial-gradient(rgba(255,255,255,0.10) 1px, transparent 1px)",
  backgroundSize: "16px 16px",
};
// Colores del texto sobre el menú oscuro
const NAV_TXT = "rgba(255,255,255,0.72)";
const NAV_LINE = "rgba(255,255,255,0.12)";

/* ---------------------------------------------------------------------------
   CATÁLOGO OFICIAL (Código V) — sección 5 del contexto
--------------------------------------------------------------------------- */
const CATALOGO_ORALES = [
  ["V04751", "FENTANILO BUCAL 200 mcg comp", 100, 50],
  ["V04718", "FENTANILO BUCAL 400 mcg comp", 90, 45],
  ["V04740", "FENTANILO BUCAL 600 mcg comp", 0, 0],
  ["V04731", "FENTANILO BUCAL 800 mcg comp", 30, 15],
  ["V00639", "METADONA 5 mg comp or/sonda", 80, 40],
  ["V09424", "MORFINA RÁPIDA 10 mg comp (Sevredol)", 80, 40],
  ["V03592", "MORFINA MST LIB PROLONG 5 mg comp", 360, 180],
  ["V00655", "MORFINA MST LIB PROLONG 10 mg comp", 780, 390],
  ["V00656", "MORFINA MST LIB PROLONG 30 mg comp", 240, 120],
  ["V00657", "MORFINA MST LIB PROLONG 100 mg comp", 60, 15],
  ["V45673", "MORFINA sol oral 2 mg/1 mL 100mL (Oramorph)", 4, 2],
  ["V29931", "OXICODONA RÁPIDA 10 mg caps", 40, 20],
  ["V02175", "OXICODONA LIB PROLONGADA 10 mg comp", 300, 150],
  ["V02208", "OXICODONA LIB PROLONGADA 20 mg comp", 100, 50],
  ["V18636", "OXICODONA 10 mg/mL sol 30mL (Oxynorm)", 10, 5],
  ["T93631", "P METADONA CLORHIDRATO 100 g (O-29)", null, null],
];
const CATALOGO_IV = [
  ["V07610", "FENTANILO 150 mcg/3mL amp", 10000, 5000],
  ["V02257", "FENTANILO TRANSDÉRMICO 100 mcg/h parche", 20, 10],
  ["V02227", "FENTANILO TRANSDÉRMICO 12 mcg/h parche", 200, 100],
  ["V02258", "FENTANILO TRANSDÉRMICO 25 mcg/h parche", 160, 80],
  ["V02256", "FENTANILO TRANSDÉRMICO 50 mcg/h parche", 50, 30],
  ["V02715", "FENTANILO TRANSDÉRMICO 75 mcg/h parche", 20, 10],
  ["V02304", "PETIDINA (MEPERIDINA) 100 mg/2mL amp", 180, 90],
  ["V03200", "METADONA 10 mg/1mL amp IV/SC/ORAL", 48, 24],
  ["V19632", "REMIFENTANILO 1 mg/3mL vial", 60, 30],
  ["V19630", "REMIFENTANILO 5 mg/10mL vial", 700, 350],
  ["V19176", "MORFINA 10 mg/1mL amp 1%", 4000, 2000],
  ["V02015", "MORFINA 2% 20 mL (400 mg) vial parenteral", 40, 20],
  ["Y81210", "MORFINA 400 mg/10mL amp 4%", 20, 10],
  ["V02016", "MORFINA 4% 10 mL (400 mg) ampolla parenteral", 20, 10],
  ["Y50002", "PCA MORFINA 100 mg (mezcla)", 20, 10],
  ["Y94156", "MEZCLA EPI 131 mL BUPI 0,099% + FENTA 0,00019%", 20, 10],
];
const catalog = (grupo) =>
  (grupo === "ORAL" ? CATALOGO_ORALES : CATALOGO_IV).map(([cod, nombre, max, min]) => ({
    codigoV: cod, nombre, max, min, grupo,
  }));
const ALL_MEDS = [...catalog("ORAL"), ...catalog("IV")];
const medByV = Object.fromEntries(ALL_MEDS.map((m) => [m.codigoV, m]));

const PROVEEDORES = ["COFARTE", "COFARES", "KERN PHARMA", "BRAUN", "FERRER FARMA", "LAPHYSAN", "MUNDIPHARMA", "REIG JOFRE", "Otro"];

/* ---------------------------------------------------------------------------
   CATÁLOGO CN → Código V (#8, #15) — semilla desde Catalogo_CN.xlsx.
   Cada CN resuelve a UN medicamento (código V) y su proveedor habitual. Un mismo
   medicamento puede tener varios CN (marcas/proveedores distintos). El nombre del
   medicamento se toma del catálogo oficial (medByV) por su código V.
--------------------------------------------------------------------------- */
const CN_CATALOGO_SEED = [
  { cn: "227603", codigoV: "T93631", proveedor: "COFARTE" },
  { cn: "650687", codigoV: "V29931", proveedor: "MUNDIPHARMA" },
  { cn: "650823", codigoV: "V18636", proveedor: "COFARTE", marca: "Oxynorm" },
  { cn: "651505", codigoV: "V02175", proveedor: "COFARTE" },
  { cn: "651679", codigoV: "V02208", proveedor: "MUNDIPHARMA" },
  { cn: "656757", codigoV: "V19176", proveedor: "COFARTE" },
  { cn: "658523", codigoV: "V02715", proveedor: "COFARES" },
  { cn: "658583", codigoV: "V02227", proveedor: "FERRER FARMA" },
  { cn: "662577", codigoV: "V02257", proveedor: "COFARTE" },
  { cn: "664540", codigoV: "V00639", proveedor: "COFARTE" },
  { cn: "672785", codigoV: "V19630", proveedor: "KERN PHARMA" },
  { cn: "677269", codigoV: "V19632", proveedor: "REIG JOFRE" },
  { cn: "679555", codigoV: "V03592", proveedor: "COFARTE" },
  { cn: "700636", codigoV: "V00639", proveedor: "COFARTE" },
  { cn: "700638", codigoV: "V03200", proveedor: "COFARTE" },
  { cn: "711374", codigoV: "V04718", proveedor: "COFARTE", marca: "Actiq" },
  { cn: "712742", codigoV: "V04751", proveedor: "FERRER FARMA", marca: "Actiq" },
  { cn: "712748", codigoV: "V04718", proveedor: "FERRER FARMA", marca: "Abfentiq" },
  { cn: "712751", codigoV: "V04731", proveedor: "FERRER FARMA", marca: "Actiq" },
  { cn: "720313", codigoV: "V02015", proveedor: "BRAUN" },
  { cn: "720314", codigoV: "Y81210", proveedor: "BRAUN" },
  { cn: "721741", codigoV: "V04751", proveedor: "FERRER FARMA", marca: "Abfentiq" },
  { cn: "724841", codigoV: "V02257", proveedor: "FERRER FARMA" },
  { cn: "724842", codigoV: "V02227", proveedor: "FERRER FARMA" },
  { cn: "724843", codigoV: "V02258", proveedor: "FERRER FARMA" },
  { cn: "724844", codigoV: "V02256", proveedor: "FERRER FARMA" },
  { cn: "724845", codigoV: "V02715", proveedor: "FERRER FARMA" },
  { cn: "756650", codigoV: "V07610", proveedor: "KERN PHARMA" },
  { cn: "764909", codigoV: "V07610", proveedor: "LAPHYSAN" },
  { cn: "787945", codigoV: "V09424", proveedor: "COFARTE", marca: "Sevredol" },
  { cn: "795062", codigoV: "V02304", proveedor: "KERN PHARMA" },
  { cn: "821934", codigoV: "V18636", proveedor: "COFARTE", marca: "Oxynorm" },
  { cn: "914432", codigoV: "V04718", proveedor: "COFARTE", marca: "Actiq" },
  { cn: "945444", codigoV: "V04751", proveedor: "COFARTE", marca: "Actiq" },
  { cn: "981365", codigoV: "V00656", proveedor: "COFARTE" },
  { cn: "981373", codigoV: "V00655", proveedor: "COFARTE" },
];
// Normaliza el catálogo CN guardado (la lista guardada MANDA del todo, para que los
// borrados se respeten). Si no hay nada guardado, usa la semilla por defecto.
function normalizeCn(saved) {
  if (!Array.isArray(saved) || !saved.length) return CN_CATALOGO_SEED.map((e) => ({ ...e, cn: String(e.cn) }));
  return saved.filter((e) => e && e.cn).map((e) => {
    const o = { cn: String(e.cn).trim(), codigoV: String(e.codigoV || "").trim(), proveedor: String(e.proveedor || "").trim() };
    if (e.marca && String(e.marca).trim()) o.marca = String(e.marca).trim();
    return o;
  });
}

/* ---------------------------------------------------------------------------
   DECLARACIONES DE CADUCADOS (#14) — cada caducado pertenece a una declaración
   (campo `declaracion`). Los caducados antiguos sin ese campo se consideran de
   la declaración "inicial". Se puede cerrar la actual y empezar una nueva de 0.
--------------------------------------------------------------------------- */
const DECLARACION_INICIAL = { actualId: "inicial", lista: [{ id: "inicial", nombre: "Declaración inicial", creada: 0 }] };
function normalizeDeclaraciones(d) {
  if (!d || !Array.isArray(d.lista) || !d.lista.length) return DECLARACION_INICIAL;
  const lista = d.lista.filter((x) => x && x.id).map((x) => ({ id: String(x.id), nombre: String(x.nombre || "Declaración"), creada: Number(x.creada) || 0 }));
  if (!lista.length) return DECLARACION_INICIAL;
  const actualId = lista.some((x) => x.id === d.actualId) ? d.actualId : lista[lista.length - 1].id;
  return { actualId, lista };
}

const TIPOS_INCIDENCIA = [
  "Carga manual SADE", "Descarga manual SADE", "Entrada mal registrada",
  "Movimiento por rotura incorrecto", "Movimiento por caducidad incorrecto",
  "Vale duplicado", "Cantidad incorrecta", "Otro",
];
const SISTEMAS = ["ATHOS SADE", "DRAGO Farma", "Libro físico"];

const ERROR_CATALOG = {
  E01: { nivel: "warn", nombre: "Carga manual sospechosa" },
  E02: { nivel: "warn", nombre: "Descarga manual sospechosa" },
  E03: { nivel: "crit", nombre: "Corrección rápida dispensación↔devolución" },
  E04: { nivel: "warn", nombre: "Devolución sin dispensación previa" },
  E05: { nivel: "crit", nombre: "Cantidad cero" },
  E06: { nivel: "crit", nombre: "Vale duplicado entre medicamentos" },
  E07: { nivel: "crit", nombre: "Palabra clave de corrección en nota" },
  E08: { nivel: "crit", nombre: "Stock final negativo" },
  E09: { nivel: "warn", nombre: "Carga sin variación de stock" },
  E10: { nivel: "crit", nombre: "Rotura fuera del SADE sin par completo" },
  E11: { nivel: "crit", nombre: "Descuadre en par de rotura" },
  E12: { nivel: "warn", nombre: "Caducidad sin par completo" },
};
const CRITICOS = ["E03", "E05", "E06", "E07", "E08", "E10", "E11"];

/* ---------------------------------------------------------------------------
   UTILIDADES
--------------------------------------------------------------------------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const todayISO = () => new Date().toISOString().slice(0, 10);

// Serial de Excel -> Date (base 30/12/1899)
function excelSerialToDate(serial) {
  if (typeof serial !== "number" || isNaN(serial)) return null;
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  return new Date(ms);
}
function fmtDateTime(d) {
  if (!d) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
// Convierte cualquier valor de fecha (texto ISO completo, "YYYY-MM-DD",
// serial de Excel o Date) a un objeto Date, o null si no se puede.
function toDate(value) {
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === "number") return excelSerialToDate(value);
  const s = String(value).trim();
  const soloFecha = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); // sin hora → sin desfase de zona horaria
  if (soloFecha) return new Date(+soloFecha[1], +soloFecha[2] - 1, +soloFecha[3]);
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}
// Fecha corta día/mes/año (dd/mm/aaaa). Robusta ante fechas con hora incrustada.
function fmtDate(value) {
  const d = toDate(value);
  if (!d) return value ? String(value) : "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}
// Fecha legible con hora, formato "05/08/26 - 14:30".
function fmtStamp(value) {
  const d = toDate(value);
  if (!d) return value ? String(value) : "";
  const p = (n) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${p(d.getFullYear() % 100)} - ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function extraerCodigoV(txt) {
  if (!txt) return null;
  const m = String(txt).match(/([VYT]\d{5})/i);
  return m ? m[1].toUpperCase() : null;
}
// Entrada del catálogo CN (cn + proveedor) para un Código V —o el string compuesto
// "V00655 · NOMBRE"—, o null. Reutiliza extraerCodigoV para tolerar el compuesto. Un
// mismo Código V puede tener varios CN (marcas/proveedores): se toma el último registrado,
// mismo criterio que la selección manual del estupefaciente. El CN queda editable a mano.
function cnCatEntryPorCodigoV(cnCatalogo, codigoVoTexto) {
  const cv = extraerCodigoV(codigoVoTexto);
  if (!cv) return null;
  const cns = (cnCatalogo || []).filter((x) => String(x.codigoV) === cv);
  return cns.length ? cns[cns.length - 1] : null;
}
// CN del catálogo para un Código V (o null). Único origen de verdad del CN, usado tanto
// por la selección manual como por el prefill programático desde un aviso de reposición.
function cnPorCodigoV(cnCatalogo, codigoVoTexto) {
  const e = cnCatEntryPorCodigoV(cnCatalogo, codigoVoTexto);
  return e ? e.cn : null;
}
// nivel de descuadre -> color (versión antigua uniforme; se conserva por compatibilidad)
function discColor(v) {
  const a = Math.abs(Number(v) || 0);
  if (a === 0) return "none";
  if (a <= 10) return "warn";
  return "crit";
}

/* ---------------------------------------------------------------------------
   CONFIGURACIÓN DE NIVELES (#5, #6, #22)
   descuadre[cat] = { orange, crit }: un descuadre (en valor absoluto)
     0             -> "none"  (sin descuadre)
     1 .. orange-1 -> "warn"  (amarillo)
     orange .. crit-1 -> "orange" (naranja)
     >= crit       -> "crit"  (rojo)
   alertaDescuadre: qué niveles generan alerta al guardar un inventario (#22).
   Categorías: "oral", "iv" y "fenta" (solo V07610, el fentanilo 150 mcg/3mL amp).
--------------------------------------------------------------------------- */
const DEFAULT_CONFIG = {
  descuadre: {
    oral:  { warn: 1, orange: 6,  crit: 16 },
    iv:    { warn: 1, orange: 16, crit: 31 },
    fenta: { warn: 1, orange: 51, crit: 151 },
  },
  alertaDescuadre: { warn: false, orange: false, crit: true },
  // Sincronización de pedidos con el Sheet compartido (F4): fecha de corte y última sync.
  syncPedidos: { corte: "2026-10-01", ultima: "" },
};

// Rellena/normaliza un config almacenado con los valores por defecto (evita huecos)
function mergeConfig(stored) {
  const s = stored || {}, d = DEFAULT_CONFIG;
  const cat = (k) => {
    const sc = (s.descuadre && s.descuadre[k]) || {};
    const num = (v, def) => { const n = Number(v); return n > 0 ? n : def; };
    return { warn: num(sc.warn, d.descuadre[k].warn), orange: num(sc.orange, d.descuadre[k].orange), crit: num(sc.crit, d.descuadre[k].crit) };
  };
  const sa = s.alertaDescuadre || {};
  const flag = (k) => (k in sa ? !!sa[k] : d.alertaDescuadre[k]);
  const sp = s.syncPedidos || {};
  return {
    descuadre: { oral: cat("oral"), iv: cat("iv"), fenta: cat("fenta") },
    alertaDescuadre: { warn: flag("warn"), orange: flag("orange"), crit: flag("crit") },
    syncPedidos: { corte: sp.corte || d.syncPedidos.corte, ultima: sp.ultima || d.syncPedidos.ultima },
  };
}

// Categoría de umbrales de un medicamento: el fentanilo 150 mcg/3mL amp (V07610) es aparte
function medCat(codigoV, grupo) {
  if (String(codigoV) === "V07610") return "fenta";
  return String(grupo) === "IV" ? "iv" : "oral";
}
// Nivel de un descuadre según la categoría y los umbrales configurados
function nivelDescuadre(valor, cat, config) {
  const a = Math.abs(Number(valor) || 0);
  if (a === 0) return "none";
  const c = (config && config.descuadre && config.descuadre[cat]) || DEFAULT_CONFIG.descuadre[cat];
  if (a >= c.crit) return "crit";
  if (a >= c.orange) return "orange";
  if (a >= c.warn) return "warn";
  return "none"; // por debajo del amarillo configurado: sin relevancia
}
// Devuelve el peor (más grave) de dos niveles
const ORDEN_NIVEL = { none: 0, warn: 1, orange: 2, crit: 3 };
const nivelPeor = (a, b) => (ORDEN_NIVEL[a] >= ORDEN_NIVEL[b] ? a : b);
// ¿Hay descuadre (distinto de cero) en alguna de las dos columnas?
const hayDescuadre = (r) => (Number(r.descRealD07) || 0) !== 0 || (Number(r.descD07Maestro) || 0) !== 0;

// nivel de stock frente a min/max
function stockLevel(real, med) {
  if (!med) return null;
  const max = (med.max === "" || med.max == null) ? null : Number(med.max);
  const min = (med.min === "" || med.min == null) ? null : Number(med.min);
  // Sin niveles (vacío) o 0/0 → ese medicamento no genera aviso de reposición (#3/#4)
  if (max == null || min == null || (max === 0 && min === 0)) return null;
  if (real >= max) return { level: "ok", txt: "Stock óptimo" };
  if (real >= min) return { level: "warn", txt: "Pedir a laboratorio" };
  return { level: "crit", txt: "Pedir a cooperativa (urgente)" };
}

/* ---------------------------------------------------------------------------
   CAPA DE DATOS — Google Sheets (Apps Script) con fallback a memoria local
--------------------------------------------------------------------------- */
function makeApi(getUrl) {
  async function call(action, payload) {
    const url = getUrl();
    if (!url) throw new Error("no-url");
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" }, // evita preflight CORS
      body: JSON.stringify({ action, payload }),
    });
    if (!res.ok) throw new Error("http-" + res.status);
    const data = await res.json();
    if (data && data.error) throw new Error(data.error);
    return data;
  }
  return {
    connected: () => !!getUrl(),
    list: (sheet) => call("list", { sheet }),
    append: (sheet, row) => call("append", { sheet, row }),
    appendMany: (sheet, rows) => call("appendMany", { sheet, rows }),
    update: (sheet, id, row) => call("update", { sheet, id, row }),
    remove: (sheet, id) => call("remove", { sheet, id }),
    leerRegistroPedidos: (p) => call("leerRegistroPedidos", p || {}),
  };
}

/* ---------------------------------------------------------------------------
   PERSISTENCIA LOCAL (offline-first)
   Los datos se guardan en localStorage (sobreviven a recarga y a estar sin red)
   y las escrituras pendientes se acumulan en un "outbox" que se vuelca al backend
   cuando hay conexión. El backend deduplica por `id`, así que reenviar la cola es
   idempotente (no duplica filas).
--------------------------------------------------------------------------- */
// Solo en local: con ?demo se enseña la Previsión con datos inventados (QUITAR AL INCORPORAR)
const DEMO = !!(import.meta.env && import.meta.env.DEV) && typeof window !== "undefined" && new URLSearchParams(window.location.search).has("demo");
const LS = {
  url: "estupefarma.appsScriptUrl",
  outbox: "estupefarma.outbox",
  data: (sheet) => `estupefarma.data.${sheet}`,
};
function lsGet(key, fallback) {
  try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); }
  catch { return fallback; }
}
function lsSet(key, val) { if (DEMO) return; try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* cuota/privado */ } }
function lsDel(key) { try { localStorage.removeItem(key); } catch { /* noop */ } }

// Base de datos activa: "sheets" (Apps Script, por defecto) o "supabase".
// Se elige con VITE_DATA_BACKEND en Vercel para poder volver atrás sin tocar código.
const ENV = (import.meta.env || {});
const DATA_BACKEND = ENV.VITE_DATA_BACKEND === "supabase" && ENV.VITE_SUPABASE_URL && ENV.VITE_SUPABASE_ANON_KEY ? "supabase" : "sheets";
const BACKEND_NOMBRE = DATA_BACKEND === "supabase" ? "la base de datos" : "Google Sheets";

// URL del Web App por defecto: así la app viene CONECTADA de fábrica y el usuario no
// tiene que pegar nada (endpoint público /exec, ya viaja en el bundle). Se puede
// sobreescribir desde Ajustes (localStorage) o con VITE_APPS_SCRIPT_URL en Vercel.
const DEFAULT_APPS_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbwa5oXOwvpANsIT-4oPviiLFjDIaiwkEMG2SB5KJ9DASow8IThbodM_DSDCvO6jiBzz/exec";

// URL inicial: localStorage → variable de entorno (Vercel) → URL por defecto
function resolveInitialUrl() {
  const stored = lsGet(LS.url, null);
  if (stored) return stored;
  return (import.meta.env && import.meta.env.VITE_APPS_SCRIPT_URL) || DEFAULT_APPS_SCRIPT_URL;
}
function isOffline() { return typeof navigator !== "undefined" && navigator.onLine === false; }

// Hook responsive: true cuando el viewport es de móvil/tablet estrecho
function useIsMobile(bp = 860) {
  const query = `(max-width:${bp}px)`;
  const [m, setM] = useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = (e) => setM(e.matches);
    setM(mq.matches);
    if (mq.addEventListener) mq.addEventListener("change", on); else mq.addListener(on);
    return () => { if (mq.removeEventListener) mq.removeEventListener("change", on); else mq.removeListener(on); };
  }, [query]);
  return m;
}

// Cola de escrituras pendientes (outbox)
function outboxRead() { return lsGet(LS.outbox, []); }
function outboxWrite(ops) { lsSet(LS.outbox, ops); }
function outboxAdd(op) { const ops = outboxRead(); ops.push({ opId: uid(), ts: Date.now(), ...op }); outboxWrite(ops); return ops.length; }
// Escrituras que la base de datos rechazó de forma definitiva (no se pierden: quedan aquí)
const LS_RECHAZADAS = "estupefarma.outbox.rechazadas";
function rechazadasRead() { return lsGet(LS_RECHAZADAS, []); }
// Vuelca la cola en orden FIFO. Ante error de red se detiene y conserva el resto.
// Ante un error PERMANENTE (restricción de la BD, id inexistente…) aparta esa
// escritura a "rechazadas" y sigue, para que una sola fila mala no bloquee la cola.
async function outboxFlush(api, onRechazo) {
  if (!api.connected() || isOffline()) return outboxRead().length;
  let ops = outboxRead();
  while (ops.length) {
    const op = ops[0];
    try {
      if (op.action === "append") await api.append(op.sheet, op.row);
      else if (op.action === "appendMany") await api.appendMany(op.sheet, op.rows);
      else if (op.action === "update") await api.update(op.sheet, op.id, op.row);
      else if (op.action === "remove") await api.remove(op.sheet, op.id);
      ops.shift(); outboxWrite(ops);
    } catch (e) {
      if (!(e && e.permanent)) break; // red/servidor: se reintentará al recuperar conexión
      lsSet(LS_RECHAZADAS, [...rechazadasRead(), { ...op, error: String(e.message || e), rechazadaTs: Date.now() }]);
      ops.shift(); outboxWrite(ops);
      if (onRechazo) onRechazo(op, e);
    }
  }
  return outboxRead().length;
}

// Normaliza una fila de la hoja "Catalogo" al shape de medicamento usado por la app
function normalizeMed(r) {
  const num = (v) => (v === "" || v == null ? null : Number(v));
  const grupo = String(r.grupo || "").toUpperCase() === "IV" ? "IV" : "ORAL";
  return { id: r.id, codigoV: String(r.codigoV || "").trim(), nombre: String(r.nombre || "").trim(), grupo, max: num(r.max), min: num(r.min) };
}

/* ---------------------------------------------------------------------------
   ALERTAS — registro accionable de avisos de reposición (pedido) y del Detector.
   IDs deterministas para deduplicar en el backend (reenvío de cola idempotente).
--------------------------------------------------------------------------- */
function sanitizeId(s) { return String(s || "").replace(/[^a-zA-Z0-9]+/g, "_"); }
// Fusiona alertas nuevas preservando el estado (hecha/descartada) de las ya existentes
function mergeAlertas(prev, nuevas) {
  const byId = new Map(prev.map((a) => [a.id, a]));
  nuevas.forEach((n) => { const ex = byId.get(n.id); byId.set(n.id, ex ? { ...n, estado: ex.estado } : n); });
  return Array.from(byId.values());
}
// Alerta de reposición a partir de un aviso de inventario
function alertaReposicion(aviso, fecha) {
  return {
    id: `rep-${sanitizeId(aviso.codigoV)}-${sanitizeId(fecha)}`,
    origen: "inventario", tipo: "pedido", codigos: "",
    codigoV: aviso.codigoV, medicamento: aviso.nombre, nivel: aviso.level,
    fecha, detalle: `${aviso.accion} · stock real ${aviso.real}`, estado: "pendiente",
  };
}
// Alerta del Detector a partir de una fila del cruce con flags
function alertaDetector(r) {
  return {
    id: `det-${sanitizeId(r.codigoV)}-${sanitizeId(r.fecha)}-${sanitizeId(r.cantidad)}-${sanitizeId(r.alertas)}`,
    origen: "detector", tipo: "detector", codigos: r.alertas || "",
    codigoV: r.codigoV, medicamento: r.medicamento, nivel: r.nivel,
    fecha: r.fecha, detalle: `${r.tipo || "movimiento"} · ${r.cantidad} uds`, estado: "pendiente",
  };
}
// Alerta de descuadre de inventario (#22): una por columna de descuadre que alcance un nivel con alerta activada
function alertaDescuadre(fila, fecha, etiqueta, valor, nivel) {
  return {
    id: `desc-${sanitizeId(fila.codigoV)}-${sanitizeId(fecha)}-${sanitizeId(etiqueta)}`,
    origen: "inventario", tipo: "descuadre", codigos: "",
    codigoV: fila.codigoV, medicamento: fila.nombre, nivel,
    fecha, detalle: `Descuadre ${etiqueta}: ${Number(valor) > 0 ? "+" : ""}${valor}`, estado: "pendiente",
  };
}

/* ---------------------------------------------------------------------------
   PRIMITIVAS UI
--------------------------------------------------------------------------- */
// Estado como píldora tranquila con un punto de color (el color dice el estado)
function Badge({ level, children }) {
  const map = {
    none: { bg: C.raised, fg: C.sub, dot: "#A1A1AA" },
    ok: { bg: C.greenBg, fg: C.green, dot: C.green },
    warn: { bg: C.yellowBg, fg: C.yellow, dot: C.yellow },
    orange: { bg: C.orangeBg, fg: C.orange, dot: C.orange },
    crit: { bg: C.redBg, fg: C.red, dot: C.red },
    info: { bg: C.accentTint, fg: C.accent, dot: C.accent },
  };
  const s = map[level] || map.none;
  return (
    <span style={{ background: s.bg, color: s.fg, padding: "2px 8px 2px 7px", borderRadius: 6, fontSize: 12, fontWeight: 500, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 6, lineHeight: "18px" }}>
      <span aria-hidden style={{ width: 6, height: 6, borderRadius: 999, background: s.dot, flexShrink: 0 }} />
      {children}
    </span>
  );
}

// Curva de movimiento única del rediseño (misma que --ef-ease en estilos.css)
const EASE = [0.22, 1, 0.36, 1];
const EASE_DRAWER = [0.32, 0.72, 0, 1];

function Drawer({ open, title, onClose, children, footer, wide }) {
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose && onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <div key="drawer" style={{ position: "fixed", inset: 0, zIndex: 50 }}>
          <motion.div onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.18 } }} transition={{ duration: 0.25 }}
            style={{ position: "absolute", inset: 0, background: "rgba(24,24,27,0.28)", backdropFilter: "blur(2px)" }} />
          <motion.div role="dialog" aria-modal="true" aria-label={typeof title === "string" ? title : undefined}
            initial={reduce ? { opacity: 0 } : { transform: "translateX(100%)" }}
            animate={reduce ? { opacity: 1 } : { transform: "translateX(0%)" }}
            exit={reduce ? { opacity: 0 } : { transform: "translateX(100%)", transition: { duration: 0.22, ease: EASE } }}
            transition={{ duration: 0.42, ease: EASE_DRAWER }}
            style={{
              position: "absolute", top: 8, right: 8, bottom: 8, width: wide ? 660 : 460, maxWidth: "calc(100vw - 16px)",
              background: C.card, borderRadius: 16, border: `1px solid ${C.border}`, boxShadow: "0 24px 64px rgba(17,17,17,0.16)",
              display: "flex", flexDirection: "column", overflow: "hidden",
            }}>
            <div style={{ padding: "16px 20px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: C.text }}>{title}</h3>
              <button onClick={onClose} aria-label="Cerrar" style={iconBtn}><X size={18} /></button>
            </div>
            <div style={{ padding: 20, overflowY: "auto", flex: 1 }}>{children}</div>
            {footer && <div style={{ padding: "12px 20px", borderTop: `1px solid ${C.border}`, display: "flex", gap: 8, justifyContent: "flex-end", background: C.bg }}>{footer}</div>}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

const iconBtn = { background: "transparent", border: "none", cursor: "pointer", color: C.muted, padding: 6, borderRadius: 8, display: "inline-flex" };
const btnPrimary = { background: C.accent, color: "#fff", border: `1px solid ${C.accent}`, height: 36, padding: "0 14px", borderRadius: 9, fontWeight: 500, cursor: "pointer", display: "inline-flex", gap: 8, alignItems: "center", fontSize: 14, boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14), 0 1px 2px rgba(99,102,241,0.30)" };
const btnGhost = { background: C.card, color: C.text, border: `1px solid ${C.border}`, height: 36, padding: "0 14px", borderRadius: 9, fontWeight: 500, cursor: "pointer", display: "inline-flex", gap: 8, alignItems: "center", fontSize: 14, boxShadow: "0 1px 2px rgba(17,17,17,0.04)" };
const inputStyle = { width: "100%", height: 38, padding: "0 12px", border: `1px solid ${C.border}`, borderRadius: 9, fontSize: 14, boxSizing: "border-box", color: C.text, background: C.card };
const labelStyle = { fontSize: 13, fontWeight: 500, color: C.sub, display: "block", marginBottom: 6, marginTop: 16 };
// Estilo de campo con borde rojo cuando falta un obligatorio (#19)
const reqStyle = (missing) => ({ ...inputStyle, borderColor: missing ? C.red : C.border });
// Aviso de error dentro de un drawer cuando el guardado falla (#18)
const errBox = { background: C.redBg, color: C.red, borderRadius: 8, padding: "8px 10px", fontSize: 13, marginBottom: 8 };

function Field({ label, children }) {
  return (<div><label style={labelStyle}>{label}</label>{children}</div>);
}
function Card({ children, style, className }) {
  return <div className={className} style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 14, padding: 20, boxShadow: "0 1px 2px rgba(17,17,17,0.04)", ...style }}>{children}</div>;
}
// Cifra que cuenta hasta su valor al aparecer (solo números; el texto se muestra tal cual)
function Cifra({ value, style }) {
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const num = typeof value === "number" ? value : (/^-?\d+$/.test(String(value)) ? Number(value) : null);
  useEffect(() => {
    if (num == null || !ref.current) return undefined;
    if (reduce) { ref.current.textContent = String(num); return undefined; }
    const ctrl = animate(0, num, { duration: 0.9, ease: EASE, onUpdate: (v) => { if (ref.current) ref.current.textContent = String(Math.round(v)); } });
    return () => ctrl.stop();
  }, [num, reduce]);
  return <span ref={ref} style={{ fontVariantNumeric: "tabular-nums", ...style }}>{num == null ? value : 0}</span>;
}
function StatCard({ icon, label, value, sub, tone }) {
  const tones = { crit: C.red, warn: C.yellow, ok: C.green, info: C.accent };
  return (
    <Card style={{ flex: 1, minWidth: 150 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.muted }}>
        {icon}<span style={{ fontSize: 13, fontWeight: 500, color: C.sub }}>{label}</span>
        {tone && tone !== "info" && <span aria-hidden style={{ marginLeft: "auto", width: 7, height: 7, borderRadius: 999, background: tones[tone] }} />}
      </div>
      <div style={{ fontSize: 30, fontWeight: 500, color: C.text, marginTop: 10, letterSpacing: "-0.02em" }}><Cifra value={value} /></div>
      {sub && <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{sub}</div>}
    </Card>
  );
}
// Tarjeta de estadística con el valor separado en Orales / Intravenosos
function SplitStat({ icon, label, oral, iv, tone, className }) {
  const tones = { crit: C.red, warn: C.yellow, ok: C.green, info: C.accent };
  const grp = (Icon, txt, v) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 30, fontWeight: 500, color: C.text, letterSpacing: "-0.02em", lineHeight: 1.1 }}><Cifra value={v} /></div>
      <div style={{ fontSize: 12, color: C.muted, marginTop: 4, display: "flex", gap: 5, alignItems: "center" }}><Icon size={12} /> {txt}</div>
    </div>
  );
  return (
    <Card className={className} style={{ flex: 1, minWidth: 210, padding: "18px 20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, color: C.muted }}>
        {icon}<span style={{ fontSize: 13, fontWeight: 500, color: C.sub }}>{label}</span>
        {tone && tone !== "info" && <span aria-hidden title={tone === "ok" ? "Todo en orden" : "Requiere atención"} style={{ marginLeft: "auto", width: 7, height: 7, borderRadius: 999, background: tones[tone], boxShadow: `0 0 0 3px ${tone === "ok" ? C.greenBg : tone === "crit" ? C.redBg : C.yellowBg}` }} />}
      </div>
      <div style={{ display: "flex", gap: 20, marginTop: 14 }}>
        {grp(Pill, "Orales", oral)}
        <div style={{ borderLeft: `1px solid ${C.border}`, paddingLeft: 20 }}>{grp(Syringe, "Intravenosos", iv)}</div>
      </div>
    </Card>
  );
}
function SectionTitle({ title, desc, right }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
      <div style={{ minWidth: 0 }}>
        <h2 style={{ margin: 0, fontSize: 28, fontWeight: 500, letterSpacing: "-0.02em", color: C.text, lineHeight: 1.15 }}>{title}</h2>
        {desc && <p style={{ margin: "6px 0 0", color: C.sub, fontSize: 14, maxWidth: 640 }}>{desc}</p>}
      </div>
      {right}
    </div>
  );
}
// Control segmentado con una píldora que se desliza a la opción elegida
let segIdSeq = 0;
function Segmentado({ value, onChange, opts }) {
  const [lid] = useState(() => "seg" + (++segIdSeq));
  return (
    <div role="tablist" style={{ display: "inline-flex", background: C.raised, border: `1px solid ${C.border}`, borderRadius: 10, padding: 3, gap: 2 }}>
      {opts.map(([v, t, ic]) => {
        const on = value === v;
        return (
          <button key={v} role="tab" aria-selected={on} onClick={() => onChange(v)} style={{
            position: "relative", border: "none", cursor: "pointer", height: 30, padding: "0 12px", borderRadius: 7, fontWeight: 500, fontSize: 13,
            display: "inline-flex", gap: 6, alignItems: "center", background: "transparent", color: on ? C.text : C.sub,
          }}>
            {on && <motion.span layoutId={lid} transition={{ type: "spring", duration: 0.35, bounce: 0.12 }}
              style={{ position: "absolute", inset: 0, background: C.card, borderRadius: 7, boxShadow: "0 1px 2px rgba(17,17,17,0.08), 0 0 0 1px rgba(17,17,17,0.04)" }} />}
            <span style={{ position: "relative", display: "inline-flex", gap: 6, alignItems: "center" }}>{ic}{t}</span>
          </button>
        );
      })}
    </div>
  );
}
function GroupToggle({ value, onChange }) {
  return <Segmentado value={value} onChange={onChange} opts={[["ORAL", "Orales", <Pill size={15} key="p" />], ["IV", "Intravenosos", <Syringe size={15} key="s" />]]} />;
}
// Grupo de un movimiento resuelto por catálogo: ORAL, IV o SIN_CLASIFICAR (Código V vacío
// o no presente en el catálogo). Se usa solo para presentar/filtrar el Detector (F3).
function grupoDeCodigoV(medByV, codigoV) {
  const cv = String(codigoV || "").trim();
  const m = cv ? (medByV || {})[cv] : null;
  if (!m || !m.grupo) return "SIN_CLASIFICAR";
  return m.grupo === "IV" ? "IV" : "ORAL";
}
// Variante de 3 estados del GroupToggle (Todos · Orales · Intravenosos) para el filtro del
// Detector. No se toca GroupToggle (lo usan F1 y F2); reutiliza su patrón visual (píldora #EEF0F6).
function GroupFilter3({ value, onChange }) {
  const opts = [["TODOS", "Todos", null], ["ORAL", "Orales", <Pill size={15} key="p" />], ["IV", "Intravenosos", <Syringe size={15} key="s" />]];
  return <Segmentado value={value} onChange={onChange} opts={opts} />;
}
const th = { textAlign: "left", padding: "10px 12px", fontSize: 12, fontWeight: 500, color: C.muted, borderBottom: `1px solid ${C.border}`, whiteSpace: "nowrap", background: C.bg, position: "sticky", top: 0, zIndex: 1 };
const td = { padding: "11px 12px", fontSize: 13, color: C.text, borderBottom: `1px solid ${C.border}`, fontVariantNumeric: "tabular-nums" };
const rowBg = { none: "#fff", warn: C.yellowBg, orange: C.orangeBg, crit: C.redBg };

// Ordenación de tablas COMPARTIDA (F4 Pedidos y F3 Detector). sortVal(item, key) devuelve el
// valor comparable de esa columna. Los valores null/undefined van SIEMPRE al final (en cualquier
// dirección). El texto compara con localeCompare español (Ñ y acentos ordenan bien). Con
// sort.key === null se respeta el orden del array de entrada (en el Detector: el cronológico del
// análisis). reset() vuelve a ese orden de entrada.
function useSortableTable(items, sortVal, initial = { key: null, dir: "asc" }) {
  const [sort, setSort] = useState(initial);
  const toggle = (key) => setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  const reset = () => setSort({ key: null, dir: "asc" });
  const sorted = useMemo(() => {
    if (!sort.key) return items;
    const arr = [...items];
    arr.sort((a, b) => {
      const va = sortVal(a, sort.key), vb = sortVal(b, sort.key);
      if (va == null || vb == null) return va == null && vb == null ? 0 : va == null ? 1 : -1; // null/vacío al final
      const c = (typeof va === "number" && typeof vb === "number") ? va - vb : String(va).localeCompare(String(vb), "es", { numeric: true });
      return sort.dir === "asc" ? c : -c;
    });
    return arr;
    // eslint-disable-next-line
  }, [items, sort]);
  return { sorted, sort, toggle, reset };
}
function SortableTh({ label, k, sort, onSort, extra }) {
  return (
    <th style={{ ...th, cursor: "pointer", userSelect: "none", ...(extra || {}) }} onClick={() => onSort(k)} title="Ordenar por esta columna">
      {label}{sort.key === k ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );
}

/* ===========================================================================
   1) INVENTARIO SEMANAL
=========================================================================== */
function buildInventarioRows(meds, grupo) {
  return meds.filter((m) => m.grupo === grupo).map((m) => ({ codigoV: m.codigoV, nombre: m.nombre, real: "", d07: "", maestro: "" }));
}
// Etiqueta visible del grupo + fase para el modo rápido
const faseTxt = (fase) => fase === "maestro" ? "MAESTRO" : "RECUENTO FÍSICO";
const grupoTxtCorto = (g) => g === "IV" ? "INTRAVENOSOS" : "ORALES";

/* ===========================================================================
   POPOVER compartido (F18/F19) — anclado al disparador, cierra con ✕/fuera/Escape
   (foco dentro), devuelve el foco al disparador, entra con opacidad+escala, y usa
   un portal para no recortarse en tablas con scroll horizontal.
=========================================================================== */
// Fuente de la app. El popover se monta en un portal (fuera del contenedor raíz), así
// que la declara él mismo para no caer en la fuente por defecto del navegador.
const FONT_APP = "var(--ef-font)";
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const fmtDiaMes = (v) => { const d = toDate(v); return d ? `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}` : "—"; };

// Piezas comunes de los popovers (F18/F19/F21): cabecera, filas etiquetadas, avisos y botón
function PopHeader({ titulo, sub }) {
  return (
    <div style={{ paddingRight: 28, marginBottom: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 600, color: C.text, lineHeight: 1.35 }}>{titulo}</div>
      {sub && <div style={{ fontSize: 12, color: C.sub, marginTop: 2, lineHeight: 1.4 }}>{sub}</div>}
    </div>
  );
}
function PopDato({ etq, children, mono }) {
  return (
    <>
      <dt style={{ color: C.sub, margin: 0 }}>{etq}</dt>
      <dd style={{ margin: 0, color: C.text, fontWeight: 500, minWidth: 0, overflowWrap: "anywhere", ...(mono ? { fontFamily: FONT_MONO, fontSize: 11.5, fontWeight: 400 } : {}) }}>{children}</dd>
    </>
  );
}
function PopAviso({ tono = "red", children }) {
  const col = tono === "red" ? { bg: C.redBg, fg: C.red } : { bg: C.yellowBg, fg: "#854d0e" };
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 12, background: col.bg, color: col.fg, borderRadius: 8, padding: "8px 10px", fontSize: 12, lineHeight: 1.45 }}>
      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} /><div>{children}</div>
    </div>
  );
}
const popBtnSec = { display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "center", height: 34, padding: "0 12px", borderRadius: 8, border: `1px solid ${C.border}`, background: "#fff", color: C.accent, fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" };
const popBtnPri = { ...popBtnSec, background: C.accent, borderColor: C.accent, color: "#fff" };

function Popover({ triggerContent, triggerStyle, triggerTitle, ariaLabel, children }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const popRef = useRef(null);
  const reduce = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const cerrar = () => { setOpen(false); setShown(false); setPos(null); if (btnRef.current) btnRef.current.focus(); };

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const b = btnRef.current && btnRef.current.getBoundingClientRect();
      if (!b) return;
      const vw = window.innerWidth, vh = window.innerHeight;
      const w = Math.min(336, vw - 16);
      const h = popRef.current ? popRef.current.offsetHeight : 240;
      const left = Math.min(Math.max(8, b.left), vw - w - 8);
      const abajo = (b.bottom + 8 + h <= vh) || (b.top < h + 16);
      const top = abajo ? b.bottom + 6 : Math.max(8, b.top - 6 - h);
      setPos({ top, left, w, origin: abajo ? "top left" : "bottom left" });
    };
    place();
    const raf = requestAnimationFrame(() => { place(); setShown(true); if (popRef.current) popRef.current.focus(); });
    const onMove = () => place();
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    const onDown = (e) => { if (popRef.current && !popRef.current.contains(e.target) && btnRef.current && !btnRef.current.contains(e.target)) cerrar(); };
    document.addEventListener("mousedown", onDown);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", onMove, true); window.removeEventListener("resize", onMove); document.removeEventListener("mousedown", onDown); };
    // eslint-disable-next-line
  }, [open]);

  return (
    <>
      <button ref={btnRef} type="button" aria-haspopup="dialog" aria-expanded={open} title={triggerTitle}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }} style={triggerStyle}>
        {triggerContent}
      </button>
      {open && createPortal(
        <div ref={popRef} role="dialog" aria-label={ariaLabel} tabIndex={-1}
          onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); cerrar(); } }}
          style={{ position: "fixed", top: pos ? pos.top : -9999, left: pos ? pos.left : -9999, width: pos ? pos.w : 336, zIndex: 90, outline: "none",
            fontFamily: FONT_APP, fontSize: 13, color: C.text, lineHeight: 1.4, fontVariantNumeric: "tabular-nums", textAlign: "left",
            background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, boxShadow: "0 10px 30px rgba(17,24,39,0.14), 0 2px 6px rgba(17,24,39,0.06)",
            transformOrigin: pos ? pos.origin : "top left", opacity: shown ? 1 : 0, transform: shown ? "scale(1)" : "scale(0.96)",
            transition: reduce ? "opacity .17s ease" : "opacity .17s cubic-bezier(.23,1,.32,1), transform .17s cubic-bezier(.23,1,.32,1)" }}>
          <button type="button" onClick={cerrar} aria-label="Cerrar" style={{ position: "absolute", top: 10, right: 10, width: 28, height: 28, background: "transparent", border: "none", cursor: "pointer", color: C.sub, display: "inline-flex", alignItems: "center", justifyContent: "center", borderRadius: 8 }}><X size={16} /></button>
          <div style={{ padding: 16 }}>{children}</div>
        </div>, document.body)}
    </>
  );
}

// Contenido del popover de «pedido en curso» (F18). Nunca muestra CN.
function ContenidoPedidoEnCurso({ nombre, codigoV, fechaRef, lista, resumen, nivel, onIr }) {
  return (
    <div>
      <PopHeader titulo={nombre} sub={<>{codigoV} · {lista.length === 1 ? "pedido en curso" : `${lista.length} pedidos en curso`} el {fmtDate(fechaRef)}</>} />
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {lista.map((p, i) => {
          const dias = typeof p.diasDesde === "number" ? p.diasDesde : null;
          const tarde = dias != null && dias > DIAS_RETRASO_PEDIDO;
          return (
            <div key={i} style={{ border: `1px solid ${C.border}`, borderRadius: 10, padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
                <div style={{ display: "flex", gap: 6, alignItems: "baseline", minWidth: 0 }}>
                  <span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{fmtDiaMes(p.fechaPedido)}</span>
                  {dias != null && <span style={{ fontSize: 12, color: tarde ? C.yellow : C.sub, fontWeight: tarde ? 600 : 400 }}>· {dias === 0 ? "hoy" : `hace ${dias} día${dias === 1 ? "" : "s"}`}</span>}
                </div>
                <Badge level={p.estado === "Aviso de llegada" ? "warn" : "info"}>{p.estado}</Badge>
              </div>
              <dl style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "4px 12px", margin: "10px 0 0", fontSize: 12, alignItems: "baseline" }}>
                <PopDato etq="Vale" mono>{p.vale || "—"}</PopDato>
                <PopDato etq="Proveedor">{p.proveedor || "—"}</PopDato>
                <PopDato etq="Unidades">{p.udsPedidas || "—"}</PopDato>
                {p.incidenciasPrevias ? <PopDato etq="Incidencias">{p.incidenciasPrevias}</PopDato> : null}
              </dl>
            </div>
          );
        })}
      </div>
      {nivel === "crit" && resumen.soloLaboratorio && (
        <PopAviso>Stock bajo el mínimo. El pedido en curso es a laboratorio y puede no llegar a tiempo: valora un pedido urgente a COFARTE.</PopAviso>
      )}
      {onIr && <button type="button" onClick={onIr} style={{ ...popBtnSec, marginTop: 12, width: "100%" }}>Ver en Registro de Pedidos <ArrowRight size={14} /></button>}
    </div>
  );
}

const chipPedidoStyle = (retrasado) => ({ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, cursor: "pointer", border: "none", whiteSpace: "nowrap", background: retrasado ? C.yellowBg : C.accentTint, color: retrasado ? C.yellow : C.accent });
function textoChipPedido(resumen) {
  if (resumen.retrasado) return `Pedido hace ${resumen.diasMasAntiguo} d`;
  if (resumen.n === 1) return `Pedido ${fmtDate(resumen.masReciente.fechaPedido).slice(0, 5)}`;
  return `${resumen.n} pedidos`;
}

function InventarioSemanal({ onSaved, avisos, meds, medByV, config, inventarios, inicioFecha, inicioGrupo, onConsumidoInicio, pedidos, onIrAPedidos }) {
  const [grupo, setGrupo] = useState(inicioGrupo || "ORAL");
  const [fecha, setFecha] = useState(inicioFecha || todayISO());
  const [rows, setRows] = useState(() => ({ ORAL: buildInventarioRows(meds, "ORAL"), IV: buildInventarioRows(meds, "IV") }));
  const [locked, setLocked] = useState(() => new Set());   // `${g}:${codigoV}:${campo}` ya guardados → bloqueados
  const [saving, setSaving] = useState(false);
  const [rapido, setRapido] = useState(null);              // null | { vista:"config"|"ficha"|"resumen", fase, indice }
  const [sesionBorrador, setSesionBorrador] = useState({ ORAL: null, IV: null }); // sesionRapida restaurada del borrador
  const [cambiosSinGuardar, setCambiosSinGuardar] = useState(false);

  const medsGrupo = (g) => (meds || []).filter((m) => m.grupo === g);

  // F18 — pedidos «en curso» por Código V a la fecha del inventario (fechaRef). Solo lectura.
  const enCursoPorV = useMemo(() => {
    const m = {};
    (meds || []).forEach((med) => { m[med.codigoV] = pedidosEnCursoA(med.codigoV, pedidos, fecha, { extraerCodigoV, toDate }); });
    return m;
  }, [pedidos, fecha, meds]);

  // Si Inicio pide abrir una fecha/grupo concretos (completar un inventario), aplícalo una vez
  useEffect(() => {
    if (inicioFecha) setFecha(inicioFecha);
    if (inicioGrupo) setGrupo(inicioGrupo);
    if ((inicioFecha || inicioGrupo) && onConsumidoInicio) onConsumidoInicio();
    // eslint-disable-next-line
  }, [inicioFecha, inicioGrupo]);

  // Carga el contexto de la fecha: valores guardados (bloqueados) + borrador local del dispositivo.
  // Empareja la fecha con fmtDate para tolerar que la BD la devuelva en ISO.
  useEffect(() => {
    const lk = new Set();
    const leerBorrador = (g) => { try { const raw = localStorage.getItem(borradorKey(fecha, g)); return raw ? JSON.parse(raw) : null; } catch { return null; } };
    const build = (g) => buildInventarioRows(meds, g).map((base) => {
      const row = { ...base };
      const saved = (inventarios || []).find((r) => r.grupo === g && r.codigoV === base.codigoV && fmtDate(r.fecha) === fmtDate(fecha));
      if (saved) ["real", "d07", "maestro"].forEach((c) => { if (tieneValor(saved[c])) { row[c] = String(saved[c]); lk.add(`${g}:${base.codigoV}:${c}`); } });
      return row;
    });
    const r = { ORAL: build("ORAL"), IV: build("IV") };
    const ses = { ORAL: null, IV: null };
    ["ORAL", "IV"].forEach((g) => {
      const d = leerBorrador(g);
      if (d && d.valores) r[g] = r[g].map((row) => {
        const dv = d.valores[row.codigoV]; if (!dv) return row;
        const nr = { ...row };
        ["real", "d07", "maestro"].forEach((c) => { if (!lk.has(`${g}:${row.codigoV}:${c}`) && tieneValor(dv[c])) nr[c] = String(dv[c]); });
        return nr;
      });
      if (d && d.sesionRapida) ses[g] = d.sesionRapida;
    });
    setRows(r); setLocked(lk); setSesionBorrador(ses); setCambiosSinGuardar(false);
    // eslint-disable-next-line
  }, [fecha, inventarios, meds]);

  const estaBloqueado = (g, codigoV, campo) => locked.has(`${g}:${codigoV}:${campo}`);

  const escribirBorrador = (rowsGrupo, g, sesionRapida) => {
    try {
      const valores = {};
      rowsGrupo.forEach((r) => { valores[r.codigoV] = { real: r.real, d07: r.d07, maestro: r.maestro }; });
      localStorage.setItem(borradorKey(fecha, g), JSON.stringify({ valores, sesionRapida: sesionRapida || null, actualizadoEn: new Date().toISOString() }));
    } catch { /* localStorage no disponible */ }
  };

  const setCampo = (g, codigoV, campo, val, sesionRapida) => {
    if (estaBloqueado(g, codigoV, campo)) return;
    const limpio = soloEnteroNoNeg(val);
    setCambiosSinGuardar(true);
    setRows((prev) => {
      const arr = prev[g].map((r) => r.codigoV === codigoV ? { ...r, [campo]: limpio } : r);
      escribirBorrador(arr, g, sesionRapida);
      return { ...prev, [g]: arr };
    });
  };
  const setTabla = (i, campo, val) => { const r = rows[grupo][i]; if (r) setCampo(grupo, r.codigoV, campo, val, sesionBorrador[grupo]); };
  const setCampoRapido = (codigoV, campo, val) => setCampo(grupo, codigoV, campo, val, rapido ? { fase: rapido.fase, indice: rapido.indice } : null);

  const list = rows[grupo];
  const estadoActual = estadoInventario(list, medsGrupo(grupo));

  // Modo rápido: navegación (guarda el borrador con la posición de sesión en cada paso)
  const abrirRapido = () => setRapido({ vista: "config", fase: "fisico", indice: 0 });
  const onEmpezar = (g, fase) => { setGrupo(g); const s = { fase, indice: 0 }; setRapido({ vista: "ficha", fase, indice: 0 }); setSesionBorrador((p) => ({ ...p, [g]: s })); escribirBorrador(rows[g], g, s); };
  const navRapido = (indice) => { const s = { fase: rapido.fase, indice }; setRapido({ ...rapido, indice }); setSesionBorrador((p) => ({ ...p, [grupo]: s })); escribirBorrador(rows[grupo], grupo, s); };

  const guardar = async () => {
    setSaving(true);
    const payloadRows = [];
    ["ORAL", "IV"].forEach((g) => rows[g].forEach((r) => {
      if (!tieneValor(r.real) && !tieneValor(r.d07) && !tieneValor(r.maestro)) return; // fila totalmente vacía: no se guarda
      const num = (v) => tieneValor(v) ? Number(v) : "";                                // vacío ≠ 0
      const real = num(r.real), d07 = num(r.d07), maestro = num(r.maestro);
      payloadRows.push({
        fecha, grupo: g, codigoV: r.codigoV, nombre: r.nombre, real, d07, maestro,
        descRealD07: (real !== "" && d07 !== "") ? real - d07 : "",
        descD07Maestro: (d07 !== "" && maestro !== "") ? d07 - maestro : "",
        estado: estadoInventario(rows[g], medsGrupo(g)),
      });
    }));
    try {
      await onSaved({ fecha, filas: payloadRows });
      ["ORAL", "IV"].forEach((g) => { try { localStorage.removeItem(borradorKey(fecha, g)); } catch { /* noop */ } });
      setSesionBorrador({ ORAL: null, IV: null });
      setCambiosSinGuardar(false);
    } finally { setSaving(false); }
  };

  const hayContinuar = sesionBorrador[grupo] && typeof sesionBorrador[grupo].indice === "number";

  return (
    <div>
      <SectionTitle title="Inventario semanal" desc="Triple recuento: físico (fuente de verdad), ATHOS D07 y Maestro (DRAGO)."
        right={<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <GroupToggle value={grupo} onChange={setGrupo} />
          <Badge level={nivelEstado(estadoActual)}>{estadoActual}</Badge>
          {cambiosSinGuardar && <Badge level="warn">Cambios sin guardar</Badge>}
          <button style={btnPrimary} disabled={saving} onClick={guardar}>
            {saving ? <RefreshCw size={16} /> : <Save size={16} />}{saving ? "Guardando…" : "Guardar inventario"}
          </button>
        </div>} />

      {/* Entrada al modo rápido (destacado en móvil) */}
      <button onClick={abrirRapido} style={{
        width: "100%", textAlign: "left", display: "flex", gap: 12, alignItems: "center", cursor: "pointer",
        background: C.indigo2, color: "#fff", border: "none", borderRadius: 14, padding: "14px 18px", marginBottom: 12,
      }}>
        <Smartphone size={26} />
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Inventario rápido</div>
          <div style={{ fontSize: 12.5, opacity: 0.85 }}>Medicamento a medicamento, pensado para el móvil</div>
        </div>
        <ArrowRight size={20} />
      </button>

      {hayContinuar && (
        <div style={{ background: C.yellowBg, border: `1px solid ${C.yellow}`, borderRadius: 12, padding: "10px 14px", marginBottom: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ fontSize: 13, color: "#854d0e", flex: 1 }}>
            <b>Inventario rápido a medias</b> · {grupoTxtCorto(grupo).toLowerCase()} · {faseTxt(sesionBorrador[grupo].fase).toLowerCase()} · {Math.min(sesionBorrador[grupo].indice + 1, list.length)}/{list.length}
          </div>
          <button style={btnPrimary} onClick={() => setRapido({ vista: "ficha", fase: sesionBorrador[grupo].fase, indice: Math.min(sesionBorrador[grupo].indice, list.length - 1) })}>Continuar</button>
        </div>
      )}

      <Card style={{ marginBottom: 16, display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
        <Field label="Fecha del inventario"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} style={{ ...inputStyle, width: 200 }} /></Field>
        <div style={{ display: "flex", gap: 14, fontSize: 12, color: C.sub, marginTop: 20, flexWrap: "wrap" }}>
          <span><span style={{ ...legendDot, background: C.yellowBg, border: `1px solid ${C.yellow}` }} /> leve</span>
          <span><span style={{ ...legendDot, background: C.orangeBg, border: `1px solid ${C.orange}` }} /> moderado</span>
          <span><span style={{ ...legendDot, background: C.redBg, border: `1px solid ${C.red}` }} /> grave</span>
          <span style={{ color: C.sub }}>· los campos ya guardados aparecen bloqueados 🔒</span>
        </div>
      </Card>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 820 }}>
            <thead><tr>
              <th style={th}>Código V</th><th style={th}>Medicamento</th>
              <th style={th}>ATHOS REAL</th><th style={th}>ATHOS D07</th><th style={th}>MAESTRO</th>
              <th style={th}>Real − D07</th><th style={th}>D07 − Maestro</th><th style={th}>Stock</th>
            </tr></thead>
            <tbody>
              {list.map((r, i) => {
                const filled = tieneValor(r.real) || tieneValor(r.d07) || tieneValor(r.maestro);
                const hayRD = tieneValor(r.real) && tieneValor(r.d07);
                const hayDM = tieneValor(r.d07) && tieneValor(r.maestro);
                const dRD = hayRD ? Number(r.real) - Number(r.d07) : null;
                const dDM = hayDM ? Number(r.d07) - Number(r.maestro) : null;
                const cat = medCat(r.codigoV, grupo);
                const nRD = hayRD ? nivelDescuadre(dRD, cat, config) : "none";
                const nDM = hayDM ? nivelDescuadre(dDM, cat, config) : "none";
                const lvl = nivelPeor(nRD, nDM);
                const sl = tieneValor(r.real) ? stockLevel(Number(r.real), medByV[r.codigoV]) : null;
                const campoInput = (campo) => {
                  const bloq = estaBloqueado(grupo, r.codigoV, campo);
                  return <input value={r[campo]} readOnly={bloq} onChange={(e) => setTabla(i, campo, e.target.value)}
                    inputMode="numeric" style={{ ...miniInput, ...(bloq ? { background: C.raised, color: C.sub, cursor: "not-allowed" } : {}) }} placeholder="—"
                    title={bloq ? "Ya guardado — bloqueado" : undefined} />;
                };
                return (
                  <tr key={r.codigoV} style={{ background: filled ? rowBg[lvl] : "#fff" }}>
                    <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{r.codigoV}</td>
                    <td style={{ ...td, minWidth: 220 }}>{r.nombre}</td>
                    <td style={td}>{campoInput("real")}</td>
                    <td style={td}>{campoInput("d07")}</td>
                    <td style={td}>{campoInput("maestro")}</td>
                    <td style={td}>{hayRD ? <Badge level={nRD}>{dRD > 0 ? "+" : ""}{dRD}</Badge> : "—"}</td>
                    <td style={td}>{hayDM ? <Badge level={nDM}>{dDM > 0 ? "+" : ""}{dDM}</Badge> : "—"}</td>
                    <td style={td}>{(() => {
                      if (!sl) return "—";
                      const ec = enCursoPorV[r.codigoV] || [];
                      const res = resumenPedidoEnCurso(ec, fecha, sl.level);
                      const alerta = sl.level === "warn" || sl.level === "crit";
                      return (
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <Badge level={sl.level}>{sl.txt}</Badge>
                          {alerta && res.n > 0 && (
                            <Popover ariaLabel={`Pedido en curso de ${r.nombre}`} triggerTitle="Ver pedido en curso"
                              triggerStyle={chipPedidoStyle(res.retrasado)}
                              triggerContent={<><Truck size={12} /> {textoChipPedido(res)}</>}>
                              <ContenidoPedidoEnCurso nombre={r.nombre} codigoV={r.codigoV} fechaRef={fecha} lista={ec} resumen={res} nivel={sl.level} onIr={onIrAPedidos} />
                            </Popover>
                          )}
                        </div>
                      );
                    })()}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {avisos && avisos.length > 0 && (
        <Card style={{ marginTop: 16, borderColor: C.yellow, background: C.yellowBg }}>
          <div style={{ fontWeight: 600, color: C.text, display: "flex", gap: 8, alignItems: "center" }}><Truck size={17} /> Avisos de reposición del último inventario guardado</div>
          <ul style={{ margin: "10px 0 0", paddingLeft: 20, color: C.text, fontSize: 13 }}>
            {avisos.map((a, i) => {
              const ec = enCursoPorV[a.codigoV] || [];
              const res = resumenPedidoEnCurso(ec, fecha, a.level);
              return (
                <li key={i} style={{ marginBottom: 4 }}>
                  <b>{a.nombre}</b> ({a.codigoV}) — {a.accion} · stock real {a.real}
                  {res.n > 0 && res.masReciente && <> · <Popover ariaLabel={`Pedido en curso de ${a.nombre}`} triggerTitle="Ver pedido en curso"
                    triggerStyle={{ background: "transparent", border: "none", padding: 0, margin: 0, color: C.accent, cursor: "pointer", font: "inherit", textDecoration: "underline" }}
                    triggerContent={`pedido en curso del ${fmtDate(res.masReciente.fechaPedido).slice(0, 5)} (vale ${res.masReciente.vale})`}>
                    <ContenidoPedidoEnCurso nombre={a.nombre} codigoV={a.codigoV} fechaRef={fecha} lista={ec} resumen={res} nivel={a.level} onIr={onIrAPedidos} />
                  </Popover></>}
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {rapido && <InventarioRapido
        rapido={rapido} setRapido={setRapido} list={list} grupo={grupo} setGrupo={setGrupo}
        config={config} meds={meds}
        estaBloqueado={(codigoV, campo) => estaBloqueado(grupo, codigoV, campo)}
        setCampo={setCampoRapido} onEmpezar={onEmpezar} onNav={navRapido}
      />}
    </div>
  );
}
const miniInput = { width: 74, padding: "7px 8px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 13, textAlign: "center", boxSizing: "border-box" };
const legendDot = { display: "inline-block", width: 12, height: 12, borderRadius: 3, verticalAlign: "middle", marginRight: 4 };

/* ---------------------------------------------------------------------------
   INVENTARIO RÁPIDO (F17) — overlay a pantalla completa, pensado para el móvil.
   No tiene estado propio de datos: lee y escribe el MISMO estado que la tabla de
   F1 (vía setCampo). Privacidad: ningún dato de paciente; identificador = Código V.
--------------------------------------------------------------------------- */
function InventarioRapido({ rapido, setRapido, list, grupo, setGrupo, config, meds, estaBloqueado, setCampo, onEmpezar, onNav }) {
  const [confirmSalir, setConfirmSalir] = useState(false);
  const cerrar = () => { setConfirmSalir(false); setRapido(null); };

  // Altura útil sobre el teclado en iOS (mejora opcional §5.5)
  const [vh, setVh] = useState(null);
  useEffect(() => {
    if (typeof window === "undefined" || !window.visualViewport) return;
    const on = () => setVh(window.visualViewport.height);
    on(); window.visualViewport.addEventListener("resize", on);
    return () => window.visualViewport.removeEventListener("resize", on);
  }, []);

  const wrap = { position: "fixed", inset: 0, zIndex: 60, background: C.bg, overflowY: "auto", display: "flex", flexDirection: "column", alignItems: "center", padding: 16, boxSizing: "border-box", height: vh ? `${vh}px` : "100%" };
  const col = { width: "100%", maxWidth: 460, boxSizing: "border-box" };
  const subCab = { fontSize: 12, fontWeight: 600, color: C.sub, marginBottom: 6 };

  if (rapido.vista === "config") {
    const nOral = (meds || []).filter((m) => m.grupo === "ORAL").length;
    const nIV = (meds || []).filter((m) => m.grupo === "IV").length;
    const opt = (activo, onClick, titulo, sub) => (
      <button onClick={onClick} style={{ width: "100%", textAlign: "left", cursor: "pointer", borderRadius: 12, padding: "12px 14px", marginBottom: 8, boxSizing: "border-box", border: `1.5px solid ${activo ? C.accent : C.border}`, background: activo ? C.accentTint : "#fff" }}>
        <div style={{ fontWeight: 600, color: C.text }}>{titulo}</div>
        {sub && <div style={{ fontSize: 12.5, color: C.sub, marginTop: 2 }}>{sub}</div>}
      </button>
    );
    return (
      <div style={wrap}><div style={col}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 style={{ margin: 0, fontSize: 20, color: C.text }}>¿Qué vas a contar?</h2>
          <button onClick={cerrar} style={iconBtn}><X size={20} /></button>
        </div>
        <div style={subCab}>Grupo</div>
        {opt(grupo === "ORAL", () => setGrupo("ORAL"), "Orales", `${nOral} medicamentos`)}
        {opt(grupo === "IV", () => setGrupo("IV"), "Intravenosos", `${nIV} medicamentos`)}
        <div style={{ height: 8 }} />
        <div style={subCab}>Fase</div>
        {opt(rapido.fase === "fisico", () => setRapido({ ...rapido, fase: "fisico" }), "Recuento físico", "ATHOS REAL y ATHOS D07, delante del armario")}
        {opt(rapido.fase === "maestro", () => setRapido({ ...rapido, fase: "maestro" }), "Maestro", "Solo MAESTRO, consultando DRAGO Farma")}
        <button style={{ ...btnPrimary, width: "100%", justifyContent: "center", marginTop: 14, padding: 12 }} onClick={() => onEmpezar(grupo, rapido.fase)}>Empezar <ArrowRight size={16} /></button>
      </div></div>
    );
  }

  if (rapido.vista === "resumen") {
    const esMaestro = rapido.fase === "maestro";
    const presente = (r) => esMaestro ? tieneValor(r.maestro) : (tieneValor(r.real) && tieneValor(r.d07));
    const completados = list.filter(presente);
    const pendientes = list.filter((r) => !presente(r));
    const descuadres = list.map((r) => {
      const ok = esMaestro ? (tieneValor(r.d07) && tieneValor(r.maestro)) : (tieneValor(r.real) && tieneValor(r.d07));
      if (!ok) return null;
      const v = esMaestro ? Number(r.d07) - Number(r.maestro) : Number(r.real) - Number(r.d07);
      if (v === 0) return null;
      return { r, v, n: nivelDescuadre(v, medCat(r.codigoV, grupo), config) };
    }).filter(Boolean);
    const tarjeta = (label, valor, tono) => (
      <div style={{ flex: 1, minWidth: 90, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: "12px 10px", textAlign: "center", boxSizing: "border-box" }}>
        <div style={{ fontSize: 24, fontWeight: 600, color: tono }}>{valor}</div>
        <div style={{ fontSize: 12, color: C.sub }}>{label}</div>
      </div>
    );
    return (
      <div style={wrap}><div style={col}>
        <h2 style={{ margin: "0 0 14px", fontSize: 20, color: C.text }}>Resumen</h2>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          {tarjeta("Completados", completados.length, C.green)}
          {tarjeta("Pendientes", pendientes.length, pendientes.length ? C.yellow : C.green)}
          {tarjeta("Descuadres", descuadres.length, descuadres.length ? C.red : C.green)}
        </div>
        {descuadres.length > 0 && (<>
          <div style={subCab}>Descuadres</div>
          {descuadres.map(({ r, v, n }) => (
            <div key={r.codigoV} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", fontSize: 13 }}>
              <span style={{ color: C.text }}>{r.nombre}</span><Badge level={n}>{v > 0 ? "+" : ""}{v}</Badge>
            </div>
          ))}
        </>)}
        {pendientes.length > 0 && (<>
          <div style={{ ...subCab, marginTop: 12 }}>Pendientes</div>
          {pendientes.map((r) => (
            <div key={r.codigoV} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", fontSize: 13 }}>
              <span style={{ color: C.text }}>{r.nombre}</span><span style={{ color: C.sub }}>vacío</span>
            </div>
          ))}
        </>)}
        <div style={{ fontSize: 12.5, color: C.sub, margin: "14px 0" }}>Todo está volcado en el Inventario Semanal. Revisa y pulsa Guardar.</div>
        <button style={{ ...btnPrimary, width: "100%", justifyContent: "center", padding: 12 }} onClick={cerrar}>Volver al inventario</button>
      </div></div>
    );
  }

  // vista "ficha"
  const indice = Math.min(rapido.indice, list.length - 1);
  const med = list[indice];
  const esPrimero = indice === 0, esUltimo = indice === list.length - 1;
  const irResumen = () => setRapido({ ...rapido, vista: "resumen" });
  const siguiente = () => { if (esUltimo) irResumen(); else onNav(indice + 1); };
  const anterior = () => { if (!esPrimero) onNav(indice - 1); };

  return (
    <div style={wrap}><div style={col}>
      {confirmSalir ? (
        <div style={{ background: "#fff", border: `1px solid ${C.border}`, borderRadius: 14, padding: 18, boxSizing: "border-box" }}>
          <div style={{ fontWeight: 600, fontSize: 16, color: C.text, marginBottom: 6 }}>¿Salir ahora?</div>
          <p style={{ fontSize: 13.5, color: C.sub, marginTop: 0 }}>Lo que has rellenado ya está en el Inventario Semanal. Puedes continuar luego.</p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button style={{ ...btnGhost, flex: 1, justifyContent: "center" }} onClick={() => setConfirmSalir(false)}>Seguir contando</button>
            <button style={{ ...btnPrimary, flex: 1, justifyContent: "center" }} onClick={irResumen}>Ver resumen</button>
          </div>
        </div>
      ) : (
        <FichaRapida med={med} fase={rapido.fase} grupo={grupo} indice={indice} total={list.length} config={config}
          estaBloqueado={estaBloqueado} setCampo={setCampo} esPrimero={esPrimero} esUltimo={esUltimo}
          onAnterior={anterior} onSiguiente={siguiente} onSaltar={siguiente} onSalir={() => setConfirmSalir(true)} />
      )}
    </div></div>
  );
}

function FichaRapida({ med, fase, grupo, indice, total, config, estaBloqueado, setCampo, esPrimero, esUltimo, onAnterior, onSiguiente, onSaltar, onSalir }) {
  const realRef = useRef(null), d07Ref = useRef(null), maestroRef = useRef(null);

  // Foco síncrono al primer campo vacío al cambiar de medicamento/fase (§5.3). SIN setTimeout.
  useLayoutEffect(() => {
    if (!med) return;
    let ref = null;
    if (fase === "maestro") { if (!estaBloqueado(med.codigoV, "maestro")) ref = maestroRef; }
    else if (!estaBloqueado(med.codigoV, "real") && !tieneValor(med.real)) ref = realRef;
    else if (!estaBloqueado(med.codigoV, "d07") && !tieneValor(med.d07)) ref = d07Ref;
    else ref = realRef;
    try { if (ref && ref.current) ref.current.focus({ preventScroll: true }); } catch { /* noop */ }
    // eslint-disable-next-line
  }, [indice, fase]);

  if (!med) return null;

  const esMaestro = fase === "maestro";
  const hay = esMaestro ? (tieneValor(med.d07) && tieneValor(med.maestro)) : (tieneValor(med.real) && tieneValor(med.d07));
  const val = esMaestro ? (Number(med.d07) - Number(med.maestro)) : (Number(med.real) - Number(med.d07));
  const niv = hay ? nivelDescuadre(val, medCat(med.codigoV, grupo), config) : "none";
  const descTxt = !hay ? "Se calcula al rellenar" : (val === 0 ? "Cuadra" : (niv === "crit" ? "Descuadre grave" : "Descuadre leve"));
  const descColor = !hay ? C.sub : (val === 0 ? C.green : niv === "crit" ? C.red : niv === "orange" ? C.orange : C.yellow);
  const descBg = !hay ? C.raised : (val === 0 ? C.greenBg : niv === "crit" ? C.redBg : niv === "orange" ? C.orangeBg : C.yellowBg);

  // Evita el blur del input (y que se cierre el teclado) al tocar un botón (§5.3)
  const noBlur = (e) => { if (document.activeElement && document.activeElement.tagName === "INPUT") e.preventDefault(); };

  const campo = (ref, label, pista, campoKey, soloLectura) => {
    const bloq = soloLectura || estaBloqueado(med.codigoV, campoKey);
    return (
      <div style={{ flex: 1, minWidth: 0, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 12, padding: "10px 12px", boxSizing: "border-box" }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{label} {bloq && <Lock size={11} style={{ verticalAlign: -1 }} />}</div>
        <div style={{ fontSize: 11, color: C.sub, marginBottom: 6 }}>{pista}</div>
        <input ref={ref} type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" enterKeyHint="next"
          value={soloLectura ? (tieneValor(med[campoKey]) ? med[campoKey] : "—") : med[campoKey]} readOnly={bloq}
          onChange={(e) => { if (!bloq) setCampo(med.codigoV, campoKey, e.target.value); }}
          onKeyDown={(e) => { if (e.key !== "Enter") return; e.preventDefault(); if (!esMaestro && ref === realRef && d07Ref.current) d07Ref.current.focus({ preventScroll: true }); else onSiguiente(); }}
          style={{ width: "100%", boxSizing: "border-box", padding: "12px 10px", fontSize: 22, textAlign: "center", borderRadius: 10, border: `1px solid ${C.border}`, background: bloq ? C.raised : "#fff", color: bloq ? C.sub : C.text }} />
      </div>
    );
  };

  const navBtn = (label, onClick, opt = {}) => (
    <button disabled={opt.disabled} onPointerDown={noBlur} onClick={onClick} style={{
      flex: 1, justifyContent: "center", padding: "12px 8px", borderRadius: 10, fontWeight: 600, fontSize: 14, cursor: opt.disabled ? "default" : "pointer",
      border: opt.primary ? "none" : `1px solid ${C.border}`, background: opt.primary ? C.accent : "#fff", color: opt.primary ? "#fff" : C.text,
      opacity: opt.disabled ? 0.45 : 1, display: "inline-flex", gap: 6, alignItems: "center",
    }}>{label}</button>
  );

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <button onPointerDown={noBlur} onClick={onSalir} style={{ ...btnGhost, padding: "7px 12px" }}><X size={15} /> Salir</button>
        <div style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: 12, fontWeight: 600, color: C.sub, letterSpacing: 0.3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{grupoTxtCorto(grupo)} · {faseTxt(fase)}</div>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.text, whiteSpace: "nowrap" }}>{indice + 1}/{total}</div>
      </div>
      <div style={{ height: 5, background: "#E5E7EB", borderRadius: 999, overflow: "hidden", marginBottom: 14 }}>
        <div style={{ width: `${((indice + 1) / total) * 100}%`, height: "100%", background: C.accent }} />
      </div>
      <div style={{ fontSize: 21, fontWeight: 600, color: C.text, lineHeight: 1.2 }}>{med.nombre}</div>
      <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: C.sub, marginTop: 3, marginBottom: 14 }}>{med.codigoV}</div>
      <div style={{ display: "flex", gap: 10, marginBottom: 12 }}>
        {esMaestro ? (<>
          {campo(d07Ref, "ATHOS D07", "Valor ya contado", "d07", true)}
          {campo(maestroRef, "MAESTRO", "DRAGO Farma", "maestro")}
        </>) : (<>
          {campo(realRef, "ATHOS REAL", "Recuento físico", "real")}
          {campo(d07Ref, "ATHOS D07", "Pantalla del Athos", "d07")}
        </>)}
      </div>
      <div style={{ background: descBg, color: descColor, borderRadius: 10, padding: "10px 12px", fontSize: 14, fontWeight: 600, display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <span>{esMaestro ? "D07−Maestro" : "Real−D07"}: {descTxt}</span>
        <span>{hay ? (val > 0 ? "+" : "") + val : ""}</span>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        {navBtn(<><ChevronLeft size={15} /> Anterior</>, onAnterior, { disabled: esPrimero })}
        {navBtn("Saltar", onSaltar)}
        {navBtn(esUltimo ? <>Terminar <Check size={15} /></> : <>Siguiente <ChevronRight size={15} /></>, onSiguiente, { primary: true })}
      </div>
    </div>
  );
}

/* ===========================================================================
   2) INVENTARIOS ANTERIORES
=========================================================================== */
// Ficha de SOLO LECTURA de un medicamento, abierta desde Inventarios anteriores (F2).
// No muestra CN (estamos fuera del Registro de Pedidos). Los proveedores se derivan de los
// pedidos ya registrados; no se añade ningún campo nuevo al catálogo ni entrada manual.
function FichaMedicamento({ open, row, med, pedidos, config, onClose }) {
  const proveedores = useMemo(() => {
    if (!row) return [];
    const porProv = {};
    (pedidos || []).forEach((p) => {
      if (extraerCodigoV(p.estupefaciente) !== row.codigoV) return; // el campo guarda "Vxxxxx · NOMBRE"
      const prov = String(p.proveedor || "").trim() || "—";
      const d = toDate(p.fechaPedido);
      const t = d ? d.getTime() : -Infinity;
      if (!porProv[prov] || t > porProv[prov].t) porProv[prov] = { proveedor: prov, t, fecha: p.fechaPedido };
    });
    return Object.values(porProv).sort((a, b) => b.t - a.t); // más reciente primero
  }, [row, pedidos]);

  if (!open || !row) return null;

  const grupoTxt = (med && med.grupo ? med.grupo : row.grupo) === "IV" ? "Intravenoso" : "Oral";
  const max = (med && med.max != null && med.max !== "") ? Number(med.max) : null;
  const min = (med && med.min != null && med.min !== "") ? Number(med.min) : null;
  const sinUmbrales = max == null || min == null || (max === 0 && min === 0);

  const real = Number(row.real || 0), d07 = Number(row.d07 || 0), maestro = Number(row.maestro || 0);
  const dRD = real - d07, dDM = d07 - maestro;
  const cat = medCat(row.codigoV, med && med.grupo ? med.grupo : row.grupo);
  const nRD = nivelDescuadre(dRD, cat, config), nDM = nivelDescuadre(dDM, cat, config);
  const sl = stockLevel(real, med);

  const seccion = { marginBottom: 18 };
  const cab = { fontSize: 12, fontWeight: 600, color: C.sub, marginBottom: 6 };
  const linea = { fontSize: 14, color: C.text };
  const aclara = { fontSize: 12, color: C.sub, marginTop: 2 };

  return (
    <Drawer open={open} title={row.nombre} onClose={onClose}>
      <div style={seccion}>
        <div style={cab}>Identificación</div>
        <div style={linea}><span style={{ fontFamily: FONT_MONO }}>{row.codigoV}</span> · {grupoTxt}</div>
      </div>
      <div style={seccion}>
        <div style={cab}>Umbrales de pedido</div>
        {sinUmbrales ? (
          <div style={linea}>Sin umbrales definidos</div>
        ) : (<>
          <div style={{ marginBottom: 10 }}>
            <div style={linea}><b>Umbral de pedido a laboratorio:</b> {max}</div>
            <div style={aclara}>Por debajo de este stock, pedir a laboratorio (Seflogic®).</div>
          </div>
          <div>
            <div style={linea}><b>Umbral de pedido urgente a COFARTE:</b> {min}</div>
            <div style={aclara}>Por debajo de este stock, pedido urgente a cooperativa.</div>
          </div>
        </>)}
      </div>
      <div style={seccion}>
        <div style={cab}>Proveedores</div>
        {proveedores.length === 0 ? (
          <div style={{ ...linea, color: C.sub }}>Sin pedidos registrados para este medicamento.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {proveedores.map((p) => (
              <div key={p.proveedor} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14 }}>
                <span style={{ color: C.text, fontWeight: 600 }}>{p.proveedor}</span>
                <span style={{ color: C.sub }}>último pedido: {fmtDate(p.fecha)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div style={seccion}>
        <div style={cab}>Situación en este inventario ({fmtDate(row.fecha)})</div>
        <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 10 }}>
          <div><div style={aclara}>ATHOS REAL</div><div style={{ ...linea, fontWeight: 600 }}>{real}</div></div>
          <div><div style={aclara}>D07</div><div style={{ ...linea, fontWeight: 600 }}>{d07}</div></div>
          <div><div style={aclara}>MAESTRO</div><div style={{ ...linea, fontWeight: 600 }}>{maestro}</div></div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 13, color: C.sub }}>Real−D07:</span><Badge level={nRD}>{dRD > 0 ? "+" : ""}{dRD}</Badge>
          <span style={{ fontSize: 13, color: C.sub, marginLeft: 8 }}>D07−Maestro:</span><Badge level={nDM}>{dDM > 0 ? "+" : ""}{dDM}</Badge>
        </div>
        <div><span style={{ fontSize: 13, color: C.sub }}>Nivel de stock: </span>{sl ? <Badge level={sl.level}>{sl.txt}</Badge> : <span style={{ fontSize: 13, color: C.text }}>—</span>}</div>
      </div>
    </Drawer>
  );
}

// Títulos de grupo para la lista «Cómo cuadrar» (F19)
const TITULO_TIPO = { meter: "Meter en el SADE", sacar: "Sacar del SADE", disp: "Dispensación en Maestro", dev: "Devolución en Maestro" };

// Contenido del popover de un descuadre (F19). D07 es la referencia.
function ContenidoCuadre({ fila, columna, onToggle }) {
  const a = accionesCuadre([fila]).find((x) => x.columna === columna);
  if (!a) return <div style={{ fontSize: 13, color: C.sub }}>Sin descuadre que corregir.</div>;
  const campo = columna === "rd" ? "cuadreHechoRD" : "cuadreHechoDM";
  const hecho = !!fila[campo];
  const sistema = columna === "rd" ? "Real−D07 · armario SADE" : "D07−Maestro · DRAGO Farma";
  const nums = columna === "rd" ? [["REAL", fila.real], ["D07", fila.d07]] : [["D07", fila.d07], ["MAESTRO", fila.maestro]];
  const explica = a.tipo === "meter" ? "El armario físico tiene menos unidades que D07: añádelas al SADE."
    : a.tipo === "sacar" ? "El armario físico tiene más unidades que D07: retíralas del SADE."
    : a.tipo === "disp" ? "Maestro (DRAGO) tiene más que D07: haz una dispensación para igualarlo."
    : "Maestro (DRAGO) tiene menos que D07: haz una devolución para igualarlo.";
  return (
    <div>
      <PopHeader titulo={fila.nombre} sub={sistema} />
      <div style={{ fontSize: 16, fontWeight: 600, color: C.accent, lineHeight: 1.3 }}>{fraseAccion(a)}</div>
      <div style={{ fontSize: 12, color: C.sub, marginTop: 4, lineHeight: 1.45 }}>{explica}</div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        {nums.map(([et, v]) => (
          <div key={et} style={{ flex: 1, border: `1px solid ${C.border}`, borderRadius: 8, padding: "6px 10px" }}>
            <div style={{ fontSize: 11, color: C.sub }}>{et}</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{v}</div>
          </div>
        ))}
      </div>
      {a.grande && <PopAviso tono="yellow"><b>Descuadre grande:</b> revisa el origen antes de corregir (entrada mal registrada o movimiento que falta).</PopAviso>}
      <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 12, paddingTop: 12, borderTop: `1px solid ${C.border}`, fontWeight: 600, cursor: "pointer" }}>
        <input type="checkbox" checked={hecho} onChange={(e) => onToggle(fila, campo, e.target.checked)} style={{ width: 16, height: 16, accentColor: C.accent, margin: 0 }} /> Hecho <span style={{ fontWeight: 400, color: C.sub, fontSize: 12 }}>· solo en este inventario</span>
      </label>
    </div>
  );
}

function InventariosAnteriores({ inventarios, config, medByV, pedidos, onEdit, onCrearIncidencia, onCompletar, onToggleCuadre, onIrAPedidos }) {
  const [grupo, setGrupo] = useState("ORAL");
  const fechas = useMemo(() => [...new Set(inventarios.filter((r) => r.grupo === grupo).map((r) => r.fecha))].sort().reverse(), [inventarios, grupo]);
  const [sel, setSel] = useState(fechas[0] || "");
  const [editando, setEditando] = useState(false);
  const [draft, setDraft] = useState({});
  const [saving, setSaving] = useState(false);
  const [ficha, setFicha] = useState(null); // fila cuyo medicamento se muestra en la ficha (F11)
  const nombreBtn = { background: "none", border: "none", padding: 0, margin: 0, font: "inherit", color: C.text, cursor: "pointer", textAlign: "left", textDecoration: "none" };
  useEffect(() => { if (!fechas.includes(sel)) setSel(fechas[0] || ""); }, [fechas, sel]); // al cambiar de grupo, si la fecha ya no existe en ese grupo, salta a la más reciente
  useEffect(() => { setEditando(false); setDraft({}); setVerCuadre(false); }, [sel, grupo]); // salir de edición/cuadre al cambiar de fecha/grupo

  const filas = inventarios.filter((r) => r.fecha === sel && r.grupo === grupo);
  const descPorFecha = (f) => inventarios.filter((r) => r.fecha === f && r.grupo === grupo && hayDescuadre(r)).length;
  const medsG = Object.values(medByV || {}).filter((m) => m.grupo === grupo);
  const estadoSel = filas.length ? estadoInventario(filas, medsG) : null;

  // F18 (ampliado) — pedidos «en curso» a la FECHA DE ESTE INVENTARIO, por Código V. Solo lectura.
  const enCursoPorV = useMemo(() => {
    const m = {};
    if (!sel) return m;
    filas.forEach((r) => { if (r.codigoV && !m[r.codigoV]) m[r.codigoV] = pedidosEnCursoA(r.codigoV, pedidos, sel, { extraerCodigoV, toDate }); });
    return m;
    // eslint-disable-next-line
  }, [pedidos, sel, grupo, inventarios]);

  // F19 — movimientos para cuadrar este inventario (solo en lectura, no en edición)
  const [verCuadre, setVerCuadre] = useState(false);
  const campoCuadre = (columna) => (columna === "rd" ? "cuadreHechoRD" : "cuadreHechoDM");
  const accionesCuad = editando ? [] : accionesCuadre(filas);
  const resumenCuad = resumenCuadre(accionesCuad, (a) => {
    const f = filas.find((x) => x.codigoV === a.codigoV);
    return !!(f && f[campoCuadre(a.columna)]);
  });

  const val = (r, campo) => (editando && draft[r.id] != null ? draft[r.id][campo] : r[campo]); // valor efectivo (borrador si se edita)
  const setCampo = (id, campo, v) => setDraft((prev) => ({ ...prev, [id]: { ...prev[id], [campo]: soloEnteroNoNeg(v) } }));

  const empezarEdicion = () => { setDraft(Object.fromEntries(filas.map((r) => [r.id, { real: r.real, d07: r.d07, maestro: r.maestro }]))); setEditando(true); };
  const cancelar = () => { setEditando(false); setDraft({}); };
  const guardar = async () => {
    setSaving(true);
    const keep = (v) => tieneValor(v) ? Number(v) : ""; // vacío ≠ 0
    const rows = filas.map((r) => {
      const real = keep(val(r, "real")), d07 = keep(val(r, "d07")), maestro = keep(val(r, "maestro"));
      return { ...r, real, d07, maestro,
        descRealD07: (real !== "" && d07 !== "") ? real - d07 : "",
        descD07Maestro: (d07 !== "" && maestro !== "") ? d07 - maestro : "" };
    });
    await onEdit(rows);
    setSaving(false); setEditando(false); setDraft({});
  };

  // #4: abre el formulario de Incidencias ya rellenado con el descuadre elegido (ATHOS o DRAGO)
  const incidenciaDesde = (r, etiqueta, sistema, valor) => onCrearIncidencia({
    tipo: "Cantidad incorrecta",
    medicamento: `${r.codigoV} · ${r.nombre}`,
    sistema, cantidad: Math.abs(valor),
    fechaHora: String(r.fecha || "").slice(0, 10) + "T00:00",
    movimiento: `Inventario ${fmtDate(r.fecha)}: REAL ${r.real} · D07 ${r.d07} · MAESTRO ${r.maestro}`,
    descripcion: `Descuadre en el inventario del ${fmtDate(r.fecha)} — ${etiqueta}: ${valor > 0 ? "+" : ""}${valor} uds (${r.codigoV} · ${r.nombre}).`,
  });

  return (
    <div>
      <SectionTitle title="Inventarios anteriores" desc="Consulta, edición de recuentos y reposición de inventarios guardados."
        right={<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <GroupToggle value={grupo} onChange={setGrupo} />
          {estadoSel && <Badge level={nivelEstado(estadoSel)}>{estadoSel}</Badge>}
          {estadoSel && estadoSel !== "Completo" && onCompletar && !editando && (
            <button style={btnPrimary} onClick={() => onCompletar(sel, grupo)}><Smartphone size={15} /> Completar</button>
          )}
          {filas.length > 0 && (editando ? (<>
            <button style={btnGhost} onClick={cancelar} disabled={saving}>Cancelar</button>
            <button style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }} disabled={saving} onClick={guardar}><Save size={15} /> {saving ? "Guardando…" : "Guardar cambios"}</button>
          </>) : (
            <button style={btnGhost} onClick={empezarEdicion}><Pencil size={15} /> Editar recuentos</button>
          ))}
        </div>} />
      {fechas.length === 0 ? (
        <Card><Empty icon={<History size={26} />} text="Aún no hay inventarios guardados. Registra uno en «Inventario semanal»." /></Card>
      ) : (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <Card style={{ width: 260, alignSelf: "flex-start" }}>
            <div style={{ fontWeight: 600, marginBottom: 10, color: C.text }}>Fechas</div>
            {fechas.map((f) => {
              const n = descPorFecha(f);
              return (
                <button key={f} onClick={() => setSel(f)} style={{
                  width: "100%", textAlign: "left", padding: "10px 12px", borderRadius: 10, marginBottom: 6, cursor: "pointer",
                  border: `1px solid ${sel === f ? C.accent : C.border}`, background: sel === f ? C.accentTint : "#fff",
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                }}>
                  <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{fmtStamp(f)}</span>
                  {n > 0 ? <Badge level={n > 3 ? "crit" : "warn"}>{n} descuadres</Badge> : <Badge level="ok">OK</Badge>}
                </button>
              );
            })}
          </Card>
          <Card style={{ flex: 1, minWidth: 520, padding: 0, overflow: "hidden", alignSelf: "flex-start" }}>
            {editando && <div style={{ padding: "10px 16px", background: C.accentTint, fontSize: 12, color: C.accent, fontWeight: 600 }}>Editando recuentos del {fmtDate(sel)} · {grupo === "ORAL" ? "Orales" : "Intravenosos"} — los descuadres se recalculan solos.</div>}
            {!editando && filas.length > 0 && (accionesCuad.length === 0 ? (
              <div style={{ padding: "10px 16px", fontSize: 13, color: C.green, fontWeight: 600, display: "flex", gap: 6, alignItems: "center", borderBottom: `1px solid ${C.border}` }}><CheckCircle2 size={15} /> Este inventario está cuadrado</div>
            ) : (
              <div style={{ padding: "10px 16px", borderBottom: `1px solid ${C.border}` }}>
                <button style={btnGhost} onClick={() => setVerCuadre((v) => !v)}><ClipboardCheck size={15} /> Cómo cuadrar este inventario {verCuadre ? "▾" : "▸"}</button>
                {verCuadre && (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{resumenCuad.total} movimiento{resumenCuad.total === 1 ? "" : "s"} en {resumenCuad.estupefacientes} estupefaciente{resumenCuad.estupefacientes === 1 ? "" : "s"} · {resumenCuad.total - resumenCuad.hechos} pendientes</div>
                    <div style={{ height: 6, background: C.border, borderRadius: 999, margin: "6px 0 12px", overflow: "hidden" }}>
                      <div style={{ width: `${resumenCuad.total ? Math.round((resumenCuad.hechos / resumenCuad.total) * 100) : 0}%`, height: "100%", background: C.green }} />
                    </div>
                    {ORDEN_TIPO.filter((t) => resumenCuad.porTipo[t].length).map((t) => (
                      <div key={t} style={{ marginBottom: 10 }}>
                        <div style={{ fontSize: 12, fontWeight: 600, color: C.sub, marginBottom: 2 }}>{TITULO_TIPO[t]} ({resumenCuad.porTipo[t].length})</div>
                        {resumenCuad.porTipo[t].map((a) => {
                          const f = filas.find((x) => x.codigoV === a.codigoV);
                          return (
                            <label key={a.codigoV + a.columna} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0", fontSize: 13, cursor: "pointer" }}>
                              <input type="checkbox" checked={!!a.hecho} onChange={(e) => f && onToggleCuadre(f, campoCuadre(a.columna), e.target.checked)} />
                              <span style={{ textDecoration: a.hecho ? "line-through" : "none", color: a.hecho ? C.sub : C.text }}><b>{a.n}</b> · {a.nombre}{a.grande ? " ⚠" : ""}</span>
                            </label>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 860 }}>
                <thead><tr>
                  <th style={th}>Código V</th><th style={th}>Medicamento</th><th style={th}>REAL</th><th style={th}>D07</th><th style={th}>MAESTRO</th><th style={th}>Real−D07</th><th style={th}>D07−Maestro</th><th style={th}>¿Pedir?</th>{!editando && <th style={th}>Incidencia</th>}
                </tr></thead>
                <tbody>
                  {filas.length === 0 && <tr><td colSpan={editando ? 8 : 9} style={{ ...td, textAlign: "center", color: C.sub }}>Sin datos para esta fecha y grupo.</td></tr>}
                  {filas.map((r) => {
                    const vReal = val(r, "real"), vD07 = val(r, "d07"), vMaestro = val(r, "maestro");
                    const hayRD = tieneValor(vReal) && tieneValor(vD07), hayDM = tieneValor(vD07) && tieneValor(vMaestro);
                    const dRD = hayRD ? Number(vReal) - Number(vD07) : null, dDM = hayDM ? Number(vD07) - Number(vMaestro) : null;
                    const cat = medCat(r.codigoV, r.grupo);
                    const nRD = hayRD ? nivelDescuadre(dRD, cat, config) : "none", nDM = hayDM ? nivelDescuadre(dDM, cat, config) : "none";
                    const lvl = nivelPeor(nRD, nDM); // prevalece el color de mayor gravedad
                    const sl = tieneValor(vReal) ? stockLevel(Number(vReal), medByV[r.codigoV]) : null;
                    const badgeCuadre = (hay, d, nivel, columna) => {
                      if (!hay) return "—";
                      const b = <Badge level={nivel}>{d > 0 ? "+" : ""}{d}</Badge>;
                      if (editando || d === 0 || !onToggleCuadre) return b;
                      return (
                        <Popover ariaLabel={`Cómo cuadrar ${r.nombre}`} triggerTitle="Cómo cuadrar este descuadre"
                          triggerStyle={{ background: "none", border: "none", padding: 0, cursor: "pointer" }} triggerContent={b}>
                          <ContenidoCuadre fila={r} columna={columna} onToggle={onToggleCuadre} />
                        </Popover>
                      );
                    };
                    return (
                      <tr key={r.id} style={{ background: rowBg[lvl] }}>
                        <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{r.codigoV}</td>
                        <td style={{ ...td, minWidth: 200 }}>
                          <button type="button" onClick={() => setFicha(r)} title="Ver ficha del medicamento" style={nombreBtn}
                            onMouseEnter={(e) => (e.currentTarget.style.textDecoration = "underline")}
                            onMouseLeave={(e) => (e.currentTarget.style.textDecoration = "none")}>{r.nombre}</button>
                        </td>
                        {editando ? (<>
                          <td style={td}><input value={val(r, "real")} onChange={(e) => setCampo(r.id, "real", e.target.value)} style={miniInput} /></td>
                          <td style={td}><input value={val(r, "d07")} onChange={(e) => setCampo(r.id, "d07", e.target.value)} style={miniInput} /></td>
                          <td style={td}><input value={val(r, "maestro")} onChange={(e) => setCampo(r.id, "maestro", e.target.value)} style={miniInput} /></td>
                        </>) : (<>
                          <td style={td}>{r.real}</td><td style={td}>{r.d07}</td><td style={td}>{r.maestro}</td>
                        </>)}
                        <td style={td}>{badgeCuadre(hayRD, dRD, nRD, "rd")}</td>
                        <td style={td}>{badgeCuadre(hayDM, dDM, nDM, "dm")}</td>
                        <td style={td}>{(() => {
                          if (!sl) return "—";
                          const ec = enCursoPorV[r.codigoV] || [];
                          const res = resumenPedidoEnCurso(ec, sel, sl.level);
                          const alerta = sl.level === "warn" || sl.level === "crit";
                          return (
                            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                              <Badge level={sl.level}>{sl.txt}</Badge>
                              {!editando && alerta && res.n > 0 && (
                                <Popover ariaLabel={`Pedido en curso de ${r.nombre}`} triggerTitle="Ver pedido en curso"
                                  triggerStyle={chipPedidoStyle(res.retrasado)}
                                  triggerContent={<><Truck size={12} /> {textoChipPedido(res)}</>}>
                                  <ContenidoPedidoEnCurso nombre={r.nombre} codigoV={r.codigoV} fechaRef={sel} lista={ec} resumen={res} nivel={sl.level} onIr={onIrAPedidos} />
                                </Popover>
                              )}
                            </div>
                          );
                        })()}</td>
                        {!editando && <td style={td}>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {hayRD && dRD !== 0 && <button style={microBtn} onClick={() => incidenciaDesde(r, "Real−D07", "ATHOS SADE", dRD)}><AlertTriangle size={12} /> Real−D07</button>}
                            {hayDM && dDM !== 0 && <button style={microBtn} onClick={() => incidenciaDesde(r, "D07−Maestro", "DRAGO Farma", dDM)}><AlertTriangle size={12} /> D07−Maestro</button>}
                            {(!hayRD || dRD === 0) && (!hayDM || dDM === 0) && <span style={{ color: C.sub, fontSize: 12 }}>—</span>}
                          </div>
                        </td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
      <FichaMedicamento open={!!ficha} row={ficha} med={ficha ? medByV[ficha.codigoV] : null} pedidos={pedidos} config={config} onClose={() => setFicha(null)} />
    </div>
  );
}

/* ===========================================================================
   3) DETECTOR DE ALERTAS
   Lector robusto (multi-hoja + cabecera real) · Código V desde su columna ·
   cruce tolerante por huella (Código V + cantidad + cantidad final) ·
   orden intradía por secuencia de filas del Histórico · diagnóstico visible.
=========================================================================== */

// Busca una cabecera que contenga alguno de los términos (y ninguno de los excluidos)
function findCol(obj, includeAny, excludeAny) {
  excludeAny = excludeAny || [];
  for (const k of Object.keys(obj)) {
    const lk = String(k).toLowerCase();
    if (includeAny.some((t) => lk.includes(t)) && !excludeAny.some((t) => lk.includes(t))) return obj[k];
  }
  return "";
}

// Localiza la fila de cabeceras aunque haya títulos o el filtro de búsqueda encima
function detectHeaderRow(aoa) {
  const tokens = ["fecha", "cantidad", "tipo", "medicamento", "estupefac", "vale", "dispensador", "usuario", "denominaci", "codigo", "código", "suma"];
  const top = Math.min(aoa.length, 20);
  for (let i = 0; i < top; i++) {
    const row = (aoa[i] || []).map((c) => String(c).toLowerCase());
    const hits = tokens.filter((t) => row.some((c) => c.includes(t))).length;
    if (hits >= 3) return i;
  }
  return 0;
}

// Convierte una hoja en objetos usando la cabecera detectada
function sheetToObjects(ws) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true });
  if (!aoa.length) return [];
  const hr = detectHeaderRow(aoa);
  const headers = (aoa[hr] || []).map((h) => String(h).trim());
  const out = [];
  for (let i = hr + 1; i < aoa.length; i++) {
    const r = aoa[i] || [];
    if (r.every((c) => c === "" || c == null)) continue;
    const o = {};
    headers.forEach((h, idx) => { if (h) o[h] = r[idx]; });
    out.push(o);
  }
  return out;
}

// Lee el .xlsx quedándose con la pestaña que tenga más filas. cellDates:false para
// conservar el serial de fecha con sus decimales (ahí vive la hora).
function readWorkbookSmart(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array", cellDates: false });
        let best = [], bestName = "";
        wb.SheetNames.forEach((name) => {
          const objs = sheetToObjects(wb.Sheets[name]);
          if (objs.length > best.length) { best = objs; bestName = name; }
        });
        resolve({ rows: best, sheet: bestName });
      } catch (err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function dayStr(d) { return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : ""; }

function normalizeRow(raw, origen, idx) {
  const fechaRaw = findCol(raw, ["fecha"]);
  let fecha = null, hasTime = false;
  if (typeof fechaRaw === "number") { fecha = excelSerialToDate(fechaRaw); hasTime = (fechaRaw % 1) !== 0; }
  else if (fechaRaw) { const d = new Date(fechaRaw); if (!isNaN(d.getTime())) { fecha = d; hasTime = (d.getHours() + d.getMinutes()) > 0; } }

  // Código V: primero de su columna propia (Histórico: "Medicamento Código"), si no del nombre (Libro)
  const codCol = findCol(raw, ["codigo", "código"]);
  const medNombre = findCol(raw, ["denominaci", "estupefac", "medicamento"], ["codigo", "código"]);
  const codigoV = extraerCodigoV(codCol) || extraerCodigoV(medNombre) || "";

  const cantidad = Number(findCol(raw, ["cantidad"], ["final", "dispensador"])) || 0;
  const cfRaw = findCol(raw, ["cantidad final"], ["dispensador"]); // global, presente en ambos archivos
  const cantFinal = cfRaw === "" ? null : (Number(cfRaw) || 0);
  const tipo = String(findCol(raw, ["tipo"]) || findCol(raw, ["descripcion", "descripción"]) || "").trim();

  return {
    id: uid(), origen, idx,
    codigoV,
    medicamento: String(medNombre || "").trim(),
    fecha, hasTime, day: dayStr(fecha), fechaTxt: fecha ? fmtDateTime(fecha) : "",
    tipo,
    medico: String(findCol(raw, ["medico", "médico", "facultativo", "prescriptor"], ["paciente"]) || "").trim(),
    usuario: String(findCol(raw, ["usuario"]) || "").trim(),
    vale: String(findCol(raw, ["vale"]) || "").trim(),
    nota: String(findCol(raw, ["nota", "observ"]) || "").trim(),
    unidad: String(findCol(raw, ["unidad de enfermer", "servicio"]) || "").trim(),
    cantidad, cantFinal,
    destino: String(findCol(raw, ["proveedor", "descripcion", "descripción", "nota"]) || ""),
  };
}

// Fusiona una fila del Libro con su pareja del Histórico. El Histórico manda en el
// orden cronológico intradía (seqBase) y en usuario; el Libro aporta vale/nota.
function mergeLH(l, h) {
  return {
    ...l, ...h, id: l.id, cruce: "ambos", seqBase: h.idx,
    codigoV: l.codigoV || h.codigoV,
    medicamento: l.medicamento || h.medicamento,
    tipo: l.tipo || h.tipo,
    vale: l.vale || h.vale,
    nota: l.nota || h.nota,
    medico: h.medico || l.medico,
    usuario: h.usuario || l.usuario,
    cantidad: l.cantidad || h.cantidad,
    cantFinal: l.cantFinal != null ? l.cantFinal : h.cantFinal,
    hasTime: l.hasTime || h.hasTime,
    day: l.day || h.day,
    fecha: l.hasTime ? l.fecha : (h.hasTime ? h.fecha : l.fecha),
    fechaTxt: l.hasTime ? l.fechaTxt : (h.hasTime ? h.fechaTxt : (l.fechaTxt || h.fechaTxt)),
  };
}

function esTipo(row, kw) { return row.tipo.toLowerCase().includes(kw); }

// Proximidad: por minutos si ambos tienen hora; por adyacencia de secuencia (mismo día) si no
function proximos(a, b, mins, seqWin) {
  if (!a.day || !b.day || a.day !== b.day) return false;
  if (a.hasTime && b.hasTime && a.fecha && b.fecha) return Math.abs(a.fecha - b.fecha) <= mins * 60000;
  return Math.abs(a.seq - b.seq) <= (seqWin || 3);
}

function analizarMovimientos(rows) {
  const KW = ["error", "subsanaci", "anulad", "compensaci", "falso", "falsa"];
  // Orden temporal: día + (hora real si existe; si no, la secuencia de origen)
  const sorted = [...rows].sort((a, b) => {
    const da = a.day || "", db = b.day || "";
    if (da !== db) return da < db ? -1 : 1;
    if (a.hasTime && b.hasTime && a.fecha && b.fecha) return a.fecha - b.fecha;
    return (a.seqBase || 0) - (b.seqBase || 0);
  });
  sorted.forEach((r, i) => { r.seq = i; });

  const byV = {};
  sorted.forEach((r) => { (byV[r.codigoV] = byV[r.codigoV] || []).push(r); });

  // Vale duplicado entre medicamentos (E06), ignorando vales de reposición / entradas sin vale oficial
  const valeMap = {};
  sorted.forEach((r) => { if (r.vale && !/^(repo|intercambio|pr[eé]stamo|metadona|nombre)/i.test(r.vale)) (valeMap[r.vale] = valeMap[r.vale] || new Set()).add(r.codigoV); });
  const valesMulti = new Set(Object.entries(valeMap).filter(([, s]) => s.size > 1).map(([v]) => v));

  return sorted.map((r) => {
    const flags = [];
    if (r.cantidad === 0) flags.push("E05");
    if (r.cantFinal != null && r.cantFinal < 0) flags.push("E08");
    if (r.vale && valesMulti.has(r.vale)) flags.push("E06");
    const low = (r.nota + " " + r.tipo).toLowerCase();
    if (KW.some((k) => low.includes(k))) flags.push("E07");
    if (esTipo(r, "carga")) flags.push("E01");
    if (esTipo(r, "descarga")) flags.push("E02");
    if (esTipo(r, "carga") && r.cantFinal != null) {
      const arr = byV[r.codigoV]; const idx = arr.indexOf(r);
      if (idx > 0 && arr[idx - 1].cantFinal === r.cantFinal) flags.push("E09");
    }
    if (esTipo(r, "dispensaci")) {
      if (sorted.some((o) => o !== r && esTipo(o, "devoluci") && proximos(r, o, 60, 3))) flags.push("E03");
    }
    if (esTipo(r, "devoluci")) {
      const arr = byV[r.codigoV] || [];
      const ok = arr.some((o) => o !== r && esTipo(o, "dispensaci") && proximos(r, o, 48 * 60, 10) && Math.abs(o.cantidad - r.cantidad) <= Math.max(1, r.cantidad * 0.5));
      if (!ok) flags.push("E04");
    }
    if (esTipo(r, "dispensaci") && /99000000|rotura/i.test(r.destino + r.medicamento + r.nota)) {
      const arr = byV[r.codigoV] || [];
      const par = arr.find((o) => o !== r && esTipo(o, "devoluci") && proximos(r, o, 120, 4));
      if (!par) flags.push("E10"); else if (par.cantidad !== r.cantidad) flags.push("E11");
    }
    if (/caduc/i.test(low + r.medicamento) && !/99999944/.test(r.destino)) flags.push("E12");

    const nivel = flags.some((f) => ERROR_CATALOG[f] && ERROR_CATALOG[f].nivel === "crit") ? "crit" : (flags.length ? "warn" : "none");
    return { ...r, flags, nivel };
  });
}

function DetectorAlertas({ onResumen, onGuardarCruce, sheetsConnected, onNombrePaciente, medByV, archivos }) {
  const [libro, setLibro] = useState((archivos && archivos.libro) || null);
  const [historico, setHistorico] = useState((archivos && archivos.historico) || null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [resultado, setResultado] = useState(null);
  const [diag, setDiag] = useState(null);
  const [procesando, setProcesando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [error, setError] = useState("");
  const [soloAlertas, setSoloAlertas] = useState(false);
  const [grupoF, setGrupoF] = useState("TODOS"); // filtro de presentación: TODOS | ORAL | IV (F12)

  const guardarEnSheets = async () => {
    if (!resultado || !onGuardarCruce) return;
    setGuardando(true);
    const intervalo = desde || hasta ? `${desde || "?"} → ${hasta || "?"}` : "";
    const rows = resultado.map((r) => ({
      id: uid(),
      medicamento: r.medicamento,
      codigoV: r.codigoV,
      fecha: r.fechaTxt || r.day || "",
      tipo: r.tipo,
      medico: r.medico || "",
      cantidad: r.cantidad,
      cantFinal: r.cantFinal ?? "",
      usuario: r.usuario || "",
      alertas: r.flags.join(" "),
      nivel: r.nivel,
      grupo: r.grupo,
      intervalo,
    }));
    await onGuardarCruce(rows);
    setGuardando(false); setGuardado(true);
  };

  const onDrop = (setter) => (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) setter(f); };

  const procesar = async () => {
    setError(""); setProcesando(true); setGuardado(false);
    try {
      const [L, H] = await Promise.all([
        libro ? readWorkbookSmart(libro) : { rows: [], sheet: "" },
        historico ? readWorkbookSmart(historico) : { rows: [], sheet: "" },
      ]);
      const rowsL = L.rows.map((r, i) => normalizeRow(r, "Libro", i));
      const rowsH = H.rows.map((r, i) => normalizeRow(r, "Histórico", i));

      // Aviso de privacidad: posible nombre de paciente en notas -> se avisa y no se usa
      const posibleNombre = [...rowsL, ...rowsH].some((r) => /\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+/.test(r.nota));
      if (posibleNombre && onNombrePaciente) onNombrePaciente();

      // Cruce tolerante — Paso 1: huella fuerte (Código V | cantidad | cantidad final global)
      const fp = (r) => `${r.codigoV}|${r.cantidad}|${r.cantFinal}`;
      const poolH = new Map();
      rowsH.forEach((r) => { const k = fp(r); (poolH.get(k) || poolH.set(k, []).get(k)).push(r); });
      const unified = [];
      const usadosH = new Set();
      const restoL = [];
      rowsL.forEach((r) => {
        const arr = poolH.get(fp(r));
        const h = arr && arr.find((x) => !usadosH.has(x.id));
        if (h) { usadosH.add(h.id); unified.push(mergeLH(r, h)); } else restoL.push(r);
      });
      // Paso 2: huella débil (Código V | cantidad | día) para lo no casado
      const poolH2 = new Map();
      rowsH.forEach((r) => { if (!usadosH.has(r.id)) { const k = `${r.codigoV}|${r.cantidad}|${r.day}`; (poolH2.get(k) || poolH2.set(k, []).get(k)).push(r); } });
      restoL.forEach((r) => {
        const arr = poolH2.get(`${r.codigoV}|${r.cantidad}|${r.day}`);
        const h = arr && arr.find((x) => !usadosH.has(x.id));
        if (h) { usadosH.add(h.id); unified.push(mergeLH(r, h)); }
        else unified.push({ ...r, cruce: "solo Libro", seqBase: r.idx });
      });
      rowsH.forEach((r) => { if (!usadosH.has(r.id)) unified.push({ ...r, cruce: "solo Histórico", seqBase: r.idx }); });

      // El análisis (E01–E12) corre SIEMPRE sobre el conjunto completo. El grupo se resuelve
      // después, solo para presentar/filtrar; nunca se filtra antes de analizar (E03/E06 cruzan
      // medicamentos y grupos entre sí).
      const analizados = analizarMovimientos(unified).map((r) => ({ ...r, grupo: grupoDeCodigoV(medByV, r.codigoV) }));
      setResultado(analizados);
      setDiag({ libro: rowsL.length, historico: rowsH.length, cruzadas: unified.filter((u) => u.cruce === "ambos").length, hojaL: L.sheet, hojaH: H.sheet });

      // Aviso ligero en Inicio: solo el recuento del último análisis (sin volcar la lista)
      const nc = analizados.filter((r) => r.nivel === "crit").length;
      const nw = analizados.filter((r) => r.nivel === "warn").length;
      if (onResumen) onResumen({ criticas: nc, vigilar: nw, fecha: Date.now() });
    } catch (err) { setError("No se pudieron procesar los archivos: " + err.message); }
    setProcesando(false);
  };

  // Pipeline de presentación: resultado -> filtro de grupo -> filtro solo-alertas -> vista.
  // Las filas SIN_CLASIFICAR nunca se ocultan (trazabilidad): salen en cualquier selección.
  const grupoFiltrado = resultado ? resultado.filter((r) => grupoF === "TODOS" || r.grupo === "SIN_CLASIFICAR" || r.grupo === grupoF) : [];
  const vista = soloAlertas ? grupoFiltrado.filter((r) => r.flags.length) : grupoFiltrado;
  const nCrit = vista.filter((r) => r.nivel === "crit").length;        // vista filtrada
  const nWarn = vista.filter((r) => r.nivel === "warn").length;        // vista filtrada
  const nCritTot = resultado ? resultado.filter((r) => r.nivel === "crit").length : 0; // global
  const nWarnTot = resultado ? resultado.filter((r) => r.nivel === "warn").length : 0; // global
  const nSinClasif = resultado ? resultado.filter((r) => r.grupo === "SIN_CLASIFICAR").length : 0;

  // Ordenación de columnas (F13) vía el mismo helper que Pedidos. Se aplica DESPUÉS de los
  // filtros (pipeline: resultado -> grupo -> solo-alertas -> ORDENACIÓN -> render). El orden por
  // defecto (sort.key === null) es el cronológico del análisis (campo r.seq). La fecha se ordena
  // por r.seq —día + hora real si existe, si no la secuencia de origen—, nunca por la cadena.
  const sortValDet = (r, key) => {
    switch (key) {
      case "medicamento": return String(r.medicamento || "").toLowerCase();
      case "codigoV": return r.codigoV ? String(r.codigoV) : null;               // vacíos al final
      case "fecha": return r.seq;                                                 // cronológico real
      case "tipo": return String(r.tipo || "").toLowerCase();
      case "cantidad": return Number(r.cantidad) || 0;
      case "cantFinal": return r.cantFinal == null ? null : Number(r.cantFinal);  // nulls al final
      case "usuario": return String(r.usuario || "").toLowerCase();
      case "alertas": return (ORDEN_NIVEL[r.nivel] || 0) * 100 + r.flags.length;  // gravedad, luego nº de códigos
      default: return String(r[key] || "").toLowerCase();
    }
  };
  const { sorted: vistaOrdenada, sort: sortDet, toggle: toggleSortDet, reset: resetSortDet } = useSortableTable(vista, sortValDet);

  return (
    <div>
      <SectionTitle title="Detector de alertas" desc="Cruza el Libro de Estupefacientes con el Histórico del SADE y detecta movimientos sospechosos (E01–E12)." />
      {!resultado && (
        <Card>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {[["Libro de Estupefacientes", libro, setLibro], ["Histórico del SADE", historico, setHistorico]].map(([tit, val, set]) => (
              <div key={tit} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(set)} style={{
                flex: 1, minWidth: 260, border: `2px dashed ${val ? C.accent : C.border}`, borderRadius: 14, padding: 26, textAlign: "center", background: val ? C.accentTint : "#FAFBFF",
              }}>
                <FileSpreadsheet size={30} color={val ? C.accent : C.sub} />
                <div style={{ fontWeight: 600, marginTop: 8, color: C.text }}>{tit}</div>
                {val ? <div style={{ color: C.accent, fontSize: 13, marginTop: 6 }}>{val.name}</div>
                  : <div style={{ color: C.sub, fontSize: 13, marginTop: 6 }}>Arrastra el .xlsx aquí o selecciónalo</div>}
                <label style={{ ...btnGhost, marginTop: 12, cursor: "pointer", display: "inline-flex" }}>
                  <Upload size={15} /> Elegir archivo
                  <input type="file" accept=".xlsx,.xls" style={{ display: "none" }} onChange={(e) => set(e.target.files[0])} />
                </label>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 16, marginTop: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
            <Field label="Intervalo — desde"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={{ ...inputStyle, width: 190 }} /></Field>
            <Field label="Intervalo — hasta"><input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={{ ...inputStyle, width: 190 }} /></Field>
            <button style={{ ...btnPrimary, opacity: libro && historico ? 1 : 0.5 }} disabled={!libro || !historico || procesando} onClick={procesar}>
              {procesando ? <RefreshCw size={16} /> : <ShieldAlert size={16} />}{procesando ? "Analizando…" : "Cruzar y analizar"}
            </button>
          </div>
          {error && <div style={{ marginTop: 12, color: C.red, fontSize: 13 }}>{error}</div>}
          <div style={{ marginTop: 14, fontSize: 12, color: C.sub, display: "flex", gap: 6, alignItems: "center" }}><Info size={14} /> El serial de fecha del SADE se conserva con su hora si existe; si no, se respeta el orden de filas del Histórico como cronología intradía. Los nombres de paciente nunca se almacenan.</div>
        </Card>
      )}

      {resultado && (
        <>
          {diag && (
            <Card style={{ marginBottom: 14, background: "#F8F9FF" }}>
              <div style={{ display: "flex", gap: 18, flexWrap: "wrap", alignItems: "center", fontSize: 13, color: C.text }}>
                <span style={{ fontWeight: 600 }}>Diagnóstico del cruce:</span>
                <span>Libro <b>{diag.libro}</b> filas{diag.hojaL ? ` · hoja "${diag.hojaL}"` : ""}</span>
                <span>Histórico <b>{diag.historico}</b> filas{diag.hojaH ? ` · hoja "${diag.hojaH}"` : ""}</span>
                <span>Cruzadas <b>{diag.cruzadas}</b></span>
                {(diag.libro === 0 || diag.historico === 0) && <Badge level="crit">Un archivo se leyó vacío — revisa la hoja/cabecera</Badge>}
                {diag.libro > 0 && diag.historico > 0 && diag.cruzadas === 0 && <Badge level="warn">Sin coincidencias — probable fecha aplanada (sin hora) o Código V no reconocido</Badge>}
              </div>
            </Card>
          )}
          <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
            <GroupFilter3 value={grupoF} onChange={setGrupoF} />
            {sortDet.key && <button style={btnGhost} onClick={resetSortDet} title="Volver al orden cronológico del análisis"><RefreshCw size={14} /> Restablecer orden cronológico</button>}
            <Badge level="crit">{nCrit} críticas (de {nCritTot} en total)</Badge>
            <Badge level="warn">{nWarn} de vigilar (de {nWarnTot} en total)</Badge>
            <Badge level="none">{vista.length} movimientos (de {resultado.length} en total)</Badge>
            {nSinClasif > 0 && <Badge level="warn">{nSinClasif} movimientos sin clasificar</Badge>}
            <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, color: C.text, cursor: "pointer", marginLeft: 8 }}>
              <input type="checkbox" checked={soloAlertas} onChange={(e) => setSoloAlertas(e.target.checked)} /> Ver solo movimientos con alerta
            </label>
            <button
              style={{ ...btnPrimary, marginLeft: "auto", opacity: (sheetsConnected && !guardado) ? 1 : 0.55 }}
              disabled={!sheetsConnected || guardando || guardado}
              onClick={guardarEnSheets}
              title={sheetsConnected ? "Guardar la tabla completa en la pestaña Cruces" : "Configura la conexión con Sheets para guardar"}>
              {guardando ? <RefreshCw size={15} /> : guardado ? <CheckCircle2 size={15} /> : <Save size={15} />}
              {guardando ? "Guardando…" : guardado ? "Guardado" : "Guardar tabla en base de datos"}
            </button>
            <button style={btnGhost} onClick={() => { setResultado(null); setDiag(null); setLibro(null); setHistorico(null); setGuardado(false); }}><RefreshCw size={15} /> Nuevo análisis</button>
          </div>
          <Card style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 1000 }}>
                <thead><tr>
                  <SortableTh label="Medicamento" k="medicamento" sort={sortDet} onSort={toggleSortDet} />
                  <SortableTh label="Código V" k="codigoV" sort={sortDet} onSort={toggleSortDet} />
                  <SortableTh label="Fecha movimiento" k="fecha" sort={sortDet} onSort={toggleSortDet} />
                  <SortableTh label="Tipo de movimiento" k="tipo" sort={sortDet} onSort={toggleSortDet} />
                  <th style={th}>Médico</th>
                  <SortableTh label="Cantidad" k="cantidad" sort={sortDet} onSort={toggleSortDet} />
                  <SortableTh label="Cantidad final" k="cantFinal" sort={sortDet} onSort={toggleSortDet} />
                  <SortableTh label="Usuario" k="usuario" sort={sortDet} onSort={toggleSortDet} />
                  <SortableTh label="Alertas" k="alertas" sort={sortDet} onSort={toggleSortDet} />
                </tr></thead>
                <tbody>
                  {vistaOrdenada.map((r) => (
                    <tr key={r.id} style={{ background: rowBg[r.nivel] }}>
                      <td style={{ ...td, minWidth: 210 }}>
                        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                          <span>{r.medicamento}</span>
                          {r.cruce !== "ambos" && <span style={{ fontSize: 11, color: C.sub }}>({r.cruce})</span>}
                          {r.grupo === "SIN_CLASIFICAR" && <Badge level="warn">Sin clasificar</Badge>}
                        </div>
                      </td>
                      <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{r.codigoV || "—"}</td>
                      <td style={{ ...td, whiteSpace: "nowrap" }}>{r.fechaTxt || (r.day ? fmtDate(r.day) : "—")}</td>
                      <td style={td}>{r.tipo || "—"}</td>
                      <td style={td}>{r.medico || "—"}</td>
                      <td style={td}>{r.cantidad}</td>
                      <td style={td}>{r.cantFinal ?? "—"}</td>
                      <td style={td}>{r.usuario || "—"}</td>
                      <td style={td}>{r.flags.length ? <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>{r.flags.map((f) => <Badge key={f} level={ERROR_CATALOG[f].nivel}>{f}</Badge>)}</div> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          <Card style={{ marginTop: 14 }}>
            <div style={{ fontWeight: 600, marginBottom: 8, color: C.text }}>Leyenda de códigos detectados</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[...new Set(resultado.flatMap((r) => r.flags))].sort().map((f) => (
                <span key={f} style={{ fontSize: 12, color: C.text }}><Badge level={ERROR_CATALOG[f].nivel}>{f}</Badge> {ERROR_CATALOG[f].nombre}</span>
              ))}
              {resultado.every((r) => !r.flags.length) && <span style={{ fontSize: 13, color: C.sub }}>Sin alertas detectadas en el intervalo.</span>}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

/* ===========================================================================
   4) REGISTRO DE PEDIDOS
=========================================================================== */
function estadoPedido(p) {
  // «Anulado» (vale mal rellenado / anulado, nunca se pidió). En la BD se guarda como
  // No servido + anulado:true, porque la columna estado solo admite los 4 de siempre.
  if (p.anulado) return "Anulado";
  if (p.noServido) return "No servido";
  if (p.fechaEntrada) {
    if ((Number(p.udsRecibidas) < Number(p.udsPedidas)) || (p.incidencias && p.incidencias.trim())) return "Incidencia";
    return "Recibido";
  }
  return "Pendiente";
}
// Flujo de pedidos: cuántos hay en cada estado, como una barra apilada que crece al entrar.
// Solo lectura: usa estadoPedido tal cual. onFiltro (opcional) permite filtrar por estado.
const ORDEN_FLUJO = [
  ["Pendiente", C.accent, "En camino"],
  ["Recibido", C.green, "Recepción correcta"],
  ["Incidencia", C.yellow, "Recibido con incidencia"],
  ["No servido", C.red, "El proveedor no lo sirve"],
  ["Anulado", "#A1A1AA", "Vale anulado"],
];
function FlujoPedidos({ pedidos, dias, filtro, onFiltro }) {
  const reduce = useReducedMotion();
  const lista = useMemo(() => {
    if (!dias) return pedidos || [];
    const corte = Date.now() - dias * 86400000;
    return (pedidos || []).filter((p) => { const d = toDate(p.fechaPedido); return !d || d.getTime() >= corte; });
  }, [pedidos, dias]);
  const cuenta = {}; for (const p of lista) { const e = estadoPedido(p); cuenta[e] = (cuenta[e] || 0) + 1; }
  const total = lista.length;
  if (!total) return <div style={{ fontSize: 13, color: C.muted }}>No hay pedidos en este periodo.</div>;
  return (
    <div>
      <div style={{ display: "flex", height: 10, borderRadius: 6, overflow: "hidden", background: C.raised, gap: 2 }}>
        {ORDEN_FLUJO.filter(([e]) => cuenta[e]).map(([e, col], i) => (
          <motion.div key={e} title={`${e}: ${cuenta[e]}`}
            initial={reduce ? { opacity: 0 } : { flexGrow: 0.0001, opacity: 0 }} animate={{ flexGrow: cuenta[e], opacity: filtro && filtro !== e ? 0.25 : 1 }}
            transition={{ duration: 0.7, delay: reduce ? 0 : 0.08 * i, ease: EASE }}
            style={{ flexBasis: 0, background: col, minWidth: 4 }} />
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8, marginTop: 14 }}>
        {ORDEN_FLUJO.map(([e, col, desc]) => {
          const n = cuenta[e] || 0; const on = filtro === e;
          const Tag = onFiltro ? "button" : "div";
          return (
            <Tag key={e} onClick={onFiltro ? () => onFiltro(on ? null : e) : undefined} className={onFiltro ? "ef-lift" : undefined}
              style={{ textAlign: "left", border: `1px solid ${on ? col : C.border}`, background: on ? C.raised : C.card, borderRadius: 10, padding: "10px 12px", cursor: onFiltro ? "pointer" : "default", opacity: n ? 1 : 0.55, boxShadow: on ? `inset 0 0 0 1px ${col}` : "none" }}>
              <div style={{ display: "flex", gap: 7, alignItems: "center", fontSize: 12, color: C.sub }}>
                <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, background: col }} />{e}
              </div>
              <div style={{ fontSize: 24, fontWeight: 500, color: C.text, marginTop: 4, letterSpacing: "-0.02em" }}><Cifra value={n} /></div>
              <div style={{ fontSize: 11.5, color: C.muted, marginTop: 1 }}>{desc}{total ? ` · ${Math.round((n / total) * 100)}%` : ""}</div>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
const estadoBadge = { Pendiente: "info", Recibido: "ok", Incidencia: "warn", "No servido": "crit", Anulado: "none" };
// Estado que se GUARDA en la BD (Supabase solo admite Pendiente/Recibido/Incidencia/No servido)
const estadoBD = (p) => { const e = estadoPedido(p); return e === "Anulado" ? "No servido" : e; };
// Aviso de datos que faltan en el Sheet (syncFaltan = "cn,fechaPedido,…")
const ETIQ_FALTA = { cn: "CN", fechaPedido: "fecha de pedido", udsPedidas: "unidades pedidas", proveedor: "proveedor" };
function avisoFaltan(p) {
  const f = String((p && p.syncFaltan) || "").split(",").filter(Boolean);
  if (!f.length) return null;
  const cnFuera = f.includes("cn") && p.cn; // hay CN pero no está en el catálogo
  const corto = cnFuera ? `CN ${p.cn} sin catálogo` : `Falta ${f.map((k) => ETIQ_FALTA[k] || k).join(", ")}`;
  const largo = (cnFuera
    ? `El CN ${p.cn} no está en el catálogo de CN. Añádelo en Configuración y se completará solo en la próxima sincronización.`
    : `Falta ${f.map((k) => ETIQ_FALTA[k] || k).join(", ")} en el Sheet de pedidos. Cuando se rellene allí, se completará solo.`)
    + (f.includes("cn") ? " Mientras tanto este pedido no cuenta para «pedido en curso» ni para el albarán." : "");
  return { corto, largo };
}
// Etiquetas y formato de los cambios mostrados en el drawer de sincronización (F4)
const ETIQ_CAMPO = { cn: "CN", estupefaciente: "Estupefaciente", anulado: "Anulado", fechaPedido: "F. pedido", udsPedidas: "Pedidas", fechaEntrada: "Entrada", udsRecibidas: "Recibidas", proveedor: "Proveedor", farmaceutico: "Farmacéutico", incidencias: "Incidencias", noServido: "No servido", estado: "Estado" };
function fmtCambioSync(campo, val) {
  if (campo === "fechaPedido" || campo === "fechaEntrada") return val ? fmtDate(val) : "—";
  if (campo === "noServido" || campo === "anulado") return val ? "Sí" : "No";
  if (val === "" || val == null) return "—";
  return String(val);
}

// Siguiente nº de vale (#7): coge el vale con el número más alto (ej. "HA1050"),
// conserva su prefijo y su nº de dígitos, y le suma 1 → "HA1051". Si no hay
// pedidos aún, devuelve "" para que se escriba a mano la primera vez.
function nextVale(pedidos) {
  let best = null; // { num, width, prefix }
  (pedidos || []).forEach((p) => {
    const m = String(p.vale || "").match(/^(.*?)(\d+)\s*$/); // prefijo + dígitos finales
    if (!m) return;
    const num = parseInt(m[2], 10);
    if (best == null || num > best.num) best = { num, width: m[2].length, prefix: m[1] };
  });
  if (!best) return "";
  return `${best.prefix}${String(best.num + 1).padStart(best.width, "0")}`;
}

/* ---------------------------------------------------------------------------
   ALBARÁN DE RECEPCIÓN (F4) — ayuda visual de SOLO LECTURA. No escribe en la BD:
   ni pedidos, ni estados, ni el albarán. La recepción formal sigue pedido a pedido.
--------------------------------------------------------------------------- */
// Contador informativo de albarán del día, en este navegador. Nunca va a la BD.
function siguienteContadorAlbaran() {
  const hoy = todayISO();
  try {
    const prev = JSON.parse(localStorage.getItem("estupefarma.albaran.contador") || "null");
    const n = (prev && prev.dia === hoy) ? (Number(prev.n) || 0) + 1 : 1;
    localStorage.setItem("estupefarma.albaran.contador", JSON.stringify({ dia: hoy, n }));
    return n;
  } catch { return 1; } // cuota/privado: cae a 01
}
// Nº de vale con los últimos 3 dígitos destacados en acento (o gris si está marcado).
function valeDestacado(vale, dimmed) {
  const s = String(vale == null ? "" : vale);
  const acc = { color: dimmed ? C.sub : C.accent, fontWeight: 600 };
  if (s.length <= 3) return <span style={acc}>{s}</span>;
  return <>{s.slice(0, -3)}<span style={acc}>{s.slice(-3)}</span></>;
}
// Agrupa pedidos por proveedor, orden alfabético español.
function gruposAlbaran(items) {
  const map = new Map();
  items.forEach((p) => { const k = String(p.proveedor || "").trim(); if (!map.has(k)) map.set(k, []); map.get(k).push(p); });
  return [...map.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0]), "es"));
}

function AlbaranTabla({ filas, albaran, provsSel, checks, setChecks }) {
  const n = filas.length;
  const nComprobadas = filas.filter((p) => checks[p.id]).length;
  const totalUds = filas.reduce((s, p) => s + (Number(p.udsPedidas) || 0), 0);
  const pct = n ? Math.round((nComprobadas / n) * 100) : 0;
  const provTxt = provsSel.length <= 1 ? `Proveedor: ${provsSel[0] || "—"}` : `Proveedores: ${provsSel.join(", ")}`;
  const toggleCheck = (id) => setChecks((c) => ({ ...c, [id]: !c[id] }));
  return (
    <div>
      <div style={{ border: `1px solid ${C.border}`, borderRadius: 12, overflow: "hidden" }}>
        <div style={{ background: C.raised, padding: "12px 14px", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 600, letterSpacing: 0.6, color: C.sub }}>ALBARÁN DE RECEPCIÓN</div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 600, color: C.text, marginTop: 2 }}>{albaran ? albaran.numero : ""}</div>
          </div>
          <div style={{ textAlign: "right", fontSize: 12, color: C.sub }}>
            <div>Generado {albaran ? fmtDateTime(albaran.generado) : ""}</div>
            <div style={{ marginTop: 2 }}>{provTxt}</div>
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 520 }}>
            <thead><tr>
              <th style={th}>F. pedido</th><th style={th}>Nº vale</th><th style={th}>Estupefaciente</th>
              <th style={{ ...th, textAlign: "right" }}>Uds. pedidas</th><th style={{ ...th, textAlign: "center" }}>✓</th>
            </tr></thead>
            <tbody>
              {filas.map((p) => {
                const on = !!checks[p.id];
                const cv = extraerCodigoV(p.estupefaciente);
                const txt = on ? C.sub : C.text;
                return (
                  <tr key={p.id} style={{ background: on ? C.greenBg : "#fff" }}>
                    <td style={{ ...td, whiteSpace: "nowrap", color: txt }}>{fmtDate(p.fechaPedido)}</td>
                    <td style={{ ...td, fontFamily: FONT_MONO, color: txt }}>{valeDestacado(p.vale, on)}</td>
                    <td style={{ ...td, minWidth: 200, color: txt }}>{cv && <span style={{ fontFamily: FONT_MONO, fontSize: 12 }}>{cv} · </span>}{nombreSinCodigoV(p.estupefaciente)}</td>
                    <td style={{ ...td, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums", color: txt }}>{p.udsPedidas}</td>
                    <td style={{ ...td, textAlign: "center" }}><input type="checkbox" checked={on} onChange={() => toggleCheck(p.id)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div style={{ borderTop: `1px solid ${C.border}`, padding: "10px 14px", display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ minWidth: 200, flex: 1 }}>
            <div style={{ fontSize: 12, color: C.sub, marginBottom: 4 }}>{nComprobadas} de {n} líneas comprobadas</div>
            <div style={{ height: 6, background: "#E5E7EB", borderRadius: 999, overflow: "hidden" }}>
              <div style={{ width: `${pct}%`, height: "100%", background: C.green, transition: "width .2s" }} />
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 11, color: C.sub, fontWeight: 600 }}>TOTAL</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: C.text }}>{Number(totalUds).toLocaleString("es-ES")} uds en total</div>
          </div>
        </div>
      </div>
      <p style={{ fontSize: 12, color: C.sub, marginTop: 10 }}>La columna ✓ sirve para ir marcando en pantalla lo que cuadra mientras abres las cajas. No guarda nada; la recepción formal sigue haciéndose pedido a pedido.</p>
    </div>
  );
}

function AlbaranDrawer({ open, pedidos, onClose }) {
  const [paso, setPaso] = useState(1);
  const [sel, setSel] = useState({});            // id -> true (selección, se mantiene al filtrar)
  const [provFiltro, setProvFiltro] = useState("TODOS");
  const [checks, setChecks] = useState({});      // id -> true (columna ✓ del paso 2)
  const [albaran, setAlbaran] = useState(null);  // { numero, generado: Date }
  // Fecha de corte editable: se recuerda en localStorage; por defecto 01/10/2026
  const [fechaCorte, setFechaCorte] = useState(() => { try { return localStorage.getItem("estupefarma.albaran.fechaCorte") || "2026-10-01"; } catch { return "2026-10-01"; } });
  const cambiarCorte = (v) => { setFechaCorte(v); try { localStorage.setItem("estupefarma.albaran.fechaCorte", v); } catch { /* cuota/privado */ } };

  // Al abrir, el paso 1 empieza sin selección (la fecha de corte se conserva)
  useEffect(() => { if (open) { setPaso(1); setSel({}); setProvFiltro("TODOS"); setChecks({}); setAlbaran(null); } }, [open]);

  // Pipeline: real → pendiente → fecha de corte → proveedor (lógica pura, un solo sitio)
  const { enVentana, visibles, ocultosPorCorte, proveedores, totalReales } = useMemo(
    () => filtrarParaAlbaran(pedidos, { fechaCorte, proveedor: provFiltro }, { estadoPedido }),
    [pedidos, fechaCorte, provFiltro]
  );
  // La selección solo puede contener pedidos dentro de la ventana: si uno queda oculto
  // por el corte se quita, para que nunca entre en el albarán algo que no se ve.
  const ventanaIds = enVentana.map((p) => p.id).join(",");
  useEffect(() => {
    const vis = new Set(enVentana.map((p) => p.id));
    setSel((s) => { let changed = false; const n = {}; for (const id in s) { if (s[id] && vis.has(id)) n[id] = true; else if (s[id]) changed = true; } return changed ? n : s; });
    // eslint-disable-next-line
  }, [ventanaIds]);

  const seleccionados = enVentana.filter((p) => sel[p.id]);
  const provsSel = [...new Set(seleccionados.map((p) => String(p.proveedor || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  // Filas del albarán: por fecha de pedido y luego por vale
  const filasAlbaran = [...seleccionados].sort((a, b) => {
    const da = toDate(a.fechaPedido), db = toDate(b.fechaPedido);
    const ta = da ? da.getTime() : 0, tb = db ? db.getTime() : 0;
    if (ta !== tb) return ta - tb;
    return String(a.vale || "").localeCompare(String(b.vale || ""), "es", { numeric: true });
  });

  const toggle = (id) => setSel((s) => ({ ...s, [id]: !s[id] }));
  const seleccionarVisibles = () => setSel((s) => { const n = { ...s }; visibles.forEach((p) => { n[p.id] = true; }); return n; });
  const quitarSeleccion = () => setSel({});
  const generar = () => { const fecha = new Date(); setAlbaran({ numero: numeroAlbaran(fecha, siguienteContadorAlbaran()), generado: fecha }); setChecks({}); setPaso(2); };

  if (!open) return null;

  const subCab = { fontSize: 12, fontWeight: 600, color: C.sub, marginBottom: 6 };
  const linkBtn = { background: "none", border: "none", padding: 0, color: C.accent, cursor: "pointer", fontSize: 12.5, fontWeight: 600, textDecoration: "underline" };

  const footer = paso === 1 ? (
    <>
      <button style={btnGhost} onClick={onClose}>Cancelar</button>
      <button style={{ ...btnPrimary, opacity: seleccionados.length ? 1 : 0.5 }} disabled={!seleccionados.length} onClick={generar}><ClipboardCheck size={15} /> Generar albarán ({seleccionados.length})</button>
    </>
  ) : (
    <>
      <button style={btnGhost} onClick={() => setPaso(1)}><ArrowLeft size={15} /> Cambiar selección</button>
      <button style={btnPrimary} onClick={onClose}>Cerrar</button>
    </>
  );

  return (
    <Drawer open={open} wide title="Generar albarán" onClose={onClose} footer={footer}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, fontWeight: 600, marginBottom: 16 }}>
        <span style={{ color: paso === 1 ? C.accent : C.sub }}>1 · Elegir pedidos</span>
        <ChevronRight size={14} color={C.sub} />
        <span style={{ color: paso === 2 ? C.accent : C.sub }}>2 · Albarán</span>
      </div>

      {paso === 1 ? (
        totalReales === 0 ? (
          <Empty icon={<ClipboardCheck size={26} />} text="No hay pedidos pendientes de recepcionar." />
        ) : (
          <div>
            <p style={{ fontSize: 13, color: C.sub, marginTop: 0 }}>Marca los pedidos que han llegado o que vas a recepcionar. Solo aparecen los pedidos pendientes.</p>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
              <label style={{ fontSize: 13, color: C.sub }}>Pedidos desde</label>
              <input type="date" style={{ ...inputStyle, width: "auto" }} value={fechaCorte} onChange={(e) => cambiarCorte(e.target.value)} />
              <label style={{ fontSize: 13, color: C.sub }}>Proveedor</label>
              <select style={{ ...inputStyle, width: "auto" }} value={provFiltro} onChange={(e) => setProvFiltro(e.target.value)}>
                <option value="TODOS">Todos</option>
                {proveedores.map((pr) => <option key={pr} value={pr}>{pr}</option>)}
              </select>
              <button style={linkBtn} onClick={seleccionarVisibles}>Seleccionar todos los visibles</button>
              <button style={linkBtn} onClick={quitarSeleccion}>Quitar selección</button>
            </div>
            {fechaCorte && ocultosPorCorte.length > 0 && (
              <div style={{ fontSize: 12, color: C.sub, marginBottom: 12 }}>
                {ocultosPorCorte.length} {ocultosPorCorte.length === 1 ? "pedido pendiente anterior" : "pedidos pendientes anteriores"} al {fmtDate(fechaCorte)} no se {ocultosPorCorte.length === 1 ? "muestra" : "muestran"}.
              </div>
            )}
            {gruposAlbaran(visibles).map(([prov, items]) => (
              <div key={prov} style={{ marginBottom: 14 }}>
                <div style={subCab}>{(prov || "sin proveedor").toUpperCase()} · {items.length} pendientes</div>
                {items.map((p) => {
                  const on = !!sel[p.id];
                  return (
                    <button key={p.id} type="button" onClick={() => toggle(p.id)} style={{
                      width: "100%", textAlign: "left", display: "flex", alignItems: "center", gap: 10, cursor: "pointer",
                      border: `1px solid ${on ? C.accent : C.border}`, background: on ? C.accentTint : "#fff",
                      borderRadius: 10, padding: "9px 12px", marginBottom: 6,
                    }}>
                      <input type="checkbox" readOnly checked={on} style={{ pointerEvents: "none" }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontFamily: FONT_MONO, fontSize: 14, fontWeight: 600, color: C.text }}>Vale {valeDestacado(p.vale)}</div>
                        <div style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>{nombreSinCodigoV(p.estupefaciente)} · pedido {fmtDate(p.fechaPedido)}</div>
                      </div>
                      <div style={{ textAlign: "right" }}>
                        <div style={{ fontSize: 18, fontWeight: 600, color: C.text }}>{p.udsPedidas}</div>
                        <div style={{ fontSize: 11, color: C.sub }}>uds</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
            {visibles.length === 0 && <div style={{ fontSize: 13, color: C.sub, padding: "6px 0" }}>Ningún pedido pendiente en este rango de fechas.</div>}
            {provsSel.length > 1 && <div style={{ fontSize: 12, color: C.yellow, display: "flex", gap: 6, alignItems: "center", marginTop: 4 }}><AlertTriangle size={13} /> Has mezclado varios proveedores en un mismo albarán.</div>}
          </div>
        )
      ) : (
        <AlbaranTabla filas={filasAlbaran} albaran={albaran} provsSel={provsSel} checks={checks} setChecks={setChecks} />
      )}
    </Drawer>
  );
}

// F21 — contenido del popover «Revisar cambio del Sheet»: solo los campos que difieren
function ContenidoRevisarSheet({ item, onAplicar, onMantener }) {
  const cambios = (item.cambios || []).filter((c) => c.campo !== "estado");
  const [enviando, setEnviando] = useState(false);
  const run = async (fn) => { if (enviando) return; setEnviando(true); try { await fn(item); } finally { setEnviando(false); } };
  return (
    <div>
      <PopHeader titulo={<>Vale <span style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 500 }}>{item.vale}</span></>} sub="El Sheet trae datos distintos. No se ha cambiado nada" />
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
        <thead><tr>
          <th style={{ textAlign: "left", padding: "0 8px 6px 0", color: C.sub, fontWeight: 500 }}>Campo</th>
          <th style={{ textAlign: "left", padding: "0 8px 6px 0", color: C.sub, fontWeight: 500 }}>En la app</th>
          <th style={{ textAlign: "left", padding: "0 0 6px 0", color: C.sub, fontWeight: 500 }}>En el Sheet</th>
        </tr></thead>
        <tbody>
          {cambios.map((c) => (
            <tr key={c.campo} style={{ borderTop: `1px solid ${C.border}` }}>
              <td style={{ padding: "6px 8px 6px 0", color: C.sub }}>{ETIQ_CAMPO[c.campo] || c.campo}</td>
              <td style={{ padding: "6px 8px 6px 0" }}>{fmtCambioSync(c.campo, c.de)}</td>
              <td style={{ padding: "6px 0", fontWeight: 600 }}>{fmtCambioSync(c.campo, c.a)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button type="button" disabled={enviando} onClick={() => run(onAplicar)} style={{ ...popBtnPri, flex: 1, opacity: enviando ? 0.6 : 1 }}>Aplicar lo del Sheet</button>
        <button type="button" disabled={enviando} onClick={() => run(onMantener)} style={{ ...popBtnSec, flex: 1, color: C.text, opacity: enviando ? 0.6 : 1 }}>Mantener lo de la app</button>
      </div>
    </div>
  );
}
const horaCorta = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : ""; };

function RegistroPedidos({ pedidos, onCreate, onUpdate, meds, cnMap, cnCatalogo, prefill, clearPrefill, config, onSaveConfig, onLeerRegistro, onListPedidos, onConfirmSync, syncPed, onSyncAhora, onAplicarSheet, onMantenerApp }) {
  const [openNew, setOpenNew] = useState(false);
  const [openRecep, setOpenRecep] = useState(null);
  const [f, setF] = useState({});
  const [r, setR] = useState({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [openAlbaran, setOpenAlbaran] = useState(false); // albarán de recepción (ayuda visual, solo lectura)

  // --- Sincronización con el Sheet compartido (F4) ---
  const [openSync, setOpenSync] = useState(false);
  const [syncLoading, setSyncLoading] = useState(false);
  const [syncErr, setSyncErr] = useState("");
  const [sheetData, setSheetData] = useState(null);     // { headers, rows } | { error }
  const [serverPedidos, setServerPedidos] = useState([]);
  const [corte, setCorte] = useState((config && config.syncPedidos && config.syncPedidos.corte) || "2026-10-01");
  const [acepta, setAcepta] = useState({});             // índice de rev corregible → aceptada
  const [confirmando, setConfirmando] = useState(false);
  const [tocados, setTocados] = useState([]);           // ids resaltados tras confirmar
  const sp = syncPed || { revisarPedido: [], revisarFilas: [] };
  const ultimaSync = sp.ultima || (config && config.syncPedidos && config.syncPedidos.ultima) || "";
  const revisarPorId = useMemo(() => Object.fromEntries((sp.revisarPedido || []).map((x) => [x.id, x])), [sp.revisarPedido]);
  const nFilasRevisar = (sp.revisarFilas || []).length;
  const nFaltanDatos = useMemo(() => pedidos.filter((p) => avisoFaltan(p)).length, [pedidos]);
  const [soloRev, setSoloRev] = useState(false); // drawer abierto solo para las filas a revisar (F21)

  const plan = useMemo(() => {
    if (!sheetData || sheetData.error) return null;
    return planSincronizacion(sheetData, serverPedidos, cnCatalogo, meds, corte, { toDate, estadoPedido });
  }, [sheetData, serverPedidos, corte, cnCatalogo, meds]);

  const abrirSync = async (opts) => {
    setSoloRev(!!(opts && opts.soloRev));
    setOpenSync(true); setSyncErr(""); setSheetData(null); setAcepta({}); setSyncLoading(true);
    try {
      const [sheet, serv] = await Promise.all([onLeerRegistro(), onListPedidos()]);
      if (sheet && sheet.error) { setSyncErr(sheet.error); setSheetData(null); }
      else setSheetData(sheet);
      setServerPedidos(Array.isArray(serv) ? serv : (serv == null ? pedidos : serv));
    } catch (e) { setSyncErr("No se pudo leer el Sheet: " + (e && e.message ? e.message : e)); }
    finally { setSyncLoading(false); }
  };
  const cerrarSync = () => { setOpenSync(false); setSheetData(null); setSyncErr(""); setAcepta({}); };
  const cambiarCorte = (v) => {
    setCorte(v);
    if (onSaveConfig && config) onSaveConfig({ ...config, syncPedidos: { ...(config.syncPedidos || {}), corte: v } });
  };

  // Nº de cambios a confirmar = añadidos + actualizados + revisiones corregibles aceptadas
  const nAceptadas = plan ? plan.rev.filter((x, i) => x.corregible && acepta[i]).length : 0;
  const nConfirmar = plan && !plan.error ? (soloRev ? 0 : plan.add.length + plan.upd.length) + nAceptadas : 0;

  const confirmarSync = async () => {
    if (!plan || plan.error || nConfirmar === 0 || confirmando) return;
    setConfirmando(true); setSyncErr("");
    try {
      const addRev = plan.rev.filter((x, i) => x.corregible && acepta[i] && x.row).map((x) => x.row);
      const res = await onConfirmSync(soloRev ? { add: addRev, upd: [] } : { add: [...plan.add, ...addRev], upd: plan.upd });
      if (onSyncAhora) onSyncAhora(); // recalcula los avisos con lo recién guardado
      if (onSaveConfig && config) onSaveConfig({ ...config, syncPedidos: { ...(config.syncPedidos || {}), corte, ultima: new Date().toISOString() } });
      setTocados(res.touchedIds || []);
      setTimeout(() => setTocados([]), 6000);
      cerrarSync();
      notifySync(`${res.added} pedido(s) añadido(s) · ${res.updated} actualizado(s)`);
    } catch (e) { setSyncErr("Error al guardar: " + (e && e.message ? e.message : e) + ". Revisa qué se guardó y reintenta."); }
    finally { setConfirmando(false); }
  };
  // Toast local ligero (la app ya muestra el suyo en escrituras; este confirma el resumen)
  const [syncToast, setSyncToast] = useState("");
  const notifySync = (m) => { setSyncToast(m); setTimeout(() => setSyncToast(""), 4000); };

  // Abre "Nuevo pedido": siembra la fecha de hoy y el siguiente nº de vale (editable) (#7)
  const abrirNuevo = (base) => {
    setErr("");
    const seed = { fechaPedido: todayISO(), vale: nextVale(pedidos), ...(base || {}) };
    // Prefill desde un aviso de reposición: trae el estupefaciente pero no el CN. Se resuelve
    // por el mismo origen de verdad que la selección manual, para que el CN no quede vacío.
    if (seed.estupefaciente && !seed.cn) {
      const hit = cnCatEntryPorCodigoV(cnCatalogo, seed.estupefaciente);
      if (hit) { seed.cn = hit.cn; if (!seed.proveedor && hit.proveedor) seed.proveedor = hit.proveedor; }
    }
    setF(seed);
    setOpenNew(true);
  };
  // Abre el mismo formulario para EDITAR un pedido existente: todos los campos, en cualquier momento (#1)
  const abrirEditar = (p) => { setErr(""); setF({ ...p }); setOpenNew(true); };
  // Al escribir el CN a mano, autocompleta medicamento y proveedor si existe (#8). Editable.
  const setCn = (val) => {
    const hit = cnMap && cnMap[String(val).trim()];
    if (hit) {
      const m = meds.find((x) => x.codigoV === hit.codigoV);
      setF((prev) => ({ ...prev, cn: val, estupefaciente: m ? `${m.codigoV} · ${m.nombre}` : prev.estupefaciente, ...(hit.proveedor ? { proveedor: hit.proveedor } : {}) }));
    } else { setF((prev) => ({ ...prev, cn: val })); }
  };
  // Al ELEGIR el estupefaciente, pone su CN (el último si hay varios) y el proveedor (#8). Editable.
  const setEstupefaciente = (val) => {
    const hit = cnCatEntryPorCodigoV(cnCatalogo, val);
    if (hit) {
      setF((prev) => ({ ...prev, estupefaciente: val, cn: hit.cn, proveedor: hit.proveedor || prev.proveedor }));
    } else { setF((prev) => ({ ...prev, estupefaciente: val, cn: "" })); }
  };
  const elegirCn = (e) => setF((prev) => ({ ...prev, cn: e.cn, proveedor: e.proveedor || prev.proveedor }));
  // CN disponibles para el estupefaciente elegido (para el aviso/selector si hay varios)
  const codigoVSel = (String(f.estupefaciente || "").match(/([VYT]\d{5})/) || [])[1] || "";
  const cnsForV = codigoVSel ? (cnCatalogo || []).filter((x) => String(x.codigoV) === codigoVSel) : [];
  // Prefill desde una alerta de reposición: abre el drawer con el medicamento cargado
  useEffect(() => { if (prefill) abrirNuevo(prefill); /* eslint-disable-next-line */ }, [prefill]);

  const cerrarNuevo = () => { setOpenNew(false); setF({}); setErr(""); if (clearPrefill) clearPrefill(); };
  const cerrarRecep = () => { setOpenRecep(null); setR({}); setErr(""); };

  // ¿El nº de vale ya lo usa OTRO pedido? (excluye el propio al editar) (#10)
  const valeDup = useMemo(() => {
    const v = String(f.vale || "").trim().toLowerCase();
    if (!v) return false;
    return pedidos.some((p) => p.id !== f.id && String(p.vale || "").trim().toLowerCase() === v);
  }, [f.vale, f.id, pedidos]);

  const editando = !!f.id;
  const validNuevo = !!(f.vale && f.vale.trim() && !valeDup && f.estupefaciente && Number(f.udsPedidas) > 0 && f.proveedor && f.fechaPedido);
  const guardar = async () => {
    if (!validNuevo || saving) return;
    setSaving(true); setErr("");
    try {
      if (editando) {
        const upd = { ...f, uds: f.udsPedidas };
        upd.estado = estadoBD(upd); // recalcula el estado por si cambian las unidades
        await onUpdate(upd);
      } else {
        await onCreate({ id: uid(), ...f, uds: f.udsPedidas, estado: "Pendiente", noServido: false, avisoLlegada: false });
      }
      cerrarNuevo();
    } catch (e) { setErr("No se pudo guardar el pedido: " + (e && e.message ? e.message : e)); }
    finally { setSaving(false); }
  };

  const validRecep = r.noServido
    ? !!(r.incidencias && r.incidencias.trim())
    : !!(r.fechaEntrada && r.udsRecibidas !== "" && r.udsRecibidas != null && r.farmaceutico && r.farmaceutico.trim());
  const recepcionar = async () => {
    if (!validRecep || saving) return;
    setSaving(true); setErr("");
    try {
      const upd = { ...openRecep, ...r, noServido: !!r.noServido };
      upd.estado = estadoBD(upd);
      await onUpdate(upd); cerrarRecep();
    } catch (e) { setErr("No se pudo guardar la recepción: " + (e && e.message ? e.message : e)); }
    finally { setSaving(false); }
  };
  const avisar = async (p) => { await onUpdate({ ...p, avisoLlegada: true, horaAviso: new Date().toISOString() }); };

  // Ordenación de la tabla (#2/#20) vía helper compartido useSortableTable. Por defecto: vale
  // más alto arriba. sortVal es específico de esta tabla; nunca devuelve null (no cambia con el
  // tratamiento de null/vacío-al-final del helper).
  const sortVal = (p, key) => {
    if (key === "vale") { const m = String(p.vale || "").match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : String(p.vale || "").toLowerCase(); }
    if (key === "estado") return estadoPedido(p);
    if (key === "fechaPedido") { const d = toDate(p.fechaPedido); return d ? d.getTime() : 0; }
    if (key === "udsPedidas") return Number(p.udsPedidas) || 0;
    if (key === "udsRecibidas") return (p.udsRecibidas == null || p.udsRecibidas === "") ? -1 : Number(p.udsRecibidas);
    return String(p[key] || "").toLowerCase();
  };
  const { sorted: pedidosOrdenados, sort, toggle: toggleSort } = useSortableTable(pedidos, sortVal, { key: "vale", dir: "desc" });
  // Filtro de vista por estado (solo presentación: no cambia ningún dato)
  const [filtroEst, setFiltroEst] = useState(null);
  const pedidosVista = filtroEst ? pedidosOrdenados.filter((p) => estadoPedido(p) === filtroEst) : pedidosOrdenados;

  return (
    <div>
      <SectionTitle title="Registro de pedidos" desc="Sustituye el Excel de seguimiento de pedidos a proveedor."
        right={<div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={{ ...btnGhost, opacity: sp.enCurso ? 0.6 : 1 }} disabled={!!sp.enCurso} onClick={() => (onSyncAhora ? onSyncAhora() : abrirSync())} title="Leer ahora el Google Sheet compartido de pedidos"><RefreshCw size={16} /> {sp.enCurso ? "Sincronizando…" : "Sincronizar ahora"}</button>
          <button style={btnPrimary} onClick={() => setOpenAlbaran(true)} title="Tabla de ayuda para comprobar los pedidos que llegan"><ClipboardCheck size={16} /> Generar albarán</button>
          <button style={btnPrimary} onClick={() => abrirNuevo()}><Plus size={16} /> Nuevo pedido</button>
        </div>} />
      {(ultimaSync || sp.error || sp.resumen || nFaltanDatos > 0) && (
        <div style={{ fontSize: 12, color: C.sub, marginTop: -8, marginBottom: 12, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          {ultimaSync && <span>Última sincronización: {fmtStamp(ultimaSync)}</span>}
          {sp.resumen && <span style={{ color: C.text }}>· {sp.resumen}</span>}
          {sp.error && <span style={{ color: C.red, fontWeight: 600 }} title={sp.error}>No se pudo leer el Sheet ({horaCorta(sp.errorHora)})</span>}
          {nFaltanDatos > 0 && <span style={{ color: "#854d0e", fontWeight: 600 }} title="Pedidos añadidos desde el Sheet a los que les falta algún dato. Se completan solos cuando se rellena el Sheet.">· {nFaltanDatos} pedido{nFaltanDatos === 1 ? "" : "s"} con datos por completar en el Sheet</span>}
        </div>
      )}
      {nFilasRevisar > 0 && (
        <button type="button" onClick={() => abrirSync({ soloRev: true })}
          style={{ display: "flex", gap: 8, alignItems: "center", width: "100%", textAlign: "left", marginBottom: 12, padding: "10px 14px", borderRadius: 10, border: `1px solid ${C.yellow}`, background: C.yellowBg, color: "#854d0e", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
          <AlertTriangle size={16} /> {nFilasRevisar} fila{nFilasRevisar === 1 ? "" : "s"} del Sheet por revisar
        </button>
      )}
      <Card className="ef-in ef-in-1" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap", marginBottom: 12 }}>
          <div style={{ fontSize: 13, color: C.muted }}>Flujo de pedidos · {pedidos.length} en total{filtroEst ? " · pulsa otra vez para quitar el filtro" : " · pulsa un estado para filtrar la tabla"}</div>
          {filtroEst && <button style={microBtn} onClick={() => setFiltroEst(null)}><X size={12} /> Quitar filtro «{filtroEst}»</button>}
        </div>
        <FlujoPedidos pedidos={pedidos} filtro={filtroEst} onFiltro={setFiltroEst} />
      </Card>
      <Card className="ef-in ef-in-2" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto", maxHeight: "70vh" }}>
          <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 0, minWidth: 900 }}>
            <thead><tr>
              <SortableTh label="Vale" k="vale" sort={sort} onSort={toggleSort} /><SortableTh label="CN" k="cn" sort={sort} onSort={toggleSort} /><SortableTh label="Estupefaciente" k="estupefaciente" sort={sort} onSort={toggleSort} /><SortableTh label="Proveedor" k="proveedor" sort={sort} onSort={toggleSort} /><SortableTh label="F. pedido" k="fechaPedido" sort={sort} onSort={toggleSort} /><SortableTh label="Pedidas" k="udsPedidas" sort={sort} onSort={toggleSort} /><SortableTh label="Recibidas" k="udsRecibidas" sort={sort} onSort={toggleSort} /><SortableTh label="Estado" k="estado" sort={sort} onSort={toggleSort} /><th style={th}>Acción</th>
            </tr></thead>
            <tbody>
              {pedidos.length === 0 && <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: C.sub, padding: 26 }}>Sin pedidos registrados.</td></tr>}
              {pedidos.length > 0 && pedidosVista.length === 0 && <tr><td colSpan={9} style={{ ...td, textAlign: "center", color: C.sub, padding: 26 }}>Ningún pedido en «{filtroEst}».</td></tr>}
              {pedidosVista.map((p) => {
                const est = estadoPedido(p);
                return (
                  <motion.tr key={p.id} className="ef-row" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.25, ease: EASE }}
                    style={tocados.includes(p.id) ? { background: C.yellowBg, transition: "background 1.5s" } : undefined}>
                    <td style={td}>{p.vale}</td><td style={td}>{p.cn}</td><td style={{ ...td, minWidth: 200 }}>{p.estupefaciente || (p.estupefacienteSheet ? <span style={{ color: C.sub }} title="Texto del Sheet: sin CN válido no se sabe el Código V">{p.estupefacienteSheet}</span> : "—")}</td>
                    <td style={td}>{p.proveedor}</td><td style={td}>{fmtDate(p.fechaPedido)}</td><td style={td}>{p.udsPedidas}</td>
                    <td style={td}>{p.udsRecibidas ?? "—"}</td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span key={est} initial={{ opacity: 0, transform: "translateY(6px)" }} animate={{ opacity: 1, transform: "translateY(0px)" }} exit={{ opacity: 0, transform: "translateY(-6px)" }} transition={{ duration: 0.25, ease: EASE }} style={{ display: "inline-flex" }}>
                            <Badge level={estadoBadge[est]}>{est}</Badge>
                          </motion.span>
                        </AnimatePresence>
                        {avisoFaltan(p) && (
                          <span title={avisoFaltan(p).largo} style={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, whiteSpace: "nowrap", background: C.yellowBg, color: C.yellow }}>
                            <AlertTriangle size={12} /> {avisoFaltan(p).corto}
                          </span>
                        )}
                        {revisarPorId[p.id] && onAplicarSheet && (
                          <Popover ariaLabel={`Revisar cambio del Sheet en el vale ${p.vale}`} triggerTitle="Ver qué cambia en el Sheet"
                            triggerStyle={{ display: "inline-flex", gap: 4, alignItems: "center", fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, cursor: "pointer", border: "none", whiteSpace: "nowrap", background: C.yellowBg, color: C.yellow }}
                            triggerContent={<><AlertTriangle size={12} /> Revisar cambio del Sheet</>}>
                            <ContenidoRevisarSheet item={revisarPorId[p.id]} onAplicar={onAplicarSheet} onMantener={onMantenerApp} />
                          </Popover>
                        )}
                      </div>
                    </td>
                    <td style={td}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {est === "Anulado" ? null : est === "Pendiente" ? (
                          <>
                            {!p.avisoLlegada && <button style={microBtn} onClick={() => avisar(p)}><Truck size={13} /> Avisar llegada</button>}
                            <button style={{ ...microBtn, background: C.accent, color: "#fff", border: "none" }} onClick={() => { setErr(""); setOpenRecep(p); setR({ fechaEntrada: todayISO(), udsRecibidas: p.udsPedidas }); }}>Recepcionar</button>
                          </>
                        ) : (
                          <button style={microBtn} onClick={() => { setErr(""); setOpenRecep(p); setR({ fechaEntrada: p.fechaEntrada || todayISO(), udsRecibidas: p.udsRecibidas ?? p.udsPedidas, farmaceutico: p.farmaceutico, incidencias: p.incidencias, noServido: p.noServido }); }}>Recepción</button>
                        )}
                        <button style={microBtn} onClick={() => abrirEditar(p)} title="Editar los datos del pedido"><Pencil size={13} /> Editar</button>
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Albarán de recepción (ayuda visual, solo lectura) */}
      <AlbaranDrawer open={openAlbaran} pedidos={pedidos} onClose={() => setOpenAlbaran(false)} />

      {/* Nuevo / Editar pedido */}
      <Drawer open={openNew} title={editando ? "Editar pedido" : "Nuevo pedido"} onClose={cerrarNuevo}
        footer={<><button style={btnGhost} onClick={cerrarNuevo}>Cancelar</button><button style={{ ...btnPrimary, opacity: validNuevo && !saving ? 1 : 0.5 }} disabled={!validNuevo || saving} onClick={guardar}><Save size={15} /> {saving ? "Guardando…" : (editando ? "Guardar cambios" : "Crear")}</button></>}>
        {err && <div style={errBox}>{err}</div>}
        <Field label="Nº de vale">
          <input style={reqStyle(!(f.vale && f.vale.trim()) || valeDup)} value={f.vale || ""} onChange={(e) => setF({ ...f, vale: e.target.value })} />
          {valeDup
            ? <div style={{ color: C.red, fontSize: 12, marginTop: 5 }}>Ya existe un pedido con este nº de vale.</div>
            : (!editando && <div style={{ color: C.sub, fontSize: 12, marginTop: 5 }}>Se ha puesto el siguiente número automáticamente. Puedes cambiarlo si necesitas otro.</div>)}
        </Field>
        <Field label="Estupefaciente (Código V + nombre)">
          <select style={reqStyle(!f.estupefaciente)} value={f.estupefaciente || ""} onChange={(e) => setEstupefaciente(e.target.value)}>
            <option value="">— Seleccionar —</option>
            {meds.map((m) => <option key={m.codigoV} value={`${m.codigoV} · ${m.nombre}`}>{m.codigoV} · {m.nombre}</option>)}
          </select>
        </Field>
        <Field label="CN (Código Nacional)">
          <input style={inputStyle} value={f.cn || ""} onChange={(e) => setCn(e.target.value)} placeholder="Se rellena al elegir el estupefaciente" />
          {cnsForV.length > 1 ? (
            <div style={{ marginTop: 6, background: C.yellowBg, border: `1px solid ${C.yellow}`, borderRadius: 8, padding: "8px 10px" }}>
              <div style={{ fontSize: 12, color: "#854d0e", marginBottom: 6 }}>⚠ Este medicamento tiene varios CN (según proveedor). Revisa que sea el correcto o elige uno:</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {cnsForV.map((e) => (
                  <button key={e.cn} type="button" onClick={() => elegirCn(e)} style={{ ...microBtn, ...(String(f.cn) === String(e.cn) ? { borderColor: C.accent, background: C.accentTint } : {}) }}>{e.cn} · {e.proveedor || "—"}</button>
                ))}
              </div>
            </div>
          ) : codigoVSel && !cnPorCodigoV(cnCatalogo, f.estupefaciente) ? (
            <div style={{ marginTop: 6 }}><Badge level="warn">Sin CN en catálogo — introducir manualmente</Badge></div>
          ) : (cnsForV.length === 1 && f.cn && <div style={{ color: C.green, fontSize: 12, marginTop: 5 }}>✓ CN y proveedor puestos automáticamente</div>)}
        </Field>
        <Field label="Fecha de pedido"><input type="date" style={reqStyle(!f.fechaPedido)} value={f.fechaPedido || todayISO()} onChange={(e) => setF({ ...f, fechaPedido: e.target.value })} /></Field>
        <Field label="Unidades pedidas"><input type="number" style={reqStyle(!(Number(f.udsPedidas) > 0))} value={f.udsPedidas || ""} onChange={(e) => setF({ ...f, udsPedidas: e.target.value })} /></Field>
        <Field label="Proveedor">
          <select style={reqStyle(!f.proveedor)} value={f.proveedor || ""} onChange={(e) => setF({ ...f, proveedor: e.target.value })}>
            <option value="">— Seleccionar —</option>{PROVEEDORES.map((p) => <option key={p}>{p}</option>)}
          </select>
        </Field>
        <Field label="Incidencias previas (opcional)"><textarea style={{ ...inputStyle, minHeight: 60 }} value={f.incidenciasPrevias || ""} onChange={(e) => setF({ ...f, incidenciasPrevias: e.target.value })} /></Field>
      </Drawer>

      {/* Recepción */}
      <Drawer open={!!openRecep} title="Recepción de pedido" onClose={cerrarRecep}
        footer={<><button style={btnGhost} onClick={cerrarRecep}>Cancelar</button><button style={{ ...btnPrimary, opacity: validRecep && !saving ? 1 : 0.5 }} disabled={!validRecep || saving} onClick={recepcionar}><Save size={15} /> {saving ? "Guardando…" : "Guardar recepción"}</button></>}>
        {openRecep && <>
          {err && <div style={errBox}>{err}</div>}
          <div style={{ background: C.raised, borderRadius: 10, padding: 12, fontSize: 13, color: C.text }}>
            <b>{openRecep.estupefaciente}</b><br />Vale {openRecep.vale} · {openRecep.udsPedidas} uds pedidas · {openRecep.proveedor}
          </div>
          <label style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 16, fontWeight: 600, color: C.text }}>
            <input type="checkbox" checked={!!r.noServido} onChange={(e) => setR({ ...r, noServido: e.target.checked })} /> No lo sirven / Pedido anulado
          </label>
          {!r.noServido ? <>
            <Field label="Fecha de entrada"><input type="date" style={reqStyle(!r.fechaEntrada)} value={r.fechaEntrada || ""} onChange={(e) => setR({ ...r, fechaEntrada: e.target.value })} /></Field>
            <Field label="Unidades recibidas"><input type="number" style={reqStyle(r.udsRecibidas === "" || r.udsRecibidas == null)} value={r.udsRecibidas ?? ""} onChange={(e) => setR({ ...r, udsRecibidas: e.target.value })} /></Field>
            <Field label="Farmacéutico que recepciona"><input style={reqStyle(!(r.farmaceutico && r.farmaceutico.trim()))} value={r.farmaceutico || ""} onChange={(e) => setR({ ...r, farmaceutico: e.target.value })} /></Field>
            <Field label="Incidencias (opcional)"><textarea style={{ ...inputStyle, minHeight: 60 }} value={r.incidencias || ""} onChange={(e) => setR({ ...r, incidencias: e.target.value })} /></Field>
          </> : (
            <Field label="Explicación de la incidencia (obligatorio)"><textarea style={{ ...reqStyle(!(r.incidencias && r.incidencias.trim())), minHeight: 80 }} value={r.incidencias || ""} onChange={(e) => setR({ ...r, incidencias: e.target.value })} placeholder="Motivo por el que no se sirvió el pedido" /></Field>
          )}
        </>}
      </Drawer>

      {/* Sincronización con el Sheet compartido */}
      <Drawer open={openSync} wide title={soloRev ? "Filas del Sheet por revisar" : "Sincronizar pedidos con el Sheet"} onClose={cerrarSync}
        footer={<>
          <button style={btnGhost} onClick={cerrarSync}>Cancelar</button>
          <button style={{ ...btnPrimary, opacity: nConfirmar && !confirmando ? 1 : 0.5 }} disabled={!nConfirmar || confirmando} onClick={confirmarSync}>
            <Save size={15} /> {confirmando ? "Guardando…" : `Confirmar ${nConfirmar} cambio${nConfirmar === 1 ? "" : "s"}`}
          </button>
        </>}>
        {syncErr && <div style={errBox}>{syncErr}</div>}
        {syncLoading && <div style={{ padding: 20, textAlign: "center", color: C.sub, display: "flex", gap: 8, alignItems: "center", justifyContent: "center" }}><RefreshCw size={18} /> Leyendo el Sheet compartido…</div>}
        {!syncLoading && plan && plan.error && <div style={errBox}>{plan.error}</div>}
        {!syncLoading && plan && !plan.error && (<>
          <Field label="Pedidos desde (fecha de corte)"><input type="date" style={{ ...inputStyle, width: 190 }} value={corte} onChange={(e) => cambiarCorte(e.target.value)} /></Field>
          {!soloRev && <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "12px 0" }}>
            <Badge level="ok">{plan.add.length} añadir</Badge>
            <Badge level="info">{plan.upd.length} actualizar</Badge>
            <Badge level="warn">{plan.rev.length} revisar</Badge>
          </div>}
          {soloRev && plan.rev.length === 0 && <div style={{ fontSize: 13, color: C.green, fontWeight: 600, margin: "12px 0" }}>Ya no hay filas del Sheet por revisar.</div>}

          {plan.rev.length > 0 && <Card style={{ background: C.yellowBg, borderColor: C.yellow, marginBottom: 12 }}>
            <div style={{ fontWeight: 600, color: "#854d0e", marginBottom: 8 }}>Para revisar ({plan.rev.length})</div>
            {plan.rev.map((x, i) => (
              <div key={i} style={{ borderTop: i ? `1px solid ${C.yellow}` : "none", padding: "8px 0", fontSize: 13, color: C.text }}>
                <b>Vale {x.vale || "(vacío)"}</b> — {x.problemas.join("; ")}
                <div style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>En el Sheet: fecha «{x.original.fechaPedido}» · CN «{x.original.cn}»</div>
                {x.corregible
                  ? <label style={{ display: "inline-flex", gap: 6, alignItems: "center", marginTop: 4, fontSize: 13 }}><input type="checkbox" checked={!!acepta[i]} onChange={(e) => setAcepta((p) => ({ ...p, [i]: e.target.checked }))} /> Registrar con la corrección (pedido {fmtDate(x.fechaCorregida)})</label>
                  : <div style={{ fontSize: 12, color: C.red, marginTop: 4 }}>No se puede registrar hasta corregirlo en el Sheet.</div>}
              </div>
            ))}
          </Card>}

          {!soloRev && plan.upd.length > 0 && <Card style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>Actualizar ({plan.upd.length})</div>
            {plan.upd.map((u, i) => (
              <div key={i} style={{ borderTop: i ? `1px solid ${C.border}` : "none", padding: "8px 0", fontSize: 13 }}>
                <b>Vale {u.vale}</b>
                <div style={{ fontSize: 12, color: C.sub, marginTop: 2, display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {!u.cambios.length && <span>Aviso de datos que faltan actualizado</span>}
                  {u.cambios.map((c, j) => <span key={j}>{ETIQ_CAMPO[c.campo] || c.campo}: <s style={{ color: C.red }}>{fmtCambioSync(c.campo, c.de)}</s> → <b>{fmtCambioSync(c.campo, c.a)}</b></span>)}
                </div>
              </div>
            ))}
          </Card>}

          {!soloRev && plan.add.length > 0 && <Card>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>Añadir ({plan.add.length})</div>
            {plan.add.map((a, i) => (
              <div key={i} style={{ borderTop: i ? `1px solid ${C.border}` : "none", padding: "8px 0", fontSize: 13, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <b>Vale …{String(a.vale).slice(-3)}</b> <span style={{ color: C.sub }}>{a.estupefaciente || a.estupefacienteSheet || "(sin medicamento)"}</span>
                <span style={{ color: C.sub }}>· {a.proveedor || "—"} · pedido {fmtDate(a.fechaPedido)}{a.fechaEntrada ? ` · entrada ${fmtDate(a.fechaEntrada)}` : ""} · {a.udsPedidas} uds</span>
                <Badge level={estadoBadge[estadoPedido(a)]}>{estadoPedido(a)}</Badge>
                {avisoFaltan(a) && <Badge level="warn">{avisoFaltan(a).corto}</Badge>}
              </div>
            ))}
          </Card>}

          {plan.rev.length - nAceptadas > 0 && <div style={{ fontSize: 12, color: C.sub, marginTop: 10 }}>Se quedan fuera {plan.rev.length - nAceptadas} fila(s) a revisar que no has aceptado.</div>}
        </>)}
      </Drawer>
      {syncToast && <div style={{ position: "fixed", bottom: 22, left: "50%", transform: "translateX(-50%)", zIndex: 70, background: C.indigo, color: "#fff", padding: "11px 18px", borderRadius: 12, fontSize: 14, fontWeight: 600, boxShadow: "0 8px 24px rgba(0,0,0,0.25)" }}>{syncToast}</div>}
    </div>
  );
}
const microBtn = { fontSize: 12, height: 28, padding: "0 10px", borderRadius: 7, border: `1px solid ${C.border}`, background: C.card, cursor: "pointer", display: "inline-flex", gap: 5, alignItems: "center", color: C.text, fontWeight: 500 };

/* ===========================================================================
   5) REGISTRO DE MEDICAMENTOS CADUCADOS
=========================================================================== */
function Caducados({ caducados, onCreate, meds, cnMap, declaraciones, onNuevaDeclaracion }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({});
  const [q, setQ] = useState("");
  const [d1, setD1] = useState(""); const [d2, setD2] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [verId, setVerId] = useState(declaraciones.actualId);
  const [openNueva, setOpenNueva] = useState(false);
  const [nombreNueva, setNombreNueva] = useState("");
  const [openPdf, setOpenPdf] = useState(false);
  const [tituloPdf, setTituloPdf] = useState("");
  const [pdfErr, setPdfErr] = useState("");
  useEffect(() => { if (!declaraciones.lista.some((d) => d.id === verId)) setVerId(declaraciones.actualId); }, [declaraciones, verId]);

  const esActual = verId === declaraciones.actualId;
  const decDe = (c) => c.declaracion || "inicial";
  const nombreDe = (id) => { const d = declaraciones.lista.find((x) => x.id === id); return d ? d.nombre : "Declaración"; };
  const countDe = (id) => caducados.filter((c) => decDe(c) === id).length;

  // Al escribir el CN, autocompleta el nombre del medicamento (#15). Editable.
  const setCn = (val) => {
    const hit = cnMap && cnMap[String(val).trim()];
    if (hit) { const m = (meds || []).find((x) => x.codigoV === hit.codigoV); setF((prev) => ({ ...prev, cn: val, nombre: m ? m.nombre : (hit.marca || prev.nombre) })); }
    else { setF((prev) => ({ ...prev, cn: val })); }
  };
  const abrir = () => { setErr(""); setF({}); setOpen(true); };
  const cerrar = () => { setOpen(false); setF({}); setErr(""); };
  const valid = !!(f.cn && f.cn.trim() && f.nombre && f.nombre.trim() && f.fechaCaducidad && Number(f.unidades) > 0);
  const guardar = async () => {
    if (!valid || saving) return;
    setSaving(true); setErr("");
    try { await onCreate({ id: uid(), ...f }); cerrar(); }
    catch (e) { setErr("No se pudo guardar el caducado: " + (e && e.message ? e.message : e)); }
    finally { setSaving(false); }
  };
  const crearNueva = async () => {
    const nombre = nombreNueva.trim(); if (!nombre) return;
    const id = await onNuevaDeclaracion(nombre);
    setVerId(id); setOpenNueva(false); setNombreNueva("");
  };

  // Caducados de la declaración vista (todos, para el PDF) y filtrados por buscador/fechas (para la tabla)
  const deLaDeclaracion = caducados.filter((c) => decDe(c) === verId).sort((a, b) => (b.fechaCaducidad || "").localeCompare(a.fechaCaducidad || ""));
  const list = deLaDeclaracion
    .filter((c) => !q || (c.nombre || "").toLowerCase().includes(q.toLowerCase()) || (c.cn || "").includes(q))
    .filter((c) => (!d1 || c.fechaCaducidad >= d1) && (!d2 || c.fechaCaducidad <= d2));

  // Informe PDF (#13): abre una vista imprimible en ventana nueva → Guardar como PDF / Imprimir
  const generarPdf = () => {
    setPdfErr("");
    const titulo = tituloPdf.trim() || nombreDe(verId);
    const esc = (v) => String(v == null ? "" : v).replace(/[&<>]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[ch]));
    const totalUds = deLaDeclaracion.reduce((s, c) => s + (Number(c.unidades) || 0), 0);
    const filasHtml = deLaDeclaracion.map((c) => `<tr><td>${esc(c.cn)}</td><td>${esc(c.nombre)}</td><td>${esc(c.lote)}</td><td>${esc(fmtDate(c.fechaCaducidad))}</td><td class="r">${esc(c.unidades)}</td></tr>`).join("");
    const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title>` +
      `<style>body{font-family:Arial,Helvetica,sans-serif;color:#1F2937;margin:32px}h1{font-size:20px;margin:0 0 4px}.sub{color:#6B7280;font-size:12px;margin-bottom:18px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #D1D5DB;padding:6px 9px;text-align:left}th{background:#F3F4F6}.r{text-align:right}tfoot td{font-weight:bold;background:#F9FAFB}@media print{body{margin:12mm}}</style>` +
      `</head><body onload="setTimeout(function(){window.print()},250)">` +
      `<h1>${esc(titulo)}</h1>` +
      `<div class="sub">Informe de medicamentos caducados · ${deLaDeclaracion.length} líneas · ${totalUds} unidades · Generado el ${esc(fmtStamp(new Date().toISOString()))}</div>` +
      `<table><thead><tr><th>CN</th><th>Medicamento</th><th>Lote</th><th>Caducidad</th><th class="r">Unidades</th></tr></thead>` +
      `<tbody>${filasHtml || '<tr><td colspan="5" style="text-align:center;color:#6B7280">Sin registros</td></tr>'}</tbody>` +
      `<tfoot><tr><td colspan="4">TOTAL</td><td class="r">${totalUds} uds</td></tr></tfoot></table></body></html>`;
    const w = window.open("", "_blank");
    if (!w) { setPdfErr("Tu navegador ha bloqueado la ventana. Permite las ventanas emergentes para este sitio y vuelve a intentarlo."); return; }
    w.document.write(html); w.document.close(); w.focus();
    setOpenPdf(false); setTituloPdf("");
  };

  return (
    <div>
      <SectionTitle title="Medicamentos caducados" desc="Listado por declaración. Fuente de la Declaración Semestral de Caducados."
        right={esActual && <button style={btnPrimary} onClick={abrir}><Plus size={16} /> Registrar caducado</button>} />

      <Card style={{ marginBottom: 14, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <Field label="Declaración">
          <select style={{ ...inputStyle, minWidth: 240 }} value={verId} onChange={(e) => setVerId(e.target.value)}>
            {[...declaraciones.lista].reverse().map((d) => <option key={d.id} value={d.id}>{d.nombre}{d.id === declaraciones.actualId ? " (actual)" : ""} · {countDe(d.id)} reg.</option>)}
          </select>
        </Field>
        <button style={btnGhost} onClick={() => { setNombreNueva(""); setOpenNueva(true); }}><Plus size={15} /> Empezar nueva declaración</button>
        <button style={btnGhost} onClick={() => { setPdfErr(""); setTituloPdf(nombreDe(verId)); setOpenPdf(true); }}><FileSpreadsheet size={15} /> Informe PDF</button>
      </Card>

      {!esActual && <div style={{ background: C.raised, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 13, color: C.sub }}>Estás viendo una declaración <b>cerrada</b> (solo lectura). Para registrar caducados, cambia a la declaración actual.</div>}

      <Card style={{ marginBottom: 14, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
        <div style={{ flex: 1, minWidth: 220 }}><label style={labelStyle}><Search size={13} style={{ verticalAlign: "middle" }} /> Buscar por nombre o CN</label><input style={inputStyle} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <Field label="Desde"><input type="date" style={{ ...inputStyle, width: 170 }} value={d1} onChange={(e) => setD1(e.target.value)} /></Field>
        <Field label="Hasta"><input type="date" style={{ ...inputStyle, width: 170 }} value={d2} onChange={(e) => setD2(e.target.value)} /></Field>
      </Card>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>CN</th><th style={th}>Nombre</th><th style={th}>Lote</th><th style={th}>Fecha caducidad</th><th style={th}>Uds. caducadas</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={5} style={{ ...td, textAlign: "center", color: C.sub, padding: 26 }}>Sin registros en esta declaración.</td></tr>}
            {list.map((c) => (
              <tr key={c.id}><td style={td}>{c.cn}</td><td style={td}>{c.nombre}</td><td style={td}>{c.lote}</td><td style={td}>{fmtDate(c.fechaCaducidad)}</td><td style={td}>{c.unidades}</td></tr>
            ))}
          </tbody>
        </table>
      </Card>

      {/* Registrar caducado */}
      <Drawer open={open} title="Registrar medicamento caducado" onClose={cerrar}
        footer={<><button style={btnGhost} onClick={cerrar}>Cancelar</button><button style={{ ...btnPrimary, opacity: valid && !saving ? 1 : 0.5 }} disabled={!valid || saving} onClick={guardar}><Save size={15} /> {saving ? "Guardando…" : "Guardar"}</button></>}>
        {err && <div style={errBox}>{err}</div>}
        <Field label="CN (Código Nacional)">
          <input style={reqStyle(!(f.cn && f.cn.trim()))} value={f.cn || ""} onChange={(e) => setCn(e.target.value)} placeholder="Al escribirlo se rellena el nombre del medicamento" />
          {f.cn && cnMap[String(f.cn).trim()] && <div style={{ color: C.green, fontSize: 12, marginTop: 5 }}>✓ Nombre rellenado automáticamente</div>}
        </Field>
        <Field label="Nombre del medicamento"><input style={reqStyle(!(f.nombre && f.nombre.trim()))} value={f.nombre || ""} onChange={(e) => setF({ ...f, nombre: e.target.value })} /></Field>
        <Field label="Lote"><input style={inputStyle} value={f.lote || ""} onChange={(e) => setF({ ...f, lote: e.target.value })} /></Field>
        <Field label="Fecha de caducidad"><input type="date" style={reqStyle(!f.fechaCaducidad)} value={f.fechaCaducidad || ""} onChange={(e) => setF({ ...f, fechaCaducidad: e.target.value })} /></Field>
        <Field label="Unidades caducadas"><input type="number" style={reqStyle(!(Number(f.unidades) > 0))} value={f.unidades || ""} onChange={(e) => setF({ ...f, unidades: e.target.value })} /></Field>
      </Drawer>

      {/* Empezar nueva declaración */}
      <Drawer open={openNueva} title="Empezar nueva declaración" onClose={() => setOpenNueva(false)}
        footer={<><button style={btnGhost} onClick={() => setOpenNueva(false)}>Cancelar</button><button style={{ ...btnPrimary, opacity: nombreNueva.trim() ? 1 : 0.5 }} disabled={!nombreNueva.trim()} onClick={crearNueva}><Plus size={15} /> Crear</button></>}>
        <p style={{ fontSize: 13, color: C.sub, marginTop: 0 }}>La declaración actual (<b>{nombreDe(declaraciones.actualId)}</b>) se guardará y quedará solo para consultar. La nueva empieza vacía.</p>
        <Field label="Nombre de la nueva declaración"><input style={reqStyle(!nombreNueva.trim())} value={nombreNueva} onChange={(e) => setNombreNueva(e.target.value)} placeholder="Ej. Semestral 2026 - 1º" /></Field>
      </Drawer>

      {/* Informe PDF */}
      <Drawer open={openPdf} title="Generar informe PDF" onClose={() => setOpenPdf(false)}
        footer={<><button style={btnGhost} onClick={() => setOpenPdf(false)}>Cancelar</button><button style={btnPrimary} onClick={generarPdf}><FileSpreadsheet size={15} /> Generar</button></>}>
        {pdfErr && <div style={errBox}>{pdfErr}</div>}
        <p style={{ fontSize: 13, color: C.sub, marginTop: 0 }}>Se abrirá una vista imprimible con los <b>{deLaDeclaracion.length}</b> registros de esta declaración. Desde ahí elige <b>Guardar como PDF</b> o imprime.</p>
        <Field label="Título del informe"><input style={inputStyle} value={tituloPdf} onChange={(e) => setTituloPdf(e.target.value)} placeholder="Título del informe" /></Field>
      </Drawer>
    </div>
  );
}

/* ===========================================================================
   6) REGISTRO DE INCIDENCIAS
=========================================================================== */
function Incidencias({ incidencias, onCreate, onUpdate, prefill, clearPrefill, meds }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => { if (prefill) { setF({ estado: "Pendiente", ...prefill }); setErr(""); setOpen(true); } }, [prefill]);

  const cerrar = () => { setOpen(false); setF({}); setErr(""); if (clearPrefill) clearPrefill(); };
  const valid = !!(f.tipo && f.medicamento && f.fechaHora && f.sistema && f.descripcion && f.descripcion.trim() && (f.tipo !== "Otro" || (f.tipoOtro && f.tipoOtro.trim())));
  const guardar = async () => {
    if (!valid || saving) return;
    setSaving(true); setErr("");
    try {
      if (f.id) await onUpdate(f); else await onCreate({ id: uid(), estado: "Pendiente", ...f });
      cerrar();
    } catch (e) { setErr("No se pudo guardar la incidencia: " + (e && e.message ? e.message : e)); }
    finally { setSaving(false); }
  };
  const abrir = (inc) => { setErr(""); setF(inc || { estado: "Pendiente", fechaHora: new Date().toISOString().slice(0, 16) }); setOpen(true); };

  const stats = {
    activas: incidencias.filter((i) => i.estado !== "Resuelta").length,
    pend: incidencias.filter((i) => i.estado === "Pendiente").length,
    resueltasMes: incidencias.filter((i) => i.estado === "Resuelta").length,
    total: incidencias.length,
  };
  const grupos = ["Pendiente", "En revisión", "Resuelta"];

  return (
    <div>
      <SectionTitle title="Registro de incidencias" desc="Movimientos anómalos documentados con su resolución." right={<button style={btnPrimary} onClick={() => abrir()}><Plus size={16} /> Nueva incidencia</button>} />
      <div style={{ display: "flex", gap: 12, marginBottom: 18, flexWrap: "wrap" }}>
        <StatCard icon={<AlertTriangle size={18} />} label="Activas" value={stats.activas} tone="warn" />
        <StatCard icon={<Clock size={18} />} label="Pendientes" value={stats.pend} tone="crit" />
        <StatCard icon={<CheckCircle2 size={18} />} label="Resueltas" value={stats.resueltasMes} tone="ok" />
        <StatCard icon={<ListChecks size={18} />} label="Total historial" value={stats.total} tone="info" />
      </div>
      {grupos.map((g) => {
        const items = incidencias.filter((i) => (i.estado || "Pendiente") === g);
        if (!items.length) return null;
        return (
          <div key={g} style={{ marginBottom: 18 }}>
            <div style={{ fontWeight: 600, color: C.sub, fontSize: 13, marginBottom: 8 }}>{g} <span style={{ fontFamily: FONT_MONO, color: C.muted, fontWeight: 400 }}>{items.length}</span></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(250px,1fr))", gap: 12 }}>
              {items.map((i) => (
                <Card key={i.id} style={{ cursor: "pointer" }} >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div style={{ fontWeight: 600, color: C.text, fontSize: 14 }}>{i.tipo === "Otro" ? (i.tipoOtro || "Otro") : (i.tipo || "Incidencia")}</div>
                    <Badge level={i.estado === "Resuelta" ? "ok" : i.estado === "En revisión" ? "info" : "warn"}>{i.estado}</Badge>
                  </div>
                  <div style={{ fontSize: 13, color: C.sub, marginTop: 6 }}>{i.medicamento}</div>
                  <div style={{ fontSize: 12, color: C.sub, marginTop: 4 }}>{i.fechaHora ? fmtDateTime(new Date(i.fechaHora)) : "—"} · {i.sistema} · {i.cantidad} uds</div>
                  {i.descripcion && <div style={{ fontSize: 12, color: C.text, marginTop: 8 }}>{i.descripcion.slice(0, 110)}{i.descripcion.length > 110 ? "…" : ""}</div>}
                  <button style={{ ...microBtn, marginTop: 10 }} onClick={() => abrir(i)}>Abrir <ChevronRight size={13} /></button>
                </Card>
              ))}
            </div>
          </div>
        );
      })}
      {incidencias.length === 0 && <Card><Empty icon={<ShieldAlert size={26} />} text="Sin incidencias registradas." /></Card>}

      <Drawer open={open} wide title={f.id ? "Editar incidencia" : "Nueva incidencia"} onClose={cerrar}
        footer={<><button style={btnGhost} onClick={cerrar}>Cancelar</button><button style={{ ...btnPrimary, opacity: valid && !saving ? 1 : 0.5 }} disabled={!valid || saving} onClick={guardar}><Save size={15} /> {saving ? "Guardando…" : "Guardar"}</button></>}>
        {err && <div style={errBox}>{err}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <Field label="Tipo de incidencia"><select style={reqStyle(!f.tipo)} value={f.tipo || ""} onChange={(e) => setF({ ...f, tipo: e.target.value, ...(e.target.value !== "Otro" ? { tipoOtro: "" } : {}) })}><option value="">—</option>{TIPOS_INCIDENCIA.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Sistema involucrado"><select style={reqStyle(!f.sistema)} value={f.sistema || ""} onChange={(e) => setF({ ...f, sistema: e.target.value })}><option value="">—</option>{SISTEMAS.map((s) => <option key={s}>{s}</option>)}</select></Field>
        </div>
        {f.tipo === "Otro" && (
          <Field label="Especifica el tipo"><input style={reqStyle(!(f.tipoOtro && f.tipoOtro.trim()))} value={f.tipoOtro || ""} onChange={(e) => setF({ ...f, tipoOtro: e.target.value })} placeholder="Describe brevemente el tipo de incidencia" /></Field>
        )}
        <Field label="Medicamento comprometido (Código V + nombre)">
          <select style={reqStyle(!f.medicamento)} value={f.medicamento || ""} onChange={(e) => setF({ ...f, medicamento: e.target.value })}>
            <option value="">—</option>{meds.map((m) => <option key={m.codigoV} value={`${m.codigoV} · ${m.nombre}`}>{m.codigoV} · {m.nombre}</option>)}
          </select>
        </Field>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <Field label="Fecha y hora"><input type="datetime-local" style={reqStyle(!f.fechaHora)} value={f.fechaHora || ""} onChange={(e) => setF({ ...f, fechaHora: e.target.value })} /></Field>
          <Field label="Cantidad afectada"><input type="number" style={inputStyle} value={f.cantidad || ""} onChange={(e) => setF({ ...f, cantidad: e.target.value })} /></Field>
        </div>
        <Field label="Movimiento registrado (lo que apareció en el sistema)"><input style={inputStyle} value={f.movimiento || ""} onChange={(e) => setF({ ...f, movimiento: e.target.value })} /></Field>
        <Field label="Descripción del problema"><textarea style={{ ...reqStyle(!(f.descripcion && f.descripcion.trim())), minHeight: 70 }} value={f.descripcion || ""} onChange={(e) => setF({ ...f, descripcion: e.target.value })} /></Field>
        <Field label="Medida correctiva adoptada (puede rellenarse después)"><textarea style={{ ...inputStyle, minHeight: 70 }} value={f.medida || ""} onChange={(e) => setF({ ...f, medida: e.target.value })} /></Field>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
          <Field label="Estado"><select style={inputStyle} value={f.estado || "Pendiente"} onChange={(e) => setF({ ...f, estado: e.target.value })}>{["Pendiente", "En revisión", "Resuelta"].map((s) => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Farmacéutico que registra"><input style={inputStyle} value={f.farmaceutico || ""} onChange={(e) => setF({ ...f, farmaceutico: e.target.value })} /></Field>
        </div>
      </Drawer>
    </div>
  );
}

/* ===========================================================================
   INICIO
=========================================================================== */
/* ---------------------------------------------------------------------------
   INICIO · gráfica de stock frente a la banda MIN–MAX (solo presentación)
   Usa los mismos datos y el mismo stockLevel que los avisos de reposición.
--------------------------------------------------------------------------- */
const fechaCorta = (v) => { const d = toDate(v); return d ? `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}` : String(v || ""); };
const COLOR_NIVEL = { crit: C.red, warn: C.yellow, ok: C.green };
const numOrNull = (v) => (v === "" || v == null || isNaN(Number(v)) ? null : Number(v));

// Serie de ATHOS REAL por semana para cada Código V (vacío ≠ 0: los vacíos no se dibujan)
function seriesStock(inventarios) {
  const porV = {};
  for (const r of inventarios || []) {
    if (!r || !r.codigoV || !r.fecha) continue;
    const v = numOrNull(r.real);
    if (v == null) continue;
    (porV[r.codigoV] = porV[r.codigoV] || {})[r.fecha] = { fecha: r.fecha, real: v, nombre: r.nombre, grupo: r.grupo };
  }
  const out = {};
  for (const cv of Object.keys(porV)) out[cv] = Object.values(porV[cv]).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  return out;
}

function TooltipStock({ active, payload, med }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload;
  const sl = stockLevel(p.real, med);
  return (
    <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 10px", boxShadow: "0 8px 24px rgba(17,17,17,0.10)", fontFamily: FONT_APP, minWidth: 150 }}>
      <div style={{ fontSize: 12, color: C.muted }}>{fmtDate(p.fecha)}</div>
      <div style={{ fontSize: 18, fontWeight: 500, color: C.text, marginTop: 2, fontVariantNumeric: "tabular-nums" }}>{p.real} <span style={{ fontSize: 12, color: C.muted, fontWeight: 400 }}>uds</span></div>
      {sl && <div style={{ marginTop: 6 }}><Badge level={sl.level}>{sl.txt}</Badge></div>}
    </div>
  );
}

function GraficaStock({ serie, med }) {
  const reduce = useReducedMotion();
  const min = med ? numOrNull(med.min) : null;
  const max = med ? numOrNull(med.max) : null;
  const conBanda = min != null && max != null && !(min === 0 && max === 0);
  const datos = serie.slice(-16);
  const techo = Math.max(...datos.map((d) => d.real), conBanda ? max : 0) * 1.12 || 10;
  const idGrad = "gradStock";
  const Punto = (props) => {
    const { cx, cy, payload, index } = props;
    if (cx == null || cy == null) return null;
    const sl = stockLevel(payload.real, med);
    const ult = index === datos.length - 1;
    return <circle cx={cx} cy={cy} r={ult ? 5 : 3.5} fill={ult ? (sl ? COLOR_NIVEL[sl.level] : C.accent) : C.card} stroke={sl ? COLOR_NIVEL[sl.level] : C.accent} strokeWidth={ult ? 2.5 : 1.75} />;
  };
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={datos} margin={{ top: 12, right: 12, bottom: 0, left: -8 }}>
        <defs>
          <linearGradient id={idGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.accent} stopOpacity={0.16} />
            <stop offset="100%" stopColor={C.accent} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke="#EDEDEF" />
        {conBanda && <ReferenceArea y1={min} y2={max} fill={C.green} fillOpacity={0.06} stroke="none" ifOverflow="extendDomain" />}
        {conBanda && <ReferenceLine y={max} stroke="#A1A1AA" strokeDasharray="3 4" label={{ value: `MAX ${max}`, position: "insideTopRight", fill: C.muted, fontSize: 11, fontFamily: "Geist Mono, monospace" }} />}
        {conBanda && <ReferenceLine y={min} stroke={C.red} strokeOpacity={0.55} strokeDasharray="3 4" label={{ value: `MIN ${min}`, position: "insideBottomRight", fill: C.red, fontSize: 11, fontFamily: "Geist Mono, monospace" }} />}
        <XAxis dataKey="fecha" tickFormatter={fechaCorta} tickLine={false} axisLine={false} tick={{ fill: C.muted, fontSize: 11, fontFamily: "Geist Mono, monospace" }} minTickGap={18} dy={6} />
        <YAxis domain={[0, Math.ceil(techo)]} tickLine={false} axisLine={false} tick={{ fill: C.muted, fontSize: 11, fontFamily: "Geist Mono, monospace" }} width={52} allowDecimals={false} />
        <Tooltip content={<TooltipStock med={med} />} cursor={{ stroke: C.accent, strokeOpacity: 0.25, strokeWidth: 1 }} />
        <Area type="monotone" dataKey="real" stroke={C.accent} strokeWidth={2.25} fill={`url(#${idGrad})`} dot={<Punto />} activeDot={{ r: 5, fill: C.accent, stroke: C.card, strokeWidth: 2 }}
          isAnimationActive={!reduce} animationDuration={900} animationEasing="ease-out" />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function PanelStock({ inventarios, medByV }) {
  const series = useMemo(() => seriesStock(inventarios), [inventarios]);
  // Último recuento conocido de cada medicamento con niveles MIN/MAX
  const ultimos = useMemo(() => Object.entries(series).map(([cv, sr]) => {
    const u = sr[sr.length - 1]; const med = medByV[cv];
    const sl = stockLevel(u.real, med);
    const max = med ? numOrNull(med.max) : null;
    return { cv, nombre: (med && med.nombre) || u.nombre || cv, grupo: (med && med.grupo) || u.grupo, real: u.real, fecha: u.fecha, sl, med, ratio: max ? u.real / max : null, n: sr.length };
  }), [series, medByV]);
  const [grupo, setGrupo] = useState("ORAL");
  const delGrupo = ultimos.filter((x) => x.grupo === grupo);
  const orden = { crit: 0, warn: 1, ok: 2 };
  const ranking = [...delGrupo].filter((x) => x.sl).sort((a, b) => (orden[a.sl.level] - orden[b.sl.level]) || ((a.ratio ?? 9) - (b.ratio ?? 9)));
  const porDefecto = (ranking[0] || delGrupo[0] || {}).cv;
  const [sel, setSel] = useState(null);
  const cv = sel && delGrupo.some((x) => x.cv === sel) ? sel : porDefecto;
  const actual = ultimos.find((x) => x.cv === cv);
  const nCrit = delGrupo.filter((x) => x.sl && x.sl.level === "crit").length;
  const nWarn = delGrupo.filter((x) => x.sl && x.sl.level === "warn").length;

  if (!ultimos.length) {
    return <Card style={{ marginBottom: 16 }}><Empty icon={<ClipboardList size={22} />} text="Cuando guardes inventarios verás aquí la evolución del stock frente a sus niveles MIN y MAX." /></Card>;
  }
  return (
    <div className="ef-in ef-in-2 ef-hero" style={{ marginBottom: 16 }}>
      <Card style={{ minWidth: 0, padding: "20px 20px 12px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, color: C.muted }}>Stock frente a MIN–MAX · ATHOS REAL por semana</div>
            <div style={{ fontSize: 18, fontWeight: 500, color: C.text, marginTop: 4, display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              {actual ? nombreSinCodigoV(actual.nombre) : "—"}
              {actual && <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: C.muted, fontWeight: 400 }}>{actual.cv}</span>}
            </div>
          </div>
          <GroupToggle value={grupo} onChange={(g) => { setGrupo(g); setSel(null); }} />
        </div>
        {actual && (
          <div style={{ display: "flex", gap: 24, marginTop: 14, flexWrap: "wrap", alignItems: "flex-end" }}>
            <div>
              <div style={{ fontSize: 32, fontWeight: 500, letterSpacing: "-0.02em", color: C.text, lineHeight: 1 }}><Cifra key={actual.cv} value={actual.real} /> <span style={{ fontSize: 13, color: C.muted, fontWeight: 400, letterSpacing: 0 }}>uds el {fechaCorta(actual.fecha)}</span></div>
            </div>
            {actual.sl && <Badge level={actual.sl.level}>{actual.sl.txt}</Badge>}
            {actual.med && numOrNull(actual.med.max) != null && <span style={{ fontSize: 12, color: C.muted, fontFamily: FONT_MONO }}>MIN {actual.med.min} · MAX {actual.med.max}</span>}
          </div>
        )}
        <div style={{ marginTop: 8 }}>
          {actual && <GraficaStock key={actual.cv} serie={series[actual.cv]} med={actual.med} />}
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 12, color: C.muted, padding: "4px 4px 6px", flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ width: 14, height: 2, background: C.accent, borderRadius: 2 }} />Stock contado</span>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ width: 14, height: 10, background: C.green, opacity: 0.18, borderRadius: 3 }} />Banda MIN–MAX</span>
          <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}><span style={{ width: 8, height: 8, borderRadius: 999, border: `2px solid ${C.red}` }} />Bajo mínimo</span>
        </div>
      </Card>

      <Card style={{ minWidth: 0, padding: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "18px 20px 12px", borderBottom: `1px solid ${C.border}` }}>
          <div style={{ fontSize: 13, color: C.muted }}>Nivel de stock · último recuento</div>
          <div style={{ display: "flex", gap: 14, marginTop: 6, fontSize: 13, color: C.sub }}>
            <span><b style={{ fontWeight: 500, color: C.red, fontVariantNumeric: "tabular-nums" }}>{nCrit}</b> bajo mínimo</span>
            <span><b style={{ fontWeight: 500, color: C.yellow, fontVariantNumeric: "tabular-nums" }}>{nWarn}</b> por debajo del máximo</span>
          </div>
        </div>
        <div style={{ overflowY: "auto", maxHeight: 392, padding: 6 }}>
          {ranking.map((x, i) => {
            const on = x.cv === cv;
            const max = numOrNull(x.med.max), min = numOrNull(x.med.min);
            const pct = Math.min(1, x.real / (max || 1));
            const pMin = max ? Math.min(1, min / max) : 0;
            return (
              <button key={x.cv} onClick={() => setSel(x.cv)} className="ef-nav" style={{ width: "100%", textAlign: "left", border: "none", cursor: "pointer", borderRadius: 8, padding: "9px 12px", background: on ? C.raised : "transparent", display: "block", boxShadow: on ? "inset 0 0 0 1px rgba(17,17,17,0.05)" : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                  <span style={{ fontSize: 13, color: C.text, fontWeight: on ? 500 : 400, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nombreSinCodigoV(x.nombre)}</span>
                  <span style={{ fontSize: 12, fontFamily: FONT_MONO, color: x.sl.level === "ok" ? C.muted : COLOR_NIVEL[x.sl.level], flexShrink: 0 }}>{x.real}<span style={{ color: C.muted }}>/{max}</span></span>
                </div>
                <div style={{ position: "relative", height: 4, borderRadius: 4, background: "#EDEDEF", marginTop: 7, overflow: "visible" }}>
                  <div className="ef-grow" style={{ animationDelay: `${Math.min(i, 12) * 35}ms`, position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.max(2, pct * 100)}%`, borderRadius: 4, background: COLOR_NIVEL[x.sl.level] }} />
                  <div title={`MIN ${min}`} style={{ position: "absolute", left: `${pMin * 100}%`, top: -3, width: 1.5, height: 10, background: C.text, opacity: 0.35 }} />
                </div>
              </button>
            );
          })}
          {ranking.length === 0 && <Empty small icon={<Pill size={18} />} text="Sin recuentos con niveles en este grupo." />}
        </div>
      </Card>
    </div>
  );
}

function Inicio({ pedidos = [], inventarios, incidencias, alertas, resumenAlertas, medByV, config, goTo, avisosPrevision = [], hayConsumos }) {
  const fechas = [...new Set(inventarios.map((r) => r.fecha))].sort().reverse();
  const ultima = fechas[0];
  const ultInv = inventarios.filter((r) => r.fecha === ultima);

  // Estadísticas (1, 2, 3, 5), cada una separada en Orales / Intravenosos
  const grupoDeV = (cv) => (medByV[cv] ? medByV[cv].grupo : null);
  const grupoInc = (i) => grupoDeV((String(i.medicamento || "").match(/([VYT]\d{5})/) || [])[1]);
  const nivelFila = (r) => { const cat = medCat(r.codigoV, r.grupo); return nivelPeor(nivelDescuadre(r.descRealD07, cat, config), nivelDescuadre(r.descD07Maestro, cat, config)); };
  const cont = (arr, g) => arr.filter((x) => x === g).length;
  const incGr = (incidencias || []).filter((i) => (i.estado || "Pendiente") !== "Resuelta").map(grupoInc);
  const alGr = (alertas || []).filter((a) => a.estado === "pendiente").map((a) => grupoDeV(a.codigoV));
  const rojoGr = ultInv.filter((r) => nivelFila(r) === "crit").map((r) => r.grupo);
  const diasDe = (g) => { const u = inventarios.filter((r) => r.grupo === g).map((r) => r.fecha).filter(Boolean).sort().reverse()[0]; return u ? `${Math.floor((Date.now() - new Date(u).getTime()) / 86400000)} d` : "—"; };

  // Estupefacientes que hay que pedir (desde el último inventario guardado) — #21
  const conNivel = ultInv.map((r) => ({ r, sl: stockLevel(Number(r.real || 0), medByV[r.codigoV]) })).filter((x) => x.sl);
  const bajoMin = conNivel.filter((x) => x.sl.level === "crit").map((x) => x.r);
  const bajoMax = conNivel.filter((x) => x.sl.level === "warn").map((x) => x.r);
  const filaPedir = (r, level) => (
    <div key={r.codigoV} style={{ border: `1px solid ${level === "crit" ? C.red : C.yellow}`, background: level === "crit" ? C.redBg : C.yellowBg, borderRadius: 10, padding: "8px 12px", marginBottom: 6, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
      <span aria-hidden style={{ width: 7, height: 7, borderRadius: 999, background: level === "crit" ? C.red : C.yellow, flexShrink: 0 }} />
      <div style={{ flex: 1, minWidth: 0 }}><span style={{ color: C.text, fontSize: 14 }}>{r.nombre}</span> <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: C.muted }}>{r.codigoV}</span></div>
      <span style={{ fontSize: 12, color: C.muted, whiteSpace: "nowrap", fontFamily: FONT_MONO }}>{r.real} uds</span>
    </div>
  );
  // Lista de "hay que pedir" separada por Orales / Intravenosos
  const subCab = { fontSize: 12, fontWeight: 600, color: C.sub, display: "flex", gap: 6, alignItems: "center" };
  const seccionPedir = (filas, level) => {
    const orales = filas.filter((r) => r.grupo === "ORAL");
    const iv = filas.filter((r) => r.grupo === "IV");
    return (
      <>
        {orales.length > 0 && <div style={{ ...subCab, margin: "2px 0 6px" }}><Pill size={13} /> Orales</div>}
        {orales.map((r) => filaPedir(r, level))}
        {iv.length > 0 && <div style={{ ...subCab, margin: `${orales.length ? 12 : 2}px 0 6px` }}><Syringe size={13} /> Intravenosos</div>}
        {iv.map((r) => filaPedir(r, level))}
      </>
    );
  };

  return (
    <div>
      <SectionTitle title="Inicio" desc="Estado general de la gestión de estupefacientes del Servicio de Farmacia" />

      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16 }}>
        <SplitStat className="ef-in ef-in-1" icon={<AlertTriangle size={16} />} label="Incidencias sin resolver" oral={cont(incGr, "ORAL")} iv={cont(incGr, "IV")} tone={incGr.length ? "warn" : "ok"} />
        <SplitStat className="ef-in ef-in-2" icon={<Bell size={16} />} label="Alertas pendientes" oral={cont(alGr, "ORAL")} iv={cont(alGr, "IV")} tone={alGr.length ? "warn" : "ok"} />
        <SplitStat className="ef-in ef-in-3" icon={<ShieldAlert size={16} />} label="Descuadres graves" oral={cont(rojoGr, "ORAL")} iv={cont(rojoGr, "IV")} tone={rojoGr.length ? "crit" : "ok"} />
        <SplitStat className="ef-in ef-in-4" icon={<ClipboardList size={16} />} label="Desde el último inventario" oral={diasDe("ORAL")} iv={diasDe("IV")} tone="info" />
      </div>

      <PanelStock inventarios={inventarios} medByV={medByV} />

      <Card className="ef-in ef-in-3" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <div>
            <div style={{ fontSize: 13, color: C.muted }}>Flujo de pedidos · últimos 90 días</div>
            <div style={{ fontSize: 16, fontWeight: 500, color: C.text, marginTop: 2 }}>Dónde está cada pedido</div>
          </div>
          <button style={btnGhost} onClick={() => goTo("pedidos")}>Registro de pedidos <ArrowRight size={14} /></button>
        </div>
        <FlujoPedidos pedidos={pedidos} dias={90} />
      </Card>

      {/* HERO: estupefacientes que hay que pedir (#21) */}
      <Card className="ef-in ef-in-4" style={{ marginBottom: 16, borderColor: bajoMin.length ? C.red : bajoMax.length ? C.yellow : C.border }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 6 }}>
          <div style={{ fontSize: 16, fontWeight: 500, color: C.text, display: "flex", gap: 10, alignItems: "center" }}><PackageSearch size={18} color={C.muted} /> Estupefacientes que hay que pedir</div>
          <button style={btnPrimary} onClick={() => goTo("pedidos")}>Ir a pedidos <ArrowRight size={15} /></button>
        </div>
        {ultInv.length === 0 ? (
          <Empty icon={<PackageSearch size={26} />} text="Registra un inventario para ver qué estupefacientes hay que pedir." />
        ) : (bajoMin.length === 0 && bajoMax.length === 0) ? (
          <div style={{ display: "flex", gap: 8, alignItems: "center", color: C.green, fontWeight: 600, fontSize: 15, padding: "12px 0" }}><CheckCircle2 size={20} /> Todo el stock está en niveles óptimos. No hay que pedir nada.</div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 18, marginTop: 12 }}>
            <div>
              <div style={{ fontSize: 14, color: C.sub, marginBottom: 10, display: "flex", gap: 8, alignItems: "baseline" }}><span style={{ fontSize: 28, fontWeight: 500, color: C.red, letterSpacing: "-0.02em" }}><Cifra value={bajoMin.length} /></span> bajo mínimo · urgente a COFARTE</div>
              {bajoMin.length ? seccionPedir(bajoMin, "crit") : <div style={{ fontSize: 13, color: C.sub }}>Ninguno.</div>}
            </div>
            <div>
              <div style={{ fontSize: 14, color: C.sub, marginBottom: 10, display: "flex", gap: 8, alignItems: "baseline" }}><span style={{ fontSize: 28, fontWeight: 500, color: C.yellow, letterSpacing: "-0.02em" }}><Cifra value={bajoMax.length} /></span> por debajo del máximo · pedir a laboratorio</div>
              {bajoMax.length ? seccionPedir(bajoMax, "warn") : <div style={{ fontSize: 13, color: C.sub }}>Ninguno.</div>}
            </div>
          </div>
        )}
      </Card>

      {/* Previsión: hay que pedir (avisos calculados al cargar, F7) */}
      <Card className="ef-in ef-in-5" style={{ marginBottom: 16, borderColor: avisosPrevision.length ? (avisosPrevision.some((a) => a.nivel === "crit") ? C.red : C.yellow) : C.border }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontSize: 16, fontWeight: 500, color: C.text, display: "flex", gap: 10, alignItems: "center" }}><TrendingDown size={18} color={C.muted} /> Previsión de pedidos</div>
          <button style={btnGhost} onClick={() => goTo("prevision")}>Ver previsión <ArrowRight size={14} /></button>
        </div>
        {!hayConsumos ? (
          <div style={{ marginTop: 10, fontSize: 13, color: C.sub }}>No hay consumos registrados. Introdúcelos en Previsión para calcular cuándo pedir cada estupefaciente.</div>
        ) : avisosPrevision.length === 0 ? (
          <div style={{ marginTop: 10, display: "flex", gap: 8, alignItems: "center", color: C.green, fontWeight: 600, fontSize: 14 }}><CheckCircle2 size={18} /> Ningún estupefaciente requiere pedido en los próximos 15 días.</div>
        ) : (<>
          <div style={{ fontWeight: 600, color: C.text, marginTop: 10, display: "flex", gap: 8, alignItems: "center" }}>
            <BellRing size={16} color={avisosPrevision.some((a) => a.nivel === "crit") ? C.red : C.yellow} />
            Hay que pedir {avisosPrevision.length} {avisosPrevision.length === 1 ? "estupefaciente" : "estupefacientes"}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(280px,1fr))", gap: 8, marginTop: 10 }}>
            {avisosPrevision.map((a) => (
              <button key={a.codigoV} onClick={() => goTo("prevision")} style={{ textAlign: "left", cursor: "pointer", border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 11px", background: a.nivel === "crit" ? C.redBg : C.yellowBg }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{a.nombre}</div>
                <div style={{ fontSize: 12, color: C.sub, marginTop: 2 }}><span style={{ fontFamily: FONT_MONO }}>{a.codigoV}</span> · {a.accion} · {a.dias === 0 ? "hoy" : `en ${a.dias} días`}</div>
                <div style={{ fontSize: 11.5, color: C.sub, marginTop: 2 }}>stock {a.stock} uds · umbral {a.umbral} · {a.origen}</div>
              </button>
            ))}
          </div>
          <div style={{ fontSize: 11.5, color: C.sub, marginTop: 9 }}>No se avisa de los que ya tienen pedido en curso registrado en el Registro de pedidos.</div>
        </>)}
      </Card>

      {/* Detector de alertas (resumen del último análisis) */}
      <Card className="ef-in ef-in-5">
        <div style={{ fontSize: 16, fontWeight: 500, color: C.text, display: "flex", gap: 10, alignItems: "center" }}><ShieldAlert size={18} color={C.muted} /> Detector de alertas
          {resumenAlertas && resumenAlertas.fecha && <span style={{ marginLeft: "auto" }}><Badge level={resumenAlertas.criticas ? "crit" : "ok"}>{resumenAlertas.criticas} críticas</Badge></span>}
        </div>
        {(!resumenAlertas || !resumenAlertas.fecha) ? (
          <Empty small icon={<ShieldAlert size={22} />} text="Aún no has ejecutado el Detector de alertas." />
        ) : (
          <div style={{ marginTop: 10 }}>
            <div style={{ fontSize: 13, color: C.text }}>Último análisis: <b>{resumenAlertas.criticas}</b> críticas · <b>{resumenAlertas.vigilar}</b> de vigilar</div>
            <div style={{ fontSize: 12, color: C.sub, marginTop: 2 }}>{fmtDateTime(new Date(resumenAlertas.fecha))}</div>
            <button style={{ ...microBtn, marginTop: 10, background: C.accent, color: "#fff", border: "none" }} onClick={() => goTo("detector")}>Ver detalle en el Detector <ArrowRight size={13} /></button>
          </div>
        )}
      </Card>
    </div>
  );
}

function Empty({ icon, text, small }) {
  return (
    <div style={{ textAlign: "center", padding: small ? "16px 8px" : "36px 16px", color: C.muted }}>
      <div style={{ display: "inline-flex", padding: small ? 8 : 12, borderRadius: 12, background: C.raised, color: C.muted }}>{icon}</div>
      <div style={{ marginTop: 10, fontSize: small ? 12 : 14, color: C.sub }}>{text}</div>
    </div>
  );
}

/* ===========================================================================
   ALERTAS (accionables)
=========================================================================== */
function AlertasView({ alertas, onEstado, onPedir }) {
  const [tipo, setTipo] = useState("todos");
  const [verCerradas, setVerCerradas] = useState(false);

  const codigos = useMemo(() => {
    const s = new Set();
    alertas.forEach((a) => String(a.codigos || "").split(/\s+/).filter(Boolean).forEach((c) => s.add(c)));
    return Array.from(s).sort();
  }, [alertas]);

  const filtradas = alertas.filter((a) => {
    if (!verCerradas && a.estado !== "pendiente") return false;
    if (tipo === "todos") return true;
    if (tipo === "pedido") return a.tipo === "pedido";
    if (tipo === "descuadre") return a.tipo === "descuadre";
    return String(a.codigos || "").split(/\s+/).includes(tipo);
  });
  const pend = alertas.filter((a) => a.estado === "pendiente").length;
  const estadoBadgeLevel = { pendiente: "warn", hecha: "ok", descartada: "none" };

  return (
    <div>
      <SectionTitle title="Alertas" desc="Avisos de reposición (pedir medicamento) y alertas del Detector (E01–E12), accionables."
        right={<div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <select style={{ ...inputStyle, width: "auto" }} value={tipo} onChange={(e) => setTipo(e.target.value)}>
            <option value="todos">Todos los tipos</option>
            <option value="pedido">Pedido (reposición)</option>
            <option value="descuadre">Descuadre (inventario)</option>
            {codigos.map((c) => <option key={c} value={c}>{c}{ERROR_CATALOG[c] ? ` · ${ERROR_CATALOG[c].nombre}` : ""}</option>)}
          </select>
          <label style={{ display: "inline-flex", gap: 6, alignItems: "center", fontSize: 13, color: C.text, cursor: "pointer" }}>
            <input type="checkbox" checked={verCerradas} onChange={(e) => setVerCerradas(e.target.checked)} /> Ver hechas/descartadas
          </label>
        </div>} />

      <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <Badge level={pend ? "warn" : "ok"}>{pend} pendientes</Badge>
        <Badge level="none">{alertas.length} en total</Badge>
      </div>

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
            <thead><tr>
              <th style={th}>Nivel</th><th style={th}>Tipo</th><th style={th}>Medicamento</th>
              <th style={th}>Código V</th><th style={th}>Fecha</th><th style={th}>Detalle</th>
              <th style={th}>Estado</th><th style={th}>Acciones</th>
            </tr></thead>
            <tbody>
              {filtradas.length === 0 && <tr><td colSpan={8} style={{ ...td, textAlign: "center", color: C.sub, padding: 26 }}>Sin alertas para este filtro.</td></tr>}
              {filtradas.map((a) => (
                <tr key={a.id} style={{ background: a.estado !== "pendiente" ? "#F9FAFB" : (rowBg[a.nivel] || "#fff") }}>
                  <td style={td}><Badge level={a.nivel || "none"}>{a.nivel === "crit" ? "Crítica" : a.nivel === "orange" ? "Moderada" : a.nivel === "warn" ? "Vigilar" : "—"}</Badge></td>
                  <td style={td}>{a.tipo === "pedido" ? <Badge level="info">Pedido</Badge>
                    : a.tipo === "descuadre" ? <Badge level={a.nivel || "warn"}>Descuadre</Badge> : (
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {String(a.codigos || "").split(/\s+/).filter(Boolean).map((c) => <Badge key={c} level={ERROR_CATALOG[c] ? ERROR_CATALOG[c].nivel : "none"}>{c}</Badge>)}
                    </div>
                  )}</td>
                  <td style={{ ...td, minWidth: 200 }}>{a.medicamento}</td>
                  <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{a.codigoV || "—"}</td>
                  <td style={{ ...td, whiteSpace: "nowrap" }}>{a.fecha ? (String(a.fecha).includes("-") ? fmtDate(a.fecha) : a.fecha) : "—"}</td>
                  <td style={td}>{a.detalle}</td>
                  <td style={td}><Badge level={estadoBadgeLevel[a.estado] || "none"}>{a.estado}</Badge></td>
                  <td style={td}>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {a.estado === "pendiente" ? <>
                        {a.tipo === "pedido" && <button style={{ ...microBtn, background: C.accent, color: "#fff", border: "none" }} onClick={() => onPedir(a)}><PackageSearch size={13} /> Pedir</button>}
                        <button style={microBtn} onClick={() => onEstado(a.id, "hecha")}><CheckCircle2 size={13} /> Hecha</button>
                        <button style={microBtn} onClick={() => onEstado(a.id, "descartada")}><X size={13} /> Descartar</button>
                      </> : (
                        <button style={microBtn} onClick={() => onEstado(a.id, "pendiente")}><RefreshCw size={13} /> Reabrir</button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/* ===========================================================================
   CONFIGURACIÓN (#6) — umbrales de color de descuadre y cuándo generan alerta
=========================================================================== */
function ConfiguracionView({ config, onSave, cnCatalogo, meds, onSaveCn, onSaveNiveles }) {
  const [tab, setTab] = useState("descuadres");
  const medByV = useMemo(() => Object.fromEntries((meds || []).map((m) => [m.codigoV, m])), [meds]);

  // --- Descuadres: colores + cuándo se genera alerta ---
  const [c, setC] = useState(() => mergeConfig(config));
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState(false);
  useEffect(() => { setC(mergeConfig(config)); }, [config]);
  const cats = [["oral", "Orales", <Pill size={15} key="p" />], ["iv", "Intravenosos", <Syringe size={15} key="s" />], ["fenta", "Fentanilo 150 mcg/3mL (V07610)", <Syringe size={15} key="f" />]];
  const setUmbral = (cat, campo, val) => { setOk(false); setC((p) => ({ ...p, descuadre: { ...p.descuadre, [cat]: { ...p.descuadre[cat], [campo]: val.replace(/[^\d]/g, "") } } })); };
  const setAlerta = (nivel, val) => { setOk(false); setC((p) => ({ ...p, alertaDescuadre: { ...p.alertaDescuadre, [nivel]: val } })); };
  const guardar = async () => { setSaving(true); await onSave(mergeConfig(c)); setSaving(false); setOk(true); };

  // --- Niveles de pedido: máximo (laboratorio) y mínimo (COFARTE) por medicamento (#6) ---
  const [grupoNiv, setGrupoNiv] = useState("ORAL");
  const [nivRows, setNivRows] = useState(() => (meds || []).map((m) => ({ ...m })));
  const [nivSaving, setNivSaving] = useState(false);
  const [nivMsg, setNivMsg] = useState(null);
  useEffect(() => { setNivRows((meds || []).map((m) => ({ ...m }))); }, [meds]);
  const setNiv = (codigoV, campo, val) => { setNivMsg(null); setNivRows((prev) => prev.map((m) => (m.codigoV === codigoV ? { ...m, [campo]: val.replace(/[^\d]/g, "") } : m))); };
  const guardarNiv = async () => {
    const malo = nivRows.find((m) => m.max !== "" && m.max != null && m.min !== "" && m.min != null && Number(m.min) > Number(m.max));
    if (malo) { setNivMsg({ ok: false, txt: `En "${malo.nombre}" el mínimo (${malo.min}) es mayor que el máximo (${malo.max}). Corrígelo antes de guardar.` }); return; }
    setNivSaving(true);
    await onSaveNiveles(nivRows.map((m) => ({ ...m, min: (m.min === "" || m.min == null) ? "" : Number(m.min), max: (m.max === "" || m.max == null) ? "" : Number(m.max) })));
    setNivSaving(false); setNivMsg({ ok: true, txt: "Niveles de pedido guardados." });
  };

  // --- Editor del catálogo CN (#8/#15) ---
  const [grupoCn, setGrupoCn] = useState("ORAL");
  const [cnRows, setCnRows] = useState(() => (cnCatalogo || []).map((e) => ({ ...e })));
  const [cnSaving, setCnSaving] = useState(false);
  const [cnMsg, setCnMsg] = useState(null);
  useEffect(() => { setCnRows((cnCatalogo || []).map((e) => ({ ...e }))); }, [cnCatalogo]);
  const setCnRow = (i, campo, val) => { setCnMsg(null); setCnRows((prev) => prev.map((r, j) => (j === i ? { ...r, [campo]: val } : r))); };
  const addCn = () => { setCnMsg(null); setCnRows((prev) => [{ cn: "", codigoV: "", proveedor: "", marca: "" }, ...prev]); };
  const delCnRow = (i) => { setCnMsg(null); setCnRows((prev) => prev.filter((_, j) => j !== i)); };
  const guardarCn = async () => {
    const limpio = cnRows.map((r) => {
      const o = { cn: String(r.cn || "").trim(), codigoV: String(r.codigoV || "").trim(), proveedor: String(r.proveedor || "").trim() };
      if (r.marca && String(r.marca).trim()) o.marca = String(r.marca).trim();
      return o;
    });
    if (limpio.some((r) => !r.cn || !r.codigoV)) { setCnMsg({ ok: false, txt: "Cada fila necesita un CN y un estupefaciente. Revisa las filas incompletas." }); return; }
    const cns = limpio.map((r) => r.cn);
    const dup = cns.find((x, i) => cns.indexOf(x) !== i);
    if (dup) { setCnMsg({ ok: false, txt: `El CN ${dup} está repetido. Cada CN debe ser único.` }); return; }
    setCnSaving(true); await onSaveCn(limpio); setCnSaving(false); setCnMsg({ ok: true, txt: "Lista de CN guardada." });
  };

  // Filas filtradas por grupo, conservando el índice original de cnRows para poder editarlas
  const nivFiltrado = nivRows.filter((m) => m.grupo === grupoNiv);
  const cnConIdx = cnRows.map((e, i) => ({ e, i })).filter(({ e }) => !e.codigoV || ((medByV[e.codigoV] ? medByV[e.codigoV].grupo : "ORAL") === grupoCn));

  return (
    <div>
      <SectionTitle title="Configuración" desc="Ajustes de la app: descuadres, niveles de pedido y códigos nacionales." />
      <div style={{ display: "inline-flex", background: C.raised, borderRadius: 10, padding: 3, marginBottom: 18, flexWrap: "wrap", gap: 2 }}>
        {[["descuadres", "Descuadres"], ["niveles", "Niveles de pedido"], ["cn", "Códigos Nacionales"]].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} style={{ border: "none", cursor: "pointer", padding: "8px 16px", borderRadius: 8, fontWeight: 600, fontSize: 13, background: tab === id ? "#fff" : "transparent", color: tab === id ? C.text : C.sub, boxShadow: tab === id ? "0 1px 3px rgba(0,0,0,0.1)" : "none" }}>{label}</button>
        ))}
      </div>

      {tab === "descuadres" && <div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <button style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }} disabled={saving} onClick={guardar}><Save size={16} /> {saving ? "Guardando…" : "Guardar descuadres"}</button>
        </div>
        {ok && <div style={{ background: C.greenBg, color: C.green, borderRadius: 10, padding: "10px 14px", marginBottom: 16, fontSize: 13, fontWeight: 600, display: "flex", gap: 8, alignItems: "center" }}><CheckCircle2 size={16} /> Configuración de descuadres guardada.</div>}
        <Card style={{ marginBottom: 16 }}>
          <div style={{ fontWeight: 600, color: C.text, marginBottom: 4 }}>Umbrales de descuadre por tipo</div>
          <div style={{ fontSize: 13, color: C.sub, marginBottom: 14 }}>Un descuadre de <b>0</b> = sin descuadre. Escribe libremente a partir de cuántas unidades empieza cada color: cada color va desde su número hasta justo antes del siguiente, y el rojo no tiene tope. Un descuadre por debajo del amarillo se considera sin relevancia (sin color).</div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
              <thead><tr>
                <th style={th}>Tipo</th>
                <th style={th}><Badge level="warn">Amarillo (leve) desde</Badge></th>
                <th style={th}><Badge level="orange">Naranja (moderado) desde</Badge></th>
                <th style={th}><Badge level="crit">Rojo (grave) desde</Badge></th>
              </tr></thead>
              <tbody>
                {cats.map(([k, label, ic]) => (
                  <tr key={k}>
                    <td style={{ ...td, fontWeight: 600 }}><span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>{ic}{label}</span></td>
                    <td style={td}><input value={c.descuadre[k].warn} onChange={(e) => setUmbral(k, "warn", e.target.value)} style={miniInput} /></td>
                    <td style={td}><input value={c.descuadre[k].orange} onChange={(e) => setUmbral(k, "orange", e.target.value)} style={miniInput} /></td>
                    <td style={td}><input value={c.descuadre[k].crit} onChange={(e) => setUmbral(k, "crit", e.target.value)} style={miniInput} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <div style={{ fontWeight: 600, color: C.text, marginBottom: 4 }}>¿Cuándo se genera una alerta de descuadre?</div>
          <div style={{ fontSize: 13, color: C.sub, marginBottom: 14 }}>Al guardar un inventario, se crea una alerta en la pestaña <b>Alertas</b> para los descuadres del nivel marcado.</div>
          <div style={{ display: "flex", gap: 18, flexWrap: "wrap" }}>
            {[["warn", "Amarillo (leve)"], ["orange", "Naranja (moderado)"], ["crit", "Rojo (grave)"]].map(([k, label]) => (
              <label key={k} style={{ display: "inline-flex", gap: 8, alignItems: "center", fontSize: 14, color: C.text, cursor: "pointer", fontWeight: 600 }}>
                <input type="checkbox" checked={!!c.alertaDescuadre[k]} onChange={(e) => setAlerta(k, e.target.checked)} /> {label}
              </label>
            ))}
          </div>
        </Card>
      </div>}

      {tab === "niveles" && <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <GroupToggle value={grupoNiv} onChange={setGrupoNiv} />
          <button style={{ ...btnPrimary, opacity: nivSaving ? 0.6 : 1 }} disabled={nivSaving} onClick={guardarNiv}><Save size={16} /> {nivSaving ? "Guardando…" : "Guardar niveles"}</button>
        </div>
        {nivMsg && <div style={{ borderRadius: 8, padding: "8px 10px", fontSize: 13, marginBottom: 12, fontWeight: 600, background: nivMsg.ok ? C.greenBg : C.redBg, color: nivMsg.ok ? C.green : C.red }}>{nivMsg.txt}</div>}
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "14px 18px 0", fontSize: 13, color: C.sub }}>Si el stock baja del <b>máximo</b> → pedir a laboratorio. Si baja del <b>mínimo</b> → urgente a COFARTE. Deja las casillas <b>vacías</b> si ese medicamento no debe avisar nunca.</div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
              <thead><tr>
                <th style={th}>Código V</th><th style={th}>Medicamento</th>
                <th style={th}>Máximo (pedir a laboratorio)</th><th style={th}>Mínimo (urgente a COFARTE)</th>
              </tr></thead>
              <tbody>
                {nivFiltrado.length === 0 && <tr><td colSpan={4} style={{ ...td, textAlign: "center", color: C.sub }}>Sin medicamentos en este grupo.</td></tr>}
                {nivFiltrado.map((m) => (
                  <tr key={m.codigoV}>
                    <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{m.codigoV}</td>
                    <td style={{ ...td, minWidth: 220 }}>{m.nombre}</td>
                    <td style={td}><input value={m.max == null ? "" : m.max} onChange={(e) => setNiv(m.codigoV, "max", e.target.value)} style={miniInput} placeholder="—" /></td>
                    <td style={td}><input value={m.min == null ? "" : m.min} onChange={(e) => setNiv(m.codigoV, "min", e.target.value)} style={miniInput} placeholder="—" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>}

      {tab === "cn" && <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
          <GroupToggle value={grupoCn} onChange={setGrupoCn} />
          <div style={{ display: "flex", gap: 8 }}>
            <button style={btnGhost} onClick={addCn}><Plus size={15} /> Añadir CN</button>
            <button style={{ ...btnPrimary, opacity: cnSaving ? 0.6 : 1 }} disabled={cnSaving} onClick={guardarCn}><Save size={15} /> {cnSaving ? "Guardando…" : "Guardar lista de CN"}</button>
          </div>
        </div>
        <div style={{ fontSize: 13, color: C.sub, marginBottom: 12 }}>Al elegir un estupefaciente en Pedidos se pone su CN; en Caducados, al escribir el CN se pone el nombre. Un medicamento puede tener varios CN. Hay <b>{cnRows.length}</b> CN en total. Las filas nuevas aparecen en los dos grupos hasta que eliges su estupefaciente.</div>
        {cnMsg && <div style={{ borderRadius: 8, padding: "8px 10px", fontSize: 13, marginBottom: 10, fontWeight: 600, background: cnMsg.ok ? C.greenBg : C.redBg, color: cnMsg.ok ? C.green : C.red }}>{cnMsg.txt}</div>}
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ overflowX: "auto", maxHeight: 460, overflowY: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 660 }}>
              <thead><tr>
                <th style={th}>CN</th><th style={th}>Estupefaciente (Código V)</th><th style={th}>Proveedor habitual</th><th style={th}>Marca (opcional)</th><th style={th}></th>
              </tr></thead>
              <tbody>
                {cnConIdx.length === 0 && <tr><td colSpan={5} style={{ ...td, textAlign: "center", color: C.sub }}>Sin CN en este grupo. Pulsa «Añadir CN».</td></tr>}
                {cnConIdx.map(({ e, i }) => (
                  <tr key={i}>
                    <td style={td}><input value={e.cn || ""} onChange={(ev) => setCnRow(i, "cn", ev.target.value.replace(/[^\d]/g, ""))} style={{ ...inputStyle, width: 100 }} placeholder="000000" /></td>
                    <td style={td}>
                      <select value={e.codigoV || ""} onChange={(ev) => setCnRow(i, "codigoV", ev.target.value)} style={{ ...inputStyle, minWidth: 250 }}>
                        <option value="">—</option>
                        {(meds || []).map((m) => <option key={m.codigoV} value={m.codigoV}>{m.codigoV} · {m.nombre}</option>)}
                      </select>
                    </td>
                    <td style={td}>
                      <select value={e.proveedor || ""} onChange={(ev) => setCnRow(i, "proveedor", ev.target.value)} style={{ ...inputStyle, minWidth: 150 }}>
                        <option value="">—</option>
                        {PROVEEDORES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </td>
                    <td style={td}><input value={e.marca || ""} onChange={(ev) => setCnRow(i, "marca", ev.target.value)} style={{ ...inputStyle, minWidth: 120 }} /></td>
                    <td style={td}><button style={iconBtn} title="Borrar este CN" onClick={() => delCnRow(i)}><Trash2 size={16} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>}
    </div>
  );
}

/* ===========================================================================
   APP PRINCIPAL
=========================================================================== */
/* ===========================================================================
   7) PREVISIÓN (F7)
   Estima cuándo pedir cada estupefaciente cruzando: stock histórico (pestaña
   Inventarios, campo `real`), pedidos en curso (Pedidos, estado Pendiente),
   consumo medio semanal (pestaña Consumos + export .xlsx) y umbrales del
   catálogo (max = laboratorio, min = COFARTE). Reutiliza catálogo y helpers del
   archivo (medByV, ALL_MEDS, extraerCodigoV, estadoPedido, todayISO, C, Card,
   Badge, Field, GroupFilter3). Sin datos de paciente. El CN no aparece aquí.
=========================================================================== */
const DIA = 86400000;
const CONSUMO_CADUCA = 45;        // un consumo con más de 45 días se marca desactualizado

const hoy0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const fmtCorta = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
const fmtLarga = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
const DIAS_SEM = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const fmtConDia = (d) => `${DIAS_SEM[d.getDay()]} ${fmtLarga(d)}`;
function parseFechaISO(v) {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}
const diasDesde = (iso) => { const d = parseFechaISO(iso); return d ? Math.floor((Date.now() - d.getTime()) / DIA) : null; };

// CONEXIÓN 2 — pedidos en curso (estado Pendiente) de un Código V. Reutiliza estadoPedido y
// extraerCodigoV; vincula por Código V extraído de p.estupefaciente, nunca por nombre.
function pedidosEnCurso(codigoV, pedidos) {
  return (pedidos || [])
    .filter((p) => estadoPedido(p) === "Pendiente")
    .filter((p) => extraerCodigoV(p.estupefaciente) === codigoV)
    .map((p) => ({
      vale: p.vale, proveedor: p.proveedor,
      uds: Number(p.udsPedidas) || 0,
      fechaPedido: parseFechaISO(p.fechaPedido),
      avisoLlegada: !!p.avisoLlegada,
    }));
}

// Consumo semanal válido (>0) guardado para un Código V, o null. Tolera coma decimal.
function mediaConsumoValida(consumosArr, codigoV) {
  const c = (consumosArr || []).find((x) => x.codigoV === codigoV);
  if (!c) return null;
  const v = Number(String(c.media ?? "").replace(",", "."));
  return isFinite(v) && v > 0 ? v : null;
}

// MOTOR — cruza stock, consumo, umbrales y pedidos. El stock de hoy se ESTIMA (ver
// prevision/stockEstimado.js): último recuento + variación del SADE − consumo + recibido.
// Solo afecta a Previsión; el aviso del inventario semanal sigue mirando el recuento.
const numConsumo = (v) => { const n = Number(String(v ?? "").replace(",", ".")); return isFinite(n) && n > 0 ? n : null; };
const nf1 = (n) => Number(n).toLocaleString("es-ES", { maximumFractionDigits: 1 });
const conSigno = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n)).toLocaleString("es-ES")}`;

function recepcionesPedidos(pedidos) {
  return (pedidos || [])
    .filter((p) => p.fechaEntrada && Number(p.udsRecibidas) > 0 && !["Anulado", "No servido"].includes(estadoPedido(p)))
    .map((p) => ({ codigoV: extraerCodigoV(p.estupefaciente), fecha: p.fechaEntrada, uds: Number(p.udsRecibidas), vale: p.vale }));
}

function preverMedicamento(med, consumoSemanal, { inventarios, pedidos, fotos, stockOverride }) {
  const est = estimarStock(med.codigoV, { inventarios, fotos, recepciones: recepcionesPedidos(pedidos), consumoDiario: consumoSemanal / 7 });
  const manual = stockOverride != null && stockOverride !== "";
  const stockActual = manual ? Number(stockOverride) : est.stock;
  const enCurso = pedidosEnCurso(med.codigoV, pedidos);
  const p = proyectar({ stock: stockActual, consumoSemanal, min: med.min, max: med.max, hayPedido: enCurso.length > 0 });
  return {
    med, consumoSemanal, est, manual, stockActual, sinDatos: stockActual == null, enCurso,
    udsEnCurso: enCurso.reduce((s, x) => s + x.uds, 0),
    // «≈» siempre que no sea el recuento de hoy tal cual
    aprox: !manual && !(est.base === "recuento" && est.diasGasto === 0),
    dLab: p.cruceLab ? p.cruceLab.dias : null, dCof: p.cruceCofarte ? p.cruceCofarte.dias : null, ...p,
  };
}
const txtStock = (p) => p.sinDatos ? "—" : `${p.aprox ? "≈ " : ""}${Math.round(p.stockActual).toLocaleString("es-ES")}`;
// De dónde sale el número, en una línea
function origenStock(p) {
  if (p.manual) return "corregido a mano";
  const { base, recuento, foto } = p.est;
  const dia = (f) => fmtDiaMes(f).replace(" ", "\u00a0"); // que «21 dic» no se parta entre líneas
  if (!base) return "sin recuento ni informe en 2 meses";
  if (base === "sade") return `SADE del ${dia(foto.fecha)}, posible descuadre`;
  return `contaste ${nf1(recuento.stock)} el ${dia(recuento.fecha)}${base === "recuento+sade" ? ` · SADE\u00a0del\u00a0${dia(foto.fecha)}` : ""}`;
}

// CONEXIÓN 5 — avisos «hay que pedir» de Previsión, también para Inicio. No se avisa de lo
// que ya tiene pedido en curso, ni de lo que no tiene umbrales/consumo. Orden: días ascendente.
const accionPedido = (p) => p.cruceCofarte.yaPasado ? "Pedido urgente a COFARTE" : "Pedir a laboratorio";
function construirAvisos(previsiones) {
  return previsiones
    .filter((p) => p.tieneUmbrales && !p.enCurso.length && (p.urgencia === "crit" || p.urgencia === "warn"))
    .map((p) => ({
      codigoV: p.med.codigoV, nombre: p.med.nombre, grupo: p.med.grupo, nivel: p.urgencia,
      accion: accionPedido(p), fecha: p.cruceLab.fecha, dias: p.dLab, stock: txtStock(p), origen: origenStock(p),
      umbral: p.cruceCofarte.yaPasado ? p.med.min : p.med.max,
    }))
    .sort((a, b) => a.dias - b.dias);
}

const COLOR_URGENCIA = { crit: C.red, warn: C.yellow, ok: C.green, pedido: C.green, none: C.border };

/* --------- Gráficas de Previsión (SVG, sin dependencias) ---------
   La línea prevista cambia de color al cruzar cada umbral: verde por encima del máximo,
   ámbar entre máximo y mínimo (laboratorio) y rojo por debajo del mínimo (COFARTE). */
const AMBAR_TXT = "#854D0E"; // ámbar legible en texto pequeño
const nivelStock = (v, med) => v < med.min ? "crit" : v < med.max ? "warn" : "ok";
let gradSeq = 0;
function GradUmbral({ id, p, Y, alto }) {
  const f = (v) => `${Math.min(100, Math.max(0, (Y(v) / alto) * 100))}%`;
  const paradas = p.tieneUmbrales
    ? [["0%", C.green], [f(p.med.max), C.green], [f(p.med.max), C.yellow], [f(p.med.min), C.yellow], [f(p.med.min), C.red], ["100%", C.red]]
    : [["0%", C.accent], ["100%", C.accent]];
  return <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={alto}>{paradas.map(([o, c], i) => <stop key={i} offset={o} stopColor={c} />)}</linearGradient>;
}
// Curva suave que nunca se pasa de los puntos (monótona): no inventa picos entre recuentos
function curvaMonotona(pts) {
  if (pts.length < 2) return "";
  const n = pts.length, m = [], s = [];
  for (let i = 0; i < n - 1; i++) s.push((pts[i + 1].y - pts[i].y) / ((pts[i + 1].x - pts[i].x) || 1));
  m.push(s[0]);
  for (let i = 1; i < n - 1; i++) m.push(s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]));
  m.push(s[n - 2]);
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (pts[i + 1].x - pts[i].x) / 3;
    d += ` C ${pts[i].x + h} ${pts[i].y + m[i] * h}, ${pts[i + 1].x - h} ${pts[i + 1].y - m[i + 1] * h}, ${pts[i + 1].x} ${pts[i + 1].y}`;
  }
  return d;
}
function ticksSinSolape(puntos, sep) {
  const elegidos = [];
  [...puntos].sort((a, b) => (b.fijo ? 1 : 0) - (a.fijo ? 1 : 0) || a.x - b.x).forEach((p) => { if (elegidos.every((q) => Math.abs(q.x - p.x) >= sep)) elegidos.push(p); });
  return elegidos;
}
// Ancho real del contenedor: la letra y los trazos miden siempre lo mismo
function useAncho() {
  const ref = useRef(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    setW(ref.current.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

function Grafica({ p }) {
  const [ref, W] = useAncho();
  const [cursor, setCursor] = useState(null);
  const [id] = useState(() => "umbral" + (++gradSeq));
  const estrecho = W < 520;
  const H = estrecho ? 280 : 340, ML = 48, MR = estrecho ? 12 : 20, MT = 40, MB = 32, base = H - MB;
  const { recuentos, serieSade, recuento, foto, partida } = p.est;
  const h0 = hoy0(), diario = p.consumoSemanal / 7;
  const hoy = { fecha: h0, stock: p.stockActual };
  const tramo = [recuento, foto && !p.manual ? { fecha: foto.fecha, stock: partida } : null, hoy].filter(Boolean);
  // Horizonte: hasta agotar el stock, entre 5 y 13 semanas
  const diasFin = Math.min(91, Math.max(35, Math.ceil(p.stockActual / diario) + 4));
  const t0 = Math.min(...[...recuentos, ...serieSade, hoy].map((d) => d.fecha.getTime())), t1 = h0.getTime() + diasFin * DIA;
  const maxDato = Math.max(...[...recuentos, ...serieSade, ...tramo].map((d) => d.stock), p.tieneUmbrales ? p.med.max : 0, 1) * 1.08;
  const bruto = maxDato / 5, mag = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((k) => k >= bruto);
  const maxY = Math.ceil(maxDato / paso) * paso;
  const X = (t) => ML + ((t - t0) / (t1 - t0)) * (W - ML - MR);
  const Y = (v) => MT + (1 - v / maxY) * (base - MT);
  const pt = (d) => ({ ...d, x: X(d.fecha.getTime()), y: Y(d.stock) });
  const previsto = (dias) => Math.max(0, p.stockActual - diario * dias);
  const hist = recuentos.map(pt), sade = serieSade.map(pt), est = tramo.map(pt), h = pt(hoy);
  const dCero = Math.min(diasFin, p.stockActual / diario);
  const fin = { x: X(h0.getTime() + dCero * DIA), y: Y(previsto(dCero)) };
  const lineaProy = `M ${h.x} ${h.y} L ${fin.x} ${fin.y}${dCero < diasFin ? ` L ${X(t1)} ${Y(0)}` : ""}`;
  const cruces = p.tieneUmbrales ? [[p.cruceLab, p.med.max, C.yellow], [p.cruceCofarte, p.med.min, C.red]]
    .filter(([c]) => c && !c.yaPasado && c.dias <= diasFin)
    .map(([c, v, color]) => ({ x: X(h0.getTime() + ((p.stockActual - v) / diario) * DIA), y: Y(v), color, txt: fmtDiaMes(c.fecha) })).filter((c) => c.x - h.x > 14) : [];
  // Los umbrales se rotulan a la derecha, donde la línea ya ha bajado, salvo que un cruce caiga ahí
  const rotuloDcha = cruces.every((c) => c.x < W - MR - 140) && !(p.tieneUmbrales && [p.med.max, p.med.min].some((v) => Math.abs(Y(previsto(diasFin)) - Y(v)) < 28));
  const marcasX = ticksSinSolape([{ ...h, txt: "hoy", fijo: true }, ...hist.map((d) => ({ x: d.x, txt: fmtDiaMes(d.fecha) })),
    ...Array.from({ length: Math.floor(diasFin / 7) }, (_, i) => { const f = new Date(h0.getFullYear(), h0.getMonth(), h0.getDate() + (i + 1) * 7); return { x: X(f.getTime()), txt: fmtDiaMes(f) }; })], estrecho ? 58 : 68)
    .filter((d) => d.x <= W - MR - 14 || d.fijo);

  const mover = (e) => {
    const r = ref.current.getBoundingClientRect(), x = e.clientX - r.left;
    if (x < ML - 8 || x > W) return setCursor(null);
    const dias = Math.round((t0 + ((x - ML) / (W - ML - MR)) * (t1 - t0) - h0.getTime()) / DIA);
    if (dias > 0) { const n = Math.min(dias, diasFin), f = new Date(h0.getFullYear(), h0.getMonth(), h0.getDate() + n); return setCursor({ ...pt({ fecha: f, stock: previsto(n) }), tipo: `Previsto, dentro de ${n} ${n === 1 ? "día" : "días"}` }); }
    const cand = [...hist.map((d) => ({ ...d, tipo: "Recuento" })), ...sade.map((d) => ({ ...d, tipo: "Stock SADE" })), { ...h, tipo: p.aprox ? "Estimado hoy" : "Hoy" }];
    return setCursor(cand.reduce((a, b) => Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
  };
  const niv = cursor && p.tieneUmbrales ? nivelStock(cursor.stock, p.med) : null;

  return (
    <div>
      <div style={{ display: "flex", gap: "8px 20px", flexWrap: "wrap", fontSize: 12, color: C.sub, marginBottom: 8 }}>
        <span style={leyenda}><i style={{ width: 8, height: 8, borderRadius: 999, background: C.indigo2 }} />Recuento</span>
        {serieSade.length > 0 && <span style={leyenda}><i style={{ width: 7, height: 7, border: `1.5px solid ${C.sub}`, borderRadius: 1, transform: "rotate(45deg)" }} />Stock SADE</span>}
        <span style={leyenda}><i style={{ display: "inline-flex", borderRadius: 2, overflow: "hidden" }}>{[C.green, C.yellow, C.red].map((c) => <i key={c} style={{ width: 8, height: 3, background: c }} />)}</i>Previsto con el consumo medio</span>
      </div>
      <div ref={ref} style={{ position: "relative", height: H, touchAction: "pan-y" }} onPointerMove={mover} onPointerDown={mover} onPointerLeave={() => setCursor(null)}>
        {W > 0 && (
          <svg width={W} height={H} style={{ display: "block", overflow: "visible" }} role="img"
            aria-label={`${p.med.nombre}: ${txtStock(p)} unidades hoy${p.tieneUmbrales ? `, máximo ${p.med.max} y mínimo ${p.med.min}` : ""}`}>
            <defs>
              <GradUmbral id={id} p={p} Y={Y} alto={H} />
              <linearGradient id={id + "a"} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.indigo2} stopOpacity="0.14" /><stop offset="100%" stopColor={C.indigo2} stopOpacity="0" /></linearGradient>
            </defs>
            {Array.from({ length: Math.round(maxY / paso) + 1 }, (_, i) => i * paso).map((v) => (
              <g key={v}>
                <line x1={ML} y1={Y(v)} x2={W - MR} y2={Y(v)} stroke={v === 0 ? "#D4D6DE" : "#EEEFF3"} />
                <text x={ML - 10} y={Y(v) + 4} textAnchor="end" className="ef-graf-eje">{nf1(v)}</text>
              </g>
            ))}
            {p.tieneUmbrales && [[p.med.max, C.yellow, AMBAR_TXT, "Máximo"], [p.med.min, C.red, "#B91C1C", "Mínimo"]].map(([v, color, txt, t], i) => {
              const junto = i === 1 && Y(p.med.min) - Y(p.med.max) < 18; // si los umbrales están muy juntos, el mínimo se rotula por debajo
              return (
                <g key={t}>
                  <line x1={ML} y1={Y(v)} x2={W - MR} y2={Y(v)} stroke={color} strokeOpacity="0.7" strokeDasharray="2 4" strokeLinecap="round" />
                  <text x={rotuloDcha ? W - MR : ML + 6} textAnchor={rotuloDcha ? "end" : "start"} y={Y(v) + (junto ? 14 : -6)} className="ef-graf-umbral" fill={txt}>{t} {nf1(v)}</text>
                </g>
              );
            })}
            <g className="ef-graf-trazo">
              {est.length > 1 && hist.length > 1 && <path d={`${curvaMonotona(hist)} ${est.slice(1).map((d) => `L ${d.x} ${d.y}`).join(" ")} L ${h.x} ${base} L ${hist[0].x} ${base} Z`} fill={`url(#${id}a)`} />}
              <path d={`${lineaProy} L ${dCero < diasFin ? X(t1) : fin.x} ${base} L ${h.x} ${base} Z`} fill={`url(#${id})`} opacity="0.09" />
              {hist.length > 1 && <path d={curvaMonotona(hist)} fill="none" stroke={C.indigo2} strokeWidth="2.25" strokeLinecap="round" />}
              {est.length > 1 && <path d={est.map((d, i) => `${i ? "L" : "M"} ${d.x} ${d.y}`).join(" ")} fill="none" stroke={C.indigo2} strokeWidth="2" strokeDasharray="0.1 5" strokeLinecap="round" />}
              <path d={lineaProy} fill="none" stroke={`url(#${id})`} strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round" />
            </g>
            <line x1={h.x} y1={MT - 8} x2={h.x} y2={base} stroke={C.accent} strokeOpacity="0.35" />
            {sade.map((d, i) => <rect key={`s${i}`} x={d.x - 3.5} y={d.y - 3.5} width="7" height="7" rx="1" transform={`rotate(45 ${d.x} ${d.y})`} fill={C.card} stroke={C.sub} strokeWidth="1.5" />)}
            {hist.map((d, i) => <circle key={`h${i}`} cx={d.x} cy={d.y} r="3.5" fill={C.indigo2} stroke={C.card} strokeWidth="1.5" />)}
            {cruces.map((c) => <g key={c.color}>
              <circle cx={c.x} cy={c.y} r="5" fill={C.card} stroke={c.color} strokeWidth="2.5" />
              <text x={Math.min(c.x + 10, W - MR - 40)} y={c.y - 9} className="ef-graf-fecha">{c.txt}</text>
            </g>)}
            {marcasX.map((d) => <text key={d.txt + d.x} x={d.x} y={H - 8} textAnchor="middle" className="ef-graf-eje" style={d.fijo ? { fill: "#4F46E5", fontWeight: 600 } : undefined}>{d.txt}</text>)}
            <circle cx={h.x} cy={h.y} r="6" fill={C.accent} stroke={C.card} strokeWidth="2.5" />
            {cursor && <g pointerEvents="none">
              <line x1={cursor.x} y1={MT - 8} x2={cursor.x} y2={base} stroke={C.text} strokeOpacity="0.25" />
              <circle cx={cursor.x} cy={cursor.y} r="5" fill={C.text} stroke={C.card} strokeWidth="2" />
            </g>}
          </svg>
        )}
        {W > 0 && !cursor && (
          <div className="ef-graf-hoy" style={{ transform: `translate(${Math.min(Math.max(h.x - 44, ML), W - MR - 92)}px, 0px)` }}>{txtStock(p)} hoy</div>
        )}
        {cursor && (
          <div className="ef-graf-info" style={{ transform: `translate(${cursor.x > W - 200 ? cursor.x - 188 : cursor.x + 12}px, 0px)` }}>
            <div style={{ fontSize: 12, color: C.sub }}>{fmtConDia(cursor.fecha)}</div>
            <div style={{ fontSize: 20, fontWeight: 600, color: C.text, margin: "2px 0" }}>{nf1(Math.round(cursor.stock))} <span style={{ fontSize: 12, fontWeight: 400, color: C.sub }}>uds</span></div>
            <div style={{ fontSize: 12, color: C.sub }}>{cursor.tipo}</div>
            {niv && <div style={{ marginTop: 8 }}><Badge level={niv}>{niv === "crit" ? "Bajo mínimo" : niv === "warn" ? "Bajo máximo" : "Sobre el máximo"}</Badge></div>}
          </div>
        )}
      </div>
    </div>
  );
}
const leyenda = { display: "inline-flex", gap: 8, alignItems: "center" };

// Excel → hojas como filas. Se lee en el navegador; el archivo no se envía a ningún sitio.
async function leerHojasExcel(file) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: false });
  return wb.SheetNames.map((nombre) => ({ nombre, filas: XLSX.utils.sheet_to_json(wb.Sheets[nombre], { header: 1, defval: "", raw: true }) }));
}

// Minigráfica de cada fila: últimas 4 semanas y próximos 60 días, con los dos umbrales
const HORIZONTE = 60, PASADO = 28;
const etqCruce = (c) => c.yaPasado ? "ya" : c.dias === 0 ? "hoy" : `${fmtDiaMes(c.fecha)}${c.dias <= HORIZONTE ? ` · ${c.dias} d` : c.dias > 180 ? ` ${c.fecha.getFullYear()}` : ""}`;
function MiniPrevision({ p }) {
  const [id] = useState(() => "mini" + (++gradSeq));
  const { max, min } = p.med, h0 = hoy0().getTime(), diario = p.consumoSemanal / 7;
  const X = (dias) => ((dias + PASADO) / (PASADO + HORIZONTE)) * 100;
  const pasado = [...p.est.recuentos.map((r) => ({ d: (r.fecha.getTime() - h0) / DIA, v: r.stock })).filter((r) => r.d >= -PASADO && r.d < 0), { d: 0, v: p.stockActual }];
  const techo = Math.max(...pasado.map((r) => r.v), max) * 1.12;
  const Y = (v) => 4 + (1 - v / techo) * 92;
  const dCero = Math.min(HORIZONTE, p.stockActual / diario), vFin = Math.max(0, p.stockActual - diario * HORIZONTE);
  const linea = `M ${X(0)} ${Y(p.stockActual)} L ${X(dCero)} ${Y(vFin)}${dCero < HORIZONTE ? ` L 100 ${Y(0)}` : ""}`;
  // Rótulos de umbral en HTML: separación mínima para que no se pisen
  const yMax = Y(max), yMin = Math.max(Y(min), yMax + 24);
  const cruces = [[p.cruceLab, max, C.yellow], [p.cruceCofarte, min, C.red]].filter(([c, v]) => { const d = (p.stockActual - v) / diario; return !c.yaPasado && d >= 3 && d <= HORIZONTE; });
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", gap: 8 }} role="img"
        aria-label={`Máximo ${max}, mínimo ${min}. Laboratorio: ${etqCruce(p.cruceLab)}. COFARTE: ${etqCruce(p.cruceCofarte)}`}>
        <div style={{ position: "relative", height: 56 }}>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" style={{ width: "100%", height: "100%", display: "block", overflow: "visible" }} aria-hidden>
            <defs><GradUmbral id={id} p={p} Y={Y} alto={100} /></defs>
            <line x1="0" x2="100" y1={yMax} y2={yMax} stroke={C.yellow} strokeOpacity="0.65" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            <line x1="0" x2="100" y1={Y(min)} y2={Y(min)} stroke={C.red} strokeOpacity="0.55" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            <path d={`${linea} L ${X(dCero < HORIZONTE ? HORIZONTE : dCero)} 96 L ${X(0)} 96 Z`} fill={`url(#${id})`} opacity="0.12" />
            {pasado.length > 1 && <path d={curvaMonotona(pasado.map((r) => ({ x: X(r.d), y: Y(r.v) })))} fill="none" stroke={C.indigo2} strokeOpacity="0.55" strokeWidth="1.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
            <path d={linea} fill="none" stroke={`url(#${id})`} strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {cruces.map(([, v, color]) => <i key={color} className="ef-mini-punto" style={{ left: `${X((p.stockActual - v) / diario)}%`, top: `${Y(v)}%`, background: C.card, border: `2px solid ${color}` }} />)}
          <i className="ef-mini-punto" style={{ left: `${X(0)}%`, top: `${Y(p.stockActual)}%`, background: C.accent, border: `2px solid ${C.card}`, width: 11, height: 11 }} />
        </div>
        <div className="ef-mini-umbrales" aria-hidden>
          <span style={{ top: `${yMax}%`, color: AMBAR_TXT }}>{nf1(max)}</span>
          <span style={{ top: `${yMin}%`, color: "#B91C1C" }}>{nf1(min)}</span>
          <span style={{ position: "static", visibility: "hidden", transform: "none" }}>{nf1(max)}</span>
        </div>
      </div>
      <div className="ef-mini-pie">
        <span><i style={{ background: C.yellow }} /><span>Laboratorio <b className={p.cruceLab.yaPasado ? "ya" : ""}>{etqCruce(p.cruceLab)}</b><small>por debajo de {nf1(max)}</small></span></span>
        <span><i style={{ background: C.red }} /><span>COFARTE <b className={p.cruceCofarte.yaPasado ? "ya" : ""}>{etqCruce(p.cruceCofarte)}</b><small>por debajo de {nf1(min)}</small></span></span>
      </div>
    </div>
  );
}

// Umbrales del medicamento y dónde está el stock de hoy respecto a ellos
function UmbralesPedido({ p }) {
  const { max, min } = p.med;
  if (!p.tieneUmbrales) return <Card><div style={tituloCard}>Umbrales de pedido</div><div style={{ fontSize: 13, color: C.sub }}>Este medicamento no tiene niveles de pedido. Se ponen en Configuración.</div></Card>;
  const techo = Math.max(max * 1.2, (p.stockActual || 0) * 1.05), pct = (v) => Math.min(100, (v / techo) * 100);
  const falta = p.stockActual == null ? 0 : Math.ceil(max - p.stockActual);
  const filas = [["Máximo", max, "Por debajo, pedir a laboratorio", p.cruceLab, C.yellow], ["Mínimo", min, "Por debajo, urgente a COFARTE", p.cruceCofarte, C.red]];
  return (
    <Card>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "baseline", flexWrap: "wrap" }}>
        <div style={tituloCard}>Umbrales de pedido</div>
        {falta > 0 && <span style={{ fontSize: 13, color: C.sub }}>Faltan <b style={{ fontWeight: 600, color: C.text }}>{nf1(falta)} uds</b> para el máximo{p.udsEnCurso > 0 ? `, ${nf1(p.udsEnCurso)} en camino` : ""}</span>}
      </div>
      {p.stockActual != null && (
        <div style={{ position: "relative", height: 12, margin: "32px 0 8px" }}>
          <div style={{ position: "absolute", inset: 0, borderRadius: 6, overflow: "hidden", display: "flex" }}>
            <span style={{ width: `${pct(min)}%`, background: C.redBg }} /><span style={{ width: `${pct(max) - pct(min)}%`, background: C.yellowBg }} /><span style={{ flex: 1, background: C.greenBg }} />
          </div>
          {[[min, C.red], [max, C.yellow]].map(([v, c]) => <span key={c} style={{ position: "absolute", left: `calc(${pct(v)}% - 1px)`, top: -4, bottom: -4, width: 2, borderRadius: 1, background: c }} />)}
          <span style={{ position: "absolute", left: `${pct(p.stockActual)}%`, top: "50%", width: 18, height: 18, margin: "-9px 0 0 -9px", borderRadius: 999, background: C.accent, border: `3px solid ${C.card}`, boxShadow: "0 1px 4px rgba(17,17,17,0.25)", boxSizing: "border-box" }} />
          <span style={{ position: "absolute", left: `clamp(28px, ${pct(p.stockActual)}%, calc(100% - 28px))`, top: -26, transform: "translateX(-50%)", fontSize: 12, fontWeight: 600, color: "#4F46E5", whiteSpace: "nowrap" }}>{txtStock(p)}</span>
        </div>
      )}
      <div style={{ marginTop: 12 }}>
        {filas.map(([t, v, desc, c, color], i) => (
          <div key={t} style={{ display: "grid", gridTemplateColumns: "8px minmax(72px,auto) minmax(0,1fr)", gap: 12, alignItems: "center", padding: "12px 0", borderTop: i ? `1px solid ${C.border}` : 0 }}>
            <span style={{ width: 8, height: 8, borderRadius: 999, background: color }} />
            <span><span style={{ display: "block", fontSize: 12, color: C.sub }}>{t}</span><span style={{ fontSize: 20, fontWeight: 600, color: C.text, fontVariantNumeric: "tabular-nums" }}>{nf1(v)}</span></span>
            <span style={{ fontSize: 13, color: C.sub, textAlign: "right" }}>{desc}<b style={{ display: "block", fontWeight: 600, color: c && c.yaPasado ? C.red : C.text, marginTop: 2 }}>{!c ? "sin previsión" : c.yaPasado ? "Ya" : c.dias === 0 ? "Hoy" : `${fmtConDia(c.fecha)}, en ${c.dias} ${c.dias === 1 ? "día" : "días"}`}</b></span>
          </div>
        ))}
      </div>
    </Card>
  );
}
const tituloCard = { fontWeight: 600, fontSize: 15, color: C.text };

// Las columnas siguen el razonamiento: qué contaste → qué dice el SADE → qué se gasta → qué queda
const COLS_PREV = ["Medicamento", "Último recuento", "Stock SADE", "Consumo", "Estimado hoy", `Umbrales y próximos ${HORIZONTE} días`];
function CabeceraPrevision() {
  return <div className="ef-prev-cab" aria-hidden>{COLS_PREV.map((t) => <span key={t}>{t}</span>)}</div>;
}
function DatoPrev({ etq, valor, uds, nota, nota2, hoy }) {
  return (
    <span className={"ef-prev-dato" + (hoy ? " ef-prev-hoy" : "")}>
      <span className="ef-prev-etq">{etq}</span>
      <span className="ef-prev-val">{valor}{uds && <small> {uds}</small>}</span>
      {nota && <span className="ef-prev-nota">{nota}</span>}
      {nota2 && <span className="ef-prev-nota">{nota2}</span>}
    </span>
  );
}
function FilaPrevision({ p, onClick }) {
  const { base, recuento, foto, serieSade } = p.est;
  const sade = serieSade[serieSade.length - 1];
  const descuadre = base === "recuento+sade" ? recuento.stock - recuento.d07 : 0;
  const pedir = p.urgencia === "crit" || p.urgencia === "warn";
  return (
    <button className="ef-prev-fila" onClick={onClick}>
      <span className="ef-prev-med">
        <span style={{ display: "block", fontWeight: 500, fontSize: 14, color: C.text, lineHeight: 1.3 }}>{p.med.nombre}</span>
        <span style={{ display: "flex", gap: "6px 10px", alignItems: "center", flexWrap: "wrap", marginTop: 4 }}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: C.muted }}>{p.med.codigoV}</span>
          {pedir && <Badge level={p.urgencia}>{p.cruceCofarte.yaPasado ? "COFARTE urgente" : p.cruceLab.yaPasado ? "Laboratorio, ya" : `Laboratorio en ${p.dLab} d`}</Badge>}
          {p.urgencia === "pedido" && <Badge level="ok">{p.udsEnCurso} uds en camino</Badge>}
        </span>
      </span>
      <DatoPrev etq={COLS_PREV[1]} valor={recuento ? nf1(recuento.stock) : "—"} nota={recuento ? `el ${fmtDiaMes(recuento.fecha)}` : "sin recuento"} />
      <DatoPrev etq={COLS_PREV[2]} valor={sade ? nf1(sade.stock) : "—"} nota={sade ? `el ${fmtDiaMes(sade.fecha)}` : "sin informe"}
        nota2={sade && !foto ? "anterior al recuento" : descuadre ? `descuadre ${conSigno(descuadre)}` : base === "sade" ? "sin contrastar" : null} />
      <DatoPrev etq={COLS_PREV[3]} valor={nf1(p.consumoSemanal / 7)} uds="al día" nota={`${nf1(p.consumoSemanal)} a la semana`} />
      <DatoPrev hoy etq={COLS_PREV[4]} valor={txtStock(p)} uds="uds" nota={p.manual ? "corregido a mano" : p.est.udsRecibidas ? `con ${nf1(p.est.udsRecibidas)} recibidas` : null} />
      <span className="ef-prev-pista">
        {p.cruceLab ? <MiniPrevision p={p} /> : <span style={{ fontSize: 13, color: C.sub }}>{!p.tieneUmbrales ? "Sin niveles de pedido en Configuración" : `Máximo ${nf1(p.med.max)}, mínimo ${nf1(p.med.min)}. Falta un recuento o un informe del SADE`}</span>}
      </span>
    </button>
  );
}

const TIPO_INFORME = { historico: "Histórico de movimientos", consumo: "Consumo medio", libro: "Libro de estupefacientes" };
const avisoAmbar = { background: C.yellowBg, color: "#854d0e", borderRadius: 10, padding: "9px 12px", fontSize: 13, display: "flex", gap: 8, alignItems: "flex-start", marginTop: 12 };
function AvisoAmbar({ children }) { return <div style={avisoAmbar}><AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 2 }} /><span>{children}</span></div>; }
const rango = (a, b) => `${fmtDiaMes(a)} a ${fmtDiaMes(b)}`;
const pctTxt = (d) => { const n = Math.round(d * 100); return n === 0 ? "igual" : `${n > 0 ? "+" : "−"}${Math.abs(n)} %`; };

function Contraste({ media, calculado }) {
  if (calculado == null) return <span style={{ color: C.muted }}>—</span>;
  const c = contrastar(media, calculado);
  return <span>{nf1(calculado)}{c && <span style={{ marginLeft: 7, fontSize: 12, fontWeight: c.avisa ? 600 : 400, color: c.avisa ? C.yellow : C.muted }}>{pctTxt(c.desvio)}</span>}</span>;
}

// Un informe ya leído, pendiente de confirmar
function InformeLeido({ inf, mediaDe, onGuardar, onDescartar }) {
  const [ocupado, setOcupado] = useState(false);
  const cat = inf.tipo === "libro" ? [] : inf.datos.meds.filter((m) => medByV[m.codigoV]);
  const fuera = inf.tipo === "libro" ? [] : inf.datos.meds.filter((m) => !medByV[m.codigoV]);
  const guardable = inf.tipo === "consumo" ? cat.length > 0 : inf.tipo === "historico" && cat.some((m) => m.stock != null);
  const d = inf.datos;
  return (
    <Card className="ef-in" style={{ marginBottom: 16, padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", padding: 20 }}>
        <FileSpreadsheet size={20} color={C.accent} />
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 600, color: C.text }}>{TIPO_INFORME[inf.tipo]}</div>
          <div style={{ fontSize: 13, color: C.sub, marginTop: 2, overflowWrap: "anywhere" }}>
            {inf.archivo.name}
            {inf.tipo === "historico" && d.meds.length > 0 && ` · ${d.movimientos} movimientos · del ${rango(d.desde, d.hasta)}`}
            {inf.tipo === "consumo" && ` · ${cat.length} medicamentos del catálogo`}
          </div>
        </div>
        {inf.guardado ? <Badge level="ok">Guardado</Badge> : (<>
          <button style={btnGhost} onClick={onDescartar}>Descartar</button>
          {inf.tipo !== "libro" && <button style={{ ...btnPrimary, opacity: guardable && !ocupado ? 1 : 0.5 }} disabled={!guardable || ocupado}
            onClick={async () => { setOcupado(true); await onGuardar(inf); setOcupado(false); }}><Save size={15} /> {inf.tipo === "consumo" ? "Guardar consumos" : "Guardar stock del SADE"}</button>}
        </>)}
      </div>
      {inf.tipo === "libro" && <div style={{ padding: "0 20px 20px", fontSize: 13, color: C.sub }}>El Libro solo se usa en el Detector, junto con el Histórico. No cambia la previsión ni se guarda.</div>}
      {inf.tipo === "historico" && (
        <div style={{ padding: "0 20px 16px", marginTop: -12 }}>
          {!d.meds.length && <AvisoAmbar>No he podido leer ningún movimiento con Código V y fecha.</AvisoAmbar>}
          {d.conPaciente && <AvisoAmbar>El archivo trae una columna de paciente. No la he leído ni se guarda, pero conviene exportarlo sin ella.</AvisoAmbar>}
          {d.excluidas > 0 && <AvisoAmbar>{d.excluidas} filas excluidas por un posible nombre de paciente en la nota. Los medicamentos afectados no se actualizan con este informe.</AvisoAmbar>}
          {d.meds.length > 0 && d.dias < DIAS_MIN_CONSUMO && <AvisoAmbar>Cubre {d.dias} días. Sirve para el stock, pero para comprobar el consumo hacen falta al menos 4 semanas.</AvisoAmbar>}
          {d.sinDatos > 0 && <AvisoAmbar>{d.sinDatos} filas sin Código V o sin fecha, no se han usado.</AvisoAmbar>}
        </div>
      )}
      {inf.tipo !== "libro" && cat.length > 0 && (
        <div style={{ overflow: "auto", maxHeight: 420, borderTop: `1px solid ${C.border}` }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 620 }}>
            <thead><tr>{(inf.tipo === "consumo" ? ["Medicamento", "Código V", "Consumo semanal", "Antes"] : ["Medicamento", "Stock en el SADE", "Último movimiento", "Gasto semanal calculado", "Consumo medio SADE"]).map((t) => <th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>{cat.map((m) => {
              const media = mediaDe(m.codigoV);
              return (
                <tr key={m.codigoV} className="ef-row">
                  <td style={{ ...td, minWidth: 220 }}>{medByV[m.codigoV].nombre}</td>
                  {inf.tipo === "consumo" ? (<>
                    <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{m.codigoV}</td>
                    <td style={{ ...td, fontWeight: 600 }}>{nf1(m.media)}</td>
                    <td style={{ ...td, color: C.sub }}>{inf.antes[m.codigoV] != null ? nf1(inf.antes[m.codigoV]) : "—"}</td>
                  </>) : (<>
                    <td style={{ ...td, fontWeight: 600 }}>{m.incompleto ? "excluido" : m.stock ?? "—"}</td>
                    <td style={{ ...td, color: C.sub }}>{m.fechaMov ? fmtDiaMes(m.fechaMov) : "—"}</td>
                    <td style={td}><Contraste media={media} calculado={m.consumoSemanal} /></td>
                    <td style={{ ...td, color: C.sub }}>{media != null ? nf1(media) : "—"}</td>
                  </>)}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {fuera.length > 0 && <div style={{ padding: "12px 20px", fontSize: 12, color: C.sub, borderTop: `1px solid ${C.border}` }}>Fuera del catálogo, no se guardan: {fuera.map((m) => m.codigoV).join(", ")}</div>}
    </Card>
  );
}

function AportarInformes({ fotos, consumosGuardados, mediaDe, onGuardarFotos, onGuardarConsumos, onIrADetector }) {
  const [informes, setInformes] = useState([]);
  const [errores, setErrores] = useState([]);
  const [leyendo, setLeyendo] = useState(false);
  const [encima, setEncima] = useState(false);
  const inputRef = useRef(null);

  const leer = async (files) => {
    const lista = [...(files || [])];
    if (!lista.length) return;
    setLeyendo(true); setErrores([]);
    const nuevos = [], fallos = [];
    for (const archivo of lista) {
      try {
        const r = reconocerInforme(await leerHojasExcel(archivo));
        if (!r) { fallos.push(`${archivo.name}: no reconozco este informe. Acepto Histórico, Consumo medio y Libro.`); continue; }
        const datos = r.tipo === "historico" ? leerHistorico(r) : r.tipo === "consumo" ? { meds: leerConsumo(r) } : null;
        const antes = Object.fromEntries((consumosGuardados || []).map((c) => [c.codigoV, numConsumo(c.media)]));
        nuevos.push({ id: uid(), tipo: r.tipo, archivo, datos, antes });
      } catch (e) { fallos.push(`${archivo.name}: no se pudo leer (${e.message}).`); }
    }
    // Un informe nuevo sustituye al anterior del mismo tipo que siguiera en pantalla
    setInformes((prev) => [...nuevos, ...prev.filter((x) => !nuevos.some((n) => n.tipo === x.tipo))]);
    setErrores(fallos); setLeyendo(false);
  };

  const guardar = async (inf) => {
    if (inf.tipo === "historico") {
      await onGuardarFotos(fotosDesdeHistorico(inf.datos, new Set(ALL_MEDS.map((m) => m.codigoV)), todayISO()));
    } else {
      const filas = new Map((consumosGuardados || []).map((c) => [c.codigoV, { codigoV: c.codigoV, media: c.media, origen: c.origen || "manual", fechaCarga: c.fechaCarga || todayISO() }]));
      inf.datos.meds.filter((m) => medByV[m.codigoV] && (m.media > 0 || filas.has(m.codigoV)))
        .forEach((m) => filas.set(m.codigoV, { codigoV: m.codigoV, media: Number(m.media.toFixed(1)), origen: "archivo", fechaCarga: todayISO() }));
      await onGuardarConsumos([...filas.values()]);
    }
    setInformes((prev) => prev.map((x) => x.id === inf.id ? { ...x, guardado: true } : x));
  };

  const hist = informes.find((x) => x.tipo === "historico"), lib = informes.find((x) => x.tipo === "libro");
  const aportados = useMemo(() => {
    const g = new Map();
    (fotos || []).forEach((f) => { const k = `${f.desde}|${f.fecha}`; if (!g.has(k)) g.set(k, { k, desde: f.desde, hasta: f.fecha, carga: f.fechaCarga, n: new Set() }); g.get(k).n.add(f.codigoV); });
    return [...g.values()].sort((a, b) => String(b.hasta).localeCompare(String(a.hasta)));
  }, [fotos]);
  const cargaConsumo = ultimaCargaConsumo(consumosGuardados);

  return (
    <div>
      <div onDragOver={(e) => { e.preventDefault(); setEncima(true); }} onDragLeave={() => setEncima(false)}
        onDrop={(e) => { e.preventDefault(); setEncima(false); leer(e.dataTransfer.files); }}
        style={{ transition: "background-color 160ms var(--ef-ease), border-color 160ms var(--ef-ease)", border: `1.5px dashed ${encima ? C.accent : "#C7CAD6"}`, background: encima ? C.accentTint : C.card, borderRadius: 14, padding: "32px 24px", marginBottom: 16, display: "flex", gap: 20, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <div style={{ minWidth: 0, flex: "1 1 320px" }}>
          <div style={{ fontSize: 18, fontWeight: 500, color: C.text }}>Suelta aquí los informes del SADE</div>
          <div style={{ fontSize: 14, color: C.sub, marginTop: 4, maxWidth: 560 }}>Puedes soltar varios a la vez. La app reconoce cada uno, te enseña lo que ha leído y solo guarda las cifras cuando tú lo confirmas.</div>
        </div>
        <button style={btnPrimary} onClick={() => inputRef.current?.click()} disabled={leyendo}>{leyendo ? <RefreshCw size={15} /> : <Upload size={15} />} {leyendo ? "Leyendo…" : "Elegir archivos"}</button>
        <input ref={inputRef} type="file" multiple accept=".xlsx,.xls" aria-label="Informes del SADE" style={{ display: "none" }} onChange={(e) => { leer(e.target.files); e.target.value = ""; }} />
      </div>
      {errores.map((e) => <div key={e} style={{ ...errBox, marginBottom: 12 }}>{e}</div>)}

      {(hist || lib) && (
        <Card style={{ marginBottom: 16, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <ShieldAlert size={18} color={C.muted} />
          <span style={{ flex: 1, minWidth: 220, fontSize: 14, color: C.text }}>{hist && lib ? "Tienes el Histórico y el Libro: ya puedes cruzarlos en el Detector." : `Para el Detector falta el ${hist ? "Libro" : "Histórico"}.`}</span>
          <button style={btnGhost} onClick={() => onIrADetector({ historico: hist && hist.archivo, libro: lib && lib.archivo })}>Abrir en el Detector <ArrowRight size={14} /></button>
        </Card>
      )}
      {informes.map((inf) => <InformeLeido key={inf.id} inf={inf} mediaDe={mediaDe} onGuardar={guardar} onDescartar={() => setInformes((p) => p.filter((x) => x.id !== inf.id))} />)}

      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", fontWeight: 600, color: C.text }}>Qué hace cada informe</div>
        {[
          ["Histórico de movimientos", "Stock según el SADE y comprobación del consumo. Mejor si cubre 4 semanas o más.", aportados.length ? `Datos hasta el ${fmtDiaMes(aportados[0].hasta)}` : "Sin aportar"],
          ["Consumo medio", "La cifra de consumo que usa la previsión.", cargaConsumo ? `Cargado el ${fmtDiaMes(cargaConsumo)}` : "Sin aportar"],
          ["Libro de estupefacientes", "Solo para el Detector, junto con el Histórico.", "No se guarda"],
        ].map(([t, desc, est]) => (
          <div key={t} style={{ display: "flex", gap: "4px 16px", flexWrap: "wrap", padding: "12px 20px", borderTop: `1px solid ${C.border}`, fontSize: 13 }}>
            <span style={{ flex: "0 0 190px", fontWeight: 500, color: C.text }}>{t}</span>
            <span style={{ flex: "1 1 260px", color: C.sub }}>{desc}</span>
            <span style={{ color: C.sub }}>{est}</span>
          </div>
        ))}
      </Card>

      {aportados.length > 0 && (
        <Card style={{ marginTop: 16, padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "16px 20px", fontWeight: 600, color: C.text }}>Historial de stock del SADE</div>
          {aportados.map((a) => (
            <div key={a.k} style={{ display: "flex", gap: 16, flexWrap: "wrap", padding: "11px 20px", borderTop: `1px solid ${C.border}`, fontSize: 13, color: C.sub }}>
              <span style={{ flex: "1 1 200px", color: C.text }}>Movimientos del {rango(a.desde, a.hasta)}</span>
              <span>{a.n.size} medicamentos</span><span>aportado el {fmtDiaMes(a.carga)}</span>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
const ultimaCargaConsumo = (cs) => (cs || []).filter((c) => numConsumo(c.media) != null).map((c) => c.fechaCarga).filter(Boolean).sort().pop() || null;

// Cuenta que lleva al stock de hoy, línea a línea
function CuentaStock({ p }) {
  const { base, recuento, foto, variacionSade, diasGasto, gasto, udsRecibidas, recibidos } = p.est;
  const lineas = [];
  if (p.manual) lineas.push(["Stock corregido a mano", Math.round(p.stockActual)]);
  else if (base === "sade") lineas.push([`SADE a ${fmtDiaMes(foto.fecha)}`, foto.stock]);
  else if (base) lineas.push([`Recuento del ${fmtDiaMes(recuento.fecha)}`, recuento.stock]);
  if (!p.manual && base) {
    if (base === "recuento+sade") lineas.push([`Variación del SADE hasta el ${fmtDiaMes(foto.fecha)}`, conSigno(variacionSade), `de ${recuento.d07} a ${foto.stock}`]);
    if (diasGasto > 0) lineas.push([`Consumo medio de ${diasGasto} ${diasGasto === 1 ? "día" : "días"}`, conSigno(-gasto)]);
    if (udsRecibidas > 0) lineas.push(["Pedidos recibidos", conSigno(udsRecibidas), recibidos.map((r) => `vale ${r.vale || "—"}`).join(", ")]);
  }
  return (
    <Card>
      <div style={{ fontWeight: 600, color: C.text, marginBottom: 10 }}>De dónde sale el stock de hoy</div>
      {lineas.map(([t, v, nota]) => (
        <div key={t} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "9px 0", borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
          <span style={{ color: C.sub }}>{t}{nota && <span style={{ display: "block", fontSize: 12, color: C.muted }}>{nota}</span>}</span>
          <span style={{ fontFamily: FONT_MONO, color: C.text, whiteSpace: "nowrap" }}>{v}</span>
        </div>
      ))}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, paddingTop: 12 }}>
        <span style={{ fontWeight: 600, fontSize: 14, color: C.text }}>{p.aprox ? "Estimado hoy" : "Hoy"}</span>
        <span style={{ fontSize: 24, fontWeight: 600, color: C.text, fontVariantNumeric: "tabular-nums" }}>{txtStock(p)}</span>
      </div>
      {!p.manual && base === "sade" && <AvisoAmbar>{recuento ? "El último recuento no tiene D07, así que no puedo corregir el descuadre." : "No hay recuento reciente."} La cifra del SADE puede no coincidir con lo que hay.</AvisoAmbar>}
    </Card>
  );
}

function Prevision({ meds, inventarios = [], pedidos = [], consumosGuardados = [], fotos = [], onGuardarConsumos, onGuardarFotos, onIrADetector }) {
  const [pestana, setPestana] = useState("prevision");
  const [ediciones, setEdiciones] = useState({}); // consumos escritos a mano, sin guardar
  const [grupo, setGrupo] = useState("TODOS");
  const [detalle, setDetalle] = useState(null);
  const [stockManual, setStockManual] = useState({});
  const [guardando, setGuardando] = useState(false);
  const estrecho = useIsMobile(620);

  const guardados = useMemo(() => Object.fromEntries((consumosGuardados || []).map((c) => [c.codigoV, c])), [consumosGuardados]);
  const consumoDe = (cv) => numConsumo(ediciones[cv] ?? guardados[cv]?.media);
  const enGrupo = (m) => grupo === "TODOS" || m.grupo === grupo;
  const sinConsumo = meds.filter((m) => consumoDe(m.codigoV) == null);

  const previsiones = useMemo(() => meds
    .filter((m) => consumoDe(m.codigoV) != null)
    .map((m) => preverMedicamento(m, consumoDe(m.codigoV), { inventarios, pedidos, fotos, stockOverride: stockManual[m.codigoV] }))
    .sort((a, b) => (a.dLab ?? 9999) - (b.dLab ?? 9999) || (a.dCof ?? 9999) - (b.dCof ?? 9999)),
  [meds, guardados, ediciones, stockManual, inventarios, pedidos, fotos]); // eslint-disable-line

  const guardarManual = async () => {
    setGuardando(true);
    const filas = meds.filter((m) => consumoDe(m.codigoV) != null || (guardados[m.codigoV] && ediciones[m.codigoV] != null)).map((m) => {
      const cv = m.codigoV, tocado = ediciones[cv] != null;
      return { codigoV: cv, media: consumoDe(cv) ?? 0, origen: tocado ? "manual" : guardados[cv].origen || "manual", fechaCarga: tocado ? todayISO() : guardados[cv].fechaCarga || todayISO() };
    });
    await onGuardarConsumos(filas);
    setEdiciones({}); setGuardando(false);
  };

  const det = detalle ? previsiones.find((p) => p.med.codigoV === detalle) : null;
  // Al abrir un medicamento se empieza por arriba; al volver, se recupera la posición de la lista
  const scrollLista = useRef(0);
  const contenedor = () => document.querySelector("main");
  const abrir = (cv) => { scrollLista.current = contenedor()?.scrollTop || 0; setDetalle(cv); };
  useLayoutEffect(() => { const m = contenedor(); if (m) m.scrollTop = detalle ? 0 : scrollLista.current; }, [detalle]);
  const ultRecuento = (inventarios || []).filter((r) => tieneValor(r.real)).map((r) => r.fecha).filter(Boolean).sort().pop();
  const ultFoto = (fotos || []).map((f) => f.fecha).filter(Boolean).sort().pop();
  const cargaConsumo = ultimaCargaConsumo(consumosGuardados);
  const viejo = cargaConsumo && diasDesde(cargaConsumo) > CONSUMO_CADUCA;

  /* DETALLE DE UN MEDICAMENTO */
  if (det) {
    const calc = gastoCalculado(det.med.codigoV, fotos);
    const c = calc && contrastar(det.consumoSemanal, calc.semanal);
    return (
      <div className="ef-in">
        <button style={{ ...btnGhost, marginBottom: 16 }} onClick={() => setDetalle(null)}><ArrowLeft size={15} /> Volver a la previsión</button>
        <SectionTitle title={det.med.nombre} desc={`${det.med.codigoV} · gasta ${nf1(det.consumoSemanal)} uds a la semana`}
          right={(det.urgencia === "crit" || det.urgencia === "warn") && <Badge level={det.urgencia}>{!det.cruceLab.yaPasado && det.dLab > 0 ? `Pedir a laboratorio en ${det.dLab} ${det.dLab === 1 ? "día" : "días"}` : accionPedido(det)}</Badge>} />
        {det.enCurso.length > 0 && (
          <Card style={{ marginBottom: 16, background: C.greenBg, borderColor: "transparent" }}>
            <div style={{ fontWeight: 600, color: C.green, display: "flex", gap: 8, alignItems: "center" }}><PackageCheck size={17} /> {det.udsEnCurso} uds en camino</div>
            <div style={{ fontSize: 13, color: C.text, marginTop: 6 }}>{det.enCurso.map((p) => `Vale ${p.vale || "—"}, ${p.uds} uds, ${p.proveedor || "proveedor sin indicar"}${p.fechaPedido ? `, pedido el ${fmtDiaMes(p.fechaPedido)}` : ""}`).join(" · ")}. No se suman hasta que registres la recepción.</div>
          </Card>
        )}
        <div className="ef-hero ef-prev-det">
          <div>
          <Card>
            {det.sinDatos ? <Empty small icon={<TrendingDown size={22} />} text="No hay recuentos ni informes del SADE en los últimos 2 meses. Aporta un informe o escribe el stock." /> : <Grafica p={det} />}
          </Card>
          <UmbralesPedido p={det} />
          </div>
          <div>
          <CuentaStock p={det} />
          <Card>
            <div style={{ fontWeight: 600, color: C.text, marginBottom: 10 }}>Consumo semanal</div>
            <div style={{ fontSize: 13, color: C.sub, display: "grid", gap: 8 }}>
              <span>En uso: <b style={{ color: C.text, fontWeight: 600 }}>{nf1(det.consumoSemanal)}</b>{guardados[det.med.codigoV]?.fechaCarga && `, del ${fmtDiaMes(guardados[det.med.codigoV].fechaCarga)}`}</span>
              <span>{calc ? <>Según el Histórico: <b style={{ color: C.text, fontWeight: 600 }}>{nf1(calc.semanal)}</b> ({rango(calc.desde, calc.hasta)})</> : "Aporta un Histórico de 4 semanas o más para comprobarlo."}</span>
            </div>
            {c && c.avisa && <AvisoAmbar>Se diferencian un {pctTxt(c.desvio).replace(/^[+−]/, "")}. La previsión sigue usando la cifra en uso.</AvisoAmbar>}
          </Card>
          <Card>
            <label htmlFor="stock-manual" style={{ fontWeight: 600, color: C.text, display: "block", marginBottom: 10 }}>Probar con otro stock</label>
            <input id="stock-manual" style={{ ...inputStyle, maxWidth: 160 }} value={stockManual[det.med.codigoV] ?? ""} placeholder={det.est.stock == null ? "—" : String(Math.round(det.est.stock))} inputMode="numeric"
              onChange={(e) => setStockManual({ ...stockManual, [det.med.codigoV]: e.target.value.replace(/[^\d]/g, "") })} />
            <div style={{ fontSize: 12, color: C.sub, marginTop: 8 }}>Recalcula las fechas en esta pantalla. No se guarda ni cambia tus inventarios.</div>
          </Card>
          </div>
        </div>
      </div>
    );
  }

  const secciones = [["crit", "Pedir ya"], ["warn", `Pedir en menos de ${UMBRAL_AMARILLO} días`], ["ok", "Sin urgencia"], ["pedido", "Con pedido en camino"], ["none", "No se puede calcular"]]
    .map(([u, t]) => [u, t, previsiones.filter((p) => p.urgencia === u && enGrupo(p.med))]).filter(([, , l]) => l.length);
  const hayEdiciones = Object.keys(ediciones).length > 0;

  return (
    <div>
      <SectionTitle title="Previsión de pedidos" desc="Cuándo pedir cada estupefaciente, con el stock estimado a día de hoy."
        right={<Segmentado value={pestana} onChange={setPestana} opts={[["prevision", "Previsión", <TrendingDown size={15} key="p" />], ["informes", estrecho ? "Informes" : "Aportar informes", <Upload size={15} key="i" />], ["consumos", "Consumos", <ListChecks size={15} key="c" />]]} />} />

      {pestana === "informes" && <AportarInformes fotos={fotos} consumosGuardados={consumosGuardados} mediaDe={consumoDe} onGuardarFotos={onGuardarFotos} onGuardarConsumos={onGuardarConsumos} onIrADetector={onIrADetector} />}

      {pestana === "prevision" && (<div className="ef-in" key="p">
        <div style={{ display: "flex", gap: "10px 20px", alignItems: "center", flexWrap: "wrap", marginBottom: 20, fontSize: 13, color: C.sub }}>
          <GroupFilter3 value={grupo} onChange={setGrupo} />
          <div className="ef-prev-fresco">
            {[["Último recuento", ultRecuento], ["Informe del SADE", ultFoto], ["Consumo medio", cargaConsumo, viejo]].map(([t, f, mal]) => (
              <span key={t}><small>{t}</small><b style={{ color: mal ? AMBAR_TXT : undefined }}>{f ? fmtDiaMes(f) : "ninguno"}{mal ? ", desactualizado" : ""}</b></span>
            ))}
          </div>
        </div>
        {!previsiones.length && <Card><Empty icon={<TrendingDown size={26} />} text="No hay ningún consumo registrado. Aporta el informe de consumo medio del SADE para calcular la previsión." /><div style={{ textAlign: "center" }}><button style={btnPrimary} onClick={() => setPestana("informes")}><Upload size={15} /> Aportar informes</button></div></Card>}
        {secciones.map(([u, titulo, lista]) => (
          <section key={u} style={{ marginBottom: 24 }}>
            <h3 style={{ display: "flex", gap: 8, alignItems: "center", margin: "0 0 10px", fontSize: 15, fontWeight: 600, color: C.text }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: COLOR_URGENCIA[u] === C.border ? C.muted : COLOR_URGENCIA[u] }} />{titulo}<span style={{ fontWeight: 400, color: C.muted }}>{lista.length}</span>
            </h3>
            <Card style={{ padding: 0, overflow: "hidden" }}><CabeceraPrevision />{lista.map((p) => <FilaPrevision key={p.med.codigoV} p={p} onClick={() => abrir(p.med.codigoV)} />)}</Card>
          </section>
        ))}
        {previsiones.length > 0 && <div style={{ fontSize: 12, color: C.sub }}>La línea es el stock previsto: verde sobre el máximo, ámbar por debajo del máximo (laboratorio) y roja por debajo del mínimo (COFARTE).
          {sinConsumo.length > 0 && <> {sinConsumo.length} medicamentos sin consumo quedan fuera. <button onClick={() => setPestana("consumos")} style={{ background: "none", border: "none", padding: 0, color: C.accent, cursor: "pointer", fontSize: 12, textDecoration: "underline" }}>Añadir consumos</button></>}
        </div>}
      </div>)}

      {pestana === "consumos" && (<div className="ef-in" key="c">
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
          <GroupFilter3 value={grupo} onChange={setGrupo} />
          <span style={{ fontSize: 13, color: C.sub, flex: 1, minWidth: 220 }}>Manda la cifra en uso. El Histórico solo la comprueba y avisa si se diferencian más de un {DESVIO_CONSUMO * 100}&nbsp;%.</span>
          <button style={{ ...btnPrimary, opacity: hayEdiciones && !guardando ? 1 : 0.5 }} disabled={!hayEdiciones || guardando} onClick={guardarManual}><Save size={15} /> Guardar cambios</button>
        </div>
        <Card style={{ padding: 0, overflow: "hidden" }}><div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 760 }}>
            <thead><tr>{["Medicamento", "Código V", "Consumo semanal en uso", "Según el Histórico", "Actualizado"].map((t) => <th key={t} style={th}>{t}</th>)}</tr></thead>
            <tbody>{meds.filter(enGrupo).map((m) => {
              const cv = m.codigoV, calc = gastoCalculado(cv, fotos), f = guardados[cv]?.fechaCarga, d = f ? diasDesde(f) : null;
              return (
                <tr key={cv} className="ef-row">
                  <td style={{ ...td, minWidth: 240 }}>{m.nombre}</td>
                  <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 12 }}>{cv}</td>
                  <td style={td}><input aria-label={`Consumo semanal de ${m.nombre}`} value={ediciones[cv] ?? (numConsumo(guardados[cv]?.media) != null ? String(guardados[cv].media).replace(".", ",") : "")} placeholder="—" inputMode="decimal"
                    onChange={(e) => setEdiciones({ ...ediciones, [cv]: e.target.value.replace(/[^\d.,]/g, "") })} style={{ ...miniInput, width: 92, borderColor: ediciones[cv] != null ? C.accent : C.border }} /></td>
                  <td style={td}><Contraste media={consumoDe(cv)} calculado={calc ? calc.semanal : null} /></td>
                  <td style={{ ...td, fontSize: 12, color: C.sub }}>{ediciones[cv] != null ? "sin guardar" : f ? <>{fmtLarga(parseFechaISO(f))}{d > CONSUMO_CADUCA && <span style={{ color: C.yellow, fontWeight: 600 }}> · hace {d} días</span>}</> : "—"}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div></Card>
      </div>)}
    </div>
  );
}

// Logotipo: un frasco/cápsula simple en petróleo + el nombre en la fuente de la app
function Marca({ compacta }) {
  return (
    <div style={{ display: "flex", gap: 10, alignItems: "center", minWidth: 0 }}>
      <svg width={compacta ? 22 : 28} height={compacta ? 22 : 28} viewBox="0 0 28 28" aria-hidden style={{ flexShrink: 0 }}>
        <rect x="0.5" y="0.5" width="27" height="27" rx="8" fill={C.accent} />
        <rect x="8" y="6.5" width="12" height="15" rx="6" fill="none" stroke="#fff" strokeWidth="1.6" />
        <path d="M8 14h12" stroke="#fff" strokeWidth="1.6" />
        <rect x="8.8" y="14.8" width="10.4" height="5.9" rx="2.9" fill="#fff" opacity="0.92" />
      </svg>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: compacta ? 15 : 16, fontWeight: 600, letterSpacing: "-0.01em", lineHeight: 1.1 }}>EstupeFarma</div>
        {!compacta && <div style={{ fontSize: 12, color: NAV_TXT, marginTop: 2 }}>Servicio de Farmacia · HUNSC</div>}
      </div>
    </div>
  );
}

const NAV = [
  ["inicio", "Inicio", Home],
  ["inventario", "Inventario semanal", ClipboardList],
  ["anteriores", "Inventarios anteriores", History],
  ["prevision", "Previsión", TrendingDown],
  ["detector", "Detector de alertas", ShieldAlert],
  ["alertas", "Alertas", Bell],
  ["pedidos", "Registro de pedidos", PackageSearch],
  ["caducados", "Med. caducados", CalendarX],
  ["incidencias", "Incidencias", AlertTriangle],
  ["configuracion", "Configuración", Settings],
];

/* ---------------------------------------------------------------------------
   PREVIEW DE PREVISIÓN — SOLO LECTURA (rama feat/prevision-informes)
   Fuera del dominio de producción la app NO escribe nada en la base de datos ni en el
   Sheet, y no sincroniza pedidos. QUITAR AL INCORPORAR LA RAMA.
--------------------------------------------------------------------------- */
const DOMINIO_PRODUCCION = "estupefacientes.vercel.app";
const SOLO_LECTURA = typeof window !== "undefined" && window.location.hostname !== DOMINIO_PRODUCCION;
function apiSoloLectura(api) {
  const bloquear = () => Promise.reject(new Error("Vista previa de solo lectura: no se guarda nada"));
  return { ...api, append: bloquear, appendMany: bloquear, update: bloquear, remove: bloquear };
}

export default function App() {
  const [view, setView] = useState("inicio");
  const isMobile = useIsMobile();
  const [menuOpen, setMenuOpen] = useState(false);
  const [url, setUrl] = useState(resolveInitialUrl);
  const urlRef = useRef(url); urlRef.current = url;
  const sheetsApi = useMemo(() => makeApi(() => urlRef.current), []);
  const api = useMemo(() => {
    const base = DATA_BACKEND === "supabase"
      ? makeSupabaseApi({ url: ENV.VITE_SUPABASE_URL, anonKey: ENV.VITE_SUPABASE_ANON_KEY, sheetsApi })
      : sheetsApi;
    return SOLO_LECTURA ? apiSoloLectura(base) : base;
  }, [sheetsApi]);
  const [openSettings, setOpenSettings] = useState(false);
  const [toast, setToast] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [pendientes, setPendientes] = useState(() => outboxRead().length);

  // Estados de datos — inicializados desde localStorage (sobreviven a recarga / sin red)
  const [inventarios, setInventarios] = useState(() => lsGet(LS.data("Inventarios"), []));
  const [pedidos, setPedidos] = useState(() => lsGet(LS.data("Pedidos"), []));
  const [caducados, setCaducados] = useState(() => lsGet(LS.data("Caducados"), []));
  const [incidencias, setIncidencias] = useState(() => lsGet(LS.data("Incidencias"), []));
  const [consumos, setConsumos] = useState(() => lsGet(LS.data("Consumos"), [])); // Previsión (F7)
  const [fotosSade, setFotosSade] = useState(() => lsGet(LS.data("StockSade"), [])); // stock del SADE, aparte de los inventarios
  const [archivosDetector, setArchivosDetector] = useState(null); // informes que pasan de Previsión al Detector
  const [meds, setMeds] = useState(() => lsGet(LS.data("Catalogo"), ALL_MEDS));
  const [alertas, setAlertas] = useState(() => lsGet(LS.data("Alertas"), []));
  const [config, setConfig] = useState(() => mergeConfig(lsGet(LS.data("Config"), null))); // niveles de descuadre/alerta (#5/#6/#22)
  const [cnCatalogo, setCnCatalogo] = useState(() => normalizeCn(lsGet(LS.data("CnCatalogo"), null))); // CN → medicamento (#8/#15)
  const [declaraciones, setDeclaraciones] = useState(() => normalizeDeclaraciones(lsGet(LS.data("Declaraciones"), null))); // declaraciones de caducados (#14)
  const [resumenAlertas, setResumenAlertas] = useState(null);
  const [avisosRepo, setAvisosRepo] = useState([]);
  const [incPrefill, setIncPrefill] = useState(null);
  const [pedidoPrefill, setPedidoPrefill] = useState(null);
  // F21 — estado de la sincronización automática de pedidos con el Sheet (por equipo)
  const [syncPed, setSyncPed] = useState({ ultima: "", error: "", errorHora: "", resumen: "", revisarPedido: [], revisarFilas: [], enCurso: false });
  const [cargaInicial, setCargaInicial] = useState(false);

  const medByV = useMemo(() => Object.fromEntries(meds.map((m) => [m.codigoV, m])), [meds]);
  const cnMap = useMemo(() => Object.fromEntries(cnCatalogo.map((e) => [String(e.cn), e])), [cnCatalogo]);

  // Previsión (F7): los avisos «hay que pedir» se calculan al cargar, con los consumos
  // guardados + inventarios + pedidos ya en memoria, para que Inicio los muestre sin abrir
  // la pestaña. Máximos y mínimos, los de Configuración, igual que en Previsión.
  const medsPrevision = useMemo(() => conUmbrales(ALL_MEDS, meds), [meds]);
  const avisosPrevision = useMemo(() => {
    const previsiones = medsPrevision
      .map((m) => { const media = mediaConsumoValida(consumos, m.codigoV); return media != null ? preverMedicamento(m, media, { inventarios, pedidos, fotos: fotosSade }) : null; })
      .filter(Boolean);
    return construirAvisos(previsiones);
  }, [medsPrevision, consumos, inventarios, pedidos, fotosSade]);

  const notify = (msg, tone = "ok") => { setToast({ msg, tone }); setTimeout(() => setToast(null), 3200); };

  // Persistir cada dataset en localStorage cuando cambie
  useEffect(() => { lsSet(LS.data("Inventarios"), inventarios); }, [inventarios]);
  useEffect(() => { lsSet(LS.data("Pedidos"), pedidos); }, [pedidos]);
  useEffect(() => { lsSet(LS.data("Caducados"), caducados); }, [caducados]);
  useEffect(() => { lsSet(LS.data("Incidencias"), incidencias); }, [incidencias]);
  useEffect(() => { lsSet(LS.data("Consumos"), consumos); }, [consumos]);
  useEffect(() => { lsSet(LS.data("StockSade"), fotosSade); }, [fotosSade]);
  useEffect(() => { lsSet(LS.data("Catalogo"), meds); }, [meds]);
  useEffect(() => { lsSet(LS.data("Alertas"), alertas); }, [alertas]);
  useEffect(() => { lsSet(LS.data("Config"), config); }, [config]);
  useEffect(() => { lsSet(LS.data("CnCatalogo"), cnCatalogo); }, [cnCatalogo]);
  useEffect(() => { lsSet(LS.data("Declaraciones"), declaraciones); }, [declaraciones]);

  // Vuelca la cola de escrituras pendientes al backend (idempotente por id)
  const flush = async () => {
    if (SOLO_LECTURA) return outboxRead().length; // vista previa: no se envía la cola
    const restantes = await outboxFlush(api, (op, e) => notify(`⚠️ Un cambio en ${op.sheet} no se pudo guardar y se ha apartado para revisión: ${e.message}`, "crit"));
    setPendientes(restantes); return restantes;
  };

  // Carga desde Sheets (incluye el catálogo de medicamentos de la hoja "Catalogo")
  const cargar = async ({ silencioso = false } = {}) => {
    if (DEMO) {
      const d = (await import("./prevision/demo.js")).datosDemo(ALL_MEDS);
      setInventarios(d.inventarios); setPedidos(d.pedidos); setConsumos(d.consumos); setFotosSade(d.fotos);
      setMeds(ALL_MEDS); setAlertas([]); setIncidencias([]); setCaducados([]);
      return;
    }
    if (!api.connected()) return;
    setSyncing(true);
    try {
      await flush(); // primero sube lo pendiente para no pisarlo con la lectura
      const [inv, ped, cad, inc] = await Promise.all([
        api.list("Inventarios"), api.list("Pedidos"), api.list("Caducados"), api.list("Incidencias"),
      ]);
      setInventarios(inv.rows || []); setPedidos(ped.rows || []); setCaducados(cad.rows || []);
      setIncidencias(inc.rows || []);
      // Catálogo y alertas se leen aparte: si el backend aún no tiene la hoja, no rompen el resto.
      // La configuración vive en una fila especial de "Catalogo" (id "__config__") para que
      // sea compartida sin necesidad de una hoja nueva ni de redesplegar el backend.
      try {
        const cat = await api.list("Catalogo");
        if (cat && cat.rows) {
          const cfgRow = cat.rows.find((r) => String(r.id) === "__config__");
          if (cfgRow && cfgRow.json) { try { setConfig(mergeConfig(JSON.parse(cfgRow.json))); } catch (ej) { /* json corrupto: se mantiene la config local */ } }
          // Catálogo CN (#8/#15): vive en la fila especial "__cncatalog__" (la lista
          // guardada manda del todo). Se escribe al Sheet cuando se guarda en el editor.
          const cnRow = cat.rows.find((r) => String(r.id) === "__cncatalog__");
          if (cnRow && cnRow.json) { try { setCnCatalogo(normalizeCn(JSON.parse(cnRow.json))); } catch (ek) { /* json corrupto: se mantiene el local */ } }
          const decRow = cat.rows.find((r) => String(r.id) === "__declaraciones__");
          if (decRow && decRow.json) { try { setDeclaraciones(normalizeDeclaraciones(JSON.parse(decRow.json))); } catch (ed) { /* json corrupto: se mantiene el local */ } }
          const especiales = new Set(["__config__", "__cncatalog__", "__declaraciones__"]);
          const medRows = cat.rows.filter((r) => !especiales.has(String(r.id)));
          if (medRows.length) setMeds(medRows.map(normalizeMed)); // hoja vacía → se mantiene la semilla
        }
      } catch (e2) { /* backend sin hoja Catalogo: se usa la semilla local */ }
      try {
        const ale = await api.list("Alertas");
        if (ale && ale.rows) setAlertas(ale.rows);
      } catch (e3) { /* backend sin hoja Alertas: se mantienen las locales */ }
      try {
        const con = await api.list("Consumos");
        if (con && con.rows) setConsumos(con.rows);
      } catch (e4) { /* backend sin hoja Consumos (aún sin desplegar): se mantienen los locales */ }
      try {
        const st = await api.list("StockSade");
        if (st && st.rows) setFotosSade(st.rows);
      } catch (e5) { /* tabla stock_sade sin crear: se mantienen las locales */ }
      if (!silencioso) notify(`Datos cargados desde ${BACKEND_NOMBRE}`);
    } catch (e) { notify(`Sin conexión con ${BACKEND_NOMBRE} — trabajando en local`, "warn"); }
    setSyncing(false);
  };
  useEffect(() => { cargar().finally(() => setCargaInicial(true)); /* eslint-disable-next-line */ }, []);

  // Supabase: cuando otro equipo guarda algo, se recargan los datos al momento
  useEffect(() => {
    if (!api.subscribe || SOLO_LECTURA) return undefined; // en la vista previa, recargar borraría lo que estés probando
    return api.subscribe(() => cargar({ silencioso: true }));
    // eslint-disable-next-line
  }, [api]);

  // Reintentar la cola automáticamente al recuperar conexión
  useEffect(() => {
    const onOnline = () => { flush().then((n) => { if (n === 0) notify(`Sincronizado con ${BACKEND_NOMBRE}`); }); cargar(); };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line
  }, []);

  // Encola una escritura (persistida en el outbox) y la intenta enviar ya si hay conexión
  const enqueue = async (op) => {
    if (SOLO_LECTURA) return 0; // vista previa: no se encola ni se envía nada
    const n = outboxAdd(op); setPendientes(n); return flush();
  };

  // Alertas — cambiar estado (hecha/descartada/pendiente) y pedir desde una alerta
  const marcarAlerta = async (id, estado) => {
    const actual = alertas.find((a) => a.id === id);
    setAlertas((prev) => prev.map((a) => a.id === id ? { ...a, estado } : a));
    await enqueue({ action: "update", sheet: "Alertas", id, row: { ...(actual || { id }), estado } });
  };
  const pedirDesdeAlerta = (a) => { setPedidoPrefill({ estupefaciente: `${a.codigoV} · ${a.medicamento}`, _alertaId: a.id }); setView("pedidos"); };

  // Guardar configuración (#6). Se guarda ya en este equipo (localStorage) y, además,
  // compartida en Google Sheets: en una fila especial de la hoja "Catalogo" (id
  // "__config__"), que la app ya tiene permitida — así no hace falta hoja nueva ni
  // redesplegar el backend. Best-effort: si no hay conexión, queda solo en local.
  const guardarConfig = async (nuevo) => {
    setConfig(nuevo);
    try {
      if (api.connected() && !isOffline()) {
        const row = { id: "__config__", codigoV: "(config)", nombre: "Ajustes de la app — no editar a mano", grupo: "", json: JSON.stringify(nuevo) };
        await api.append("Catalogo", row);            // crea la fila si no existe (idempotente)
        await api.update("Catalogo", "__config__", row); // asegura el valor actual
      }
    } catch (e) { /* sin conexión: la config queda guardada en este equipo */ }
    notify("Configuración guardada" + ((!api.connected() || isOffline()) ? " (en este equipo)" : ""));
  };

  // Guardar los niveles de pedido (máx/mín por medicamento, #6): local + escribe en el Sheet
  // solo las filas del catálogo cuyos números hayan cambiado (por su id de fila).
  const guardarNiveles = async (medsNuevos) => {
    const prev = meds;
    setMeds(medsNuevos);
    let escritos = 0;
    try {
      if (api.connected() && !isOffline()) {
        for (const m of medsNuevos) {
          const antes = prev.find((x) => x.codigoV === m.codigoV);
          const cambiado = !antes || String(antes.min ?? "") !== String(m.min ?? "") || String(antes.max ?? "") !== String(m.max ?? "");
          if (cambiado && m.id) { await api.update("Catalogo", m.id, { id: m.id, codigoV: m.codigoV, nombre: m.nombre, grupo: m.grupo, min: m.min, max: m.max }); escritos++; }
        }
      }
    } catch (e) { /* sin conexión: queda guardado en este equipo */ }
    notify("Niveles de pedido guardados" + ((!api.connected() || isOffline()) ? " (en este equipo)" : ""));
  };

  // Guardar el catálogo CN editado (#8/#15): local + fila "__cncatalog__" de Catalogo (compartido).
  const guardarCnCatalogo = async (nuevo) => {
    setCnCatalogo(nuevo);
    try {
      if (api.connected() && !isOffline()) {
        const row = { id: "__cncatalog__", codigoV: "(cn)", nombre: "Base de datos CN — no editar a mano", grupo: "", json: JSON.stringify(nuevo) };
        await api.append("Catalogo", row);
        await api.update("Catalogo", "__cncatalog__", row);
      }
    } catch (e) { /* sin conexión: queda guardado en este equipo */ }
    notify("Lista de CN guardada" + ((!api.connected() || isOffline()) ? " (en este equipo)" : ""));
  };

  // Sufijo de aviso cuando la escritura queda pendiente de sincronizar
  const pendSuffix = () => (!api.connected() || isOffline()) ? " · pendiente de sincronizar" : "";

  // Inventario (una escritura por lotes a la pestaña Inventarios)
  const guardarInventario = async ({ fecha, filas }) => {
    // Upsert por (fecha, grupo, Código V): re-guardar actualiza la misma fila, nunca duplica.
    const prev = inventarios;
    const clave = (r) => `${fmtDate(r.fecha)}__${r.grupo}__${r.codigoV}`;
    const prevByKey = new Map(prev.map((r) => [clave(r), r]));
    const guardadas = filas.map((f) => { const ex = prevByKey.get(clave(f)); return { ...f, id: ex ? ex.id : invRowId(fecha, f.grupo, f.codigoV) }; });
    setInventarios((p) => { const m = new Map(p.map((r) => [clave(r), r])); guardadas.forEach((r) => m.set(clave(r), r)); return [...m.values()]; });
    for (const r of guardadas) {
      const existia = prevByKey.has(clave(r));
      await enqueue(existia ? { action: "update", sheet: "Inventarios", id: r.id, row: r } : { action: "append", sheet: "Inventarios", row: r });
    }
    // Avisos de reposición (solo filas con REAL presente; vacío ≠ 0)
    const avisos = [];
    guardadas.forEach((f) => { if (!tieneValor(f.real)) return; const sl = stockLevel(Number(f.real), medByV[f.codigoV]); if (sl && (sl.level === "warn" || sl.level === "crit")) avisos.push({ codigoV: f.codigoV, nombre: f.nombre, accion: sl.txt, real: Number(f.real), level: sl.level }); });
    setAvisosRepo(avisos);
    if (avisos.length) {
      const alertRows = avisos.map((a) => alertaReposicion(a, fecha));
      setAlertas((p2) => mergeAlertas(p2, alertRows));
      await enqueue({ action: "appendMany", sheet: "Alertas", rows: alertRows });
    }
    // Alertas de descuadre (#22): solo cuando el descuadre está realmente calculado
    const alertDesc = [];
    guardadas.forEach((f) => {
      const cat = medCat(f.codigoV, f.grupo);
      [["Real−D07", f.descRealD07], ["D07−Maestro", f.descD07Maestro]].forEach(([etq, val]) => {
        if (!tieneValor(val)) return;
        const nivel = nivelDescuadre(val, cat, config);
        if (nivel !== "none" && config.alertaDescuadre && config.alertaDescuadre[nivel]) alertDesc.push(alertaDescuadre(f, fecha, etq, val, nivel));
      });
    });
    if (alertDesc.length) {
      setAlertas((p2) => mergeAlertas(p2, alertDesc));
      await enqueue({ action: "appendMany", sheet: "Alertas", rows: alertDesc });
    }
    notify(`Inventario guardado (${guardadas.length} línea${guardadas.length === 1 ? "" : "s"})${avisos.length ? ` · ${avisos.length} avisos` : ""}${alertDesc.length ? ` · ${alertDesc.length} alertas` : ""}${pendSuffix()}`);
  };

  // Editar recuentos de un inventario ya guardado (#3): actualiza estado + Sheet (solo filas cambiadas)
  const guardarEdicionInventario = async (rows) => {
    const prev = inventarios;
    setInventarios((p) => p.map((r) => { const u = rows.find((x) => x.id === r.id); return u || r; }));
    let n = 0;
    for (const r of rows) {
      const antes = prev.find((x) => x.id === r.id);
      const cambiado = !antes || String(antes.real) !== String(r.real) || String(antes.d07) !== String(r.d07) || String(antes.maestro) !== String(r.maestro);
      if (cambiado) { await enqueue({ action: "update", sheet: "Inventarios", id: r.id, row: r }); n++; }
    }
    notify(`Inventario actualizado (${n} línea${n === 1 ? "" : "s"})${pendSuffix()}`);
  };
  // F19 — marca «Hecho» de un cuadre (cuadreHechoRD/cuadreHechoDM) en una fila de
  // inventario. Envía la fila COMPLETA tal como está (solo cambia el booleano), para no
  // perder otras claves de `extra`. No toca real/d07/maestro ni los descuadres.
  const marcarCuadre = async (fila, campo, valor) => {
    const row = { ...fila, [campo]: valor };
    setInventarios((p) => p.map((r) => (r.id === fila.id ? row : r)));
    await enqueue({ action: "update", sheet: "Inventarios", id: fila.id, row });
  };

  // Abrir el formulario de Incidencias con datos prellenados desde un descuadre (#4)
  const crearIncidenciaDesdeDescuadre = (prefill) => { setIncPrefill(prefill); setView("incidencias"); };
  // Completar un inventario incompleto: abre F1 en esa fecha+grupo (desde F2 o Inicio)
  const [invInicio, setInvInicio] = useState(null); // { fecha, grupo } | null
  const completarInventario = (fecha, grupo) => { setInvInicio({ fecha, grupo }); setView("inventario"); };

  // Pedidos
  const crearPedido = async (p) => {
    const alertaId = p._alertaId; if (alertaId) delete p._alertaId; // enlace opcional a una alerta de reposición
    setPedidos((prev) => [p, ...prev]);
    await enqueue({ action: "append", sheet: "Pedidos", row: p });
    if (alertaId) await marcarAlerta(alertaId, "hecha");
    notify("Pedido creado" + pendSuffix());
  };
  const actualizarPedido = async (p) => { setPedidos((prev) => prev.map((x) => x.id === p.id ? p : x)); await enqueue({ action: "update", sheet: "Pedidos", id: p.id, row: p }); if (p.avisoLlegada && estadoPedido(p) === "Pendiente") notify("Aviso de llegada registrado — notificado al supervisor"); else notify("Pedido actualizado" + pendSuffix()); };

  // Sincronización de pedidos con el Sheet compartido (F4). Lectura (solo del Sheet),
  // estado real del servidor, y confirmación con escritura por cola (nunca borra).
  const leerRegistroPedidos = () => api.leerRegistroPedidos();
  const listarPedidosServidor = async () => { try { const r = await api.list("Pedidos"); return (r && r.rows) || []; } catch (e) { return null; } };
  const confirmarSyncPedidos = async ({ add, upd }) => {
    // Anti-duplicado: re-leer del servidor y descartar los vales que ya existan
    const servidor = await listarPedidosServidor();
    const base = servidor || pedidos;
    const valesExist = new Set(base.map((p) => String(p.vale || "").trim().toLowerCase()));
    // F21: id determinista por vale (dos equipos que añaden el mismo vale caen en la misma
    // fila; la capa de datos ignora el insert repetido) + traza de origen en `extra`.
    const syncFecha = new Date().toISOString();
    const vistos = new Set();
    const addRows = (add || [])
      .filter((r) => !valesExist.has(String(r.vale || "").trim().toLowerCase()))
      .map((r) => ({ ...r, id: idPedidoDesdeVale(r.vale) || uid(), syncOrigen: "Sheet", syncFecha }))
      .filter((r) => (vistos.has(r.id) ? false : (vistos.add(r.id), true)));
    const updRows = (upd || []).map((u) => ({ ...u, row: { ...u.row, syncOrigen: "Sheet", syncFecha } }));
    if (addRows.length) await enqueue({ action: "appendMany", sheet: "Pedidos", rows: addRows });
    for (const u of updRows) await enqueue({ action: "update", sheet: "Pedidos", id: u.id, row: u.row });
    // Refresco optimista del estado local (añadidos + actualizados)
    setPedidos((prev) => {
      const byId = new Map(prev.map((p) => [p.id, p]));
      updRows.forEach((u) => { if (byId.has(u.id)) byId.set(u.id, u.row); });
      const nuevos = addRows.filter((r) => !byId.has(r.id));
      return [...nuevos, ...Array.from(byId.values())];
    });
    return { added: addRows.length, updated: updRows.length, touchedIds: [...addRows.map((r) => r.id), ...updRows.map((u) => u.id)] };
  };

  // F21 — Sincronización AUTOMÁTICA con el Sheet compartido (solo lectura del Sheet).
  // Aplica sola: pedidos nuevos y recepciones limpias. El resto queda como aviso.
  // No se solapa con otra en curso; si el Sheet falla, no aplica nada ni bloquea la app.
  const syncPedRef = useRef(false);
  const datosSyncRef = useRef({});
  datosSyncRef.current = { cnCatalogo, meds, config };
  const sincronizarPedidos = async () => {
    if (syncPedRef.current) return;
    if (SOLO_LECTURA) return; // vista previa: no se sincroniza el Sheet
    if (!api.connected() || isOffline() || !api.leerRegistroPedidos) return;
    syncPedRef.current = true;
    setSyncPed((s) => ({ ...s, enCurso: true }));
    const hora = () => new Date().toISOString();
    try {
      const { cnCatalogo: cnCat, meds: ms, config: cfg } = datosSyncRef.current;
      const corte = (cfg && cfg.syncPedidos && cfg.syncPedidos.corte) || "2026-10-01";
      const [sheet, servidor] = await Promise.all([api.leerRegistroPedidos(), listarPedidosServidor()]);
      if (!sheet || sheet.error) throw new Error((sheet && sheet.error) || "respuesta vacía");
      if (servidor == null) throw new Error("no se pudieron leer los pedidos de la base de datos");
      const plan = planSincronizacion(sheet, servidor, cnCat, ms, corte, { toDate, estadoPedido });
      if (plan.error) throw new Error(plan.error);
      const cls = clasificarCambiosSync(plan, servidor, todayISO(), { toDate, estadoPedido });
      let res = { added: 0, updated: 0 };
      if (cls.autoAdd.length || cls.autoUpd.length) res = await confirmarSyncPedidos({ add: cls.autoAdd, upd: cls.autoUpd });
      const partes = [];
      if (res.added) partes.push(`${res.added} pedido${res.added === 1 ? "" : "s"} añadido${res.added === 1 ? "" : "s"}`);
      if (res.updated) partes.push(`${res.updated} pedido${res.updated === 1 ? " actualizado" : "s actualizados"}`);
      const nRev = cls.revisarPedido.length + cls.revisarFilas.length;
      if (nRev) partes.push(`${nRev} por revisar`);
      setSyncPed({ ultima: hora(), error: "", errorHora: "", resumen: (res.added || res.updated) ? partes.join(" · ") : "", revisarPedido: cls.revisarPedido, revisarFilas: cls.revisarFilas, enCurso: false });
    } catch (e) {
      setSyncPed((s) => ({ ...s, error: String((e && e.message) || e), errorHora: hora(), enCurso: false }));
    } finally {
      syncPedRef.current = false;
    }
  };
  // «Revisar cambio del Sheet»: aplicar los valores del Sheet a ese pedido
  const aplicarCambioSheet = async (item) => {
    const actual = pedidos.find((p) => p.id === item.id);
    if (!actual) return;
    const row = { ...actual, ...item.row, estado: estadoBD({ ...actual, ...item.row }), syncOrigen: "Sheet", syncFecha: new Date().toISOString(), syncIgnorado: "" };
    setPedidos((prev) => prev.map((p) => (p.id === item.id ? row : p)));
    setSyncPed((s) => ({ ...s, revisarPedido: s.revisarPedido.filter((x) => x.id !== item.id) }));
    await enqueue({ action: "update", sheet: "Pedidos", id: item.id, row });
    notify("Pedido actualizado con lo del Sheet" + pendSuffix());
  };
  // «Mantener lo de la app»: no cambia el pedido; guarda la huella para no volver a avisar
  const mantenerPedidoApp = async (item) => {
    const actual = pedidos.find((p) => p.id === item.id);
    if (!actual) return;
    const row = { ...actual, syncIgnorado: item.huella };
    setPedidos((prev) => prev.map((p) => (p.id === item.id ? row : p)));
    setSyncPed((s) => ({ ...s, revisarPedido: s.revisarPedido.filter((x) => x.id !== item.id) }));
    await enqueue({ action: "update", sheet: "Pedidos", id: item.id, row });
    notify("Se mantiene el pedido de la app" + pendSuffix());
  };
  // Cuándo se sincroniza: al terminar la carga inicial, cada 15 min con la pestaña
  // visible y al entrar en Registro de pedidos. NUNCA en el servidor local de desarrollo
  // (`npm run dev`): ahí la app apunta por defecto al Apps Script real y escribiría datos
  // reales sin que nadie lo pida. En local solo funciona el botón «Sincronizar ahora».
  const syncAuto = !(import.meta.env && import.meta.env.DEV);
  useEffect(() => { if (syncAuto && cargaInicial) sincronizarPedidos(); /* eslint-disable-next-line */ }, [cargaInicial]);
  useEffect(() => {
    if (!syncAuto) return undefined;
    const t = setInterval(() => { if (document.visibilityState === "visible") sincronizarPedidos(); }, 15 * 60 * 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line
  }, []);
  useEffect(() => { if (syncAuto && cargaInicial && view === "pedidos") sincronizarPedidos(); /* eslint-disable-next-line */ }, [view]);

  // Declaraciones de caducados (#14): guardar (local + fila "__declaraciones__" de Catalogo, compartido)
  const guardarDeclaraciones = async (nuevo) => {
    setDeclaraciones(nuevo);
    try {
      if (api.connected() && !isOffline()) {
        const row = { id: "__declaraciones__", codigoV: "(dec)", nombre: "Declaraciones de caducados — no editar a mano", grupo: "", json: JSON.stringify(nuevo) };
        await api.append("Catalogo", row);
        await api.update("Catalogo", "__declaraciones__", row);
      }
    } catch (e) { /* sin conexión: queda en este equipo */ }
  };
  // Cerrar la declaración actual y empezar una nueva vacía; devuelve el id de la nueva
  const nuevaDeclaracion = async (nombre) => {
    const id = "dec_" + uid();
    await guardarDeclaraciones({ actualId: id, lista: [...declaraciones.lista, { id, nombre: String(nombre || "Declaración").trim(), creada: Date.now() }] });
    notify(`Nueva declaración creada: ${nombre}` + pendSuffix());
    return id;
  };

  // Caducados — se etiquetan con la declaración activa
  const crearCaducado = async (c) => { const row = { ...c, declaracion: declaraciones.actualId }; setCaducados((prev) => [row, ...prev]); await enqueue({ action: "append", sheet: "Caducados", row }); notify("Caducado registrado" + pendSuffix()); };

  // Incidencias
  const crearIncidencia = async (i) => { setIncidencias((prev) => [i, ...prev]); await enqueue({ action: "append", sheet: "Incidencias", row: i }); notify("Incidencia registrada" + pendSuffix()); };
  const actualizarIncidencia = async (i) => { setIncidencias((prev) => prev.map((x) => x.id === i.id ? i : x)); await enqueue({ action: "update", sheet: "Incidencias", id: i.id, row: i }); notify("Incidencia actualizada" + pendSuffix()); };

  // Previsión (F7): guarda un valor de consumo por Código V (estado actual, no histórico).
  // Upsert: si ya existe fila para ese codigoV se actualiza, si no se añade. Un valor por CV.
  const guardarConsumos = async (filas) => {
    const anteriores = consumos;
    const next = (filas || []).map((f) => {
      const existente = anteriores.find((c) => c.codigoV === f.codigoV);
      return { id: existente ? existente.id : uid(), codigoV: f.codigoV, media: f.media, origen: f.origen, fechaCarga: f.fechaCarga };
    });
    setConsumos(next);
    for (const row of next) {
      const existia = anteriores.some((c) => c.codigoV === row.codigoV);
      await enqueue(existia ? { action: "update", sheet: "Consumos", id: row.id, row } : { action: "append", sheet: "Consumos", row });
    }
    notify("Consumos guardados" + pendSuffix());
  };

  // Fotos de stock del SADE: se acumulan (historial). El id sale del contenido del informe,
  // así que repetir el mismo no duplica nada.
  const guardarFotosSade = async (filas) => {
    const ya = new Set(fotosSade.map((f) => f.id));
    const nuevas = filas.filter((f) => !ya.has(f.id));
    if (!nuevas.length) { notify("Este informe ya estaba guardado"); return; }
    setFotosSade((prev) => [...prev, ...nuevas]);
    await enqueue({ action: "appendMany", sheet: "StockSade", rows: nuevas });
    notify(`Stock del SADE guardado: ${nuevas.length} medicamentos` + pendSuffix());
  };

  // Resumen ligero del último análisis del Detector (solo recuento, sin checklist)
  const registrarResumenAlertas = (r) => { setResumenAlertas(r); if (r.criticas > 0) notify(`Detector: ${r.criticas} alertas críticas en el último análisis`, "warn"); };
  // Guarda la tabla completa del cruce en la pestaña "Cruces" (por lotes, vía cola offline-first)
  const guardarCruce = async (rows) => {
    await enqueue({ action: "appendMany", sheet: "Cruces", rows });
    // Las filas con flags se registran además como alertas accionables del detector
    const alertRows = rows.filter((r) => r.alertas && String(r.alertas).trim()).map(alertaDetector);
    if (alertRows.length) {
      setAlertas((prev) => mergeAlertas(prev, alertRows));
      await enqueue({ action: "appendMany", sheet: "Alertas", rows: alertRows });
    }
    notify(`Cruce guardado (${rows.length} filas)${alertRows.length ? ` · ${alertRows.length} alertas` : ""}${pendSuffix()}`);
  };

  const connected = api.connected();
  const alertasPend = alertas.filter((a) => a.estado === "pendiente").length;

  return (
    <div style={{ display: "flex", flexDirection: isMobile ? "column" : "row", height: "100vh", fontFamily: FONT_APP, background: C.bg, color: C.text }}>
      {/* BARRA SUPERIOR (solo móvil) */}
      {isMobile && (
        <header style={{ ...dotPattern, color: "#fff", display: "flex", alignItems: "center", gap: 10, padding: "8px 12px", flexShrink: 0 }}>
          <button onClick={() => setMenuOpen(true)} aria-label="Abrir menú" style={{ ...iconBtn, color: "#fff" }}><Menu size={20} /></button>
          <Marca compacta />
          {alertasPend > 0 && <span style={{ background: C.accent, color: "#fff", borderRadius: 6, fontSize: 11, fontWeight: 500, padding: "1px 7px", fontFamily: FONT_MONO }}>{alertasPend}</span>}
          <button onClick={() => setOpenSettings(true)} aria-label="Ajustes" style={{ ...iconBtn, marginLeft: "auto", color: "#fff" }}>{connected ? <Cloud size={18} /> : <CloudOff size={18} />}</button>
        </header>
      )}

      {/* Fondo del menú (móvil) */}
      <AnimatePresence>
        {isMobile && menuOpen && <motion.div key="velo" onClick={() => setMenuOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} style={{ position: "fixed", inset: 0, background: "rgba(24,24,27,0.28)", zIndex: 40 }} />}
      </AnimatePresence>

      {/* MENÚ LATERAL (fijo en PC, deslizante en móvil) */}
      <AnimatePresence initial={false}>
      {(!isMobile || menuOpen) && (
      <motion.aside key="menu"
        initial={isMobile ? { transform: "translateX(-100%)" } : false}
        animate={{ transform: "translateX(0%)" }}
        exit={isMobile ? { transform: "translateX(-100%)", transition: { duration: 0.2, ease: EASE } } : undefined}
        transition={{ duration: 0.36, ease: EASE_DRAWER }}
        style={{ width: 248, ...dotPattern, color: "#fff", display: "flex", flexDirection: "column", flexShrink: 0,
        ...(isMobile ? { position: "fixed", top: 0, left: 0, height: "100%", zIndex: 41, boxShadow: "8px 0 32px rgba(17,17,17,0.12)", maxWidth: "82vw" } : {}) }}>
        <div style={{ padding: "18px 16px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <Marca />
          {isMobile && <button onClick={() => setMenuOpen(false)} aria-label="Cerrar menú" style={{ ...iconBtn, color: "#fff" }}><X size={18} /></button>}
        </div>
        <nav style={{ flex: 1, padding: "4px 10px", overflowY: "auto" }}>
          {NAV.map(([id, label, Icon], i) => {
            const on = view === id;
            const grupoNuevo = id === "prevision" || id === "pedidos" || id === "configuracion";
            return (
              <React.Fragment key={id}>
                {grupoNuevo && <div style={{ height: 1, background: NAV_LINE, margin: "10px 8px" }} />}
                <button className={"ef-nav-osc" + (on ? " ef-nav--on" : "")} onClick={() => { setView(id); setMenuOpen(false); }} aria-current={on ? "page" : undefined} style={{
                  position: "relative", width: "100%", display: "flex", gap: 10, alignItems: "center", height: 36, padding: "0 10px", marginBottom: 2,
                  borderRadius: 8, border: "none", cursor: "pointer", fontSize: 14, fontWeight: on ? 500 : 400, textAlign: "left",
                  background: "transparent", color: on ? "#fff" : NAV_TXT,
                }}>
                  {on && <motion.span layoutId="nav-activo" transition={{ type: "spring", duration: 0.4, bounce: 0.12 }}
                    style={{ position: "absolute", inset: 0, borderRadius: 8, background: "rgba(255,255,255,0.14)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)" }} />}
                  {on && <motion.span layoutId="nav-barra" transition={{ type: "spring", duration: 0.4, bounce: 0.12 }}
                    style={{ position: "absolute", left: -10, top: 9, bottom: 9, width: 3, borderRadius: 3, background: "#A5B4FC" }} />}
                  <Icon size={17} strokeWidth={1.75} style={{ position: "relative", color: on ? "#fff" : NAV_TXT, flexShrink: 0 }} />
                  <span style={{ position: "relative", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</span>
                  {id === "inicio" && resumenAlertas && resumenAlertas.criticas > 0 && <span style={{ position: "relative", marginLeft: "auto", background: C.red, color: "#fff", borderRadius: 6, fontSize: 11, fontWeight: 500, padding: "1px 7px", fontFamily: FONT_MONO }}>{resumenAlertas.criticas}</span>}
                  {id === "alertas" && alertasPend > 0 && <span style={{ position: "relative", marginLeft: "auto", background: C.accent, color: "#fff", borderRadius: 6, fontSize: 11, fontWeight: 500, padding: "1px 7px", fontFamily: FONT_MONO }}>{alertasPend}</span>}
                </button>
              </React.Fragment>
            );
          })}
        </nav>
        <div style={{ padding: 12, borderTop: `1px solid ${NAV_LINE}` }}>
          <button onClick={() => setOpenSettings(true)} className="ef-nav-osc" style={{ width: "100%", display: "flex", gap: 10, alignItems: "center", height: 40, padding: "0 10px", borderRadius: 8, border: `1px solid rgba(255,255,255,0.2)`, background: "transparent", color: "#fff", cursor: "pointer", fontSize: 13, textAlign: "left" }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, background: connected ? C.green : C.yellow, boxShadow: `0 0 0 3px ${connected ? "rgba(22,163,74,0.25)" : "rgba(202,138,4,0.25)"}`, flexShrink: 0, marginLeft: 4 }} />
            <span style={{ flex: 1 }}>{DATA_BACKEND === "supabase" ? (connected ? "Base de datos conectada" : "Sin base de datos") : (connected ? "Sheets conectado" : "Configurar Sheets")}</span>
            {connected ? <Cloud size={15} color={NAV_TXT} /> : <CloudOff size={15} color={NAV_TXT} />}
          </button>
          {pendientes > 0 && (
            <div style={{ marginTop: 6, fontSize: 12, color: "#FCD34D", display: "flex", gap: 6, alignItems: "center", padding: "0 10px" }}>
              <RefreshCw size={12} /> {pendientes} cambio{pendientes > 1 ? "s" : ""} sin sincronizar
            </div>
          )}
        </div>
      </motion.aside>
      )}
      </AnimatePresence>

      {/* CONTENIDO */}
      <main style={{ flex: 1, overflowY: "auto", padding: isMobile ? "16px 14px 40px" : "28px 32px 56px", minWidth: 0 }}>
       <div style={{ maxWidth: 1480, margin: "0 auto" }}>
        {SOLO_LECTURA && (
          <div style={{ display: "flex", gap: 10, alignItems: "center", background: C.card, border: `1px solid ${C.border}`, borderRadius: 10, padding: "8px 12px", marginBottom: 20, fontSize: 13, color: C.sub }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: C.accent, background: C.accentTint, borderRadius: 5, padding: "2px 6px" }}>preview</span>
            {DEMO ? "Datos inventados para enseñar la pantalla. Nada llega a la base de datos" : "Vista previa de solo lectura: puedes probarlo todo, pero nada llega a la base de datos"}
          </div>
        )}
        {!connected && (
          <div style={{ background: C.yellowBg, border: `1px solid ${C.yellow}`, color: "#854d0e", borderRadius: 12, padding: "10px 14px", marginBottom: 18, fontSize: 13, display: "flex", gap: 8, alignItems: "center" }}>
            <CloudOff size={16} /> Modo local: los datos se guardan en este equipo y se sincronizarán con {BACKEND_NOMBRE} cuando haya conexión.
          </div>
        )}
        {/* Cambio de pantalla: la nueva entra al instante con un fundido corto (sin esperar a
            una animación de salida, para que la navegación nunca dependa de un fotograma) */}
        <motion.div key={view} initial={{ opacity: 0, transform: "translateY(8px)" }} animate={{ opacity: 1, transform: "translateY(0px)" }} transition={{ duration: 0.32, ease: EASE }}>
        {view === "inicio" && <Inicio pedidos={pedidos} inventarios={inventarios} incidencias={incidencias} alertas={alertas} resumenAlertas={resumenAlertas} medByV={medByV} config={config} goTo={setView} avisosPrevision={avisosPrevision} hayConsumos={consumos.length > 0} />}
        {view === "inventario" && <InventarioSemanal onSaved={guardarInventario} avisos={avisosRepo} meds={meds} medByV={medByV} config={config} inventarios={inventarios} inicioFecha={invInicio && invInicio.fecha} inicioGrupo={invInicio && invInicio.grupo} onConsumidoInicio={() => setInvInicio(null)} pedidos={pedidos} onIrAPedidos={() => setView("pedidos")} />}
        {view === "anteriores" && <InventariosAnteriores inventarios={inventarios} config={config} medByV={medByV} pedidos={pedidos} onEdit={guardarEdicionInventario} onCrearIncidencia={crearIncidenciaDesdeDescuadre} onCompletar={completarInventario} onToggleCuadre={marcarCuadre} onIrAPedidos={() => setView("pedidos")} />}
        {view === "prevision" && <Prevision meds={medsPrevision} inventarios={inventarios} pedidos={pedidos} consumosGuardados={consumos} fotos={fotosSade} onGuardarConsumos={guardarConsumos} onGuardarFotos={guardarFotosSade} onIrADetector={(a) => { setArchivosDetector(a); setView("detector"); }} />}
        {view === "detector" && <DetectorAlertas onResumen={registrarResumenAlertas} onGuardarCruce={guardarCruce} sheetsConnected={connected} onNombrePaciente={() => notify("⚠️ Posible nombre de paciente detectado y excluido del procesamiento", "crit")} medByV={medByV} archivos={archivosDetector} />}
        {view === "alertas" && <AlertasView alertas={alertas} onEstado={marcarAlerta} onPedir={pedirDesdeAlerta} />}
        {view === "pedidos" && <RegistroPedidos pedidos={pedidos} onCreate={crearPedido} onUpdate={actualizarPedido} meds={meds} cnMap={cnMap} cnCatalogo={cnCatalogo} prefill={pedidoPrefill} clearPrefill={() => setPedidoPrefill(null)} config={config} onSaveConfig={guardarConfig} onLeerRegistro={leerRegistroPedidos} onListPedidos={listarPedidosServidor} onConfirmSync={confirmarSyncPedidos} syncPed={syncPed} onSyncAhora={sincronizarPedidos} onAplicarSheet={aplicarCambioSheet} onMantenerApp={mantenerPedidoApp} />}
        {view === "caducados" && <Caducados caducados={caducados} onCreate={crearCaducado} meds={meds} cnMap={cnMap} declaraciones={declaraciones} onNuevaDeclaracion={nuevaDeclaracion} />}
        {view === "incidencias" && <Incidencias incidencias={incidencias} onCreate={crearIncidencia} onUpdate={actualizarIncidencia} prefill={incPrefill} clearPrefill={() => setIncPrefill(null)} meds={meds} />}
        {view === "configuracion" && <ConfiguracionView config={config} onSave={guardarConfig} cnCatalogo={cnCatalogo} meds={meds} onSaveCn={guardarCnCatalogo} onSaveNiveles={guardarNiveles} />}
        </motion.div>
       </div>
      </main>

      {/* AJUSTES */}
      <Drawer open={openSettings} title={DATA_BACKEND === "supabase" ? "Conexión" : "Conexión con Google Sheets"} onClose={() => setOpenSettings(false)}
        footer={<><button style={btnGhost} onClick={() => setOpenSettings(false)}>Cerrar</button><button style={btnPrimary} onClick={async () => { const u = (url || "").trim(); if (u) lsSet(LS.url, u); else lsDel(LS.url); setUrl(u); setOpenSettings(false); await cargar(); }}><RefreshCw size={15} /> Guardar y sincronizar</button></>}>
        <p style={{ fontSize: 13, color: C.sub, marginTop: 0 }}>Pega la URL del <b>Web App</b> generada al desplegar el Apps Script (<code>Code.gs</code>). Se guarda en este equipo, así que <b>no hay que volver a introducirla</b>. Cada funcionalidad se guarda en su propia pestaña del Google Sheets.</p>
        <Field label="URL del Web App (…/exec)"><input style={inputStyle} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" /></Field>
        <div style={{ marginTop: 12, fontSize: 12, color: C.sub }}>Estado: {connected ? <Badge level="ok">Conectado</Badge> : <Badge level="warn">Modo local</Badge>} {syncing && "· sincronizando…"} {pendientes > 0 && <Badge level="warn">{pendientes} sin sincronizar</Badge>}</div>
        {DATA_BACKEND === "supabase" && <div style={{ marginTop: 12, background: C.accentTint, borderRadius: 10, padding: 12, fontSize: 12, color: C.text }}>
          Los datos se guardan en <b>Supabase</b>. Esta URL de Apps Script solo se usa para leer el Sheet compartido de pedidos (sincronización automática y botón «Sincronizar ahora»).
          {rechazadasRead().length > 0 && <div style={{ marginTop: 8, color: C.red, fontWeight: 600 }}>{rechazadasRead().length} cambio(s) rechazados por la base de datos guardados en este equipo para revisión.</div>}
        </div>}
        <div style={{ marginTop: 16, background: C.raised, borderRadius: 10, padding: 12, fontSize: 12, color: C.text }}>
          Pestañas: <b>Inventarios, Pedidos, Caducados, Incidencias, Cruces, Catalogo</b>. Ninguna almacena nombres de paciente. Si defines <code>VITE_APPS_SCRIPT_URL</code> en Vercel, la URL viene ya configurada por defecto.
        </div>
      </Drawer>

      <div style={{ position: "fixed", bottom: 20, left: 0, right: 0, display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 60 }}>
        <AnimatePresence>
          {toast && (
            <motion.div key={toast.msg + toast.tone} role="status"
              initial={{ opacity: 0, transform: "translateY(12px) scale(0.98)" }} animate={{ opacity: 1, transform: "translateY(0px) scale(1)" }}
              exit={{ opacity: 0, transform: "translateY(6px) scale(0.98)", transition: { duration: 0.16 } }} transition={{ duration: 0.3, ease: EASE }}
              style={{ display: "flex", gap: 10, alignItems: "center", background: toast.tone === "crit" ? C.red : toast.tone === "warn" ? C.yellow : C.indigo, color: "#fff", padding: "10px 14px", borderRadius: 10, fontSize: 13.5, fontWeight: 500, boxShadow: "0 12px 32px rgba(17,17,17,0.22)", maxWidth: "calc(100vw - 32px)" }}>
              <span aria-hidden style={{ width: 8, height: 8, borderRadius: 999, flexShrink: 0, background: toast.tone === "crit" || toast.tone === "warn" ? "#fff" : "#A5B4FC" }} />
              {toast.msg}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
