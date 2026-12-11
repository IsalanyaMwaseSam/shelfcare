import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PharmacyProfile, Sale } from '../types';
import { formatDateTime, formatMoney } from './format';

interface ShelfCareFilesPlugin {
  getAppVersion(): Promise<{ versionName: string; versionCode: number }>;
  openExternalUrl(options: { url: string }): Promise<void>;
  downloadAndInstallApk(options: { url: string; filename: string }): Promise<{ started?: boolean }>;
  saveOrShare(options: {
    filename: string;
    data: string;
    mimeType: string;
    isBase64: boolean;
    title: string;
    mode: 'download' | 'share';
  }): Promise<{ savedToDownloads?: boolean; shared?: boolean; filename?: string }>;
  printHtml(options: { jobName: string; html: string }): Promise<void>;
}

const ShelfCareFiles = registerPlugin<ShelfCareFilesPlugin>('ShelfCareFiles');

export async function getNativeAndroidVersion(): Promise<{ versionName: string; versionCode: number } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    return await ShelfCareFiles.getAppVersion();
  } catch {
    return null;
  }
}

export async function installAndroidApkFromUrl(url: string, filename: string): Promise<void> {
  await ShelfCareFiles.downloadAndInstallApk({ url, filename });
}

export async function openUrlInSystemBrowser(url: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    await ShelfCareFiles.openExternalUrl({ url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function downloadOrShareTextFile(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8;',
  shareTitle = 'Export File',
  mode: 'download' | 'share' = 'share'
): Promise<void> {
  const isCsv = filename.toLowerCase().endsWith('.csv');
  const finalContent = isCsv && !content.startsWith('\uFEFF') ? `\uFEFF${content}` : content;

  if (Capacitor.isNativePlatform()) {
    await ShelfCareFiles.saveOrShare({
      filename,
      data: finalContent,
      mimeType: isCsv ? 'text/csv' : mimeType,
      isBase64: false,
      title: shareTitle,
      mode,
    });
    return;
  }

  const blob = new Blob([finalContent], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderReceiptCanvas(sale: Sale, pharmacy: PharmacyProfile | null): HTMLCanvasElement {
  const currency = pharmacy?.currency || 'UGX';
  const width = 680;
  const lineHeight = 28;
  const headerLines = [
    pharmacy?.tagline ? 1 : 0,
    pharmacy?.address ? 1 : 0,
    pharmacy?.phone ? 1 : 0,
    pharmacy?.licenseNumber ? 1 : 0,
  ].reduce((a, b) => a + b, 0);

  const itemsHeight = sale.items.length * 52;
  const extraTotals = (sale.discount > 0 ? 1 : 0) + (sale.tax > 0 ? 1 : 0);
  const height = 430 + headerLines * 24 + itemsHeight + extraTotals * 26;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = pharmacy?.accentColor || '#0F6E5D';
  ctx.fillRect(0, 0, width, 12);

  let y = 52;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#11181C';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(pharmacy?.name || 'Pharmacy Receipt', width / 2, y);
  y += 26;

  ctx.fillStyle = '#5B6561';
  ctx.font = '15px sans-serif';
  if (pharmacy?.tagline) {
    ctx.fillText(pharmacy.tagline, width / 2, y);
    y += 22;
  }
  if (pharmacy?.address) {
    ctx.fillText(pharmacy.address, width / 2, y);
    y += 22;
  }
  if (pharmacy?.phone) {
    ctx.fillText(`Tel: ${pharmacy.phone}`, width / 2, y);
    y += 22;
  }
  if (pharmacy?.licenseNumber) {
    ctx.fillText(`License: ${pharmacy.licenseNumber}`, width / 2, y);
    y += 22;
  }

  y += 10;
  const drawDashed = (posY: number) => {
    ctx.save();
    ctx.strokeStyle = '#D4D9D6';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(36, posY);
    ctx.lineTo(width - 36, posY);
    ctx.stroke();
    ctx.restore();
  };

  drawDashed(y);
  y += 28;

  const drawRow = (left: string, right: string, bold = false, color = '#11181C') => {
    ctx.textAlign = 'left';
    ctx.fillStyle = bold ? color : '#5B6561';
    ctx.font = `${bold ? 'bold ' : ''}16px sans-serif`;
    ctx.fillText(left, 36, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = color;
    ctx.font = `${bold ? 'bold ' : ''}16px monospace`;
    ctx.fillText(right, width - 36, y);
    y += lineHeight;
  };

  drawRow('Receipt No', sale.receiptNumber, true);
  drawRow('Date', formatDateTime(sale.soldAt));
  drawRow('Payment', sale.paymentMethod);
  if (sale.customerName) drawRow('Customer', sale.customerName);
  drawRow('Served by', sale.cashierName || 'Counter');

  y += 4;
  drawDashed(y);
  y += 28;

  for (const item of sale.items) {
    ctx.textAlign = 'left';
    ctx.fillStyle = '#11181C';
    ctx.font = 'bold 17px sans-serif';
    const label = item.note ? `${item.productName} (${item.note})` : item.productName;
    ctx.fillText(label.slice(0, 42), 36, y);

    ctx.textAlign = 'right';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(formatMoney(item.lineTotal, currency), width - 36, y);
    y += 22;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#5B6561';
    ctx.font = '14px monospace';
    const qtyText = Number.isInteger(item.quantity) ? String(item.quantity) : item.quantity.toFixed(2).replace(/\.?0+$/, '');
    ctx.fillText(
      item.note ? `${item.note}` : `${qtyText} x ${formatMoney(item.unitPrice, currency)}`,
      36,
      y
    );
    y += 28;
  }

  drawDashed(y);
  y += 28;

  drawRow('Subtotal', formatMoney(sale.subtotal, currency));
  if (sale.discount > 0) drawRow('Discount', `-${formatMoney(sale.discount, currency)}`);
  if (sale.tax > 0) drawRow('Tax', formatMoney(sale.tax, currency));

  y += 4;
  ctx.fillStyle = '#11181C';
  ctx.textAlign = 'left';
  ctx.font = 'bold 21px sans-serif';
  ctx.fillText('Total Paid', 36, y);
  ctx.textAlign = 'right';
  ctx.font = 'bold 21px monospace';
  ctx.fillText(formatMoney(sale.total, currency), width - 36, y);
  y += 32;

  if (pharmacy?.receiptFooter) {
    drawDashed(y);
    y += 28;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5B6561';
    ctx.font = '14px sans-serif';
    ctx.fillText(pharmacy.receiptFooter.slice(0, 68), width / 2, y);
  }

  return canvas;
}

export async function downloadOrShareReceipt(
  sale: Sale,
  pharmacy: PharmacyProfile | null,
  mode: 'download' | 'share' = 'share'
): Promise<void> {
  const canvas = renderReceiptCanvas(sale, pharmacy);
  const dataUrl = canvas.toDataURL('image/png');
  const filename = `Receipt-${sale.receiptNumber}.png`;

  if (Capacitor.isNativePlatform()) {
    const base64Data = dataUrl.split(',')[1];
    await ShelfCareFiles.saveOrShare({
      filename,
      data: base64Data,
      mimeType: 'image/png',
      isBase64: true,
      title: `Receipt ${sale.receiptNumber}`,
      mode,
    });
    return;
  }

  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function printReceiptDocument(sale: Sale, pharmacy: PharmacyProfile | null): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    window.print();
    return;
  }

  const currency = pharmacy?.currency || 'UGX';
  const itemsHtml = sale.items
    .map((item) => {
      const qtyText = Number.isInteger(item.quantity) ? String(item.quantity) : item.quantity.toFixed(2).replace(/\.?0+$/, '');
      const sub = item.note ? escapeHtml(item.note) : `${qtyText} x ${escapeHtml(formatMoney(item.unitPrice, currency))}`;
      return `
        <tr>
          <td style="padding:6px 0;border-bottom:1px solid #eee;">
            <strong>${escapeHtml(item.productName)}</strong><br/>
            <span style="color:#666;font-size:12px;">${sub}</span>
          </td>
          <td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right;font-family:monospace;font-weight:600;">
            ${escapeHtml(formatMoney(item.lineTotal, currency))}
          </td>
        </tr>`;
    })
    .join('');

  const html = `<!doctype html><html><body style="font-family:sans-serif;max-width:420px;margin:20px auto;color:#111;">
    <div style="text-align:center;border-bottom:1px dashed #ccc;padding-bottom:12px;margin-bottom:12px;">
      <h2 style="margin:0 0 4px;">${escapeHtml(pharmacy?.name || 'Pharmacy Receipt')}</h2>
      ${pharmacy?.tagline ? `<p style="margin:0;color:#555;font-size:12px;">${escapeHtml(pharmacy.tagline)}</p>` : ''}
      ${pharmacy?.address ? `<p style="margin:4px 0 0;color:#555;font-size:12px;">${escapeHtml(pharmacy.address)}</p>` : ''}
      ${pharmacy?.phone ? `<p style="margin:2px 0 0;color:#555;font-size:12px;">Tel: ${escapeHtml(pharmacy.phone)}</p>` : ''}
      ${pharmacy?.licenseNumber ? `<p style="margin:2px 0 0;color:#555;font-size:12px;">License: ${escapeHtml(pharmacy.licenseNumber)}</p>` : ''}
    </div>
    <p style="font-size:12px;margin:4px 0;"><strong>Receipt:</strong> ${escapeHtml(sale.receiptNumber)}</p>
    <p style="font-size:12px;margin:4px 0;"><strong>Date:</strong> ${escapeHtml(formatDateTime(sale.soldAt))}</p>
    <p style="font-size:12px;margin:4px 0;"><strong>Payment:</strong> ${escapeHtml(sale.paymentMethod)}</p>
    <p style="font-size:12px;margin:4px 0 12px;"><strong>Customer:</strong> ${escapeHtml(sale.customerName || 'Walk-in')}</p>
    <table style="width:100%;border-collapse:collapse;font-size:13px;">${itemsHtml}</table>
    <div style="margin-top:12px;font-size:14px;font-weight:700;display:flex;justify-content:space-between;">
      <span>Total Paid</span>
      <span style="font-family:monospace;">${escapeHtml(formatMoney(sale.total, currency))}</span>
    </div>
    ${pharmacy?.receiptFooter ? `<p style="text-align:center;font-size:11px;color:#666;margin-top:16px;border-top:1px dashed #ccc;padding-top:10px;">${escapeHtml(pharmacy.receiptFooter)}</p>` : ''}
  </body></html>`;

  await ShelfCareFiles.printHtml({ jobName: `Receipt-${sale.receiptNumber}`, html });
}

export async function printOrShareReport(jobName: string, title: string, htmlRows: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    window.print();
    return;
  }

  const html = `<!doctype html><html><body style="font-family:sans-serif;margin:24px;color:#111;">
    <h2 style="margin:0 0 6px;">${escapeHtml(title)}</h2>
    <pre style="font-family:monospace;font-size:12px;white-space:pre-wrap;line-height:1.5;">${escapeHtml(htmlRows)}</pre>
  </body></html>`;

  await ShelfCareFiles.printHtml({ jobName, html });
}
