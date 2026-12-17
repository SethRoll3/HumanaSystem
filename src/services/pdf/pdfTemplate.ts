import { Consultation, Patient, UserProfile } from '../../types';
import { LOGOLARGO_BASE64 } from '../../data/assets';
import { PDF_BOTTOM_STRIP_BASE64, PDF_BRAIN_BASE64 } from '../../data/pdfTemplateAssets';
import {
  SOURCE_SANS_BOLD_BASE64,
  SOURCE_SANS_ITALIC_BASE64,
  SOURCE_SANS_REGULAR_BASE64,
} from '../../data/pdfFonts';

export const PDF_FONT = 'SourceSans3';

export const PDF_COLORS = {
  purple: [65, 18, 88] as [number, number, number],
  purpleMedium: [143, 71, 153] as [number, number, number],
  purpleLight: [243, 238, 246] as [number, number, number],
  text: [30, 30, 30] as [number, number, number],
  gray: [100, 100, 100] as [number, number, number],
  border: [220, 215, 225] as [number, number, number],
  danger: [185, 28, 28] as [number, number, number],
  dangerBg: [254, 242, 242] as [number, number, number],
};

export const PDF_LAYOUT = {
  pageWidth: 215.9,
  pageHeight: 279.4,
  left: 14,
  right: 201.9,
  contentWidth: 187.9,
  contentTop: 55,
  contentBottom: 222,
  patientY: 48,
  logo: { x: 3.5, y: -1.5, w: 89.7, h: 42.1 },
  title: { x: 105.5, y1: 18.2, y2: 24.5, size: 15 },
  numberBox: { x: 134.5, y: 13.3, w: 68.6, h: 11.4, radius: 1 },
  date: { x: 203.1, y: 29 },
  brain: { x: 105.8, y: 28.2, w: 110.1, h: 199.7 },
  bottomStrip: { x: 0, y: 227.9, w: 215.9, h: 51.5 },
  signature: { lineY: 208, nameY: 214, specialtyY: 219, digitalFrameY: 195, digitalFrameHeight: 28 },
  tableBottomMargin: 62,
};

export type PdfTemplateOptions = {
  titleLines: string[];
  prescriptionNumber?: string | null;
  patient: Patient;
  consultation: Consultation;
  doctor: UserProfile;
  pageNumber?: number;
};

const toDate = (value: any): Date => {
  if (!value) return new Date();
  if (value instanceof Date) return value;
  if (typeof value?.toDate === 'function') return value.toDate();
  if (typeof value === 'number') return new Date(value);
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
};

export const getConsultationDate = (consultation: Consultation): Date => {
  const value = (consultation as any).date || (consultation as any).createdAt;
  return toDate(value);
};

export const formatShortDate = (value: any): string =>
  toDate(value).toLocaleDateString('es-GT', {
    timeZone: 'America/Guatemala',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });

export const formatLongDate = (value: any): string =>
  toDate(value).toLocaleDateString('es-GT', {
    timeZone: 'America/Guatemala',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export const registerPdfFonts = (doc: any) => {
  if (doc.__sourceSansRegistered) return;

  doc.addFileToVFS('SourceSans3-Regular.ttf', SOURCE_SANS_REGULAR_BASE64);
  doc.addFont('SourceSans3-Regular.ttf', PDF_FONT, 'normal');

  doc.addFileToVFS('SourceSans3-Bold.ttf', SOURCE_SANS_BOLD_BASE64);
  doc.addFont('SourceSans3-Bold.ttf', PDF_FONT, 'bold');

  doc.addFileToVFS('SourceSans3-It.ttf', SOURCE_SANS_ITALIC_BASE64);
  doc.addFont('SourceSans3-It.ttf', PDF_FONT, 'italic');

  doc.__sourceSansRegistered = true;
  doc.setFont(PDF_FONT, 'normal');
};

export const createTemplatePdf = (jsPDF: any) => {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  registerPdfFonts(doc);
  return doc;
};

const markTemplatePage = (doc: any, pageNumber: number) => {
  if (!doc.__templatePages) doc.__templatePages = new Set<number>();
  doc.__templatePages.add(pageNumber);
};

export const drawTemplate = (doc: any, options: PdfTemplateOptions) => {
  const pageNumber = doc.getCurrentPageInfo?.().pageNumber || doc.getNumberOfPages?.() || options.pageNumber || 1;

  // Fondo de marca: cerebro y franja inferior.
  doc.addImage(
    PDF_BRAIN_BASE64,
    'JPEG',
    PDF_LAYOUT.brain.x,
    PDF_LAYOUT.brain.y,
    PDF_LAYOUT.brain.w,
    PDF_LAYOUT.brain.h,
  );
  doc.addImage(
    PDF_BOTTOM_STRIP_BASE64,
    'JPEG',
    PDF_LAYOUT.bottomStrip.x,
    PDF_LAYOUT.bottomStrip.y,
    PDF_LAYOUT.bottomStrip.w,
    PDF_LAYOUT.bottomStrip.h,
  );

  // Logo.
  doc.addImage(
    LOGOLARGO_BASE64,
    'PNG',
    PDF_LAYOUT.logo.x,
    PDF_LAYOUT.logo.y,
    PDF_LAYOUT.logo.w,
    PDF_LAYOUT.logo.h,
  );

  // Título.
  const titleLines = (options.titleLines || []).slice(0, 2);
  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(PDF_LAYOUT.title.size);
  doc.setTextColor(...PDF_COLORS.text);
  if (titleLines[0]) doc.text(titleLines[0], PDF_LAYOUT.title.x, PDF_LAYOUT.title.y1);
  if (titleLines[1]) doc.text(titleLines[1], PDF_LAYOUT.title.x, PDF_LAYOUT.title.y2);

  // Caja del número de receta.
  if (options.prescriptionNumber !== undefined && options.prescriptionNumber !== null) {
    doc.setDrawColor(...PDF_COLORS.purple);
    doc.setLineWidth(0.35);
    doc.roundedRect(
      PDF_LAYOUT.numberBox.x,
      PDF_LAYOUT.numberBox.y,
      PDF_LAYOUT.numberBox.w,
      PDF_LAYOUT.numberBox.h,
      PDF_LAYOUT.numberBox.radius,
      PDF_LAYOUT.numberBox.radius,
    );
    doc.setFont(PDF_FONT, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...PDF_COLORS.text);
    doc.text(
      String(options.prescriptionNumber || 'Pendiente'),
      PDF_LAYOUT.numberBox.x + PDF_LAYOUT.numberBox.w / 2,
      PDF_LAYOUT.numberBox.y + 7,
      { align: 'center' },
    );
  }

  // Fecha.
  doc.setFont(PDF_FONT, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...PDF_COLORS.gray);
  doc.text(
    `Fecha: ${formatShortDate(getConsultationDate(options.consultation))}`,
    PDF_LAYOUT.date.x,
    PDF_LAYOUT.date.y,
    { align: 'right' },
  );

  // Datos del paciente.
  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.purple);
  doc.text('PACIENTE:', 14, PDF_LAYOUT.patientY);
  doc.text('EDAD:', 135, PDF_LAYOUT.patientY);
  doc.text('GÉNERO:', 165, PDF_LAYOUT.patientY);

  doc.setFont(PDF_FONT, 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COLORS.text);
  doc.text(String(options.patient.fullName || '').toUpperCase(), 33, PDF_LAYOUT.patientY, { maxWidth: 95 });
  doc.text(`${options.patient.age || 0} años`, 147, PDF_LAYOUT.patientY);
  const gender = String(options.patient.gender || '').toLowerCase();
  const isMale = gender === 'm' || gender.startsWith('masc');
  doc.text(isMale ? 'Masculino' : 'Femenino', 183, PDF_LAYOUT.patientY);

  markTemplatePage(doc, pageNumber);
  return PDF_LAYOUT.contentTop;
};

export const installTemplatePageHook = (doc: any, options: PdfTemplateOptions) => {
  if (doc.__templatePageHookInstalled) return;

  const originalAddPage = doc.addPage.bind(doc);
  doc.addPage = (...args: any[]) => {
    const result = originalAddPage(...args);
    drawTemplate(doc, { ...options, pageNumber: doc.getNumberOfPages() });
    return result;
  };

  doc.__templatePageHookInstalled = true;
};

export const addTemplatePage = (doc: any, options: PdfTemplateOptions) => {
  if (doc.__templatePageHookInstalled) {
    doc.addPage();
    return PDF_LAYOUT.contentTop;
  }

  doc.addPage();
  return drawTemplate(doc, { ...options, pageNumber: doc.getNumberOfPages() });
};

export const ensureTemplatePage = (
  doc: any,
  currentY: number,
  neededHeight: number,
  options: PdfTemplateOptions,
) => {
  if (currentY + neededHeight > PDF_LAYOUT.contentBottom) {
    return addTemplatePage(doc, options);
  }
  return currentY;
};

export const autoTableWithTemplate = (
  doc: any,
  autoTable: any,
  options: any,
  templateOptions: PdfTemplateOptions,
) => {
  if (!autoTable) return;

  autoTable(doc, {
    ...options,
    margin: {
      left: PDF_LAYOUT.left,
      right: PDF_LAYOUT.pageWidth - PDF_LAYOUT.right,
      top: PDF_LAYOUT.contentTop,
      bottom: PDF_LAYOUT.tableBottomMargin,
      ...(options.margin || {}),
    },
    styles: {
      ...(options.styles || {}),
      font: PDF_FONT,
    },
    headStyles: {
      fillColor: PDF_COLORS.purple,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      font: PDF_FONT,
      ...(options.headStyles || {}),
    },
    willDrawPage: (data: any) => {
      if (!doc.__templatePages?.has(data.pageNumber)) {
        drawTemplate(doc, { ...templateOptions, pageNumber: data.pageNumber });
      }
      if (options.willDrawPage) options.willDrawPage(data);
    },
  });
};

export const drawNotesBox = (
  doc: any,
  notes: string,
  startY: number,
  templateOptions: PdfTemplateOptions,
  title = 'OBSERVACIONES',
) => {
  const text = String(notes || '').trim();
  doc.setFont(PDF_FONT, 'normal');
  doc.setFontSize(9.5);
  const lines = text ? doc.splitTextToSize(text, PDF_LAYOUT.contentWidth - 12) : [];
  const boxHeight = 15 + Math.max(1, lines.length) * 4.6 + 4;
  const y = ensureTemplatePage(doc, startY, boxHeight, templateOptions);

  doc.setFillColor(...PDF_COLORS.purpleLight);
  doc.setDrawColor(...PDF_COLORS.purple);
  doc.setLineWidth(0.35);
  doc.roundedRect(14, y, PDF_LAYOUT.contentWidth, boxHeight, 1.5, 1.5, 'FD');

  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...PDF_COLORS.purple);
  doc.text(title, 20, y + 6.5);
  doc.setDrawColor(...PDF_COLORS.purple);
  doc.setLineWidth(0.2);
  doc.line(20, y + 8.5, 195.9, y + 8.5);

  if (lines.length > 0) {
    doc.setFont(PDF_FONT, 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...PDF_COLORS.text);
    doc.text(lines, 20, y + 14.5);
  }

  return y + boxHeight + 8;
};

export const drawParagraph = (
  doc: any,
  text: string,
  startY: number,
  templateOptions: PdfTemplateOptions,
  options: {
    fontSize?: number;
    lineHeight?: number;
    x?: number;
    width?: number;
    color?: [number, number, number];
    fontStyle?: 'normal' | 'bold' | 'italic';
  } = {},
) => {
  const {
    fontSize = 10.5,
    lineHeight = 5.2,
    x = 14,
    width = PDF_LAYOUT.contentWidth,
    color = PDF_COLORS.text,
    fontStyle = 'normal',
  } = options;

  doc.setFont(PDF_FONT, fontStyle);
  doc.setFontSize(fontSize);
  doc.setTextColor(...color);

  const lines = doc.splitTextToSize(String(text || ''), width);
  let y = startY;

  for (const line of lines) {
    if (y > PDF_LAYOUT.contentBottom - lineHeight) {
      y = addTemplatePage(doc, templateOptions);
      doc.setFont(PDF_FONT, fontStyle);
      doc.setFontSize(fontSize);
      doc.setTextColor(...color);
    }
    doc.text(line, x, y);
    y += lineHeight;
  }

  return y;
};

export const drawSectionTitle = (doc: any, title: string, y: number) => {
  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...PDF_COLORS.purple);
  doc.text(title, 14, y);
  return y + 6;
};

export const drawSignatureBlock = async (
  doc: any,
  doctor: UserProfile,
  consultation: Consultation,
  currentY: number,
  templateOptions: PdfTemplateOptions,
) => {
  if (currentY > PDF_LAYOUT.signature.lineY - 6) {
    addTemplatePage(doc, templateOptions);
  }

  const signature = (consultation as any).signature;
  if (signature && signature.type === 'digital_p12') {
    const signDate = new Date(signature.signatureDate || Date.now()).toLocaleString('es-GT', {
      timeZone: 'America/Guatemala',
    });

    doc.setDrawColor(...PDF_COLORS.purple);
    doc.setLineWidth(0.5);
    doc.roundedRect(
      60,
      PDF_LAYOUT.signature.digitalFrameY,
      90,
      PDF_LAYOUT.signature.digitalFrameHeight,
      1,
      1,
    );

    doc.setFont(PDF_FONT, 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLORS.purple);
    doc.text('FIRMADO DIGITALMENTE', 105, PDF_LAYOUT.signature.digitalFrameY + 5, { align: 'center' });

    doc.setFont(PDF_FONT, 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLORS.text);
    doc.text(
      `Dr(a). ${signature.signerName || doctor.name}`,
      105,
      PDF_LAYOUT.signature.digitalFrameY + 10,
      { align: 'center' },
    );
    doc.text(
      `Fecha: ${signDate}`,
      105,
      PDF_LAYOUT.signature.digitalFrameY + 14,
      { align: 'center' },
    );
    doc.setTextColor(...PDF_COLORS.gray);
    doc.text(
      `Serial: ${signature.certificateSerial || 'N/A'}`,
      105,
      PDF_LAYOUT.signature.digitalFrameY + 18,
      { align: 'center' },
    );
    doc.text(
      `ID Consulta: ${String(consultation.id || '').substring(0, 16).toUpperCase()}`,
      105,
      PDF_LAYOUT.signature.digitalFrameY + 22,
      { align: 'center' },
    );
    return;
  }

  doc.setDrawColor(...PDF_COLORS.text);
  doc.setLineWidth(0.3);
  doc.line(70, PDF_LAYOUT.signature.lineY, 140, PDF_LAYOUT.signature.lineY);

  doc.setFont(PDF_FONT, 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...PDF_COLORS.text);
  doc.text(`Dr(a). ${doctor.name || ''}`, 105, PDF_LAYOUT.signature.nameY, { align: 'center' });

  const specialties = Array.isArray(doctor.specialties) && doctor.specialties.length > 0
    ? doctor.specialties
    : (doctor.specialty ? [doctor.specialty] : []);
  doc.setFont(PDF_FONT, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...PDF_COLORS.gray);
  doc.text(specialties.join(', ') || 'Medicina General', 105, PDF_LAYOUT.signature.specialtyY, {
    align: 'center',
  });
};
