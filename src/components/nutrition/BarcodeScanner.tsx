"use client";

import { useEffect, useRef } from "react";

type Detector = { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (opts: { formats: string[] }) => Detector;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
/** The in-page reader's wasm, served from public/ (never a CDN). Rename it when zxing-wasm is upgraded. */
const ZXING_WASM = "/zxing/zxing_reader-3.1.6.wasm";

function detectorCtor(): DetectorCtor | null {
  if (typeof window === "undefined") return null;
  return ((window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector ?? null);
}

/**
 * Camera scanning needs only a camera: the browser's own BarcodeDetector where there is one (Chrome on Mac and
 * Android), otherwise an in-page reader (zxing-wasm), e.g. on iPhone, where every browser lacks BarcodeDetector.
 * The camera needs https (or localhost).
 */
export function barcodeScanSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof WebAssembly !== "undefined";
}

/** Reads barcodes from the video: the browser's detector, or the in-page reader loaded on first use. */
async function makeReader(): Promise<(video: HTMLVideoElement) => Promise<string[]>> {
  const Ctor = detectorCtor();
  if (Ctor) {
    const detector = new Ctor({ formats: FORMATS });
    return async (video) => (await detector.detect(video)).map((b) => b.rawValue);
  }
  const zxing = await import("zxing-wasm/reader");
  await zxing.prepareZXingModule({
    overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM : prefix + path) },
    fireImmediately: true,
  });
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("no canvas");
  return async (video) => {
    if (!video.videoWidth) return [];
    // A smaller frame reads faster and is plenty for a product barcode.
    const scale = Math.min(1, 960 / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const found = await zxing.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
      formats: ["EAN-13", "EAN-8", "UPC-A", "UPC-E"],
      tryHarder: true,
      maxNumberOfSymbols: 1,
    });
    return found.filter((b) => b.isValid).map((b) => b.text);
  };
}

/** Live camera view that reports the first product barcode it reads. Nothing leaves the device. */
export function BarcodeScanner({ onCode, onError }: { onCode: (code: string) => void; onError: (message: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onCode, onError });
  cb.current = { onCode, onError };

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let read: ((video: HTMLVideoElement) => Promise<string[]>) | null = null;

    const tick = async () => {
      if (stopped || !videoRef.current || !read) return;
      try {
        const found = await read(videoRef.current);
        const code = found.find((v) => /^\d{8,14}$/.test(v));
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
        try {
          read = await makeReader();
        } catch {
          if (!stopped) cb.current.onError("Scanning couldn't start in this browser. Type the barcode instead.");
          return;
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
