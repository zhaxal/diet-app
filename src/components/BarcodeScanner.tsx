import { useEffect, useRef, useState } from "react";
import { useSnackbar } from "notistack";

interface BarcodeScannerProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39"] as const;

export function isBarcodeScanningSupported(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(navigator.mediaDevices?.getUserMedia);
}

export default function BarcodeScanner({ open, onClose, onDetected }: BarcodeScannerProps) {
  const { enqueueSnackbar } = useSnackbar();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const detectedOnce = useRef(false);

  useEffect(() => {
    if (!open) return;
    detectedOnce.current = false;
    setCameraError(null);

    let active = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera access is not available in this browser.");
        return;
      }

      try {
        const BD =
          typeof (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector === "function"
            ? (window as unknown as { BarcodeDetector: new (opts: { formats: readonly string[] }) => { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector
            : (await import("barcode-detector/pure")).BarcodeDetector;

        const detector = new BD({ formats: [...FORMATS] });

        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }

        const scanFrame = async () => {
          if (!active || detectedOnce.current) return;
          const v = videoRef.current;
          if (v && v.readyState >= 2) {
            try {
              const hits = await detector.detect(v);
              const raw = hits.find((h) => h.rawValue && /^\d{6,14}$/.test(h.rawValue))?.rawValue;
              if (raw && !detectedOnce.current) {
                detectedOnce.current = true;
                if (typeof navigator.vibrate === "function") navigator.vibrate(100);
                onDetected(raw);
                onClose();
                return;
              }
            } catch {
              // Frame decode error ignored
            }
          }
          timer = setTimeout(scanFrame, 120);
        };

        timer = setTimeout(scanFrame, 250);
      } catch {
        setCameraError("Could not start camera. Upload a photo or enter the digits manually.");
      }
    }

    start();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onClose, onDetected]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const BD =
        typeof (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector === "function"
          ? (window as unknown as { BarcodeDetector: new (opts: { formats: readonly string[] }) => { detect: (src: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>> } }).BarcodeDetector
          : (await import("barcode-detector/pure")).BarcodeDetector;
      const detector = new BD({ formats: [...FORMATS] });
      const bmp = await createImageBitmap(file);
      const hits = await detector.detect(bmp);
      const raw = hits.find((h) => h.rawValue && /^\d{6,14}$/.test(h.rawValue))?.rawValue;
      if (raw) {
        onDetected(raw);
        onClose();
      } else {
        enqueueSnackbar("No barcode found in photo", { variant: "warning" });
      }
    } catch {
      enqueueSnackbar("Failed to scan image", { variant: "error" });
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!/^\d{6,14}$/.test(cleaned)) {
      enqueueSnackbar("Enter 6 to 14 barcode digits", { variant: "warning" });
      return;
    }
    onDetected(cleaned);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Scan a barcode"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3"
    >
      <div className="panel w-full max-w-md p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider">Scan a barcode</h2>
          <button type="button" onClick={onClose} className="btn btn-ghost px-2 py-1">
            Close
          </button>
        </div>

        {!cameraError ? (
          <div className="relative overflow-hidden rounded border border-line bg-black aspect-[4/3]">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            <div className="pointer-events-none absolute inset-8 border border-accent/70 rounded" />
          </div>
        ) : (
          <div className="panel bg-panel-2 p-3 text-xs text-ink-dim">{cameraError}</div>
        )}

        <div className="flex items-center justify-between gap-2">
          <label className="btn btn-ghost cursor-pointer">
            Upload photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoUpload}
              className="sr-only"
            />
          </label>
          <span className="text-2xs text-ink-faint">EAN-13 / EAN-8 / UPC</span>
        </div>

        <form onSubmit={handleManualSubmit} className="flex gap-2 pt-2 border-t border-line-soft">
          <input
            type="text"
            inputMode="numeric"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Or enter barcode digits..."
            className="field num flex-1"
          />
          <button type="submit" className="btn btn-primary">
            Lookup
          </button>
        </form>
      </div>
    </div>
  );
}
