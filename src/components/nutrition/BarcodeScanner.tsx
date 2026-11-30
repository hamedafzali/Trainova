"use client";

import { useEffect, useRef } from "react";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

function detectorCtor(): DetectorCtor | null {
  if (typeof window === "undefined") return null;
  return ((window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector ?? null);
}

/** Camera barcode scanning needs the BarcodeDetector API (Chrome on Android, Safari 17+ on some devices). */
export function barcodeScanSupported(): boolean {
  return detectorCtor() !== null && typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
}

/** Live camera view that reports the first product barcode it reads. Nothing leaves the device. */
export function BarcodeScanner({ onCode, onError }: { onCode: (code: string) => void; onError: (message: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onError });
  cb.current = { onCode, onError };

  useEffect(() => {
    const Ctor = detectorCtor();
    if (!Ctor) {
      cb.current.onError("Scanning isn't supported in this browser. Type the barcode instead.");
      return;
    }
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const detector = new Ctor({ formats: FORMATS });

    const tick = async () => {
      if (stopped || !videoRef.current) return;
      try {
        const found = await detector.detect(videoRef.current);
        const code = found.map((b) => b.rawValue).find((v) => /^\d{8,14}$/.test(v));
        if (code) {
          stopped = true;
          cb.current.onCode(code);
          return;
        }
      } catch {
        // frame not ready yet
      }
      timer = setTimeout(tick, 250);
    };

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then(async (s) => {
        if (stopped) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          await videoRef.current.play().catch(() => {});
        }
        tick();
      })
      .catch(() => cb.current.onError("No camera access. Type the barcode instead."));

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="relative aspect-[4/3] overflow-hidden rounded-control bg-black">
        <video ref={videoRef} className="h-full w-full object-cover" playsInline muted aria-label="Camera preview" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-control border-2 border-accent/80" aria-hidden />
      </div>
      <p className="text-center text-sm text-muted">Hold the barcode inside the frame.</p>
    </div>
  );
}
