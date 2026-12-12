import { createContext, useContext } from 'react';
import type { CompanyRecord } from '../../accounting/types';
import type { CreateCompanyInput } from '../../data/repositories';
import type { CreateLedgerInput } from '../../accounting/ledgers';

export interface CompanyContextValue {
  companies: readonly CompanyRecord[];
  activeCompany: CompanyRecord | null;
  loading: boolean;
  isWizardOpen: boolean;
  openWizard: () => void;
  closeWizard: () => void;
  refreshCompanies: () => Promise<void>;
  switchCompany: (companyId: string) => Promise<void>;
  createCompanyAndSeed: (
    input: CreateCompanyInput,
    templateLedgers?: readonly CreateLedgerInput[]
  ) => Promise<CompanyRecord>;
  removeCompany: (companyId: string) => Promise<void>;
  exportBackupJson: (companyId: string) => Promise<string>;
}

export const CompanyContext = createContext<CompanyContextValue | null>(null);

export function useCompany(): CompanyContextValue {
  const ctx = useContext(CompanyContext);
  if (!ctx) {
    throw new Error('useCompany must be used within a CompanyProvider');
  }
  return ctx;
}
