/**
 * Servicio de exportación Mega Resumen para el Dashboard de Reportes.
 * Genera un workbook Excel con todas las secciones excepto "Médicos".
 */

// @ts-ignore
import ExcelJS from 'exceljs';
import { WeeklyFillRate, PharmacyFillRateResult, FillBucket } from './pharmacyFillRate';
import { Consultation, Appointment, Patient } from '../types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExportFormat = 'excel' | 'pdf';

export interface MegaExportData {
  startDate: string;
  endDate: string;
  // Resumen ejecutivo
  totalConsultations: number;
  newConsultations: number;
  reConsultations: number;
  unfinishedCount: number;
  totalAppointments: number;
  totalArrived: number;
  // Weekly fill rate
  weeklyFillRate: WeeklyFillRate[];
  // Pharmacy fill rate
  pharmacyFillRate: PharmacyFillRateResult;
  // Calidad
  totalPatients: number;
  criticalPatients: number;
  alertPatients: number;
  okPatients: number;
  // Clínicas
  capacityContracted: number;
  capacityAttended: number;
  // Medicamentos (matching dashboard exactly)
  totalInternalItems: number;
  totalExternalItems: number;
  totalItems: number;
  internalMedicines: Array<{ name: string; count: number }>;
  externalMedicines: Array<{ name: string; count: number }>;
  molecules: Array<{ name: string; count: number }>;
  topDoctors: Array<{ name: string; count: number }>;
  // Consultation list for detail sheets
  consultations: Consultation[];
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const formatNumber = (value: number) => value.toLocaleString('es-GT');

const addWorkbookTitle = (sheet: any, title: string, subtitle: string) => {
  sheet.mergeCells('B2:F2');
  const titleCell = sheet.getCell('B2');
  titleCell.value = title;
  titleCell.font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };

  sheet.mergeCells('B3:F3');
  const subtitleCell = sheet.getCell('B3');
  subtitleCell.value = subtitle;
  subtitleCell.font = { name: 'Arial', size: 11, italic: true, color: { argb: 'FF64748B' } };
  subtitleCell.alignment = { vertical: 'middle', horizontal: 'left' };
};

const applyHeaderStyle = (row: any, color: string) => {
  row.height = 28;
  row.eachCell((cell: any) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } } };
  });
};

const downloadWorkbook = async (workbook: any, fileName: string) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.URL.revokeObjectURL(url);
};

// ---------------------------------------------------------------------------
// Sheet builders
// ---------------------------------------------------------------------------

function buildResumenEjecutivo(workbook: any, data: MegaExportData) {
  const sheet = workbook.addWorksheet('Resumen Ejecutivo', { views: [{ showGridLines: false }] });
  sheet.columns = [
    { width: 4 }, { width: 30 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }
  ];

  addWorkbookTitle(sheet, 'MEGA RESUMEN — DASHBOARD DE REPORTES', `Rango: ${data.startDate} a ${data.endDate}`);

  // KPIs
  let row = 5;
  sheet.getRow(row).values = ['INDICADOR', 'VALOR'];
  applyHeaderStyle(sheet.getRow(row), 'FF7C3AED');

  const kpis: [string, string | number][] = [
    ['Total Consultas', data.totalConsultations],
    ['Consultas Nuevas', data.newConsultations],
    ['Reconsultas', data.reConsultations],
    ['Consultas No Finalizadas', data.unfinishedCount],
    ['Total Citas', data.totalAppointments],
    ['Citas Llegadas', data.totalArrived],
    ['Pacientes Registrados', data.totalPatients],
    ['Pacientes Críticos', data.criticalPatients],
    ['Pacientes con Alerta', data.alertPatients],
    ['Pacientes OK', data.okPatients],
    ['Capacidad Contratada', data.capacityContracted],
    ['Capacidad Atendida', data.capacityAttended],
  ];

  row = 6;
  for (const [label, value] of kpis) {
    sheet.getRow(row).values = [label, value];
    sheet.getRow(row).getCell(1).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF334155' } };
    sheet.getRow(row).getCell(2).font = { name: 'Arial', size: 10, color: { argb: 'FF0F172A' } };
    sheet.getRow(row).getCell(2).alignment = { horizontal: 'right' };
    row++;
  }

  // Weekly fill rate table
  if (data.weeklyFillRate.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['EVOLUCIÓN SEMANAL — % RECETAS COMPLETAS'];
    applyHeaderStyle(sheet.getRow(row), 'FF10B981');
    row++;

    sheet.getRow(row).values = ['Semana', 'Recetas', 'Completas', '% Completas', 'Fill Rate Prom.', 'Tendencia'];
    applyHeaderStyle(sheet.getRow(row), 'FF059669');
    row++;

    data.weeklyFillRate.forEach((w, idx) => {
      const prev = idx > 0 ? data.weeklyFillRate[idx - 1] : null;
      const trend = prev ? w.completeRate - prev.completeRate : 0;
      sheet.getRow(row).values = [
        w.weekKey,
        w.totalRecipes,
        w.completeRecipes,
        `${(w.completeRate * 100).toFixed(1)}%`,
        `${(w.averageRate * 100).toFixed(1)}%`,
        prev ? `${trend >= 0 ? '▲' : '▼'} ${Math.abs(trend * 100).toFixed(1)}%` : '—'
      ];
      row++;
    });
  }

  return sheet;
}

function buildCalidadSheet(workbook: any, data: MegaExportData) {
  const sheet = workbook.addWorksheet('Calidad', { views: [{ showGridLines: false }] });
  sheet.columns = [
    { width: 4 }, { width: 25 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 }
  ];

  addWorkbookTitle(sheet, 'CONTROL DE CALIDAD DE DATOS', `Rango: ${data.startDate} a ${data.endDate}`);

  let row = 5;
  sheet.getRow(row).values = ['INDICADOR', 'VALOR'];
  applyHeaderStyle(sheet.getRow(row), 'FF0EA5E9');

  row = 6;
  const qualityKpis: [string, string | number][] = [
    ['Total Pacientes', data.totalPatients],
    ['Críticos (5+ campos faltantes)', data.criticalPatients],
    ['Con Alerta (3-4 campos)', data.alertPatients],
    ['OK (0-2 campos)', data.okPatients],
  ];
  for (const [label, value] of qualityKpis) {
    sheet.getRow(row).values = [label, value];
    sheet.getRow(row).getCell(1).font = { name: 'Arial', size: 10, bold: true };
    row++;
  }

  return sheet;
}

function buildClinicasSheet(workbook: any, data: MegaExportData) {
  const sheet = workbook.addWorksheet('Clínicas', { views: [{ showGridLines: false }] });
  sheet.columns = [
    { width: 4 }, { width: 25 }, { width: 20 }, { width: 20 }, { width: 20 }
  ];

  addWorkbookTitle(sheet, 'CAPACIDAD DE CLÍNICAS', `Rango: ${data.startDate} a ${data.endDate}`);

  let row = 5;
  sheet.getRow(row).values = ['INDICADOR', 'VALOR'];
  applyHeaderStyle(sheet.getRow(row), 'FF2563EB');

  row = 6;
  const clinicKpis: [string, string | number][] = [
    ['Citas Contratadas', data.capacityContracted],
    ['Citas Atendidas', data.capacityAttended],
    ['% Utilización', data.capacityContracted > 0 ? `${((data.capacityAttended / data.capacityContracted) * 100).toFixed(1)}%` : '0%'],
  ];
  for (const [label, value] of clinicKpis) {
    sheet.getRow(row).values = [label, value];
    sheet.getRow(row).getCell(1).font = { name: 'Arial', size: 10, bold: true };
    row++;
  }

  return sheet;
}

function buildMedicamentosSheet(workbook: any, data: MegaExportData) {
  const sheet = workbook.addWorksheet('Medicamentos', { views: [{ showGridLines: false }] });
  sheet.columns = [
    { width: 4 }, { width: 35 }, { width: 18 }, { width: 18 }, { width: 18 }
  ];

  addWorkbookTitle(sheet, 'INCIDENCIA DE MEDICAMENTOS', `Rango: ${data.startDate} a ${data.endDate}`);

  // --- 3 KPI Cards ---
  let row = 5;
  sheet.getRow(row).values = ['INDICADOR', 'VALOR'];
  applyHeaderStyle(sheet.getRow(row), 'FF7C3AED');

  row = 6;
  const medKpis: [string, string | number][] = [
    ['Externos', data.totalExternalItems],
    ['Inventario', data.totalInternalItems],
    ['Total Items', data.totalItems],
  ];
  for (const [label, value] of medKpis) {
    sheet.getRow(row).values = [label, value];
    sheet.getRow(row).getCell(1).font = { name: 'Arial', size: 10, bold: true };
    row++;
  }

  // --- Top Productos Internos Más Recetados ---
  if (data.internalMedicines.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['TOP PRODUCTOS INTERNOS MÁS RECETADOS'];
    applyHeaderStyle(sheet.getRow(row), 'FF7C3AED');
    row++;

    sheet.getRow(row).values = ['#', 'PRODUCTO', 'INCIDENCIA'];
    applyHeaderStyle(sheet.getRow(row), 'FF8B5CF6');
    row++;

    data.internalMedicines.forEach((med, idx) => {
      sheet.getRow(row).values = [idx + 1, med.name, `${med.count} veces`];
      row++;
    });
  }

  // --- Top Productos Externos Más Recetados ---
  if (data.externalMedicines.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['TOP PRODUCTOS EXTERNOS MÁS RECETADOS'];
    applyHeaderStyle(sheet.getRow(row), 'FFE11D48');
    row++;

    sheet.getRow(row).values = ['#', 'PRODUCTO', 'INCIDENCIA'];
    applyHeaderStyle(sheet.getRow(row), 'FFF43F5E');
    row++;

    data.externalMedicines.forEach((med, idx) => {
      sheet.getRow(row).values = [idx + 1, med.name, `${med.count} veces`];
      row++;
    });
  }

  // --- Top Moléculas ---
  if (data.molecules.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['TOP MOLÉCULAS'];
    applyHeaderStyle(sheet.getRow(row), 'FF6366F1');
    row++;

    sheet.getRow(row).values = ['#', 'MOLÉCULA', 'INCIDENCIA'];
    applyHeaderStyle(sheet.getRow(row), 'FF818CF8');
    row++;

    data.molecules.forEach((mol, idx) => {
      sheet.getRow(row).values = [idx + 1, mol.name, mol.count];
      row++;
    });
  }

  // --- Top Médicos ---
  if (data.topDoctors.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['TOP MÉDICOS'];
    applyHeaderStyle(sheet.getRow(row), 'FF2563EB');
    row++;

    sheet.getRow(row).values = ['#', 'MÉDICO', 'PRESCRIPCIONES'];
    applyHeaderStyle(sheet.getRow(row), 'FF3B82F6');
    row++;

    data.topDoctors.forEach((doc, idx) => {
      sheet.getRow(row).values = [idx + 1, doc.name, doc.count];
      row++;
    });
  }

  return sheet;
}

function buildFarmaciaSheet(workbook: any, data: MegaExportData) {
  const sheet = workbook.addWorksheet('Farmacia', { views: [{ showGridLines: false }] });
  sheet.columns = [
    { width: 4 }, { width: 25 }, { width: 20 }, { width: 20 }, { width: 20 }, { width: 20 }
  ];

  addWorkbookTitle(sheet, 'REPORTE DE FARMACIA — FILL RATE', `Rango: ${data.startDate} a ${data.endDate}`);

  let row = 5;
  sheet.getRow(row).values = ['INDICADOR', 'VALOR'];
  applyHeaderStyle(sheet.getRow(row), 'FF059669');

  row = 6;
  const fr = data.pharmacyFillRate;
  const pharmacyKpis: [string, string | number][] = [
    ['Medicamentos Únicos', fr.uniqueMedicinesPrescribed],
    ['Internos', fr.uniqueMedicinesInternal],
    ['Externos', fr.uniqueMedicinesExternal],
    ['Recetas Totales', fr.totalRecipes],
    ['Items Recetados', fr.totalItemsPrescribed],
    ['Fill Rate Promedio', `${(fr.averageRate * 100).toFixed(1)}%`],
    ['% Recetas 100% Surtibles', fr.totalRecipes > 0 ? `${((fr.buckets['100%'] / fr.totalRecipes) * 100).toFixed(1)}%` : '0%'],
  ];
  for (const [label, value] of pharmacyKpis) {
    sheet.getRow(row).values = [label, value];
    sheet.getRow(row).getCell(1).font = { name: 'Arial', size: 10, bold: true };
    row++;
  }

  // Distribución por buckets
  row += 2;
  sheet.getRow(row).values = ['DISTRIBUCIÓN POR CAPACIDAD DE SURTIDO'];
  applyHeaderStyle(sheet.getRow(row), 'FF059669');
  row++;

  sheet.getRow(row).values = ['CATEGORÍA', 'RECETAS', 'PORCENTAJE'];
  applyHeaderStyle(sheet.getRow(row), 'FF10B981');
  row++;

  const bucketLabels: Record<FillBucket, string> = {
    '100%': 'Surtibles al 100%',
    '75-99%': 'Surtibles al 75-99%',
    '50-74%': 'Surtibles al 50-74%',
    '25-49%': 'Surtibles al 25-49%',
    '0-24%': 'Surtibles al 0-24%',
  };

  (['100%', '75-99%', '50-74%', '25-49%', '0-24%'] as FillBucket[]).forEach(bucket => {
    const count = fr.buckets[bucket];
    const pct = fr.totalRecipes > 0 ? ((count / fr.totalRecipes) * 100).toFixed(1) : '0.0';
    sheet.getRow(row).values = [bucketLabels[bucket], count, `${pct}%`];
    row++;
  });

  // Top prescritos
  if (fr.topPrescribed.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['TOP 10 MEDICAMENTOS PRESCRITOS'];
    applyHeaderStyle(sheet.getRow(row), 'FF059669');
    row++;

    sheet.getRow(row).values = ['#', 'MEDICAMENTO', 'PRESCRIPCIONES', 'ORIGEN', 'STOCK ACTUAL'];
    applyHeaderStyle(sheet.getRow(row), 'FF10B981');
    row++;

    fr.topPrescribed.forEach((med, idx) => {
      sheet.getRow(row).values = [idx + 1, med.name, med.count, med.isExternal ? 'Externo' : 'Interno', med.currentStock];
      row++;
    });
  }

  // Weekly fill rate en Farmacia
  if (data.weeklyFillRate.length > 0) {
    row += 2;
    sheet.getRow(row).values = ['EVOLUCIÓN SEMANAL'];
    applyHeaderStyle(sheet.getRow(row), 'FF059669');
    row++;

    sheet.getRow(row).values = ['SEMANA', 'RECETAS', 'COMPLETAS', '% COMPLETAS', 'FILL RATE PROM.'];
    applyHeaderStyle(sheet.getRow(row), 'FF10B981');
    row++;

    data.weeklyFillRate.forEach(w => {
      sheet.getRow(row).values = [
        w.weekKey,
        w.totalRecipes,
        w.completeRecipes,
        `${(w.completeRate * 100).toFixed(1)}%`,
        `${(w.averageRate * 100).toFixed(1)}%`
      ];
      row++;
    });
  }

  return sheet;
}

// ---------------------------------------------------------------------------
// Main export function
// ---------------------------------------------------------------------------

export async function generateMegaExcel(data: MegaExportData): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Asociación Humana - HIS';
  workbook.created = new Date();

  buildResumenEjecutivo(workbook, data);
  buildCalidadSheet(workbook, data);
  buildClinicasSheet(workbook, data);
  buildMedicamentosSheet(workbook, data);
  buildFarmaciaSheet(workbook, data);

  const fileName = `Mega_Resumen_${data.startDate}_${data.endDate}.xlsx`;
  await downloadWorkbook(workbook, fileName);
}
