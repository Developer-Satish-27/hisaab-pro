import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CreateLedgerInput } from '../../accounting/ledgers';
import type { CompanyRecord } from '../../accounting/types';
import {
  createCompany,
  createLedgersBulk,
  deleteCompany,
  exportCompanyBackupSnapshot,
  getActiveCompany,
  listCompanies,
  setActiveCompanyId,
  type CreateCompanyInput,
} from '../../data/repositories';
import { CompanyContext, type CompanyContextValue } from './useCompany';

export function CompanyProvider({ children }: { children: ReactNode }) {
  const [companies, setCompanies] = useState<readonly CompanyRecord[]>([]);
  const [activeCompany, setActiveCompany] = useState<CompanyRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [isWizardOpen, setWizardOpen] = useState(false);

  const refreshCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const [all, active] = await Promise.all([listCompanies(), getActiveCompany()]);
      setCompanies(all);
      setActiveCompany(active);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshCompanies();
  }, [refreshCompanies]);

  const switchCompany = useCallback(async (companyId: string) => {
    const selected = await setActiveCompanyId(companyId);
    setActiveCompany(selected);
  }, []);

  const createCompanyAndSeed = useCallback(
    async (input: CreateCompanyInput, templateLedgers?: readonly CreateLedgerInput[]) => {
      const created = await createCompany(input);
      if (templateLedgers && templateLedgers.length > 0) {
        await createLedgersBulk(created.dbName, templateLedgers, { skipDuplicates: true });
      }
      await refreshCompanies();
      setWizardOpen(false);
      return created;
    },
    [refreshCompanies]
  );

  const removeCompany = useCallback(
    async (companyId: string) => {
      await deleteCompany(companyId);
      await refreshCompanies();
    },
    [refreshCompanies]
  );

  const exportBackupJson = useCallback(async (companyId: string) => {
    const snapshot = await exportCompanyBackupSnapshot(companyId);
    return JSON.stringify(snapshot, null, 2);
  }, []);

  const openWizard = useCallback(() => {
    setWizardOpen(true);
  }, []);

  const closeWizard = useCallback(() => {
    setWizardOpen(false);
  }, []);

  const value = useMemo<CompanyContextValue>(
    () => ({
      companies,
      activeCompany,
      loading,
      isWizardOpen,
      openWizard,
      closeWizard,
      refreshCompanies,
      switchCompany,
      createCompanyAndSeed,
      removeCompany,
      exportBackupJson,
    }),
    [
      companies,
      activeCompany,
      loading,
      isWizardOpen,
      openWizard,
      closeWizard,
      refreshCompanies,
      switchCompany,
      createCompanyAndSeed,
      removeCompany,
      exportBackupJson,
    ]
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}
