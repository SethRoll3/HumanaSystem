/**
 * Genera presentación: Integración Kommo ↔ HumanaSystem
 * Usa pptxgenjs + react-icons + sharp
 */
const globalModules = "C:\\Users\\Boteo\\AppData\\Roaming\\npm\\node_modules";
const pptxgen = require(`${globalModules}\\pptxgenjs`);
const React = require(`${globalModules}\\react`);
const ReactDOMServer = require(`${globalModules}\\react-dom\\server`);
const sharp = require(`${globalModules}\\sharp`);
const path = require("path");
const fs = require("fs");

// ── Iconos ──────────────────────────────────────────────
const {
  FaRocket, FaCog, FaDatabase, FaCloud, FaPlug, FaMobile,
  FaChartLine, FaUsers, FaCalendar, FaCheck, FaExclamationTriangle,
  FaBullseye, FaArrowRight, FaGoogle, FaWhatsapp, FaComments,
  FaServer, FaCode, FaExchangeAlt, FaClipboardList, FaUserMd,
  FaHospital, FaHeartbeat, FaStethoscope, FaSyringe, FaFileExcel,
  FaProjectDiagram, FaLayerGroup, FaStar, FaQuestionCircle, FaEnvelope
} = require(`${globalModules}\\react-icons\\fa`);

// ── Paleta Humana ───────────────────────────────────────
const P = {
  primary:    "6B21A8",
  secondary:  "9333EA",
  accent:     "A855F7",
  light:      "FAF5FF",
  lighter:    "F5F3FF",
  textDark:   "1E1B4B",
  textMid:    "4C1D95",
  textLight:  "7C3AED",
  border:     "DDD6FE",
  white:      "FFFFFF",
  green:      "059669",
  greenLight: "D1FAE5",
  amber:      "D97706",
  amberLight: "FEF3C7",
  red:        "DC2626",
  redLight:   "FEE2E2",
  blue:       "2563EB",
  blueLight:  "DBEAFE",
  gray:       "6B7280",
  grayLight:  "F3F4F6",
  grayDark:   "1F2937",
};

// ── Helpers ─────────────────────────────────────────────
function renderIconSvg(IconComponent, color = "#000000", size = 256) {
  return ReactDOMServer.renderToStaticMarkup(
    React.createElement(IconComponent, { color, size: String(size) })
  );
}

async function iconToBase64Png(IconComponent, color, size = 256) {
  const svg = renderIconSvg(IconComponent, color, size);
  const pngBuffer = await sharp(Buffer.from(svg)).png().toBuffer();
  return "image/png;base64," + pngBuffer.toString("base64");
}

async function downloadImageAsBase64(url) {
  try {
    const resp = await fetch(url);
    if (!resp.ok) return null;
    const arrayBuffer = await resp.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const ext = url.split('.').pop().split('?')[0];
    const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
    return `data:${mime};base64,` + buffer.toString("base64");
  } catch (e) {
    console.warn("Failed to download:", url, e.message);
    return null;
  }
}

const makeShadow = () => ({
  type: "outer", color: "000000", blur: 8, offset: 2, angle: 135, opacity: 0.12
});

const makeCardShadow = () => ({
  type: "outer", color: "000000", blur: 10, offset: 3, angle: 135, opacity: 0.10
});

// ── MAIN ────────────────────────────────────────────────
async function main() {
  const pres = new pptxgen();
  pres.layout = "LAYOUT_16x9";
  pres.author = "HumanaSystem";
  pres.title = "Integración Kommo ↔ Humana Clinic";

  // Pre-render all icons
  const icons = {};
  const iconMap = {
    rocket: [FaRocket, P.white],
    cog: [FaCog, P.white],
    database: [FaDatabase, P.white],
    cloud: [FaCloud, P.white],
    plug: [FaPlug, P.white],
    mobile: [FaMobile, P.white],
    chart: [FaChartLine, P.white],
    users: [FaUsers, P.white],
    calendar: [FaCalendar, P.white],
    check: [FaCheck, P.white],
    alert: [FaExclamationTriangle, P.white],
    target: [FaBullseye, P.white],
    arrow: [FaArrowRight, P.white],
    google: [FaGoogle, "#4285F4"],
    whatsapp: [FaWhatsapp, "#25D366"],
    comments: [FaComments, P.white],
    server: [FaServer, P.white],
    code: [FaCode, P.white],
    exchange: [FaExchangeAlt, P.white],
    clipboard: [FaClipboardList, P.white],
    doctor: [FaUserMd, P.white],
    hospital: [FaHospital, P.white],
    heartbeat: [FaHeartbeat, P.white],
    stethoscope: [FaStethoscope, P.white],
    syringe: [FaSyringe, P.white],
    excel: [FaFileExcel, P.white],
    diagram: [FaProjectDiagram, P.white],
    layers: [FaLayerGroup, P.white],
    star: [FaStar, P.white],
    question: [FaQuestionCircle, P.white],
    envelope: [FaEnvelope, P.white],
    // Colored versions
    rocketPurple: [FaRocket, "#A855F7"],
    cogPurple: [FaCog, "#A855F7"],
    databasePurple: [FaDatabase, "#A855F7"],
    cloudPurple: [FaCloud, "#A855F7"],
    plugPurple: [FaPlug, "#A855F7"],
    mobilePurple: [FaMobile, "#A855F7"],
    chartPurple: [FaChartLine, "#A855F7"],
    usersPurple: [FaUsers, "#A855F7"],
    calendarPurple: [FaCalendar, "#A855F7"],
    serverPurple: [FaServer, "#A855F7"],
    codePurple: [FaCode, "#A855F7"],
    exchangePurple: [FaExchangeAlt, "#A855F7"],
    checkGreen: [FaCheck, "#059669"],
    alertAmber: [FaExclamationTriangle, "#D97706"],
    targetPurple: [FaBullseye, "#A855F7"],
    hospitalPurple: [FaHospital, "#A855F7"],
    heartbeatPurple: [FaHeartbeat, "#A855F7"],
    stethoscopePurple: [FaStethoscope, "#A855F7"],
  };

  console.log("Rendering icons...");
  for (const [key, [Comp, color]] of Object.entries(iconMap)) {
    icons[key] = await iconToBase64Png(Comp, color);
  }

  // ══════════════════════════════════════════════════════
  // SLIDE 1: PORTADA
  // ══════════════════════════════════════════════════════
  console.log("Slide 1: Portada");
  const s1 = pres.addSlide();
  s1.background = { color: P.primary };

  // Decorative shapes
  s1.addShape(pres.shapes.OVAL, {
    x: -1.5, y: -1, w: 5, h: 5,
    fill: { color: P.secondary, transparency: 40 }
  });
  s1.addShape(pres.shapes.OVAL, {
    x: 7.5, y: 2.5, w: 4, h: 4,
    fill: { color: P.accent, transparency: 50 }
  });

  // Heartbeat icon
  s1.addImage({ data: icons.heartbeat, x: 4.5, y: 0.4, w: 1, h: 1 });

  // Title
  s1.addText("Integración Kommo ↔ Humana Clinic", {
    x: 0.8, y: 1.5, w: 8.4, h: 1.2,
    fontSize: 36, fontFace: "Georgia", color: P.white,
    bold: true, align: "center", margin: 0
  });

  // Subtitle
  s1.addText("Automatización de citas desde CRM hasta sistema médico", {
    x: 1.5, y: 2.8, w: 7, h: 0.6,
    fontSize: 16, fontFace: "Calibri", color: P.border,
    align: "center", margin: 0
  });

  // Divider line
  s1.addShape(pres.shapes.LINE, {
    x: 3.5, y: 3.6, w: 3, h: 0,
    line: { color: P.accent, width: 2 }
  });

  // Date
  s1.addText("Septiembre 2026", {
    x: 3, y: 3.9, w: 4, h: 0.5,
    fontSize: 14, fontFace: "Calibri", color: P.border,
    align: "center", margin: 0
  });

  // Footer
  s1.addText("Asociación Humana", {
    x: 3, y: 4.8, w: 4, h: 0.4,
    fontSize: 12, fontFace: "Calibri", color: P.accent,
    align: "center", margin: 0, italic: true
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 2: EL PROBLEMA
  // ══════════════════════════════════════════════════════
  console.log("Slide 2: El Problema");
  const s2 = pres.addSlide();
  s2.background = { color: P.light };

  // Header bar
  s2.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s2.addText("El Problema Actual", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Alert icon
  s2.addImage({ data: icons.alertAmber, x: 4.5, y: 1.2, w: 0.8, h: 0.8 });

  // Problem statement
  s2.addText("Los leads entran a Kommo,\npero la cita nunca llega a Humana Clinic", {
    x: 1, y: 2.2, w: 8, h: 1,
    fontSize: 20, fontFace: "Georgia", color: P.textDark,
    bold: true, align: "center", margin: 0
  });

  // Flow diagram showing the gap
  // Kommo box
  s2.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 1, y: 3.5, w: 2.5, h: 1,
    fill: { color: P.white }, shadow: makeShadow(),
    rectRadius: 0.1
  });
  s2.addImage({ data: icons.comments, x: 1.3, y: 3.7, w: 0.4, h: 0.4 });
  s2.addText("Kommo\nCRM", {
    x: 1.8, y: 3.6, w: 1.5, h: 0.8,
    fontSize: 13, fontFace: "Calibri", color: P.textDark,
    bold: true, margin: 0
  });

  // X mark (gap)
  s2.addShape(pres.shapes.OVAL, {
    x: 4.3, y: 3.5, w: 1.4, h: 1,
    fill: { color: P.redLight }
  });
  s2.addText("X", {
    x: 4.3, y: 3.6, w: 1.4, h: 0.8,
    fontSize: 24, fontFace: "Calibri", color: P.red,
    bold: true, align: "center", valign: "middle", margin: 0
  });

  // Humana box
  s2.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 6.5, y: 3.5, w: 2.5, h: 1,
    fill: { color: P.white }, shadow: makeShadow(),
    rectRadius: 0.1
  });
  s2.addImage({ data: icons.hospitalPurple, x: 6.8, y: 3.7, w: 0.4, h: 0.4 });
  s2.addText("Humana\nClinic", {
    x: 7.3, y: 3.6, w: 1.5, h: 0.8,
    fontSize: 13, fontFace: "Calibri", color: P.textDark,
    bold: true, margin: 0
  });

  // Bottom note
  s2.addText("No hay conexión automática entre el CRM y el sistema médico", {
    x: 1, y: 4.8, w: 8, h: 0.4,
    fontSize: 12, fontFace: "Calibri", color: P.gray,
    align: "center", italic: true, margin: 0
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 3: OBJETIVO
  // ══════════════════════════════════════════════════════
  console.log("Slide 3: Objetivo");
  const s3 = pres.addSlide();
  s3.background = { color: P.light };

  s3.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s3.addText("Nuestro Objetivo", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Target icon
  s3.addImage({ data: icons.targetPurple, x: 4.5, y: 1.2, w: 0.8, h: 0.8 });

  s3.addText("Automatizar la creación de citas\nde Kommo a Humana Clinic", {
    x: 1, y: 2.2, w: 8, h: 1,
    fontSize: 22, fontFace: "Georgia", color: P.textDark,
    bold: true, align: "center", margin: 0
  });

  // Benefits cards
  const benefits = [
    { icon: icons.checkGreen, title: "Sin captura manual", desc: "La cita se crea automáticamente" },
    { icon: icons.calendarPurple, title: "Disponibilidad en tiempo real", desc: "Verifica horarios del doctor" },
    { icon: icons.chartPurple, title: "Sin leads perdidos", desc: "Cada agendamiento se registra" },
  ];

  benefits.forEach((b, i) => {
    const x = 0.8 + i * 3;
    s3.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x, y: 3.5, w: 2.6, h: 1.5,
      fill: { color: P.white }, shadow: makeCardShadow(),
      rectRadius: 0.1
    });
    s3.addImage({ data: b.icon, x: x + 0.2, y: 3.7, w: 0.35, h: 0.35 });
    s3.addText(b.title, {
      x: x + 0.65, y: 3.7, w: 1.8, h: 0.35,
      fontSize: 12, fontFace: "Calibri", color: P.textDark,
      bold: true, margin: 0
    });
    s3.addText(b.desc, {
      x: x + 0.2, y: 4.15, w: 2.2, h: 0.6,
      fontSize: 10, fontFace: "Calibri", color: P.gray,
      margin: 0
    });
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 4: FLUJO ACTUAL KOMMO
  // ══════════════════════════════════════════════════════
  console.log("Slide 4: Flujo Actual Kommo");
  const s4 = pres.addSlide();
  s4.background = { color: P.light };

  s4.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s4.addText("Flujo Actual en Kommo", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Flow steps
  const steps = [
    { icon: icons.comments, label: "Lead llega\npor WhatsApp", color: "25D366" },
    { icon: icons.users, label: "Salesbot\nclasifica", color: P.accent },
    { icon: icons.exchange, label: "Round-Robin\nasigna operador", color: P.secondary },
    { icon: icons.clipboard, label: "Registra datos\nen tarjeta", color: P.blue },
    { icon: icons.calendar, label: "Agenda\nla cita", color: P.primary },
    { icon: icons.chart, label: "Recordatorio\n5 días antes", color: P.green },
    { icon: icons.check, label: "Seguimiento\n8, 16, 24 días", color: P.green },
  ];

  steps.forEach((step, i) => {
    const x = 0.3 + i * 1.4;
    // Circle
    s4.addShape(pres.shapes.OVAL, {
      x: x + 0.25, y: 1.3, w: 0.8, h: 0.8,
      fill: { color: step.color }
    });
    s4.addImage({ data: step.icon, x: x + 0.35, y: 1.4, w: 0.6, h: 0.6 });
    // Label
    s4.addText(step.label, {
      x, y: 2.3, w: 1.3, h: 0.8,
      fontSize: 9, fontFace: "Calibri", color: P.textDark,
      align: "center", margin: 0
    });
    // Arrow (except last)
    if (i < steps.length - 1) {
      s4.addText("→", {
        x: x + 1.15, y: 1.4, w: 0.3, h: 0.6,
        fontSize: 16, fontFace: "Calibri", color: P.gray,
        align: "center", valign: "middle", margin: 0
      });
    }
  });

  // Bottom note
  s4.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 1, y: 3.5, w: 8, h: 1.8,
    fill: { color: P.white }, shadow: makeCardShadow(),
    rectRadius: 0.1
  });
  s4.addText([
    { text: "Fuentes de leads:\n", options: { bold: true, fontSize: 13, breakLine: true } },
    { text: "Meta (Facebook/Instagram) → Messenger → WhatsApp\n", options: { fontSize: 11, breakLine: true } },
    { text: "Google Ads → wa.me codificado con UTM\n", options: { fontSize: 11, breakLine: true } },
    { text: "TikTok / Sitio web → WhatsApp\n", options: { fontSize: 11, breakLine: true } },
    { text: "Boca a boca → Sin código (default: \"Redes / no identificado\")", options: { fontSize: 11 } },
  ], {
    x: 1.3, y: 3.6, w: 7.4, h: 1.6,
    fontFace: "Calibri", color: P.textDark, margin: 0,
    valign: "top"
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 5: EL GAP VISUAL
  // ══════════════════════════════════════════════════════
  console.log("Slide 5: El Gap Visual");
  const s5 = pres.addSlide();
  s5.background = { color: P.light };

  s5.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s5.addText("El Punto de Quiebre", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Kommo side
  s5.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.5, y: 1.2, w: 4, h: 3.5,
    fill: { color: P.white }, shadow: makeCardShadow(),
    rectRadius: 0.1
  });
  s5.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.2, w: 4, h: 0.5,
    fill: { color: P.secondary }
  });
  s5.addText("KOMMO", {
    x: 0.5, y: 1.2, w: 4, h: 0.5,
    fontSize: 14, fontFace: "Calibri", color: P.white,
    bold: true, align: "center", valign: "middle", margin: 0
  });
  s5.addText([
    { text: "✓ Lead registrado\n", options: { breakLine: true } },
    { text: "✓ Datos clasificados\n", options: { breakLine: true } },
    { text: "✓ Operador asignado\n", options: { breakLine: true } },
    { text: "✓ Cita agendada en Kommo\n", options: { breakLine: true } },
    { text: "✓ Recordatorio programado\n", options: { breakLine: true } },
    { text: "✓ Google Sheets actualizado", options: {} },
  ], {
    x: 0.8, y: 1.9, w: 3.4, h: 2.5,
    fontSize: 12, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  // Gap
  s5.addShape(pres.shapes.RECTANGLE, {
    x: 4.5, y: 2, w: 1, h: 2,
    fill: { color: P.redLight }
  });
  s5.addText("?", {
    x: 4.5, y: 2, w: 1, h: 2,
    fontSize: 48, fontFace: "Georgia", color: P.red,
    bold: true, align: "center", valign: "middle", margin: 0
  });

  // Humana side
  s5.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 5.5, y: 1.2, w: 4, h: 3.5,
    fill: { color: P.white }, shadow: makeCardShadow(),
    rectRadius: 0.1
  });
  s5.addShape(pres.shapes.RECTANGLE, {
    x: 5.5, y: 1.2, w: 4, h: 0.5,
    fill: { color: P.primary }
  });
  s5.addText("HUMANA CLINIC", {
    x: 5.5, y: 1.2, w: 4, h: 0.5,
    fontSize: 14, fontFace: "Calibri", color: P.white,
    bold: true, align: "center", valign: "middle", margin: 0
  });
  s5.addText([
    { text: "✗ No hay cita creada\n", options: { breakLine: true } },
    { text: "✗ No hay paciente registrado\n", options: { breakLine: true } },
    { text: "✗ No hay doctor asignado\n", options: { breakLine: true } },
    { text: "✗ No hay disponibilidad verificada\n", options: { breakLine: true } },
    { text: "✗ No hay recordatorio\n", options: { breakLine: true } },
    { text: "✗ Todo manual", options: {} },
  ], {
    x: 5.8, y: 1.9, w: 3.4, h: 2.5,
    fontSize: 12, fontFace: "Calibri", color: P.red,
    margin: 0, valign: "top"
  });

  // Bottom quote
  s5.addText("\"En esta fase el flujo llega hasta la generación de la cita en Kommo;\nel registro en Humana Clinic queda para una fase posterior\"", {
    x: 0.5, y: 4.9, w: 9, h: 0.6,
    fontSize: 10, fontFace: "Calibri", color: P.gray,
    align: "center", italic: true, margin: 0
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 6: OPCIÓN A - WEBHOOK DIRECTO
  // ══════════════════════════════════════════════════════
  console.log("Slide 6: Opción A");
  const s6 = pres.addSlide();
  s6.background = { color: P.light };

  s6.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s6.addText("Opción A: Webhook Directo", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Flow diagram
  const flowA = [
    { icon: icons.comments, label: "Kommo\nWebhook", x: 0.5 },
    { icon: icons.server, label: "Backend\nFirebase", x: 2.8 },
    { icon: icons.database, label: "Firestore\nCita creada", x: 5.1 },
    { icon: icons.hospital, label: "Humana\nClinic", x: 7.4 },
  ];

  flowA.forEach((item, i) => {
    s6.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: item.x, y: 1.2, w: 2, h: 1.5,
      fill: { color: P.white }, shadow: makeShadow(),
      rectRadius: 0.1
    });
    s6.addImage({ data: item.icon, x: item.x + 0.7, y: 1.3, w: 0.5, h: 0.5 });
    s6.addText(item.label, {
      x: item.x, y: 1.85, w: 2, h: 0.7,
      fontSize: 11, fontFace: "Calibri", color: P.textDark,
      align: "center", margin: 0
    });
    if (i < flowA.length - 1) {
      s6.addText("→", {
        x: item.x + 2, y: 1.5, w: 0.8, h: 0.8,
        fontSize: 24, fontFace: "Calibri", color: P.accent,
        align: "center", valign: "middle", margin: 0
      });
    }
  });

  // Pros/Cons
  s6.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.5, y: 3, w: 4.3, h: 2.2,
    fill: { color: P.greenLight }, rectRadius: 0.1
  });
  s6.addText("Ventajas", {
    x: 0.5, y: 3, w: 4.3, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: P.green,
    bold: true, align: "center", margin: 0
  });
  s6.addText([
    { text: "• Tiempo real (< 2 segundos)\n", options: { breakLine: true } },
    { text: "• Sin intermediarios\n", options: { breakLine: true } },
    { text: "• Validación completa en servidor\n", options: { breakLine: true } },
    { text: "• Escalable y mantenible", options: {} },
  ], {
    x: 0.7, y: 3.4, w: 3.9, h: 1.6,
    fontSize: 11, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  s6.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 5.2, y: 3, w: 4.3, h: 2.2,
    fill: { color: P.amberLight }, rectRadius: 0.1
  });
  s6.addText("Complejidad", {
    x: 5.2, y: 3, w: 4.3, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: P.amber,
    bold: true, align: "center", margin: 0
  });
  s6.addText([
    { text: "• Requiere backend propio\n", options: { breakLine: true } },
    { text: "• OAuth2 + tokens de Kommo\n", options: { breakLine: true } },
    { text: "• Manejo de errores y reintentos\n", options: { breakLine: true } },
    { text: "• Desarrollo: 3-4 semanas", options: {} },
  ], {
    x: 5.4, y: 3.4, w: 3.9, h: 1.6,
    fontSize: 11, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 7: OPCIÓN B - SHEETS PUENTE
  // ══════════════════════════════════════════════════════
  console.log("Slide 7: Opción B");
  const s7 = pres.addSlide();
  s7.background = { color: P.light };

  s7.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s7.addText("Opción B: Google Sheets como Puente", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Flow diagram
  const flowB = [
    { icon: icons.comments, label: "Kommo\nWidget", x: 0.3 },
    { icon: icons.excel, label: "Google\nSheets", x: 2.4 },
    { icon: icons.cloud, label: "Cloud\nFunction", x: 4.5 },
    { icon: icons.database, label: "Firestore\nCita creada", x: 6.6 },
    { icon: icons.hospital, label: "Humana\nClinic", x: 8.5 },
  ];

  flowB.forEach((item, i) => {
    s7.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: item.x, y: 1.2, w: 1.7, h: 1.5,
      fill: { color: P.white }, shadow: makeShadow(),
      rectRadius: 0.1
    });
    s7.addImage({ data: item.icon, x: item.x + 0.55, y: 1.3, w: 0.5, h: 0.5 });
    s7.addText(item.label, {
      x: item.x, y: 1.85, w: 1.7, h: 0.7,
      fontSize: 10, fontFace: "Calibri", color: P.textDark,
      align: "center", margin: 0
    });
    if (i < flowB.length - 1) {
      s7.addText("→", {
        x: item.x + 1.7, y: 1.5, w: 0.6, h: 0.8,
        fontSize: 20, fontFace: "Calibri", color: P.accent,
        align: "center", valign: "middle", margin: 0
      });
    }
  });

  // Pros/Cons
  s7.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.5, y: 3, w: 4.3, h: 2.2,
    fill: { color: P.greenLight }, rectRadius: 0.1
  });
  s7.addText("Ventajas", {
    x: 0.5, y: 3, w: 4.3, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: P.green,
    bold: true, align: "center", margin: 0
  });
  s7.addText([
    { text: "• Widget \"Google Sheets Lite\" ya existe\n", options: { breakLine: true } },
    { text: "• Sin backend propio\n", options: { breakLine: true } },
    { text: "• Cloud Functions serverless\n", options: { breakLine: true } },
    { text: "• Desarrollo: 2-3 semanas", options: {} },
  ], {
    x: 0.7, y: 3.4, w: 3.9, h: 1.6,
    fontSize: 11, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  s7.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 5.2, y: 3, w: 4.3, h: 2.2,
    fill: { color: P.amberLight }, rectRadius: 0.1
  });
  s7.addText("Complejidad", {
    x: 5.2, y: 3, w: 4.3, h: 0.4,
    fontSize: 13, fontFace: "Calibri", color: P.amber,
    bold: true, align: "center", margin: 0
  });
  s7.addText([
    { text: "• Latencia: 1-5 minutos\n", options: { breakLine: true } },
    { text: "• Dependencia de Google\n", options: { breakLine: true } },
    { text: "• Requiere monitoreo de Sheets\n", options: { breakLine: true } },
    { text: "• Solver temporal, no escalable", options: {} },
  ], {
    x: 5.4, y: 3.4, w: 3.9, h: 1.6,
    fontSize: 11, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 8: OPCIÓN C - WIDGET PERSONALIZADO
  // ══════════════════════════════════════════════════════
  console.log("Slide 8: Opción C");
  const s8 = pres.addSlide();
  s8.background = { color: P.light };

  s8.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s8.addText("Opción C: Widget Personalizado en Kommo", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Flow diagram
  const flowC = [
    { icon: icons.users, label: "Salesbot\nPreguntas", x: 0.5 },
    { icon: icons.code, label: "Widget\nwidget_request", x: 2.8 },
    { icon: icons.server, label: "Endpoint\nHumanaSystem", x: 5.1 },
    { icon: icons.database, label: "Firestore\nCita creada", x: 7.4 },
  ];

  flowC.forEach((item, i) => {
    s8.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x: item.x, y: 1.2, w: 2, h: 1.5,
      fill: { color: P.white }, shadow: makeShadow(),
      rectRadius: 0.1
    });
    s8.addImage({ data: item.icon, x: item.x + 0.7, y: 1.3, w: 0.5, h: 0.5 });
    s8.addText(item.label, {
      x: item.x, y: 1.85, w: 2, h: 0.7,
      fontSize: 11, fontFace: "Calibri", color: P.textDark,
      align: "center", margin: 0
    });
    if (i < flowC.length - 1) {
      s8.addText("→", {
        x: item.x + 2, y: 1.5, w: 0.8, h: 0.8,
        fontSize: 24, fontFace: "Calibri", color: P.accent,
        align: "center", valign: "middle", margin: 0
      });
    }
  });

  // Code snippet box
  s8.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.5, y: 2.9, w: 9, h: 1.1,
    fill: { color: P.grayDark }, rectRadius: 0.1
  });
  s8.addText("widget_request → POST a HumanaSystem", {
    x: 0.5, y: 2.9, w: 9, h: 0.3,
    fontSize: 10, fontFace: "Consolas", color: P.accent,
    bold: true, margin: 0
  });
  s8.addText(`url: https://api.humanaclinic.com/webhook/kommo  |  data: { patient_name, phone, pathology, appointment_date, doctor }`, {
    x: 0.7, y: 3.2, w: 8.6, h: 0.7,
    fontSize: 9, fontFace: "Consolas", color: P.green,
    margin: 0, valign: "top"
  });

  // Pros/Cons
  s8.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.5, y: 4.15, w: 4.3, h: 1.3,
    fill: { color: P.greenLight }, rectRadius: 0.1
  });
  s8.addText("Ventajas", {
    x: 0.5, y: 4.15, w: 4.3, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: P.green,
    bold: true, align: "center", margin: 0
  });
  s8.addText([
    { text: "• Flujo completo en Kommo\n", options: { breakLine: true } },
    { text: "• Personalización total del Salesbot\n", options: { breakLine: true } },
    { text: "• Real-time (<2 segundos)\n", options: { breakLine: true } },
    { text: "• Desarrollo: 2-3 semanas", options: {} },
  ], {
    x: 0.7, y: 4.45, w: 3.9, h: 0.95,
    fontSize: 9, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  s8.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 5.2, y: 4.15, w: 4.3, h: 1.3,
    fill: { color: P.amberLight }, rectRadius: 0.1
  });
  s8.addText("Complejidad", {
    x: 5.2, y: 4.15, w: 4.3, h: 0.3,
    fontSize: 11, fontFace: "Calibri", color: P.amber,
    bold: true, align: "center", margin: 0
  });
  s8.addText([
    { text: "• Requiere widget personalizado\n", options: { breakLine: true } },
    { text: "• SDK de Kommo necesario\n", options: { breakLine: true } },
    { text: "• Mantenimiento del widget\n", options: { breakLine: true } },
    { text: "• Dependencia del ecosistema Kommo", options: {} },
  ], {
    x: 5.4, y: 4.45, w: 3.9, h: 0.95,
    fontSize: 9, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 9: COMPARACIÓN
  // ══════════════════════════════════════════════════════
  console.log("Slide 9: Comparación");
  const s9 = pres.addSlide();
  s9.background = { color: P.light };

  s9.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s9.addText("Comparación de Opciones", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Table
  const tableHeader = [
    { text: "Criterio", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 11, fontFace: "Calibri" } },
    { text: "A: Webhook", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 11, fontFace: "Calibri" } },
    { text: "B: Sheets", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 11, fontFace: "Calibri" } },
    { text: "C: Widget", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 11, fontFace: "Calibri" } },
  ];

  const tableRows = [
    ["Velocidad", "Real-time (<2s)", "1-5 min", "Real-time (<2s)"],
    ["Complejidad", "Alta (3-4 sem)", "Media (2-3 sem)", "Media-Alta (2-3 sem)"],
    ["Costo infra", "Servidor propio", "Serverless (bajo)", "Servidor propio"],
    ["Mantenimiento", "Medio", "Bajo", "Alto"],
    ["Fiabilidad", "Alta", "Media", "Alta"],
    ["Escalabilidad", "Alta", "Media", "Media"],
    ["Dependencias", "Kommo API", "Google + Firebase", "Kommo SDK"],
  ];

  const tableData = [tableHeader];
  tableRows.forEach((row, i) => {
    const bgColor = i % 2 === 0 ? P.white : P.lighter;
    tableData.push(row.map((cell, j) => ({
      text: cell,
      options: {
        fill: { color: bgColor },
        color: P.textDark,
        fontSize: 10,
        fontFace: "Calibri",
        bold: j === 0,
      }
    })));
  });

  s9.addTable(tableData, {
    x: 0.5, y: 1.1, w: 9, h: 3.5,
    colW: [1.8, 2.4, 2.4, 2.4],
    border: { pt: 0.5, color: P.border },
    autoPage: false,
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 10: RECOMENDACIÓN
  // ══════════════════════════════════════════════════════
  console.log("Slide 10: Recomendación");
  const s10 = pres.addSlide();
  s10.background = { color: P.light };

  s10.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s10.addText("Recomendación: Enfoque en 2 Fases", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Phase 1 card
  s10.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.5, y: 1.2, w: 4.2, h: 3.8,
    fill: { color: P.white }, shadow: makeCardShadow(),
    rectRadius: 0.1
  });
  s10.addShape(pres.shapes.RECTANGLE, {
    x: 0.5, y: 1.2, w: 4.2, h: 0.6,
    fill: { color: P.green }
  });
  s10.addText("FASE 1 — Sheets como Puente", {
    x: 0.5, y: 1.2, w: 4.2, h: 0.6,
    fontSize: 14, fontFace: "Calibri", color: P.white,
    bold: true, align: "center", valign: "middle", margin: 0
  });
  s10.addText([
    { text: "Objetivo: ", options: { bold: true, breakLine: false } },
    { text: "Probar el flujo end-to-end\n\n", options: { breakLine: true } },
    { text: "Qué hace:\n", options: { bold: true, breakLine: true } },
    { text: "• Kommo → Widget → Sheets\n", options: { breakLine: true } },
    { text: "• Cloud Function lee Sheets\n", options: { breakLine: true } },
    { text: "• Crea cita en Firebase\n\n", options: { breakLine: true } },
    { text: "Tiempo: ", options: { bold: true, breakLine: false } },
    { text: "2-3 semanas\n", options: { breakLine: true } },
    { text: "Riesgo: ", options: { bold: true, breakLine: false } },
    { text: "Bajo", options: {} },
  ], {
    x: 0.8, y: 2, w: 3.6, h: 2.8,
    fontSize: 11, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  // Arrow between phases
  s10.addText("→", {
    x: 4.7, y: 2.5, w: 0.6, h: 0.8,
    fontSize: 36, fontFace: "Calibri", color: P.accent,
    align: "center", valign: "middle", margin: 0
  });

  // Phase 2 card
  s10.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 5.3, y: 1.2, w: 4.2, h: 3.8,
    fill: { color: P.white }, shadow: makeCardShadow(),
    rectRadius: 0.1
  });
  s10.addShape(pres.shapes.RECTANGLE, {
    x: 5.3, y: 1.2, w: 4.2, h: 0.6,
    fill: { color: P.secondary }
  });
  s10.addText("FASE 2 — Webhook Directo", {
    x: 5.3, y: 1.2, w: 4.2, h: 0.6,
    fontSize: 14, fontFace: "Calibri", color: P.white,
    bold: true, align: "center", valign: "middle", margin: 0
  });
  s10.addText([
    { text: "Objetivo: ", options: { bold: true, breakLine: false } },
    { text: "Producción escalable\n\n", options: { breakLine: true } },
    { text: "Qué hace:\n", options: { bold: true, breakLine: true } },
    { text: "• Kommo → Webhook directo\n", options: { breakLine: true } },
    { text: "• Backend valida datos\n", options: { breakLine: true } },
    { text: "• Crea cita en Firebase\n\n", options: { breakLine: true } },
    { text: "Tiempo: ", options: { bold: true, breakLine: false } },
    { text: "3-4 semanas\n", options: { breakLine: true } },
    { text: "Riesgo: ", options: { bold: true, breakLine: false } },
    { text: "Medio", options: {} },
  ], {
    x: 5.6, y: 2, w: 3.6, h: 2.8,
    fontSize: 11, fontFace: "Calibri", color: P.textDark,
    margin: 0, valign: "top"
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 11: FASES / TIMELINE
  // ══════════════════════════════════════════════════════
  console.log("Slide 11: Fases");
  const s11 = pres.addSlide();
  s11.background = { color: P.light };

  s11.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s11.addText("Plan de Implementación por Fases", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Timeline line
  s11.addShape(pres.shapes.LINE, {
    x: 1, y: 2.5, w: 8, h: 0,
    line: { color: P.border, width: 3 }
  });

  // Phase dots and labels
  const phases = [
    { x: 1.5, label: "Fase 1\nSheets Puente", time: "Sem 1-3", color: P.green },
    { x: 4, label: "Fase 2\nWebhook Directo", time: "Sem 4-7", color: P.secondary },
    { x: 6.5, label: "Fase 3\nChatbot Completo", time: "Sem 8-12", color: P.primary },
    { x: 8.5, label: "Fase 4\nOptimización", time: "Sem 13+", color: P.accent },
  ];

  phases.forEach((p) => {
    s11.addShape(pres.shapes.OVAL, {
      x: p.x, y: 2.25, w: 0.5, h: 0.5,
      fill: { color: p.color }
    });
    s11.addText(p.label, {
      x: p.x - 0.5, y: 1.2, w: 1.5, h: 0.9,
      fontSize: 10, fontFace: "Calibri", color: P.textDark,
      align: "center", margin: 0
    });
    s11.addText(p.time, {
      x: p.x - 0.5, y: 2.9, w: 1.5, h: 0.4,
      fontSize: 9, fontFace: "Calibri", color: P.gray,
      align: "center", margin: 0
    });
  });

  // Phase details
  const phaseDetails = [
    { title: "Fase 1", desc: "• Configurar widget Sheets\n• Cloud Function\n• Mapeo de campos\n• Pruebas internas" },
    { title: "Fase 2", desc: "• Backend webhook\n• OAuth2 Kommo\n• Validación datos\n• Migrar de Sheets" },
    { title: "Fase 3", desc: "• Salesbot preguntas\n• Widget personalizado\n• Flujo completo\n• Chatbot WhatsApp" },
    { title: "Fase 4", desc: "• Analytics\n• Optimización\n• Escalamiento\n• Soporte continuo" },
  ];

  phaseDetails.forEach((pd, i) => {
    const x = 0.3 + i * 2.4;
    s11.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x, y: 3.5, w: 2.2, h: 1.8,
      fill: { color: P.white }, shadow: makeCardShadow(),
      rectRadius: 0.08
    });
    s11.addText(pd.title, {
      x, y: 3.5, w: 2.2, h: 0.35,
      fontSize: 11, fontFace: "Calibri", color: P.primary,
      bold: true, align: "center", margin: 0
    });
    s11.addText(pd.desc, {
      x: x + 0.15, y: 3.9, w: 1.9, h: 1.3,
      fontSize: 9, fontFace: "Calibri", color: P.textDark,
      margin: 0, valign: "top"
    });
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 12: MAPEO DE CAMPOS
  // ══════════════════════════════════════════════════════
  console.log("Slide 12: Mapeo de Campos");
  const s12 = pres.addSlide();
  s12.background = { color: P.light };

  s12.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s12.addText("Mapeo de Campos: Kommo → Humana Clinic", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 20, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  const fieldTableHeader = [
    { text: "Campo Kommo", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 10, fontFace: "Calibri" } },
    { text: "Campo Humana Clinic", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 10, fontFace: "Calibri" } },
    { text: "Tipo", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 10, fontFace: "Calibri" } },
    { text: "Notas", options: { fill: { color: P.primary }, color: P.white, bold: true, fontSize: 10, fontFace: "Calibri" } },
  ];

  const fieldRows = [
    ["contact.name", "patientName", "string", "Nombre completo"],
    ["contact.phone", "— (buscar por phone)", "lookup", "Buscar paciente existente"],
    ["lead.cf.pathology", "reasonForConsultation", "select", "Debe coincidir con catálogo"],
    ["lead.cf.appointment_date", "date", "datetime", "Convertir a Timestamp"],
    ["lead.cf.assigned_doctor", "doctorId / doctorName", "lookup", "Buscar UserProfile por nombre"],
    ["lead.cf.modality", "modality", "enum", "Virtual / Presencial"],
    ["lead.cf.is_igss", "isIGSS", "boolean", "Checkbox en Kommo"],
    ["lead.name", "patientName", "string", "Fallback si no hay contacto"],
  ];

  const fieldTableData = [fieldTableHeader];
  fieldRows.forEach((row, i) => {
    const bgColor = i % 2 === 0 ? P.white : P.lighter;
    fieldTableData.push(row.map((cell, j) => ({
      text: cell,
      options: {
        fill: { color: bgColor },
        color: P.textDark,
        fontSize: 9,
        fontFace: j < 2 ? "Consolas" : "Calibri",
        bold: j === 0,
      }
    })));
  });

  s12.addTable(fieldTableData, {
    x: 0.3, y: 1, w: 9.4, h: 4.2,
    colW: [2.2, 2.5, 1.2, 3.5],
    border: { pt: 0.5, color: P.border },
    autoPage: false,
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 13: PRÓXIMOS PASOS
  // ══════════════════════════════════════════════════════
  console.log("Slide 13: Próximos Pasos");
  const s13 = pres.addSlide();
  s13.background = { color: P.light };

  s13.addShape(pres.shapes.RECTANGLE, {
    x: 0, y: 0, w: 10, h: 0.8,
    fill: { color: P.primary }
  });
  s13.addText("Próximos Pasos", {
    x: 0.5, y: 0.1, w: 9, h: 0.6,
    fontSize: 22, fontFace: "Georgia", color: P.white,
    bold: true, margin: 0
  });

  // Timeline steps
  const nextSteps = [
    { num: "1", title: "Configurar Kommo", desc: "Crear integración privada\nGenerar long-lived token\nConfigurar campos custom", time: "Sem 1" },
    { num: "2", title: "Desarrollar Backend", desc: "Cloud Function / Endpoint\nMapeo de campos\nValidación de datos", time: "Sem 2-3" },
    { num: "3", title: "Pruebas", desc: "Pruebas con datos ficticios\nPrueba con paciente real\nAjustes finales", time: "Sem 3" },
    { num: "4", title: "Desplegar", desc: "Deploy a producción\nMonitoreo\nDocumentación", time: "Sem 4" },
  ];

  nextSteps.forEach((step, i) => {
    const x = 0.3 + i * 2.4;
    // Number circle
    s13.addShape(pres.shapes.OVAL, {
      x: x + 0.75, y: 1.2, w: 0.6, h: 0.6,
      fill: { color: P.primary }
    });
    s13.addText(step.num, {
      x: x + 0.75, y: 1.2, w: 0.6, h: 0.6,
      fontSize: 18, fontFace: "Calibri", color: P.white,
      bold: true, align: "center", valign: "middle", margin: 0
    });
    // Card
    s13.addShape(pres.shapes.ROUNDED_RECTANGLE, {
      x, y: 2, w: 2.2, h: 2.8,
      fill: { color: P.white }, shadow: makeCardShadow(),
      rectRadius: 0.1
    });
    s13.addText(step.title, {
      x, y: 2.1, w: 2.2, h: 0.4,
      fontSize: 12, fontFace: "Calibri", color: P.primary,
      bold: true, align: "center", margin: 0
    });
    s13.addText(step.desc, {
      x: x + 0.15, y: 2.5, w: 1.9, h: 1.5,
      fontSize: 10, fontFace: "Calibri", color: P.textDark,
      margin: 0, valign: "top"
    });
    s13.addText(step.time, {
      x, y: 4.3, w: 2.2, h: 0.4,
      fontSize: 10, fontFace: "Calibri", color: P.accent,
      bold: true, align: "center", margin: 0
    });
  });

  // Resources needed
  s13.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x: 0.3, y: 5, w: 9.4, h: 0.5,
    fill: { color: P.lighter }
  });
  s13.addText("Recursos necesarios: Desarrollador backend (1) + Acceso admin Kommo + Cuenta Google Cloud + Firebase", {
    x: 0.5, y: 5, w: 9, h: 0.5,
    fontSize: 10, fontFace: "Calibri", color: P.textMid,
    align: "center", valign: "middle", margin: 0
  });

  // ══════════════════════════════════════════════════════
  // SLIDE 14: CIERRE
  // ══════════════════════════════════════════════════════
  console.log("Slide 14: Cierre");
  const s14 = pres.addSlide();
  s14.background = { color: P.primary };

  // Decorative shapes
  s14.addShape(pres.shapes.OVAL, {
    x: -1, y: -1, w: 4, h: 4,
    fill: { color: P.secondary, transparency: 40 }
  });
  s14.addShape(pres.shapes.OVAL, {
    x: 7.5, y: 3, w: 3.5, h: 3.5,
    fill: { color: P.accent, transparency: 50 }
  });

  // Heartbeat icon
  s14.addImage({ data: icons.heartbeat, x: 4.5, y: 0.8, w: 0.8, h: 0.8 });

  // Title
  s14.addText("¿Preguntas?", {
    x: 1, y: 1.8, w: 8, h: 1,
    fontSize: 40, fontFace: "Georgia", color: P.white,
    bold: true, align: "center", margin: 0
  });

  // Subtitle
  s14.addText("Estamos listos para comenzar la integración", {
    x: 1.5, y: 2.9, w: 7, h: 0.6,
    fontSize: 16, fontFace: "Calibri", color: P.border,
    align: "center", margin: 0
  });

  // Divider
  s14.addShape(pres.shapes.LINE, {
    x: 3.5, y: 3.7, w: 3, h: 0,
    line: { color: P.accent, width: 2 }
  });

  // Contact
  s14.addText("Asociación Humana\nHumanaSystem", {
    x: 2, y: 4, w: 6, h: 0.8,
    fontSize: 14, fontFace: "Calibri", color: P.border,
    align: "center", margin: 0
  });

  s14.addText("asociacionhumanasys.web.app", {
    x: 2, y: 4.8, w: 6, h: 0.4,
    fontSize: 11, fontFace: "Calibri", color: P.accent,
    align: "center", margin: 0
  });

  // ── Save ──────────────────────────────────────────────
  const outPath = path.join(__dirname, "..", "docs", "Kommo_Humana_Integracion.pptx");
  await pres.writeFile({ fileName: outPath });
  console.log(`\n✅ Presentación generada: ${outPath}`);
}

main().catch(err => {
  console.error("Error:", err);
  process.exit(1);
});
