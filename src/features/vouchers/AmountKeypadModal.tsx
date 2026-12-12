import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Delete, X } from 'lucide-react';

interface AmountKeypadModalProps {
  open: boolean;
  initialValue: string;
  onApply: (amountText: string) => void;
  onClose: () => void;
}

const KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0'] as const;

export function AmountKeypadModal({
  open,
  initialValue,
  onApply,
  onClose,
}: AmountKeypadModalProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState(
    initialValue === '0' || initialValue === '0.00' ? '' : initialValue
  );

  if (!open) return null;

  const pressDigit = (key: string) => {
    if (key === '.' && value.includes('.')) return;
    if (key === '.') {
      setValue((prev) => (prev === '' ? '0.' : `${prev}.`));
      return;
    }
    const dotIdx = value.indexOf('.');
    if (dotIdx !== -1 && value.length - dotIdx > 2) return;
    setValue((prev) => `${prev}${key}`);
  };

  return (
    <div
      className="modal-backdrop bottom-sheet-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="modal-panel bottom-sheet-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="keypad-title"
        data-testid="amount-keypad-modal"
      >
        <div className="modal-header">
          <h2 id="keypad-title" className="modal-title">
            {t('vouchers.mobile.keypadTitle')}
          </h2>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label={t('shortcuts.close')}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="keypad-display" data-testid="keypad-display">
          ₹ {value || '0.00'}
        </div>

        <div className="keypad-grid">
          {KEYS.map((k) => (
            <button
              key={k}
              type="button"
              className="keypad-btn"
              onClick={() => {
                pressDigit(k);
              }}
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            className="keypad-btn"
            aria-label="Backspace"
            onClick={() => {
              setValue((prev) => prev.slice(0, -1));
            }}
          >
            <Delete size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-actions" style={{ marginTop: 12 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              setValue('');
            }}
          >
            {t('vouchers.mobile.keypadClear')}
          </button>
          <button
            type="button"
            className="icon-btn is-primary"
            onClick={() => {
              onApply(value || '0');
              onClose();
            }}
            data-testid="keypad-done-btn"
          >
            {t('vouchers.mobile.keypadDone')}
          </button>
        </div>
      </div>
    </div>
  );
}
