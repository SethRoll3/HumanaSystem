// @ts-ignore
import * as XLSX from 'xlsx';
import { collection, doc, getDocs, orderBy, query, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db } from '../firebase/config';

export interface DiagnosticSalesRow {
  dateMs: number;
  exam: string;
  quantity: number;
  revenue: number;
  cost?: number;
}
export interface DiagnosticSalesReport { id: string; fileName: string; uploadedAt?: any; rowCount: number; totalRevenue: number; dateStart?: number; dateEnd?: number }

const normalize = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const numberValue = (v: unknown) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const n = Number(String(v ?? '').replace(/[Q,$\s,]/g, '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const dateValue = (v: unknown): number | undefined => {
  let d: Date | null = null;
  if (v instanceof Date) d = v;
  else if (typeof v === 'number') {
    const p = XLSX.SSF.parse_date_code(v);
    if (p) d = new Date(p.y, p.m - 1, p.d);
  } else if (v) {
    const s = String(v).trim();
    const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (m) d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    else if (!Number.isNaN(Date.parse(s))) d = new Date(s);
  }
  return d ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 6) : undefined;
};

export const parseDiagnosticSalesWorkbook = (workbook: any): DiagnosticSalesRow[] => {
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: '' });
  const headerIndex = rows.findIndex(row => row.some(c => /fecha|date/.test(normalize(c))) && row.some(c => /examen|estudio|servicio|diagnostico/.test(normalize(c))));
  if (headerIndex < 0) throw new Error('El Excel debe incluir columnas de Fecha y Examen/Estudio.');
  const headers = rows[headerIndex].map(normalize);
  const find = (re: RegExp) => headers.findIndex(h => re.test(h));
  const dateCol = find(/fecha|date/);
  const examCol = find(/examen|estudio|servicio|diagnostico/);
  const qtyCol = find(/cantidad|unidades|qty/);
  const totalCol = find(/total|importe|venta/);
  const costCol = find(/costo|coste/);
  if (totalCol < 0) throw new Error('El Excel debe incluir una columna Total, Importe o Venta.');
  const parsed: DiagnosticSalesRow[] = [];
  let currentDateMs: number | undefined;
  for (const row of rows.slice(headerIndex + 1)) {
    const rowDateMs = dateValue(row[dateCol]);
    if (rowDateMs) currentDateMs = rowDateMs;
    const dateMs = currentDateMs;
    const exam = String(row[examCol] ?? '').trim();
    if (!dateMs || !exam || /^(sub\s*total|total(?:\s+general)?)$/i.test(normalize(exam))) continue;
    parsed.push({ dateMs, exam, quantity: qtyCol >= 0 ? numberValue(row[qtyCol]) || 1 : 1, revenue: numberValue(row[totalCol]), ...(costCol >= 0 ? { cost: numberValue(row[costCol]) } : {}) });
  }
  if (!parsed.length) throw new Error('No se encontraron filas válidas con fecha y examen.');
  return parsed;
};

export const diagnosticSalesService = {
  async upload(file: File, userName: string) {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const rows = parseDiagnosticSalesWorkbook(workbook);
    const reportRef = doc(collection(db, 'diagnostic_sales_reports'));
    for (let i = 0; i < rows.length; i += 450) {
      const batch = writeBatch(db);
      rows.slice(i, i + 450).forEach(row => batch.set(doc(collection(db, 'diagnostic_sales_reports', reportRef.id, 'rows')), row));
      await batch.commit();
    }
    await setDoc(reportRef, {
      fileName: file.name, uploadedBy: userName, uploadedAt: serverTimestamp(), rowCount: rows.length,
      totalRevenue: rows.reduce((n, row) => n + row.revenue, 0), dateStart: Math.min(...rows.map(r => r.dateMs)), dateEnd: Math.max(...rows.map(r => r.dateMs)),
    });
    return { id: reportRef.id, rowCount: rows.length };
  },
  async listReports(): Promise<DiagnosticSalesReport[]> {
    const snap = await getDocs(query(collection(db, 'diagnostic_sales_reports'), orderBy('uploadedAt', 'desc')));
    return snap.docs.map(d => ({ id: d.id, ...(d.data() as Omit<DiagnosticSalesReport, 'id'>) }));
  },
  async getRows(reportId: string): Promise<DiagnosticSalesRow[]> {
    const snap = await getDocs(collection(db, 'diagnostic_sales_reports', reportId, 'rows'));
    return snap.docs.map(d => d.data() as DiagnosticSalesRow);
  },
};
