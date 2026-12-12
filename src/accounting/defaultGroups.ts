import { toNameKey } from '../core/validation';
import type { AccountNature, GroupRecord } from './types';

export const DEFAULT_GROUP_IDS = {
  BRANCH_DIVISIONS: 'grp_branch_divisions',
  CAPITAL_ACCOUNT: 'grp_capital_account',
  CURRENT_ASSETS: 'grp_current_assets',
  CURRENT_LIABILITIES: 'grp_current_liabilities',
  DIRECT_EXPENSES: 'grp_direct_expenses',
  DIRECT_INCOMES: 'grp_direct_incomes',
  FIXED_ASSETS: 'grp_fixed_assets',
  INDIRECT_EXPENSES: 'grp_indirect_expenses',
  INDIRECT_INCOMES: 'grp_indirect_incomes',
  INVESTMENTS: 'grp_investments',
  LOANS_LIABILITY: 'grp_loans_liability',
  MISC_EXPENSES_ASSET: 'grp_misc_expenses_asset',
  PURCHASE_ACCOUNTS: 'grp_purchase_accounts',
  SALES_ACCOUNTS: 'grp_sales_accounts',
  SUSPENSE_AC: 'grp_suspense_ac',

  // 13 Sub-groups
  BANK_ACCOUNTS: 'grp_bank_accounts',
  BANK_OD_AC: 'grp_bank_od_ac',
  CASH_IN_HAND: 'grp_cash_in_hand',
  DEPOSITS_ASSET: 'grp_deposits_asset',
  DUTIES_TAXES: 'grp_duties_taxes',
  LOANS_ADVANCES_ASSET: 'grp_loans_advances_asset',
  PROVISIONS: 'grp_provisions',
  RESERVES_SURPLUS: 'grp_reserves_surplus',
  SECURED_LOANS: 'grp_secured_loans',
  STOCK_IN_HAND: 'grp_stock_in_hand',
  SUNDRY_CREDITORS: 'grp_sundry_creditors',
  SUNDRY_DEBTORS: 'grp_sundry_debtors',
  UNSECURED_LOANS: 'grp_unsecured_loans',
} as const;

export interface DefaultGroupSeed {
  readonly id: string;
  readonly name: string;
  readonly parentId: string | null;
  readonly nature: AccountNature;
  readonly affectsGrossProfit: boolean;
}

/**
 * Tally-style 28 default reserved accounting groups (15 primary + 13 sub-groups).
 */
export const DEFAULT_GROUP_SEEDS: readonly DefaultGroupSeed[] = [
  // 15 Primary Groups
  {
    id: DEFAULT_GROUP_IDS.BRANCH_DIVISIONS,
    name: 'Branch / Divisions',
    parentId: null,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
    name: 'Capital Account',
    parentId: null,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    name: 'Current Assets',
    parentId: null,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.CURRENT_LIABILITIES,
    name: 'Current Liabilities',
    parentId: null,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.DIRECT_EXPENSES,
    name: 'Direct Expenses',
    parentId: null,
    nature: 'Expense',
    affectsGrossProfit: true,
  },
  {
    id: DEFAULT_GROUP_IDS.DIRECT_INCOMES,
    name: 'Direct Incomes',
    parentId: null,
    nature: 'Income',
    affectsGrossProfit: true,
  },
  {
    id: DEFAULT_GROUP_IDS.FIXED_ASSETS,
    name: 'Fixed Assets',
    parentId: null,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    name: 'Indirect Expenses',
    parentId: null,
    nature: 'Expense',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.INDIRECT_INCOMES,
    name: 'Indirect Incomes',
    parentId: null,
    nature: 'Income',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.INVESTMENTS,
    name: 'Investments',
    parentId: null,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.LOANS_LIABILITY,
    name: 'Loans (Liability)',
    parentId: null,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.MISC_EXPENSES_ASSET,
    name: 'Misc. Expenses (ASSET)',
    parentId: null,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
    name: 'Purchase Accounts',
    parentId: null,
    nature: 'Expense',
    affectsGrossProfit: true,
  },
  {
    id: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
    name: 'Sales Accounts',
    parentId: null,
    nature: 'Income',
    affectsGrossProfit: true,
  },
  {
    id: DEFAULT_GROUP_IDS.SUSPENSE_AC,
    name: 'Suspense A/c',
    parentId: null,
    nature: 'Liability',
    affectsGrossProfit: false,
  },

  // 13 Sub-groups
  {
    id: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
    name: 'Bank Accounts',
    parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.BANK_OD_AC,
    name: 'Bank OD A/c',
    parentId: DEFAULT_GROUP_IDS.LOANS_LIABILITY,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.CASH_IN_HAND,
    name: 'Cash-in-Hand',
    parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.DEPOSITS_ASSET,
    name: 'Deposits (Asset)',
    parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    name: 'Duties & Taxes',
    parentId: DEFAULT_GROUP_IDS.CURRENT_LIABILITIES,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.LOANS_ADVANCES_ASSET,
    name: 'Loans & Advances (Asset)',
    parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.PROVISIONS,
    name: 'Provisions',
    parentId: DEFAULT_GROUP_IDS.CURRENT_LIABILITIES,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.RESERVES_SURPLUS,
    name: 'Reserves & Surplus',
    parentId: DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.SECURED_LOANS,
    name: 'Secured Loans',
    parentId: DEFAULT_GROUP_IDS.LOANS_LIABILITY,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.STOCK_IN_HAND,
    name: 'Stock-in-Hand',
    parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
    name: 'Sundry Creditors',
    parentId: DEFAULT_GROUP_IDS.CURRENT_LIABILITIES,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
    name: 'Sundry Debtors',
    parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    nature: 'Asset',
    affectsGrossProfit: false,
  },
  {
    id: DEFAULT_GROUP_IDS.UNSECURED_LOANS,
    name: 'Unsecured Loans',
    parentId: DEFAULT_GROUP_IDS.LOANS_LIABILITY,
    nature: 'Liability',
    affectsGrossProfit: false,
  },
];

export function createDefaultGroups(nowIso: string): GroupRecord[] {
  return DEFAULT_GROUP_SEEDS.map((seed) => ({
    id: seed.id,
    name: seed.name,
    nameKey: toNameKey(seed.name),
    parentId: seed.parentId,
    nature: seed.nature,
    affectsGrossProfit: seed.affectsGrossProfit,
    isReserved: true,
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}
