import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, FileText, ImageUp, QrCode, Sparkles, Trash2, Video, X } from 'lucide-react';
import {
  capturePurchaseBillFromImage,
  decodeQrFromImageData,
  parseCreditorBillQr,
  parseIndianBillText,
  type CapturedPurchaseBill,
} from './purchaseCapture';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface PurchaseCapturePanelProps {
  readonly companyGstin?: string;
  readonly photoDataUrl?: string;
  readonly onPhotoChanged: (nextDataUrl: string | undefined) => void;
  readonly onCaptured: (captured: CapturedPurchaseBill, photoDataUrl?: string) => void;
}

export function PurchaseCapturePanel({
  companyGstin,
  photoDataUrl,
  onPhotoChanged,
  onCaptured,
}: PurchaseCapturePanelProps) {
  const { i18n } = useTranslation();
  const isHi = i18n.language === 'hi';

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const qrImageInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [rawQrInput, setRawQrInput] = useState('');
  const [showTextAssist, setShowTextAssist] = useState(false);
  const [ocrTextInput, setOcrTextInput] = useState('');

  const stopCamera = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const formatCaptureSummary = (cap: CapturedPurchaseBill): string => {
    const parts: string[] = [];
    if (cap.supplierName) parts.push(cap.supplierName);
    if (cap.gstin) parts.push(`GSTIN: ${cap.gstin}`);
    if (cap.billNo) parts.push(`#${cap.billNo}`);
    if (cap.items.length > 0) {
      parts.push(
        isHi ? `${String(cap.items.length)} आइटम मिले` : `${String(cap.items.length)} item(s)`
      );
    }
    return parts.join(' • ');
  };

  const handleBillPhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const { photoDataUrl: nextUrl, captured } = await capturePurchaseBillFromImage(
        file,
        companyGstin
      );
      onPhotoChanged(nextUrl);
      if (captured) {
        onCaptured(captured, nextUrl);
        setStatusMsg(
          isHi
            ? `बिल फोटो से विवरण मिल गया: ${formatCaptureSummary(captured)}`
            : `Captured from bill photo: ${formatCaptureSummary(captured)}`
        );
      } else {
        setShowTextAssist(true);
        setStatusMsg(
          isHi
            ? 'बिल फोटो जुड़ गई है। यदि बिल में QR नहीं है, तो नीचे बिल टेक्स्ट पेस्ट करें या फ़ील्ड जांचकर सेव करें।'
            : 'Bill photo attached! If the photo has no QR, paste bill text below or verify fields directly.'
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleQrImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setErrorMsg(null);
    try {
      const { captured } = await capturePurchaseBillFromImage(file, companyGstin);
      if (captured) {
        onCaptured({ ...captured, source: 'qr' });
        setStatusMsg(
          isHi
            ? `QR स्कैन सफल: ${formatCaptureSummary(captured)}`
            : `QR Scanned: ${formatCaptureSummary(captured)}`
        );
        stopCamera();
        setQrModalOpen(false);
      } else {
        setErrorMsg(
          isHi
            ? 'इस छवि में कोई साफ़ QR कोड नहीं मिला। कृपया स्पष्ट QR फोटो चुनें या नीचे QR डेटा पेस्ट करें।'
            : 'No readable QR found in this image. Please try a clearer QR image or paste QR text below.'
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRawQr = () => {
    setErrorMsg(null);
    const parsed = parseCreditorBillQr(rawQrInput, companyGstin);
    if (!parsed) {
      setErrorMsg(
        isHi
          ? 'QR डेटा से बिल की जानकारी नहीं मिल सकी। GST e-Invoice, JSON, UPI या बिल विवरण जांचें।'
          : 'Could not read bill details from QR data. Supports GST e-Invoice QR, JSON, UPI, or delimited bill QR.'
      );
      return;
    }
    onCaptured(parsed);
    setStatusMsg(
      isHi
        ? `Creditor QR से भरा गया: ${formatCaptureSummary(parsed)}`
        : `Fetched from Creditor QR: ${formatCaptureSummary(parsed)}`
    );
    setRawQrInput('');
    stopCamera();
    setQrModalOpen(false);
  };

  const handleExtractFromText = () => {
    setErrorMsg(null);
    const parsed = parseIndianBillText(ocrTextInput, companyGstin);
    if (!parsed) {
      setErrorMsg(
        isHi
          ? 'टेक्स्ट से कोई बिल विवरण नहीं निकला। GSTIN, तारीख, बिल नं. और राशि शामिल करें।'
          : 'Could not extract fields from text. Include Supplier, GSTIN, Bill No, Date, or Item lines.'
      );
      return;
    }
    onCaptured(parsed, photoDataUrl);
    setStatusMsg(
      isHi
        ? `टेक्स्ट से विवरण मिल गया: ${formatCaptureSummary(parsed)}`
        : `Captured from text: ${formatCaptureSummary(parsed)}`
    );
  };

  const startCameraScan = async () => {
    setErrorMsg(null);
    const mediaDevices = (navigator as { mediaDevices?: MediaDevices }).mediaDevices;
    if (!mediaDevices || typeof mediaDevices.getUserMedia !== 'function') {
      setErrorMsg(
        isHi
          ? 'इस ब्राउज़र/डिवाइस में लाइव कैमरा उपलब्ध नहीं है — QR इमेज अपलोड करें या QR डेटा पेस्ट करें।'
          : 'Live camera unavailable in this browser — upload a QR image or paste QR data below.'
      );
      return;
    }

    try {
      const stream = await mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      }, 60);

      const canvas = document.createElement('canvas');
      timerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        void decodeQrFromImageData(imageData).then((decoded) => {
          if (!decoded) return;
          const parsed = parseCreditorBillQr(decoded, companyGstin);
          if (parsed) {
            onCaptured(parsed);
            setStatusMsg(
              isHi
                ? `लाइव QR स्कैन सफल: ${formatCaptureSummary(parsed)}`
                : `Live QR Scanned: ${formatCaptureSummary(parsed)}`
            );
            stopCamera();
            setQrModalOpen(false);
          }
        });
      }, 350);
    } catch {
      stopCamera();
      setErrorMsg(
        isHi
          ? 'कैमरा अनुमति नहीं मिली — आप QR फोटो अपलोड या QR डेटा पेस्ट करके भी डिटेल ला सकते हैं।'
          : 'Camera permission denied — upload a QR screenshot or paste QR payload below.'
      );
    }
  };

  return (
    <div
      className="space-y-3 rounded-xl border border-emerald-600/30 bg-emerald-50/40 p-3 dark:bg-emerald-950/20"
      data-testid="purchase-capture-panel"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
          <span className="text-xs font-bold text-foreground">
            {isHi
              ? 'खरीद बिल फोटो अपलोड & सप्लायर QR स्कैन'
              : 'Smart Purchase Capture (Bill Photo & Creditor QR)'}
          </span>
        </div>

        <button
          type="button"
          className="text-[11px] font-semibold text-primary underline"
          onClick={() => {
            setShowTextAssist((v) => !v);
          }}
        >
          {showTextAssist
            ? isHi
              ? 'टेक्स्ट बॉक्स छिपाएँ'
              : 'Hide Text Extractor'
            : isHi
              ? 'बिल टेक्स्ट / OCR पेस्ट करें'
              : 'Paste Bill Text / OCR'}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            void handleBillPhotoChange(e);
          }}
          data-testid="purchase-photo-input"
        />

        <Button
          type="button"
          variant="outline"
          className="min-h-[44px] flex-1 bg-card text-xs font-semibold sm:flex-initial"
          disabled={busy}
          onClick={() => {
            photoInputRef.current?.click();
          }}
          data-testid="purchase-photo-btn"
        >
          <ImageUp className="mr-1.5 size-4 text-emerald-700" aria-hidden="true" />
          {busy
            ? isHi
              ? 'फोटो पढ़ी जा रही है...'
              : 'Reading Photo...'
            : isHi
              ? 'बिल फोटो अपलोड करें'
              : 'Upload / Capture Bill Photo'}
        </Button>

        <Button
          type="button"
          variant="default"
          className="min-h-[44px] flex-1 text-xs font-semibold sm:flex-initial"
          disabled={busy}
          onClick={() => {
            setErrorMsg(null);
            setQrModalOpen(true);
          }}
          data-testid="purchase-qr-scan-btn"
        >
          <QrCode className="mr-1.5 size-4" aria-hidden="true" />
          {isHi ? 'Creditor QR स्कैन करें' : 'Scan Creditor QR'}
        </Button>
      </div>

      {photoDataUrl && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-2">
          <img
            src={photoDataUrl}
            alt="Uploaded purchase bill preview"
            className="h-16 w-16 rounded border border-border object-cover"
            data-testid="purchase-photo-preview"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold">
              {isHi ? 'अपलोड की गई बिल कॉपी संलग्न है' : 'Attached Supplier Bill Photo'}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {isHi
                ? 'यह फोटो बिल रिकॉर्ड के साथ सुरक्षित रहेगी।'
                : 'Stored securely with this purchase bill.'}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-[40px] text-destructive"
            onClick={() => {
              onPhotoChanged(undefined);
            }}
          >
            <Trash2 className="mr-1 size-3.5" aria-hidden="true" />
            {isHi ? 'हटाएँ' : 'Remove'}
          </Button>
        </div>
      )}

      {showTextAssist && (
        <div className="space-y-2 rounded-lg border border-border bg-card p-2.5">
          <label className="flex items-center gap-1.5 text-[11px] font-semibold">
            <FileText className="size-3.5 text-primary" aria-hidden="true" />
            <span>
              {isHi
                ? 'बिल का कॉपी किया हुआ टेक्स्ट / व्हाट्सएप बिल यहाँ डालें:'
                : 'Paste copied Bill Text / WhatsApp / OCR output:'}
            </span>
          </label>
          <textarea
            value={ocrTextInput}
            onChange={(e) => {
              setOcrTextInput(e.target.value);
            }}
            rows={3}
            placeholder={
              'Supplier Traders\nGSTIN: 27AAACP1234A1Z5\nInvoice No: INV-101\nDate: 30/12/2026\nLED Bulb 10 pcs @ 95 18%'
            }
            className="w-full rounded-md border border-input bg-background p-2 text-xs"
            data-testid="purchase-ocr-text-input"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="min-h-[38px]"
            onClick={handleExtractFromText}
            data-testid="purchase-extract-text-btn"
          >
            {isHi ? 'टेक्स्ट से विवरण भरें' : 'Extract Bill Details'}
          </Button>
        </div>
      )}

      {statusMsg && (
        <p
          className="rounded-md bg-emerald-100/80 px-2.5 py-1.5 text-xs font-medium text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200"
          data-testid="purchase-capture-status"
        >
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p
          className="rounded-md bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive"
          data-testid="purchase-capture-error"
        >
          {errorMsg}
        </p>
      )}

      {/* Creditor QR Scanner Modal (Camera + QR Image Upload + Raw QR Payload) */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-3"
          role="dialog"
          aria-modal="true"
          data-testid="purchase-qr-modal"
        >
          <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold">
                <QrCode className="size-4 text-primary" aria-hidden="true" />
                <span>{isHi ? 'Creditor Bill QR स्कैन करें' : 'Scan Creditor Bill QR'}</span>
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  stopCamera();
                  setQrModalOpen(false);
                }}
                aria-label="Close QR Scanner"
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              {!cameraActive ? (
                <Button
                  type="button"
                  className="min-h-[44px] flex-1 text-xs"
                  onClick={() => {
                    void startCameraScan();
                  }}
                  data-testid="purchase-qr-camera-btn"
                >
                  <Video className="mr-1.5 size-4" aria-hidden="true" />
                  {isHi ? 'कैमरा शुरू करें' : 'Start Live Camera'}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="destructive"
                  className="min-h-[44px] flex-1 text-xs"
                  onClick={stopCamera}
                >
                  <Camera className="mr-1.5 size-4" aria-hidden="true" />
                  {isHi ? 'कैमरा बंद करें' : 'Stop Camera'}
                </Button>
              )}

              <input
                ref={qrImageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void handleQrImageUpload(e);
                }}
                data-testid="purchase-qr-image-input"
              />
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] flex-1 text-xs"
                onClick={() => {
                  qrImageInputRef.current?.click();
                }}
              >
                <ImageUp className="mr-1.5 size-4" aria-hidden="true" />
                {isHi ? 'QR फोटो चुनें' : 'Upload QR Image'}
              </Button>
            </div>

            {cameraActive && (
              <div className="overflow-hidden rounded-lg border border-border bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="aspect-video w-full object-cover"
                />
              </div>
            )}

            <div className="space-y-2 border-t border-border pt-2">
              <label className="block text-[11px] font-semibold text-muted-foreground">
                {isHi
                  ? 'या GST e-Invoice / UPI / Bill QR डेटा यहाँ पेस्ट करें:'
                  : 'Or paste / test GST e-Invoice / JSON / UPI QR data:'}
              </label>
              <Input
                value={rawQrInput}
                onChange={(e) => {
                  setRawQrInput(e.target.value);
                }}
                placeholder='{"supplierName":"Metro Traders","billNo":"M-12",...}'
                className="h-11 font-mono text-xs"
                data-testid="purchase-qr-raw-input"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    stopCamera();
                    setQrModalOpen(false);
                  }}
                >
                  {isHi ? 'रद्द करें' : 'Cancel'}
                </Button>
                <Button
                  type="button"
                  className="min-h-[44px]"
                  disabled={!rawQrInput.trim()}
                  onClick={handleApplyRawQr}
                  data-testid="purchase-qr-apply-btn"
                >
                  {isHi ? 'विवरण भरें' : 'Fetch Bill Details'}
                </Button>
              </div>
            </div>

            {errorMsg && <p className="text-xs text-destructive">{errorMsg}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
