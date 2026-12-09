import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { PharmacyProfile, Sale } from '../types';
import { formatDateTime, formatMoney } from './format';

export async function downloadOrShareTextFile(
  filename: string,
  content: string,
  mimeType = 'text/csv;charset=utf-8;',
  shareTitle = 'Export File'
): Promise<void> {
  const isCsv = filename.toLowerCase().endsWith('.csv');
  const finalContent = isCsv && !content.startsWith('\uFEFF') ? `\uFEFF${content}` : content;

  if (Capacitor.isNativePlatform()) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const written = await Filesystem.writeFile({
      path: safeName,
      data: finalContent,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: shareTitle,
      text: shareTitle,
      files: [written.uri],
      dialogTitle: shareTitle,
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

  // Subtle top accent bar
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

export async function downloadOrShareReceipt(sale: Sale, pharmacy: PharmacyProfile | null): Promise<void> {
  const canvas = renderReceiptCanvas(sale, pharmacy);
  const dataUrl = canvas.toDataURL('image/png');
  const filename = `Receipt-${sale.receiptNumber}.png`;

  if (Capacitor.isNativePlatform()) {
    const base64Data = dataUrl.split(',')[1];
    const written = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: `Receipt ${sale.receiptNumber}`,
      text: `${pharmacy?.name || 'ShelfCare'} Receipt ${sale.receiptNumber} — ${formatMoney(sale.total, pharmacy?.currency || 'UGX')}`,
      files: [written.uri],
      dialogTitle: `Save or Share Receipt ${sale.receiptNumber}`,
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

export async function printOrShareReport(
  filename: string,
  textSummary: string
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const written = await Filesystem.writeFile({
      path: safeName,
      data: textSummary,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });
    await Share.share({
      title: 'Profit & Loss Report',
      text: 'ShelfCare Profit & Loss Report',
      files: [written.uri],
      dialogTitle: 'Save or Print Report',
    });
    return;
  }

  window.print();
}
