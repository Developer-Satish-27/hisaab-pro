import { Suspense, lazy, useEffect, useState } from 'react';
import { BookOpenCheck, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';

const HeroLedgerCanvas = lazy(() => import('./HeroLedgerCanvas'));

function canUseInteractive3DCanvas(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia !== 'function') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  if (!window.matchMedia('(min-width: 768px)').matches) return false;

  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return false;
  if (typeof navigator.hardwareConcurrency === 'number' && navigator.hardwareConcurrency < 4) {
    return false;
  }

  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') ?? testCanvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

function FloatingSpinningBook() {
  const { t } = useTranslation();

  return (
    <div className="bahi-book-stage mx-auto flex flex-col items-center justify-center py-2">
      <div className="bahi-book-orbit" aria-hidden="true">
        <div className="bahi-book-3d">
          {/* Front Emerald Cover */}
          <div className="bahi-face bahi-front">
            <div className="bahi-spine-strip" />
            <div className="bahi-front-inner">
              <Badge
                variant="outline"
                className="font-handwriting border-amber-300/60 bg-amber-400/15 px-2 py-0.5 text-[0.68rem] text-amber-100"
              >
                <BookOpenCheck className="mr-1 size-3" aria-hidden="true" />
                {t('routes.gateway.heroKicker')}
              </Badge>
              <div className="bahi-gold-plaquette">
                <div className="bahi-plaquette-title">{t('routes.gateway.heroCardTitle')}</div>
                <div className="bahi-plaquette-sub">₹ • GST • 28 Groups</div>
              </div>
              <div className="bahi-medallion">₹</div>
            </div>
            <div className="bahi-ribbon" />
          </div>

          {/* Back Hardcover */}
          <div className="bahi-face bahi-back">
            <div className="bahi-back-inner">
              <ShieldCheck className="size-7 text-amber-300" aria-hidden="true" />
              <span className="mt-1 text-center text-[0.72rem] font-semibold text-emerald-50">
                {t('routes.gateway.heroCardSubtitle')}
              </span>
            </div>
          </div>

          {/* Left Gold Spine */}
          <div className="bahi-face bahi-spine">
            <span className="bahi-spine-rib" />
            <span className="bahi-spine-rib" />
            <span className="bahi-spine-rib" />
            <span className="bahi-spine-rib" />
          </div>

          {/* Right Cream Pages Edge */}
          <div className="bahi-face bahi-pages" />
        </div>
      </div>
      <div className="bahi-floor-shadow" aria-hidden="true" />
    </div>
  );
}

export function GatewayHeroVisual() {
  const [useWebGL, setUseWebGL] = useState(false);

  useEffect(() => {
    setUseWebGL(canUseInteractive3DCanvas());
  }, []);

  if (!useWebGL) {
    return (
      <div
        className="mx-auto flex w-full max-w-[260px] shrink-0 justify-center md:mx-0"
        data-testid="hero-fallback-card"
      >
        <FloatingSpinningBook />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[260px] shrink-0 md:mx-0" data-testid="hero-3d-wrapper">
      <Suspense fallback={<FloatingSpinningBook />}>
        <HeroLedgerCanvas />
      </Suspense>
    </div>
  );
}
