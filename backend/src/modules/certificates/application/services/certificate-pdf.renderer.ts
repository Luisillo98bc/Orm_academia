import { existsSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';
import { ACADEMY_MARK_PATH, ACADEMY_NAME } from '../../../../shared/brand';
import type { CertificateTemplateSettings } from '../../../settings/domain/platform-settings.entity';

export interface CertificatePdfPayload {
  code: string;
  type: 'COMPLETION' | 'GRADES' | string;
  issueDate: Date | string;
  finalGrade?: number | null;
  attendanceRate?: number | null;
  studentName: string;
  courseName: string;
  cohortName?: string | null;
  durationHours?: number | null;
  verifyUrl: string;
  template: CertificateTemplateSettings;
  signatureImageBuffer?: Buffer | null;
}

const PALETTE = {
  parchment: '#FAF7F0',
  ivoryCard: '#FFFDF9',
  pillBg: '#F4EFE4',
  pillBorder: '#DDD1BA',
  deepSapphire: '#081F3C',
  gold: '#C9933B',
  goldBright: '#E5A243',
  goldDark: '#9A6D22',
  goldSoft: '#E3D5BC',
  copper: '#9A490F',
  ink: '#131B25',
  muted: '#4D5660',
  subtleMuted: '#737D89',
  white: '#FFFFFF',
} as const;

function drawDiamond(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  radius: number,
  color: string,
) {
  doc
    .save()
    .moveTo(cx, cy - radius)
    .lineTo(cx + radius, cy)
    .lineTo(cx, cy + radius)
    .lineTo(cx - radius, cy)
    .closePath()
    .fill(color)
    .restore();
}

function drawCornerOrnament(
  doc: PDFKit.PDFDocument,
  x: number,
  y: number,
  sx: 1 | -1,
  sy: 1 | -1,
  primary: string,
) {
  doc.save();

  // Subtle corner wash
  doc
    .moveTo(x, y)
    .lineTo(x + sx * 36, y)
    .lineTo(x, y + sy * 36)
    .closePath()
    .fillOpacity(0.065)
    .fill(primary)
    .fillOpacity(1);

  // Outer stepped navy bracket
  doc
    .moveTo(x + sx * 26, y)
    .lineTo(x, y)
    .lineTo(x, y + sy * 26)
    .lineWidth(2.2)
    .stroke(PALETTE.deepSapphire);

  // Inner gold filigree bracket
  doc
    .moveTo(x + sx * 20, y + sy * 5.5)
    .lineTo(x + sx * 5.5, y + sy * 5.5)
    .lineTo(x + sx * 5.5, y + sy * 20)
    .lineWidth(1.1)
    .stroke(PALETTE.gold);

  // Corner gold diamond finial
  drawDiamond(doc, x + sx * 10.5, y + sy * 10.5, 3, PALETTE.goldBright);

  doc.restore();
}

function drawWatermarkGuilloche(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  primary: string,
) {
  doc.save();
  doc.strokeOpacity(0.045);

  const radii = [122, 146, 170, 194];
  for (const r of radii) {
    doc
      .circle(cx, cy, r)
      .lineWidth(r === 170 ? 1.2 : 0.7)
      .stroke(r % 2 === 0 ? primary : PALETTE.gold);
  }

  // Geometric star-lattice petals
  const petals = 16;
  for (let i = 0; i < petals; i += 1) {
    const angle = (i * Math.PI * 2) / petals;
    const x1 = cx + Math.cos(angle) * 122;
    const y1 = cy + Math.sin(angle) * 122;
    const x2 = cx + Math.cos(angle) * 194;
    const y2 = cy + Math.sin(angle) * 194;
    doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.6).stroke(primary);
  }

  doc.restore();
}

function drawOfficialSeal(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  primary: string,
) {
  doc.save();

  // Twin ceremonial ribbon tails descending below the seal
  const drawRibbon = (side: -1 | 1) => {
    const xOuter = cx + side * 21;
    const xInner = cx + side * 4;
    const xMid = (xOuter + xInner) / 2;
    const yTop = cy + 16;
    const yBottom = cy + 49;
    const yNotch = cy + 41;

    doc
      .moveTo(xInner, yTop)
      .lineTo(xOuter, yTop)
      .lineTo(xOuter + side * 4, yBottom)
      .lineTo(xMid + side * 2, yNotch)
      .lineTo(xInner + side * 1, yBottom)
      .closePath()
      .fill(PALETTE.deepSapphire);

    // Gold ribbon edge pinstripe
    doc
      .moveTo(xInner + side * 3, yTop + 4)
      .lineTo(xInner + side * 4, yBottom - 5)
      .lineWidth(0.9)
      .stroke(PALETTE.goldBright);
  };
  drawRibbon(-1);
  drawRibbon(1);

  // 24-point scalloped gold rosette
  const points = 24;
  const outerR = 34;
  const innerR = 29.5;
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) doc.moveTo(px, py);
    else doc.lineTo(px, py);
  }
  doc
    .closePath()
    .lineWidth(0.75)
    .fillAndStroke(PALETTE.gold, PALETTE.goldDark);

  // Inner embossed gold bevel
  doc
    .circle(cx, cy, 26.5)
    .lineWidth(0.6)
    .fillAndStroke(PALETTE.goldBright, PALETTE.goldDark);

  // Deep sapphire seal core
  doc
    .circle(cx, cy, 22.5)
    .lineWidth(0.9)
    .fillAndStroke(PALETTE.deepSapphire, PALETTE.ivoryCard);

  // Inner hairline ring in gold
  doc.circle(cx, cy, 18.8).lineWidth(0.7).stroke(PALETTE.goldBright);

  // Top heraldic diamond emblem flanked by micro dots
  drawDiamond(doc, cx, cy - 10.5, 3.4, PALETTE.goldBright);
  drawDiamond(doc, cx, cy - 10.5, 1.5, primary);
  doc.circle(cx - 8, cy - 10.5, 1.1).fill(PALETTE.goldBright);
  doc.circle(cx + 8, cy - 10.5, 1.1).fill(PALETTE.goldBright);

  // Micro seal typography (centered via exact width)
  doc.font('Helvetica-Bold').fontSize(5.3).fillColor(PALETTE.ivoryCard);
  const officialW = doc.widthOfString('OFICIAL', { characterSpacing: 0.9 });
  doc.text('OFICIAL', cx - officialW / 2, cy - 2.4, {
    characterSpacing: 0.9,
    lineBreak: false,
  });

  doc.font('Helvetica-Bold').fontSize(4.2).fillColor(PALETTE.goldBright);
  const verifiedW = doc.widthOfString('VERIFICADO', { characterSpacing: 0.65 });
  doc.text('VERIFICADO', cx - verifiedW / 2, cy + 5.4, {
    characterSpacing: 0.65,
    lineBreak: false,
  });

  // Bottom micro diamond
  drawDiamond(doc, cx, cy + 13.4, 1.6, PALETTE.goldBright);

  doc.restore();
}

function drawBrandMedallion(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number,
  academyLabel: string,
  primary: string,
) {
  // Flanking horizontal gold lines with diamond finials
  doc.save();
  doc
    .moveTo(cx - 178, cy)
    .lineTo(cx - 38, cy)
    .lineWidth(0.85)
    .stroke(PALETTE.gold);
  doc
    .moveTo(cx + 38, cy)
    .lineTo(cx + 178, cy)
    .lineWidth(0.85)
    .stroke(PALETTE.gold);
  drawDiamond(doc, cx - 38, cy, 2.5, PALETTE.goldBright);
  drawDiamond(doc, cx + 38, cy, 2.5, PALETTE.goldBright);
  drawDiamond(doc, cx - 178, cy, 1.8, PALETTE.gold);
  drawDiamond(doc, cx + 178, cy, 1.8, PALETTE.gold);

  // Medallion frame
  doc
    .circle(cx, cy, 26)
    .lineWidth(1.5)
    .fillAndStroke(PALETTE.ivoryCard, PALETTE.gold);
  doc
    .circle(cx, cy, 22.5)
    .lineWidth(0.65)
    .strokeOpacity(0.45)
    .stroke(primary)
    .strokeOpacity(1);

  const normalizedLabel = academyLabel.trim().toUpperCase();
  const isOfficialBrand =
    normalizedLabel === ACADEMY_NAME || normalizedLabel === 'VALTEKIA';
  if (isOfficialBrand && existsSync(ACADEMY_MARK_PATH)) {
    doc.image(ACADEMY_MARK_PATH, cx - 16.5, cy - 16.5, {
      width: 33,
      height: 33,
    });
  } else {
    const words = normalizedLabel.split(/\s+/).filter(Boolean);
    const brandMark =
      words[0] && /^\p{L}&\p{L}$/u.test(words[0])
        ? words[0]
        : words
            .slice(0, 3)
            .map((word) => word[0])
            .join('') || 'AC';
    doc.circle(cx, cy, 20).fill(primary);
    doc
      .font('Helvetica-Bold')
      .fontSize(brandMark.length > 2 ? 12 : 13.5)
      .fillColor(PALETTE.white)
      .text(brandMark, cx - 18, cy - 6, {
        width: 36,
        align: 'center',
        lineBreak: false,
      });
  }

  doc.restore();
}

export async function renderCertificatePdfBuffer(
  payload: CertificatePdfPayload,
): Promise<Buffer> {
  const qrBuffer = await QRCode.toBuffer(payload.verifyUrl, {
    margin: 1,
    width: 180,
    color: { dark: PALETTE.deepSapphire, light: PALETTE.white },
  });

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        layout: 'landscape',
        margin: 0,
      });

      const buffers: Buffer[] = [];
      doc.on('data', buffers.push.bind(buffers));
      doc.on('end', () => resolve(Buffer.concat(buffers)));

      const W = doc.page.width; // 841.89
      const H = doc.page.height; // 595.28
      const cx = W / 2;

      const primary = payload.template.primaryColor;
      const academyLabel =
        payload.template.academyLabel.trim() || ACADEMY_NAME;
      const rawTitle =
        payload.type === 'GRADES'
          ? payload.template.gradesTitle
          : payload.template.completionTitle;
      const title =
        rawTitle.trim() ||
        (payload.type === 'GRADES'
          ? 'CERTIFICADO DE NOTAS'
          : 'CERTIFICADO DE FINALIZACIÓN');
      const signerName = payload.template.signerName?.trim() || '';
      const signatureLabel =
        payload.template.signatureLabel.trim() || 'Director Académico';
      const issueDateFormatted = new Date(payload.issueDate).toLocaleDateString(
        'es-ES',
        {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        },
      );

      // 1. Parchment Canvas + Luxury Top/Bottom Edge Trim
      doc.rect(0, 0, W, H).fill(PALETTE.parchment);
      doc.rect(0, 0, W, 6).fill(PALETTE.deepSapphire);
      doc.rect(0, 6, W, 1.5).fill(PALETTE.gold);
      doc.rect(0, H - 6, W, 6).fill(PALETTE.deepSapphire);
      doc.rect(0, H - 7.5, W, 1.5).fill(PALETTE.gold);

      // Subtle architectural guilloche watermark centered behind the body
      drawWatermarkGuilloche(doc, cx, H / 2 - 6, primary);

      // 2. Multi-Layer Institutional Frame + Stepped Corner Ornaments
      doc
        .rect(18, 18, W - 36, H - 36)
        .lineWidth(3.2)
        .stroke(PALETTE.deepSapphire);
      doc
        .rect(24.5, 24.5, W - 49, H - 49)
        .lineWidth(1.25)
        .stroke(PALETTE.gold);
      doc
        .save()
        .rect(31, 31, W - 62, H - 62)
        .lineWidth(0.75)
        .strokeOpacity(0.55)
        .stroke(primary)
        .restore();

      drawCornerOrnament(doc, 31, 31, 1, 1, primary);
      drawCornerOrnament(doc, W - 31, 31, -1, 1, primary);
      drawCornerOrnament(doc, 31, H - 31, 1, -1, primary);
      drawCornerOrnament(doc, W - 31, H - 31, -1, -1, primary);

      // 3. Header Crest, Eyebrow, Academy & Ceremonial Title
      drawBrandMedallion(doc, cx, 72, academyLabel, primary);

      doc
        .font('Helvetica-Bold')
        .fontSize(7.8)
        .fillColor(PALETTE.copper)
        .text('DOCUMENTO OFICIAL  ·  CERTIFICACIÓN ACADÉMICA', 80, 106, {
          width: W - 160,
          align: 'center',
          characterSpacing: 2.1,
        });

      doc
        .font('Helvetica-Bold')
        .fontSize(12.5)
        .fillColor(primary)
        .text(academyLabel.toUpperCase(), 80, 120, {
          width: W - 160,
          align: 'center',
          characterSpacing: 3.4,
        });

      const isUpperTitle = title === title.toUpperCase();
      const titleFontSize =
        title.length > 34
          ? 21
          : title.length > 27
            ? 24
            : isUpperTitle
              ? 26.5
              : 30;
      doc
        .font('Times-Bold')
        .fontSize(titleFontSize)
        .fillColor(PALETTE.deepSapphire)
        .text(title, 70, 141, {
          width: W - 140,
          align: 'center',
          characterSpacing: isUpperTitle ? 1.3 : 0.4,
        });

      // Ornamental divider below title
      const dividerY = 179;
      doc
        .moveTo(cx - 140, dividerY)
        .lineTo(cx - 16, dividerY)
        .lineWidth(0.75)
        .stroke(PALETTE.gold);
      doc
        .moveTo(cx + 16, dividerY)
        .lineTo(cx + 140, dividerY)
        .lineWidth(0.75)
        .stroke(PALETTE.gold);
      drawDiamond(doc, cx, dividerY, 3.6, PALETTE.goldBright);
      doc.circle(cx - 11, dividerY, 1.5).fill(primary);
      doc.circle(cx + 11, dividerY, 1.5).fill(primary);

      // 4. Ceremonial Parchment Body Panel
      const panelX = 68;
      const panelY = 194;
      const panelW = W - 136;
      const panelH = 208;
      doc
        .roundedRect(panelX, panelY, panelW, panelH, 8)
        .lineWidth(0.95)
        .fillAndStroke(PALETTE.ivoryCard, PALETTE.goldSoft);

      // Subtle inner gold corner ticks on body panel
      doc.save().lineWidth(1.2).strokeColor(PALETTE.gold);
      doc
        .moveTo(panelX + 14, panelY + 6)
        .lineTo(panelX + 6, panelY + 6)
        .lineTo(panelX + 6, panelY + 14)
        .stroke();
      doc
        .moveTo(panelX + panelW - 14, panelY + 6)
        .lineTo(panelX + panelW - 6, panelY + 6)
        .lineTo(panelX + panelW - 6, panelY + 14)
        .stroke();
      doc
        .moveTo(panelX + 14, panelY + panelH - 6)
        .lineTo(panelX + 6, panelY + panelH - 6)
        .lineTo(panelX + 6, panelY + panelH - 14)
        .stroke();
      doc
        .moveTo(panelX + panelW - 14, panelY + panelH - 6)
        .lineTo(panelX + panelW - 6, panelY + panelH - 6)
        .lineTo(panelX + panelW - 6, panelY + panelH - 14)
        .stroke();
      doc.restore();

      doc
        .font('Times-Italic')
        .fontSize(12.5)
        .fillColor(PALETTE.muted)
        .text('Se otorga el presente diploma en reconocimiento a', 90, 210, {
          width: W - 180,
          align: 'center',
        });

      const studentName = payload.studentName.trim() || 'Estudiante';
      const studentFontSize =
        studentName.length > 42
          ? 21
          : studentName.length > 33
            ? 25
            : studentName.length > 25
              ? 29
              : 33;
      doc
        .font('Times-Bold')
        .fontSize(studentFontSize)
        .fillColor(PALETTE.deepSapphire)
        .text(studentName, 86, 233, {
          width: W - 172,
          align: 'center',
        });

      // Double gold-and-sapphire accent rule under recipient name
      doc
        .moveTo(cx - 155, 276)
        .lineTo(cx + 155, 276)
        .lineWidth(1.5)
        .stroke(PALETTE.goldBright);
      doc
        .moveTo(cx - 72, 279.5)
        .lineTo(cx + 72, 279.5)
        .lineWidth(0.75)
        .stroke(primary);

      doc
        .font('Helvetica')
        .fontSize(10.5)
        .fillColor(PALETTE.muted)
        .text(
          payload.type === 'GRADES'
            ? 'Por haber alcanzado las calificaciones aprobatorias en el programa académico'
            : 'Por haber completado y aprobado satisfactoriamente el programa académico',
          90,
          291,
          {
            width: W - 180,
            align: 'center',
          },
        );

      const courseName = payload.courseName.trim() || 'Curso';
      const courseFontSize =
        courseName.length > 48 ? 15.5 : courseName.length > 36 ? 18 : 20.5;
      doc
        .font('Helvetica-Bold')
        .fontSize(courseFontSize)
        .fillColor(primary)
        .text(courseName, 92, 311, {
          width: W - 184,
          align: 'center',
          lineGap: 1.5,
        });

      // Academic metadata strip (cohort, hours, grade/attendance)
      const metaParts: string[] = [];
      const cleanCohort = payload.cohortName?.trim();
      if (
        cleanCohort &&
        cleanCohort.toLowerCase() !== courseName.toLowerCase()
      ) {
        metaParts.push(cleanCohort);
      }
      if (payload.durationHours && payload.durationHours > 0) {
        metaParts.push(`${payload.durationHours} horas lectivas`);
      }
      if (
        payload.type === 'GRADES' &&
        payload.attendanceRate !== undefined &&
        payload.attendanceRate !== null
      ) {
        metaParts.push(`Asistencia: ${Math.round(payload.attendanceRate)}%`);
      }

      const hasGradeBadge =
        payload.type === 'GRADES' &&
        payload.finalGrade !== undefined &&
        payload.finalGrade !== null;

      if (metaParts.length > 0 && hasGradeBadge) {
        const metaText = metaParts.join('   ·   ');
        doc
          .font('Helvetica')
          .fontSize(9.2)
          .fillColor(PALETTE.muted)
          .text(metaText, 92, 344, {
            width: W - 184,
            align: 'center',
          });
        const badgeW = 166;
        const badgeH = 24;
        doc
          .roundedRect(cx - badgeW / 2, 364, badgeW, badgeH, 12)
          .lineWidth(1.1)
          .fillAndStroke(PALETTE.deepSapphire, PALETTE.goldBright);
        doc
          .font('Helvetica-Bold')
          .fontSize(9.5)
          .fillColor(PALETTE.white)
          .text(
            `NOTA FINAL: ${payload.finalGrade!.toFixed(2)} / 20`,
            cx - badgeW / 2,
            371.5,
            {
              width: badgeW,
              align: 'center',
              characterSpacing: 0.6,
            },
          );
      } else if (hasGradeBadge) {
        const badgeW = 176;
        const badgeH = 26;
        doc
          .roundedRect(cx - badgeW / 2, 355, badgeW, badgeH, 13)
          .lineWidth(1.1)
          .fillAndStroke(PALETTE.deepSapphire, PALETTE.goldBright);
        doc
          .font('Helvetica-Bold')
          .fontSize(10)
          .fillColor(PALETTE.white)
          .text(
            `NOTA FINAL: ${payload.finalGrade!.toFixed(2)} / 20`,
            cx - badgeW / 2,
            363,
            {
              width: badgeW,
              align: 'center',
              characterSpacing: 0.6,
            },
          );
      } else if (metaParts.length > 0) {
        const metaText = metaParts.join('   ·   ');
        doc.font('Helvetica-Bold').fontSize(9);
        const textWidth = doc.widthOfString(metaText);
        const pillW = Math.min(Math.max(textWidth + 36, 150), panelW - 60);
        const pillH = 24;
        doc
          .roundedRect(cx - pillW / 2, 356, pillW, pillH, 12)
          .lineWidth(0.8)
          .fillAndStroke(PALETTE.pillBg, PALETTE.pillBorder);
        doc
          .font('Helvetica-Bold')
          .fontSize(8.8)
          .fillColor(PALETTE.ink)
          .text(metaText, cx - pillW / 2 + 12, 363.5, {
            width: pillW - 24,
            align: 'center',
          });
      }

      // 5. Ceremonial 3-Column Footer
      doc
        .moveTo(panelX, 418)
        .lineTo(W - panelX, 418)
        .lineWidth(0.75)
        .stroke(PALETTE.goldSoft);

      // Left Column: Authorized Signature + Issue Date (x = 68..308, center = 188)
      const sigCx = 188;
      if (payload.signatureImageBuffer) {
        try {
          const rawScale = Number(payload.template.signatureScale ?? 135);
          const scale = Number.isFinite(rawScale)
            ? Math.min(220, Math.max(80, rawScale)) / 100
            : 1.35;
          const fitW = Math.min(230, 155 * scale);
          const fitH = Math.min(92, 48 * scale);
          const sigBottomY = 489;
          doc.image(
            payload.signatureImageBuffer,
            sigCx - fitW / 2,
            sigBottomY - fitH,
            {
              fit: [fitW, fitH],
              align: 'center',
              valign: 'bottom',
            },
          );
        } catch {
          // Ignore malformed signature image and keep a clean signature rule
        }
      }
      doc
        .moveTo(sigCx - 84, 475)
        .lineTo(sigCx + 84, 475)
        .lineWidth(0.95)
        .stroke(primary);
      if (signerName) {
        doc
          .font('Helvetica-Bold')
          .fontSize(signerName.length > 30 ? 9 : 10)
          .fillColor(PALETTE.deepSapphire)
          .text(signerName, 68, 482, {
            width: 240,
            align: 'center',
          });
        doc
          .font('Helvetica')
          .fontSize(8.4)
          .fillColor(PALETTE.muted)
          .text(`${signatureLabel} · ${academyLabel}`, 68, 496.5, {
            width: 240,
            align: 'center',
          });
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(PALETTE.copper)
          .text(`Emitido el ${issueDateFormatted}`, 68, 511.5, {
            width: 240,
            align: 'center',
          });
      } else {
        doc
          .font('Helvetica-Bold')
          .fontSize(10.2)
          .fillColor(PALETTE.deepSapphire)
          .text(signatureLabel, 68, 483, {
            width: 240,
            align: 'center',
          });
        doc
          .font('Helvetica')
          .fontSize(8.5)
          .fillColor(PALETTE.muted)
          .text(academyLabel, 68, 498, {
            width: 240,
            align: 'center',
          });
        doc
          .font('Helvetica-Bold')
          .fontSize(8.2)
          .fillColor(PALETTE.copper)
          .text(`Emitido el ${issueDateFormatted}`, 68, 513, {
            width: 240,
            align: 'center',
          });
      }

      // Center Column: Embossed Gold & Sapphire Official Seal
      drawOfficialSeal(doc, cx, 476, primary);

      // Right Column: QR Verification Card (x = 534..774, w = 240, h = 88)
      const qrCardX = 534;
      const qrCardY = 434;
      const qrCardW = 240;
      const qrCardH = 88;
      doc
        .roundedRect(qrCardX, qrCardY, qrCardW, qrCardH, 7)
        .lineWidth(0.95)
        .fillAndStroke(PALETTE.white, PALETTE.pillBorder);
      doc
        .roundedRect(qrCardX, qrCardY + 10, 3, qrCardH - 20, 1.5)
        .fill(PALETTE.gold);

      doc.image(qrBuffer, qrCardX + 10, qrCardY + 10, {
        width: 68,
        height: 68,
      });

      const qrInfoX = qrCardX + 86;
      const qrInfoW = qrCardW - 94;
      doc
        .font('Helvetica-Bold')
        .fontSize(7.2)
        .fillColor(PALETTE.copper)
        .text('VERIFICACIÓN OFICIAL', qrInfoX, qrCardY + 12, {
          width: qrInfoW,
          characterSpacing: 1.1,
        });

      doc
        .roundedRect(qrInfoX, qrCardY + 26, qrInfoW, 21, 4)
        .lineWidth(0.7)
        .fillAndStroke(PALETTE.pillBg, PALETTE.pillBorder);

      const codeFontSize =
        payload.code.length > 21 ? 7 : payload.code.length > 16 ? 7.8 : 9;
      doc
        .font('Courier-Bold')
        .fontSize(codeFontSize)
        .fillColor(PALETTE.deepSapphire);
      const codeW = doc.widthOfString(payload.code, { characterSpacing: 0 });
      const codeX = Math.max(qrInfoX + 4, qrInfoX + (qrInfoW - codeW) / 2);
      doc.text(payload.code, codeX, qrCardY + 32.5, {
        characterSpacing: 0,
        lineBreak: false,
      });

      doc
        .font('Helvetica')
        .fontSize(7.4)
        .fillColor(PALETTE.muted)
        .text('Escanea el código QR para', qrInfoX, qrCardY + 54, {
          width: qrInfoW,
          characterSpacing: 0,
        })
        .text('validar autenticidad en línea', qrInfoX, qrCardY + 64, {
          width: qrInfoW,
          characterSpacing: 0,
        });

      // 6. Micro Security Registry Strip
      doc
        .font('Helvetica')
        .fontSize(6.8)
        .fillColor(PALETTE.subtleMuted)
        .text(
          `${academyLabel.toUpperCase()}  ·  REGISTRO DIGITAL VERIFICABLE  ·  ${payload.verifyUrl}`,
          56,
          543,
          {
            width: W - 112,
            align: 'center',
            characterSpacing: 0.4,
            lineBreak: false,
          },
        );

      doc.end();
    } catch (err) {
      reject(
        err instanceof Error
          ? err
          : new Error('No se pudo generar el certificado'),
      );
    }
  });
}
