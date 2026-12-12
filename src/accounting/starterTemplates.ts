import { DEFAULT_GROUP_IDS } from './defaultGroups';
import type { BalanceSide } from './types';

export type StarterTemplateId = 'trading' | 'service' | 'ca_practice' | 'general';

export interface TemplateLedgerItem {
  readonly key: string;
  readonly name: string;
  readonly groupId: string;
  readonly defaultSide: BalanceSide;
}

export interface StarterTemplate {
  readonly id: StarterTemplateId;
  readonly labelKey: string;
  readonly descriptionKey: string;
  readonly ledgers: readonly TemplateLedgerItem[];
}

export const STARTER_TEMPLATES: readonly StarterTemplate[] = [
  {
    id: 'trading',
    labelKey: 'templates.trading.label',
    descriptionKey: 'templates.trading.description',
    ledgers: [
      {
        key: 'tr_sales',
        name: 'Local Sales',
        groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
        defaultSide: 'Cr',
      },
      {
        key: 'tr_purchase',
        name: 'Local Purchases',
        groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
        defaultSide: 'Dr',
      },
      { key: 'tr_cgst', name: 'CGST', groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES, defaultSide: 'Cr' },
      { key: 'tr_sgst', name: 'SGST', groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES, defaultSide: 'Cr' },
      { key: 'tr_igst', name: 'IGST', groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES, defaultSide: 'Cr' },
      {
        key: 'tr_bank',
        name: 'Primary Bank Account',
        groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
        defaultSide: 'Dr',
      },
      {
        key: 'tr_freight',
        name: 'Freight Inward',
        groupId: DEFAULT_GROUP_IDS.DIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
      {
        key: 'tr_rent',
        name: 'Shop / Godown Rent',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
      {
        key: 'tr_salary',
        name: 'Staff Salary',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
    ],
  },
  {
    id: 'service',
    labelKey: 'templates.service.label',
    descriptionKey: 'templates.service.description',
    ledgers: [
      {
        key: 'sv_fees',
        name: 'Service Income',
        groupId: DEFAULT_GROUP_IDS.DIRECT_INCOMES,
        defaultSide: 'Cr',
      },
      { key: 'sv_cgst', name: 'CGST', groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES, defaultSide: 'Cr' },
      { key: 'sv_sgst', name: 'SGST', groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES, defaultSide: 'Cr' },
      {
        key: 'sv_tds_rec',
        name: 'TDS Receivable',
        groupId: DEFAULT_GROUP_IDS.LOANS_ADVANCES_ASSET,
        defaultSide: 'Dr',
      },
      {
        key: 'sv_bank',
        name: 'Business Bank Account',
        groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
        defaultSide: 'Dr',
      },
      {
        key: 'sv_office',
        name: 'Office Expenses',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
      {
        key: 'sv_software',
        name: 'Software & Internet',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
    ],
  },
  {
    id: 'ca_practice',
    labelKey: 'templates.caPractice.label',
    descriptionKey: 'templates.caPractice.description',
    ledgers: [
      {
        key: 'ca_audit',
        name: 'Audit & Assurance Fees',
        groupId: DEFAULT_GROUP_IDS.DIRECT_INCOMES,
        defaultSide: 'Cr',
      },
      {
        key: 'ca_tax',
        name: 'GST & Tax Consultancy Fees',
        groupId: DEFAULT_GROUP_IDS.DIRECT_INCOMES,
        defaultSide: 'Cr',
      },
      {
        key: 'ca_roc',
        name: 'ROC & Compliance Fees',
        groupId: DEFAULT_GROUP_IDS.DIRECT_INCOMES,
        defaultSide: 'Cr',
      },
      {
        key: 'ca_tds_rec',
        name: 'TDS Receivable',
        groupId: DEFAULT_GROUP_IDS.LOANS_ADVANCES_ASSET,
        defaultSide: 'Dr',
      },
      {
        key: 'ca_tds_pay',
        name: 'TDS Payable',
        groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
        defaultSide: 'Cr',
      },
      {
        key: 'ca_bank',
        name: 'Firm Current Account',
        groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
        defaultSide: 'Dr',
      },
      {
        key: 'ca_stipend',
        name: 'Article Stipend',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
      {
        key: 'ca_rent',
        name: 'Office Rent',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
    ],
  },
  {
    id: 'general',
    labelKey: 'templates.general.label',
    descriptionKey: 'templates.general.description',
    ledgers: [
      {
        key: 'gn_bank',
        name: 'Savings / Current Bank',
        groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
        defaultSide: 'Dr',
      },
      {
        key: 'gn_income',
        name: 'Miscellaneous Income',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_INCOMES,
        defaultSide: 'Cr',
      },
      {
        key: 'gn_expense',
        name: 'General Expenses',
        groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
        defaultSide: 'Dr',
      },
      {
        key: 'gn_capital',
        name: 'Proprietor Capital',
        groupId: DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
        defaultSide: 'Cr',
      },
    ],
  },
];
