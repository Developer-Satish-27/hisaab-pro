import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, BookOpen, Download, Play, WifiOff } from 'lucide-react';
import { MANUAL_SECTIONS, VIDEO_CHAPTERS } from './manualContent';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface SimpleManualPageProps {
  readonly onBack: () => void;
}

export function SimpleManualPage({ onBack }: SimpleManualPageProps) {
  const { t, i18n } = useTranslation();
  const isHi = i18n.language === 'hi';
  const baseUrl = import.meta.env.BASE_URL;
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [videoFailed, setVideoFailed] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setVideoFailed(false);
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const jumpToChapter = (startSec: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = startSec;
    void el.play().catch(() => {
      // Ignore autoplay blocks when user has not interacted with media yet
    });
  };

  const handleDownloadPdfManual = async () => {
    setDownloadingPdf(true);
    try {
      const { generateDevanagariPdfBytes, triggerBlobDownload } = await import('./pdfExport');
      const bytes = await generateDevanagariPdfBytes({
        title: isHi ? 'HisaabPro — आसान मोड उपयोग गाइड' : 'HisaabPro — Aasaan Mode User Manual',
        subtitle: isHi
          ? 'सरल हिन्दी स्टेप-बाय-स्टेप दुकान हिसाब गाइड (ऑफ़लाइन तैयार)'
          : 'Step-by-step plain language shopkeeper guide',
        sections: MANUAL_SECTIONS.map((sec) => ({
          heading: isHi ? sec.titleHi : sec.titleEn,
          paragraphs: [
            isHi ? sec.summaryHi : sec.summaryEn,
            ...(isHi ? sec.stepsHi : sec.stepsEn).map((s, idx) => `${String(idx + 1)}. ${s}`),
          ],
        })),
      });
      triggerBlobDownload(bytes, 'hisaabpro-aasaan-manual.pdf', 'application/pdf');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="space-y-4" data-testid="simple-manual-view">
      <Card className="border-border shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="min-h-[44px] min-w-[44px]"
              onClick={onBack}
              aria-label={t('simple.backToHome')}
            >
              <ArrowLeft className="size-5" aria-hidden="true" />
            </Button>
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BookOpen className="size-5 text-primary" aria-hidden="true" />
                {isHi ? 'कैसे उपयोग करें (आसान गाइड)' : 'How to Use HisaabPro (Aasaan Guide)'}
              </CardTitle>
              <CardDescription>
                {isHi
                  ? 'वीडियो ट्यूटोरियल और स्टेप-बाय-स्टेप हिन्दी मैनुअल'
                  : 'Hindi video guide & offline step-by-step manual'}
              </CardDescription>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            disabled={downloadingPdf}
            onClick={() => {
              void handleDownloadPdfManual();
            }}
            data-testid="simple-manual-download-pdf"
          >
            <Download className="mr-1.5 size-4" aria-hidden="true" />
            {isHi ? 'मैनुअल PDF डाउनलोड करें' : 'Download Manual PDF'}
          </Button>
        </CardHeader>
      </Card>

      {/* Video Player Section (NOT precached by Service Worker) */}
      <Card className="border-border shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Play className="size-4 text-primary" aria-hidden="true" />
            {isHi ? 'हिन्दी वीडियो गाइड (4–6 मिनट)' : 'Hindi Video Walkthrough (4–6 min)'}
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-3">
          {!isOnline || videoFailed ? (
            <div
              className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-50 p-4 text-sm text-amber-900 dark:bg-amber-950/30 dark:text-amber-200"
              role="status"
              data-testid="simple-manual-offline-video-msg"
            >
              <WifiOff className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
              <span>{t('simple.manualOfflineVideo')}</span>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-black">
              <video
                ref={videoRef}
                controls
                preload="metadata"
                playsInline
                poster={`${baseUrl}media/guide-poster.png`}
                className="mx-auto aspect-video max-h-[380px] w-full object-contain"
                onError={() => {
                  setVideoFailed(true);
                }}
                data-testid="simple-manual-video"
              >
                <source src={`${baseUrl}media/hisaabpro-aasaan-guide-hi.mp4`} type="video/mp4" />
                <source src={`${baseUrl}media/hisaabpro-aasaan-guide-hi.webm`} type="video/webm" />
                <track
                  kind="subtitles"
                  srcLang="hi"
                  label="हिन्दी"
                  src={`${baseUrl}media/hisaabpro-aasaan-guide-hi.vtt`}
                  default
                />
              </video>
            </div>
          )}

          {/* Chapter buttons */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-muted-foreground">
              {isHi ? 'सीधे विषय पर जाएं (Chapters):' : 'Jump to chapter:'}
            </p>
            <div className="flex flex-wrap gap-2">
              {VIDEO_CHAPTERS.map((ch) => (
                <Button
                  key={ch.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="min-h-[40px] text-xs"
                  onClick={() => {
                    jumpToChapter(ch.startSec);
                  }}
                >
                  <span className="mr-1 font-mono text-primary">{ch.timeLabel}</span>
                  <span>{isHi ? ch.titleHi : ch.titleEn}</span>
                </Button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Step-by-Step Illustrated Manual (works 100% offline) */}
      <div className="space-y-3">
        {MANUAL_SECTIONS.map((sec) => (
          <Card key={sec.id} className="border-border shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">{isHi ? sec.titleHi : sec.titleEn}</CardTitle>
              <CardDescription>{isHi ? sec.summaryHi : sec.summaryEn}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {sec.screenshotPath && (
                <div className="overflow-hidden rounded-xl border border-border bg-muted/30 p-2">
                  <img
                    src={`${baseUrl}${sec.screenshotPath}`}
                    alt={isHi ? sec.titleHi : sec.titleEn}
                    loading="lazy"
                    className="mx-auto max-h-[300px] w-auto rounded-lg object-contain shadow-sm"
                  />
                </div>
              )}
              <ol className="list-decimal space-y-1.5 pl-5 text-sm text-foreground">
                {(isHi ? sec.stepsHi : sec.stepsEn).map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
