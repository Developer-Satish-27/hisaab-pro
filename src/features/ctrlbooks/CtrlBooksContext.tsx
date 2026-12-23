import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type {
  CtrlBillKind,
  CtrlBillRecord,
  LedgerRecord,
  StockItemRecord,
} from '../../accounting/types';
import type { CtrlBooksSnapshot } from '../../data/repositories/ctrlbooksRepository';
import { useCompany } from '../company/useCompany';
import { CtrlBooksContext, type CtrlBooksContextValue, type CtrlModalState } from './useCtrlBooks';

export function CtrlBooksProvider({ children }: { children: ReactNode }) {
  const { activeCompany } = useCompany();
  const [snapshot, setSnapshot] = useState<CtrlBooksSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<CtrlModalState>({ type: 'none' });

  const refresh = useCallback(async () => {
    if (!activeCompany) {
      setSnapshot(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { loadCtrlBooksSnapshot } = await import('../../data/repositories/ctrlbooksRepository');
      const next = await loadCtrlBooksSnapshot(activeCompany);
      setSnapshot(next);
    } finally {
      setLoading(false);
    }
  }, [activeCompany]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const closeModal = useCallback(() => {
    setModal({ type: 'none' });
  }, []);

  const openBillModal = useCallback((kind: CtrlBillKind, bill?: CtrlBillRecord) => {
    setModal({ type: 'bill', kind, bill });
  }, []);

  const openPartyModal = useCallback((party?: LedgerRecord) => {
    setModal({ type: 'party', party });
  }, []);

  const openItemModal = useCallback((item?: StockItemRecord) => {
    setModal({ type: 'item', item });
  }, []);

  const openTeamModal = useCallback(() => {
    setModal({ type: 'team' });
  }, []);

  const openPreviewModal = useCallback((bill: CtrlBillRecord) => {
    setModal({ type: 'preview', bill });
  }, []);

  const value = useMemo<CtrlBooksContextValue>(
    () => ({
      snapshot,
      loading,
      modal,
      refresh,
      closeModal,
      openBillModal,
      openPartyModal,
      openItemModal,
      openTeamModal,
      openPreviewModal,
    }),
    [
      snapshot,
      loading,
      modal,
      refresh,
      closeModal,
      openBillModal,
      openPartyModal,
      openItemModal,
      openTeamModal,
      openPreviewModal,
    ]
  );

  return <CtrlBooksContext.Provider value={value}>{children}</CtrlBooksContext.Provider>;
}
