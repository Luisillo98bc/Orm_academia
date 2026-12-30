"use client";

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import Image from "next/image";
import { VALECODE_ASSETS } from "@/lib/brand";

type Receipt = {
  academyName: string;
  courseName: string;
  cohortName: string;
  studentName: string;
  email: string;
  dateFormatted: string;
  methodLabel: string;
  conceptLabel: string;
  amountFormatted: string;
  opCode: string;
  supportEmail?: string | null;
  whatsappNumber?: string | null;
};

const receiptStyles = `* { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; color: #0c1424; background: #f7f9fc; padding: 32px 16px; }
    .sheet { max-width: 720px; margin: 0 auto; background: #ffffff; border: 1px solid #dce3ee; border-radius: 16px; padding: 36px; box-shadow: 0 10px 30px rgba(12,20,36,0.08); }
    .top-bar { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0c1424; padding-bottom: 20px; margin-bottom: 24px; gap: 16px; }
    .receipt-logo { display: block; border-radius: 8px; margin-bottom: 6px; }
    .brand h1 { font-size: 22px; font-weight: 800; color: #0c1424; letter-spacing: -0.02em; }
    .brand p { font-size: 12px; color: #475569; margin-top: 4px; }
    .doc-box { border: 2px solid #0c1424; border-radius: 12px; padding: 10px 16px; text-align: center; background: #f7f9fc; }
    .doc-box .doc-type { font-size: 11px; font-weight: 800; text-transform: uppercase; color: #d93f00; letter-spacing: 0.08em; }
    .doc-box .doc-num { font-size: 15px; font-weight: 800; font-family: monospace; color: #0c1424; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; background: #f7f9fc; border: 1px solid #dce3ee; border-radius: 12px; padding: 16px; margin-bottom: 24px; }
    .field { font-size: 12px; }
    .field span { display: block; color: #475569; font-weight: 600; text-transform: uppercase; font-size: 10px; letter-spacing: 0.05em; margin-bottom: 2px; }
    .field strong { color: #0c1424; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; }
    th { background: #0c1424; color: #ffffff; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; padding: 10px 14px; }
    th:last-child, td:last-child { text-align: right; }
    td { padding: 14px; border-bottom: 1px solid #dce3ee; font-size: 13px; color: #0c1424; }
    .total-row { display: flex; justify-content: space-between; align-items: center; background: #f7f9fc; border: 1px solid #dce3ee; border-radius: 12px; padding: 16px 20px; margin-bottom: 24px; }
    .total-row .seal { display: inline-flex; align-items: center; gap: 6px; background: #16522c; color: #fff; font-size: 11px; font-weight: 800; padding: 5px 12px; border-radius: 999px; letter-spacing: 0.06em; text-transform: uppercase; }
    .total-row .amount { font-size: 22px; font-weight: 900; color: #0c1424; font-family: monospace; }
    .footer { font-size: 11px; color: #475569; text-align: center; border-top: 1px dashed #dce3ee; padding-top: 16px; line-height: 1.5; }
    .actions { max-width: 720px; margin: 0 auto 16px; display: flex; justify-content: flex-end; gap: 8px; }
    .btn { background: #0c1424; color: #fff; border: none; border-radius: 8px; padding: 8px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; border: 1px solid #dce3ee; }
      .actions { display: none; }
    }
.edition { font-size: 11px; color: #475569; }
.total-label { font-size: 12px; color: #475569; font-weight: 700; margin-right: 8px; }`;

export function printPaymentReceipt({
  academyName, supportEmail, whatsappNumber, courseName, cohortName, studentName,
  email, dateFormatted, methodLabel, conceptLabel, amountFormatted, opCode,
}: Receipt) {
  const popup = window.open("", "_blank", "width=840,height=720");
  if (!popup) return false;

  popup.opener = null;
  popup.document.documentElement.lang = "es";
  popup.document.title = "Constancia de Pago - " + opCode;
  const style = popup.document.createElement("style");
  style.textContent = receiptStyles;
  popup.document.head.append(style);
  const root = createRoot(popup.document.body);
  popup.addEventListener("pagehide", () => root.unmount(), { once: true });

  flushSync(() => root.render(
    <>
      <div className="actions">
        <button className="btn" type="button" onClick={() => popup.print()}>Imprimir / Guardar PDF</button>
      </div>
      <div className="sheet">
        <div className="top-bar">
          <div className="brand">
            <Image unoptimized src={new URL(VALECODE_ASSETS.icon192, window.location.origin).href} alt="" width={38} height={38} className="receipt-logo" />
            <h1>{academyName}</h1>
            <p>{supportEmail ? "Contacto: " + supportEmail : "Plataforma de Educación Continua"}</p>
            {whatsappNumber && <p>Atención y Admisión: {whatsappNumber}</p>}
          </div>
          <div className="doc-box">
            <div className="doc-type">Constancia de Pago</div>
            <div className="doc-num">{opCode}</div>
          </div>
        </div>

        <div className="grid">
          <div className="field"><span>Estudiante</span><strong>{studentName}</strong></div>
          <div className="field"><span>Correo Electrónico</span><strong>{email}</strong></div>
          <div className="field"><span>Fecha de Validación / Registro</span><strong>{dateFormatted}</strong></div>
          <div className="field"><span>Método de Pago</span><strong>{methodLabel}</strong></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Programa / Edición</th>
              <th>Concepto</th>
              <th>Importe</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <strong>{courseName}</strong><br/>
                <span className="edition">Edición: {cohortName}</span>
              </td>
              <td>{conceptLabel}</td>
              <td><strong>S/ {amountFormatted}</strong></td>
            </tr>
          </tbody>
        </table>

        <div className="total-row">
          <div>
            <span className="seal">✓ Pago Validado</span>
          </div>
          <div>
            <span className="total-label">TOTAL ABONADO:</span>
            <span className="amount">S/ {amountFormatted}</span>
          </div>
        </div>

        <div className="footer">
          Constancia digital emitida por el sistema financiero de <strong>{academyName}</strong>.<br/>
          Conserva este documento como respaldo de tu abono y matrícula académica.
        </div>
      </div>
    </>,
  ));
  popup.setTimeout(() => popup.print(), 250);
  return true;
}
