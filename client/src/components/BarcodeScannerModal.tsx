import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, ScanBarcode, AlertCircle } from 'lucide-react';
import { Modal } from './Modal';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
  title?: string;
}

export function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = 'Scan Medicine Barcode',
}: BarcodeScannerModalProps) {
  const uniqueId = useId().replace(/:/g, '');
  const regionId = `barcode-reader-${uniqueId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [cameraReady, setCameraReady] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCameraError(null);
    setCameraReady(false);

    const startCamera = async () => {
      try {
        const scanner = new Html5Qrcode(regionId);
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 250, height: 140 } },
          (decodedText) => {
            if (cancelled) return;
            const cleaned = decodedText.trim();
            if (cleaned) {
              onDetected(cleaned);
              onClose();
            }
          },
          () => {
            // ignore frame scan misses
          }
        );
        if (!cancelled) setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Camera access is unavailable on this device or browser. You can still type or use a USB/Bluetooth barcode scanner below.'
          );
        }
      }
    };

    const timer = window.setTimeout(() => {
      void startCamera();
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const current = scannerRef.current;
      scannerRef.current = null;
      if (current) {
        current
          .stop()
          .then(() => current.clear())
          .catch(() => {});
      }
    };
  }, [open, regionId, onDetected, onClose]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onDetected(cleaned);
    setManualCode('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      subtitle="Point the rear camera at the medicine box barcode, or use a handheld scanner."
      maxWidth="md"
    >
      <div className="space-y-4">
        <div className="relative rounded-xl overflow-hidden bg-[#11181C] border border-[#E4E7E5] min-h-[220px] flex items-center justify-center">
          <div id={regionId} className="w-full" />
          {!cameraReady && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white/80 text-xs gap-2">
              <Camera className="w-6 h-6 animate-pulse" />
              <span>Starting camera...</span>
            </div>
          )}
          {cameraError && (
            <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center bg-[#F7F8F7]">
              <AlertCircle className="w-7 h-7 text-amber-600 mb-2" />
              <p className="text-xs text-[#5B6561] max-w-xs leading-relaxed">{cameraError}</p>
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-[#5B6561]">
            <Keyboard className="w-3.5 h-3.5" />
            Manual or USB / Bluetooth scanner entry
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Scan or type barcode (e.g. 8901234500011)"
              autoFocus
              className="flex-1 px-3 py-2 text-sm font-mono-num bg-[#F7F8F7] border border-[#E4E7E5] rounded-lg focus:outline-none focus:bg-white focus:border-brand"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-brand rounded-lg transition-colors"
            >
              <ScanBarcode className="w-4 h-4" />
              Use Code
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
