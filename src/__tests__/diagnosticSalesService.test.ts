import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseDiagnosticSalesWorkbook } from '../services/diagnosticSalesService';

describe('parseDiagnosticSalesWorkbook', () => {
  it('parses diagnostic sales, quantity, cost, and Guatemala calendar date', () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
      ['Fecha', 'Examen realizado', 'Cantidad', 'Total sin IVA', 'Costo'],
      ['23/10/2026', 'Hematología completa', 2, 'Q 250.00', 'Q 160.00'],
      ['', 'Electroencefalograma', 1, 'Q 500.00', 'Q 350.00'],
    ]), 'Ventas');
    expect(parseDiagnosticSalesWorkbook(workbook)).toEqual([
      { dateMs: Date.UTC(2026, 9, 23, 6), exam: 'Hematología completa', quantity: 2, revenue: 250, cost: 160 },
      { dateMs: Date.UTC(2026, 9, 23, 6), exam: 'Electroencefalograma', quantity: 1, revenue: 500, cost: 350 },
    ]);
  });

  it('rejects reports that lack required sales columns', () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([['Paciente', 'Examen'], ['Prueba', 'Hemograma']]), 'Ventas');
    expect(() => parseDiagnosticSalesWorkbook(workbook)).toThrow('El Excel debe incluir columnas de Fecha y Examen/Estudio.');
  });
});
