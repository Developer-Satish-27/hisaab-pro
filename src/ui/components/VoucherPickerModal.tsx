import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { VOUCHER_ROUTES } from '../navigation/routes';

interface VoucherPickerModalProps {
  open: boolean;
  onClose: () => void;
}

export function VoucherPickerModal({ open, onClose }: VoucherPickerModalProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="voucher-picker-title"
        data-testid="voucher-picker-modal"
      >
        <div className="modal-header">
          <div>
            <h2 id="voucher-picker-title" className="modal-title">
              {t('voucherPicker.title')}
            </h2>
            <p className="modal-subtitle">{t('voucherPicker.subtitle')}</p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={t('voucherPicker.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="card-grid">
          {VOUCHER_ROUTES.map((v) => (
            <button
              key={v.slug}
              type="button"
              className="quick-tile"
              onClick={() => {
                onClose();
                void navigate(v.path);
              }}
            >
              <span>{t(v.labelKey)}</span>
              <kbd className="kbd-badge">{v.defaultKey}</kbd>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
