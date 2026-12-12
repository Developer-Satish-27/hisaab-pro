export interface PurchaseConfig {
  readonly planName: string;
  readonly priceInr: number;
  readonly upiId: string;
  readonly upiPayeeName: string;
  readonly whatsappNumber: string;
  readonly whatsappMessage: string;
  readonly websiteUrl: string;
  readonly supportEmail: string;
}

/**
 * Config-driven purchase instructions shown on Upgrade screen (no online payment gateway).
 * Owner can update UPI / WhatsApp / Website details here or via VITE_* env overrides before build.
 */
export const LIFETIME_PURCHASE_CONFIG: PurchaseConfig = {
  planName: 'HisaabPro Lifetime Membership',
  priceInr: Number(import.meta.env.VITE_LIFETIME_PRICE_INR ?? 1499) || 1499,
  upiId: (import.meta.env.VITE_PURCHASE_UPI_ID as string | undefined)?.trim() || 'hisaabpro@upi',
  upiPayeeName:
    (import.meta.env.VITE_PURCHASE_UPI_NAME as string | undefined)?.trim() || 'HisaabPro',
  whatsappNumber:
    (import.meta.env.VITE_PURCHASE_WHATSAPP as string | undefined)?.trim() || '919999999999',
  whatsappMessage:
    'Namaste! Mujhe HisaabPro Lifetime License chahiye (Unlimited Ledgers). Please share details.',
  websiteUrl:
    (import.meta.env.VITE_PURCHASE_WEBSITE as string | undefined)?.trim() ||
    'https://hisaabpro.example.com/upgrade',
  supportEmail:
    (import.meta.env.VITE_PURCHASE_EMAIL as string | undefined)?.trim() ||
    'support@hisaabpro.example.com',
};

export function buildUpiPaymentLink(cfg: PurchaseConfig = LIFETIME_PURCHASE_CONFIG): string {
  const params = new URLSearchParams({
    pa: cfg.upiId,
    pn: cfg.upiPayeeName,
    am: String(cfg.priceInr),
    cu: 'INR',
    tn: 'HisaabPro Lifetime License',
  });
  return `upi://pay?${params.toString()}`;
}

export function buildWhatsAppPurchaseLink(cfg: PurchaseConfig = LIFETIME_PURCHASE_CONFIG): string {
  const digits = cfg.whatsappNumber.replace(/\D/g, '');
  const encoded = encodeURIComponent(cfg.whatsappMessage);
  return `https://wa.me/${digits}?text=${encoded}`;
}
