import { Suspense, lazy, useEffect, useState } from 'react';
import { BookOpenCheck, ShieldCheck, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CardBody, CardContainer, CardItem } from '@/components/ui/3d-card';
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

function StaticOrTiltLedgerCard() {
  const { t } = useTranslation();

  return (
    <CardContainer containerClassName="py-2 w-full" className="w-full max-w-[300px]">
      <CardBody className="h-auto w-full rounded-xl border border-border bg-card/95 p-4 shadow-md">
        <CardItem translateZ="30" className="flex w-full items-center justify-between gap-2">
          <Badge variant="secondary" className="font-handwriting text-xs">
            <BookOpenCheck className="mr-1 size-3.5" aria-hidden="true" />
            {t('routes.gateway.heroKicker')}
          </Badge>
          <Sparkles className="size-4 text-[var(--accent-gold)]" aria-hidden="true" />
        </CardItem>
        <CardItem translateZ="45" className="mt-3 text-base font-bold text-foreground">
          {t('routes.gateway.heroCardTitle')}
        </CardItem>
        <CardItem translateZ="35" className="mt-1 text-xs text-muted-foreground">
          {t('routes.gateway.heroCardSubtitle')}
        </CardItem>
        <CardItem
          translateZ="25"
          className="mt-3 flex w-full items-center gap-1.5 rounded-lg bg-secondary/80 px-2.5 py-2 text-xs font-medium text-foreground"
        >
          <ShieldCheck className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span className="truncate">{t('routes.gateway.heroHighlight')}</span>
        </CardItem>
      </CardBody>
    </CardContainer>
  );
}

export function GatewayHeroVisual() {
  const [useWebGL, setUseWebGL] = useState(false);

  useEffect(() => {
    setUseWebGL(canUseInteractive3DCanvas());
  }, []);

  if (!useWebGL) {
    return (
      <div className="w-full max-w-[300px] shrink-0" data-testid="hero-fallback-card">
        <StaticOrTiltLedgerCard />
      </div>
    );
  }

  return (
    <div className="w-full max-w-[260px] shrink-0" data-testid="hero-3d-wrapper">
      <Suspense fallback={<StaticOrTiltLedgerCard />}>
        <HeroLedgerCanvas />
      </Suspense>
    </div>
  );
}
