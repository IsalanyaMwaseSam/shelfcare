import React, { useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Download, Printer, Share2 } from 'lucide-react';
import { Modal } from './Modal';
import type { PharmacyProfile, Sale } from '../types';
import { downloadOrShareReceipt, printReceiptDocument } from '../utils/exportHelper';
import { formatDateTime, formatMoney } from '../utils/format';

interface ReceiptModalProps {
  sale: Sale | null;
  pharmacy: PharmacyProfile | null;
  onClose: () => void;
}

export function ReceiptModal({ sale, pharmacy, onClose }: ReceiptModalProps) {
  const [busy, setBusy] = useState(false);
  const [shareErr, setShareErr] = useState<string | null>(null);

  if (!sale) return null;
  const currency = pharmacy?.currency || 'UGX';
  const isNative = Capacitor.isNativePlatform();

  const handleAction = async (mode: 'download' | 'share') => {
    setBusy(true);
    setShareErr(null);
    try {
      await downloadOrShareReceipt(sale, pharmacy, mode);
    } catch (err) {
      setShareErr(err instanceof Error ? err.message : 'Could not export receipt');
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    setShareErr(null);
    try {
      await printReceiptDocument(sale, pharmacy);
    } catch (err) {
      setShareErr(err instanceof Error ? err.message : 'Could not open print dialog');
    }
  };

  return (
    <Modal open={Boolean(sale)} onClose={onClose} title="Sale Receipt" subtitle={sale.receiptNumber} maxWidth="sm">
      <div className="space-y-4">
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Sale saved locally and queued for cloud sync.</span>
        </div>

        {shareErr && (
          <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs no-print">
            {shareErr}
          </div>
        )}

        <div className="border border-[#E4E7E5] rounded-xl p-4 bg-white text-[#11181C] space-y-3">
          <div className="text-center border-b border-dashed border-[#D4D9D6] pb-4">
            {pharmacy?.logoData && (
              <img
                src={pharmacy.logoData}
                alt={pharmacy.name}
                className="h-12 w-auto mx-auto mb-2 object-contain rounded"
              />
            )}
            <h3 className="text-base font-bold tracking-tight">{pharmacy?.name || 'Pharmacy'}</h3>
            {pharmacy?.tagline && <p className="text-xs text-[#5B6561]">{pharmacy.tagline}</p>}
            <div className="text-[11px] text-[#5B6561] mt-1.5 space-y-0.5">
              {pharmacy?.address && <p>{pharmacy.address}</p>}
              {pharmacy?.phone && <p>Tel: {pharmacy.phone}</p>}
              {pharmacy?.licenseNumber && <p>License: {pharmacy.licenseNumber}</p>}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-y-1 text-xs text-[#5B6561]">
            <span>Receipt No</span>
            <span className="text-right font-mono-num font-medium text-[#11181C]">{sale.receiptNumber}</span>
            <span>Date</span>
            <span className="text-right text-[#11181C]">{formatDateTime(sale.soldAt)}</span>
            <span>Payment</span>
            <span className="text-right text-[#11181C]">{sale.paymentMethod}</span>
            {sale.customerName && (
              <>
                <span>Customer</span>
                <span className="text-right text-[#11181C]">{sale.customerName}</span>
              </>
            )}
            <span>Served by</span>
            <span className="text-right text-[#11181C]">{sale.cashierName || 'Counter'}</span>
          </div>

          <div className="border-t border-b border-dashed border-[#D4D9D6] py-3 space-y-2">
            {sale.items.map((item, idx) => {
              const qtyLabel = Number.isInteger(item.quantity)
                ? String(item.quantity)
                : item.quantity.toFixed(2).replace(/\.?0+$/, '');
              return (
                <div key={`${item.productId}-${idx}`} className="flex items-start justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-[#11181C]">{item.productName}</p>
                    <p className="text-[#5B6561] font-mono-num">
                      {item.note ? item.note : `${qtyLabel} x ${formatMoney(item.unitPrice, currency)}`}
                    </p>
                  </div>
                  <span className="font-mono-num font-medium text-[#11181C] shrink-0">
                    {formatMoney(item.lineTotal, currency)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-[#5B6561]">
              <span>Subtotal</span>
              <span className="font-mono-num">{formatMoney(sale.subtotal, currency)}</span>
            </div>
            {sale.discount > 0 && (
              <div className="flex justify-between text-[#5B6561]">
                <span>Discount</span>
                <span className="font-mono-num">-{formatMoney(sale.discount, currency)}</span>
              </div>
            )}
            {sale.tax > 0 && (
              <div className="flex justify-between text-[#5B6561]">
                <span>Tax</span>
                <span className="font-mono-num">{formatMoney(sale.tax, currency)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold text-[#11181C] pt-1.5 border-t border-[#ECEFEE]">
              <span>Total Paid</span>
              <span className="font-mono-num">{formatMoney(sale.total, currency)}</span>
            </div>
          </div>

          {pharmacy?.receiptFooter && (
            <p className="text-center text-[11px] text-[#5B6561] pt-2 border-t border-dashed border-[#D4D9D6]">
              {pharmacy.receiptFooter}
            </p>
          )}
        </div>

        <div className="sticky -bottom-5 -mx-5 px-5 py-3 bg-white border-t border-[#ECEFEE] flex flex-wrap items-center justify-end gap-2 no-print">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleAction('download')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#11181C] hover:bg-[#F7F8F7] transition-colors disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {busy ? 'Saving...' : 'Download'}
          </button>
          {isNative && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleAction('share')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#11181C] hover:bg-[#F7F8F7] transition-colors disabled:opacity-50"
            >
              <Share2 className="w-4 h-4" />
              Share
            </button>
          )}
          <button
            type="button"
            onClick={() => void handlePrint()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium border border-[#E4E7E5] rounded-lg text-[#11181C] hover:bg-[#F7F8F7] transition-colors"
          >
            <Printer className="w-4 h-4" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-white bg-brand rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
