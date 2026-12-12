import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../i18n';
import { closeAllDatabases, getRegistryDb } from '../../data/db/dbManager';
import * as backupRepository from '../../data/repositories/backupRepository';
import { createCompany } from '../../data/repositories/companyRepository';
import { ErrorBoundary } from './ErrorBoundary';

function CrashingChild(): never {
  throw new Error('Simulated render crash for test');
}

afterEach(async () => {
  const reg = getRegistryDb();
  const regName = reg.name;
  const companies = await reg.companies.toArray();
  closeAllDatabases();
  await Dexie.delete(regName);
  for (const c of companies) {
    await Dexie.delete(c.dbName);
  }
});

describe('Global ErrorBoundary', () => {
  it('catches crashes, keeps emergency data export reachable, and recovers healthy companies even if one DB fails', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const healthy = await createCompany({
      name: 'Healthy Export Co',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      features: { enableGst: true, enableInventory: false, enableBillWise: true },
    });

    // Inject a broken registry company pointing to a missing/unseeded DB
    const reg = getRegistryDb();
    await reg.companies.put({
      ...healthy,
      id: 'corrupt-comp-id',
      name: 'Corrupt Missing Co',
      nameKey: 'corrupt missing co',
      dbName: 'company_missing_empty_db',
    });

    const realExport = backupRepository.exportFullCompanyBackup;
    const exportSpy = vi
      .spyOn(backupRepository, 'exportFullCompanyBackup')
      .mockImplementation(async (companyId: string) => {
        if (companyId === 'corrupt-comp-id') {
          throw new Error('Simulated IndexedDB corruption on second company');
        }
        return realExport(companyId);
      });

    // JSDOM stubs for Blob URL download
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-url');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    render(
      <ErrorBoundary scope="route">
        <CrashingChild />
      </ErrorBoundary>
    );

    expect(screen.getByTestId('global-error-boundary')).toBeInTheDocument();
    expect(screen.getByText(/Simulated render crash for test/)).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('error-boundary-export-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('error-boundary-export-status')).toHaveTextContent(
        'Emergency backup downloaded cleanly for 1 company(ies).'
      );
    });
    expect(createUrlSpy).toHaveBeenCalledTimes(1);

    exportSpy.mockRestore();
    createUrlSpy.mockRestore();
    revokeUrlSpy.mockRestore();
    errSpy.mockRestore();
  });
});
