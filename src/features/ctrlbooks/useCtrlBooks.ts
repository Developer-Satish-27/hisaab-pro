import { createContext, useContext } from 'react';
import type {
  CtrlBillKind,
  CtrlBillRecord,
  LedgerRecord,
  StockItemRecord,
} from '../../accounting/types';
import type { CtrlBooksSnapshot } from '../../data/repositories/ctrlbooksRepository';

export type CtrlModalState =
  | { readonly type: 'none' }
  | { readonly type: 'bill'; readonly kind: CtrlBillKind; readonly bill?: CtrlBillRecord }
  | { readonly type: 'party'; readonly party?: LedgerRecord }
  | { readonly type: 'item'; readonly item?: StockItemRecord }
  | { readonly type: 'team' }
  | { readonly type: 'preview'; readonly bill: CtrlBillRecord };

export interface CtrlBooksContextValue {
  readonly snapshot: CtrlBooksSnapshot | null;
  readonly loading: boolean;
  readonly modal: CtrlModalState;
  readonly refresh: () => Promise<void>;
  readonly closeModal: () => void;
  readonly openBillModal: (kind: CtrlBillKind, bill?: CtrlBillRecord) => void;
  readonly openPartyModal: (party?: LedgerRecord) => void;
  readonly openItemModal: (item?: StockItemRecord) => void;
  readonly openTeamModal: () => void;
  readonly openPreviewModal: (bill: CtrlBillRecord) => void;
}

export const CtrlBooksContext = createContext<CtrlBooksContextValue | null>(null);

export function useCtrlBooks(): CtrlBooksContextValue {
  const ctx = useContext(CtrlBooksContext);
  if (!ctx) {
    throw new Error('useCtrlBooks must be used within CtrlBooksProvider');
  }
  return ctx;
}
