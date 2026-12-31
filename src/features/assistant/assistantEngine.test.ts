import { describe, expect, it } from 'vitest';
import {
  askAssistant,
  resolveOfflineAssistantReply,
  type AssistantContext,
} from './assistantEngine';

const EN_COMPANY: AssistantContext = {
  language: 'en',
  mode: 'company',
  routePath: '/dashboard',
  companyName: 'Apex Traders',
};

const HI_COMPANY: AssistantContext = {
  language: 'hi',
  mode: 'company',
  routePath: '/dashboard',
  companyName: 'Apex Traders',
};

describe('assistantEngine', () => {
  it('calculates exclusive 18% GST accurately in integer paise', () => {
    const reply = resolveOfflineAssistantReply('18% GST on 10000', EN_COMPANY);
    expect(reply).not.toBeNull();
    expect(reply?.source).toBe('built-in');
    const joined = [reply?.title, reply?.body, ...(reply?.bullets ?? [])].join('\n');
    expect(joined).toContain('10,000.00');
    expect(joined).toContain('900.00');
    expect(joined).toContain('1,800.00');
    expect(joined).toContain('11,800.00');
    expect(reply?.disclaimer).toMatch(/chartered accountant|CA/i);
  });

  it('back-calculates tax-inclusive GST cleanly', () => {
    const reply = resolveOfflineAssistantReply('inclusive GST 1180 18%', EN_COMPANY);
    expect(reply).not.toBeNull();
    const joined = [reply?.title, reply?.body, ...(reply?.bullets ?? [])].join('\n');
    expect(joined).toContain('1,000.00');
    expect(joined).toContain('1,180.00');
  });

  it('computes TDS 194C and Section 206AA without-PAN rates with disclaimer', () => {
    const regular = resolveOfflineAssistantReply('TDS 194C on 50000', EN_COMPANY);
    expect(regular).not.toBeNull();
    const regText = [regular?.title, regular?.body, ...(regular?.bullets ?? [])].join('\n');
    expect(regText).toContain('500.00');
    expect(regText).toContain('49,500.00');
    expect(regular?.disclaimer).toMatch(/CA/i);

    const noPan = resolveOfflineAssistantReply('without pan TDS 50000', EN_COMPANY);
    expect(noPan).not.toBeNull();
    const noPanText = [noPan?.title, noPan?.body, ...(noPan?.bullets ?? [])].join('\n');
    expect(noPanText).toContain('10,000.00');
    expect(noPanText).toContain('40,000.00');
  });

  it('answers HisaabPro app issues with actionable route links in English and Hindi', () => {
    const openingDiff = resolveOfflineAssistantReply('Difference in Opening Balances', EN_COMPANY);
    expect(openingDiff).not.toBeNull();
    expect(openingDiff?.actions?.some((a) => a.route === '/reports/balance-sheet')).toBe(true);

    const tb = resolveOfflineAssistantReply('Trial Balance mismatch', EN_COMPANY);
    expect(tb).not.toBeNull();
    expect(tb?.actions?.some((a) => a.route === '/reports/trial-balance')).toBe(true);

    const journalRule = resolveOfflineAssistantReply('F7 Journal cash ledger error', EN_COMPANY);
    expect(journalRule).not.toBeNull();
    expect(journalRule?.actions?.some((a) => a.route === '/vouchers')).toBe(true);

    const backupSync = resolveOfflineAssistantReply('Backup & 3-Device Sync problem', EN_COMPANY);
    expect(backupSync).not.toBeNull();
    expect(backupSync?.actions?.some((a) => a.route === '/utilities/backup')).toBe(true);

    const tbHi = resolveOfflineAssistantReply('Trial Balance mismatch', HI_COMPANY);
    expect(tbHi).not.toBeNull();
    expect(tbHi?.title).toMatch(/Trial Balance|अंतर/);
    expect(tbHi?.actions?.some((a) => a.route === '/reports/trial-balance')).toBe(true);
  });

  it('provides golden-rule Journal Entries for common accounting questions', async () => {
    const rent = await askAssistant('Rent paid journal entry', EN_COMPANY);
    expect(rent.source).toBe('built-in');
    const rentText = [rent.title, rent.body, ...(rent.bullets ?? [])].join('\n');
    expect(rentText).toMatch(/Rent/i);
    expect(rentText).toMatch(/Dr/i);
    expect(rentText).toMatch(/Cr/i);

    const gstHi = await askAssistant('18% GST on 10000', HI_COMPANY);
    expect(gstHi.title).toContain('GST गणना');
    expect(gstHi.bullets?.join('\n')).toContain('11,800.00');
  });
});
