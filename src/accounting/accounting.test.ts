import { describe, expect, it } from 'vitest';
import { createDefaultGroups, DEFAULT_GROUP_IDS, DEFAULT_GROUP_SEEDS } from './defaultGroups';
import { createDefaultLedgers, createDefaultVoucherTypes } from './defaultLedgers';
import {
  assertGroupDeletable,
  buildGroupTree,
  getGroupAncestors,
  isBankGroup,
  isDebtorOrCreditorGroup,
  prepareGroupCreate,
  prepareGroupUpdate,
  wouldCreateGroupCycle,
} from './groups';
import {
  calculateOpeningBalanceDifference,
  prepareLedgerCreate,
  prepareLedgerUpdate,
} from './ledgers';
import { STARTER_TEMPLATES } from './starterTemplates';
import { normalSideForNature } from './types';

const NOW = '2026-12-10T00:00:00.000Z';

describe('default groups and ledgers', () => {
  it('contains exact 28 Tally-style groups (15 primary + 13 sub-groups) and 2 system ledgers', () => {
    const groups = createDefaultGroups(NOW);
    expect(groups).toHaveLength(28);
    expect(DEFAULT_GROUP_SEEDS.filter((g) => g.parentId === null)).toHaveLength(15);
    expect(DEFAULT_GROUP_SEEDS.filter((g) => g.parentId !== null)).toHaveLength(13);
    expect(groups.every((g) => g.isReserved)).toBe(true);

    const grossProfitNames = groups.filter((g) => g.affectsGrossProfit).map((g) => g.name);
    expect(grossProfitNames.sort()).toEqual([
      'Direct Expenses',
      'Direct Incomes',
      'Purchase Accounts',
      'Sales Accounts',
    ]);

    const ledgers = createDefaultLedgers(NOW);
    expect(ledgers.map((l) => l.name)).toEqual(['Cash', 'Profit & Loss A/c']);
    expect(ledgers.every((l) => l.isSystem)).toBe(true);
    expect(createDefaultVoucherTypes()).toHaveLength(9);
  });

  it('derives normal balance side correctly for each nature', () => {
    expect(normalSideForNature('Asset')).toBe('Dr');
    expect(normalSideForNature('Expense')).toBe('Dr');
    expect(normalSideForNature('Liability')).toBe('Cr');
    expect(normalSideForNature('Income')).toBe('Cr');
  });
});

describe('group tree, inheritance, and reserved protections', () => {
  it('builds hierarchy tree and resolves ancestor chains', () => {
    const groups = createDefaultGroups(NOW);
    const customChild = {
      id: 'grp_north_debtors',
      name: 'North Zone Debtors',
      nameKey: 'north zone debtors',
      parentId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      nature: 'Asset' as const,
      affectsGrossProfit: false,
      isReserved: false,
      isDeleted: false,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const all = [...groups, customChild];

    const tree = buildGroupTree(all);
    expect(tree).toHaveLength(15); // 15 primary root groups

    const ancestors = getGroupAncestors(customChild.id, all);
    expect(ancestors.map((a) => a.id)).toEqual([
      DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
      DEFAULT_GROUP_IDS.CURRENT_ASSETS,
    ]);
    expect(isDebtorOrCreditorGroup(customChild.id, all)).toBe(true);
    expect(isBankGroup(DEFAULT_GROUP_IDS.BANK_OD_AC, all)).toBe(true);
    expect(isBankGroup(customChild.id, all)).toBe(false);
    expect(wouldCreateGroupCycle(DEFAULT_GROUP_IDS.CURRENT_ASSETS, customChild.id, all)).toBe(true);
  });

  it('blocks editing/deleting reserved groups and enforces unique names & non-empty checks', () => {
    const groups = createDefaultGroups(NOW);
    const ledgers = createDefaultLedgers(NOW);

    expect(() =>
      prepareGroupUpdate(DEFAULT_GROUP_IDS.CURRENT_ASSETS, { name: 'My Assets' }, groups)
    ).toThrow(/reserved/i);

    expect(() => assertGroupDeletable(DEFAULT_GROUP_IDS.CASH_IN_HAND, groups, ledgers)).toThrow(
      /reserved/i
    );

    const prepared = prepareGroupCreate(
      { name: '  Branch   Expenses  ', parentId: DEFAULT_GROUP_IDS.DIRECT_EXPENSES },
      groups
    );
    expect(prepared.name).toBe('Branch Expenses');
    expect(prepared.parent.nature).toBe('Expense');
    expect(prepared.parent.affectsGrossProfit).toBe(true);

    expect(() =>
      prepareGroupCreate(
        { name: 'sundry debtors', parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS },
        groups
      )
    ).toThrow(/already exists/i);
  });

  it('blocks deleting a custom group that has child groups or ledgers', () => {
    const groups = [
      ...createDefaultGroups(NOW),
      {
        id: 'grp_c1',
        name: 'Custom Parent',
        nameKey: 'custom parent',
        parentId: DEFAULT_GROUP_IDS.CURRENT_ASSETS,
        nature: 'Asset' as const,
        affectsGrossProfit: false,
        isReserved: false,
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'grp_c2',
        name: 'Custom Child',
        nameKey: 'custom child',
        parentId: 'grp_c1',
        nature: 'Asset' as const,
        affectsGrossProfit: false,
        isReserved: false,
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    const ledgers = [
      ...createDefaultLedgers(NOW),
      {
        id: 'ldg_1',
        name: 'Test Ledger',
        nameKey: 'test ledger',
        groupId: 'grp_c2',
        openingBalancePaise: 0,
        openingBalanceSide: 'Dr' as const,
        isBillWise: false,
        isSystem: false,
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    expect(() => assertGroupDeletable('grp_c1', groups, ledgers)).toThrow(/child sub-groups/i);
    expect(() => assertGroupDeletable('grp_c2', groups, ledgers)).toThrow(/ledgers assigned/i);
  });
});

describe('ledger validation, bill-wise default, and opening balance difference', () => {
  it('validates duplicate names, defaults bill-wise for Debtors/Creditors, and validates party/bank details', () => {
    const groups = createDefaultGroups(NOW);
    const ledgers = createDefaultLedgers(NOW);

    const debtor = prepareLedgerCreate(
      {
        name: '  Ravi  Enterprises ',
        groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
        openingBalancePaise: 50000,
        party: { gstin: '27ABCDE1234F1Z0', pan: 'ABCDE1234F', creditPeriodDays: 30 },
      },
      groups,
      ledgers
    );
    expect(debtor.name).toBe('Ravi Enterprises');
    expect(debtor.isBillWise).toBe(true);
    expect(debtor.openingBalanceSide).toBe('Dr');

    expect(() =>
      prepareLedgerCreate(
        { name: '  cash ', groupId: DEFAULT_GROUP_IDS.CASH_IN_HAND },
        groups,
        ledgers
      )
    ).toThrow(/already exists/i);

    expect(() =>
      prepareLedgerCreate(
        {
          name: 'Bad Party',
          groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
          party: { gstin: 'BAD' },
        },
        groups,
        ledgers
      )
    ).toThrow(/GSTIN/);

    expect(() =>
      prepareLedgerCreate(
        {
          name: 'Bad Bank',
          groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
          bank: { ifsc: '1234' },
        },
        groups,
        ledgers
      )
    ).toThrow(/IFSC/);
  });

  it('prevents renaming/moving system ledgers while allowing opening balance update', () => {
    const groups = createDefaultGroups(NOW);
    const ledgers = createDefaultLedgers(NOW);

    const updatedCash = prepareLedgerUpdate(
      'ldg_cash',
      { openingBalancePaise: 150000, openingBalanceSide: 'Dr' },
      groups,
      ledgers
    );
    expect(updatedCash.openingBalancePaise).toBe(150000);

    expect(() => prepareLedgerUpdate('ldg_cash', { name: 'Petty Cash' }, groups, ledgers)).toThrow(
      /reserved/i
    );
  });

  it('computes Opening Balance Dr/Cr difference accurately', () => {
    const base = createDefaultLedgers(NOW);
    const first = base[0];
    const second = base[1];
    if (!first || !second) {
      throw new Error('Expected 2 default ledgers');
    }
    const l1 = {
      ...first,
      id: 'l1',
      name: 'Cash',
      openingBalancePaise: 100000,
      openingBalanceSide: 'Dr' as const,
    };
    const l2 = {
      ...second,
      id: 'l2',
      name: 'Capital',
      openingBalancePaise: 70000,
      openingBalanceSide: 'Cr' as const,
    };

    expect(calculateOpeningBalanceDifference([l1, l2])).toEqual({
      totalDrPaise: 100000,
      totalCrPaise: 70000,
      differencePaise: 30000,
      differenceSide: 'Cr',
    });

    const balanced = { ...l2, openingBalancePaise: 100000 };
    expect(calculateOpeningBalanceDifference([l1, balanced])).toEqual({
      totalDrPaise: 100000,
      totalCrPaise: 100000,
      differencePaise: 0,
      differenceSide: null,
    });

    const crHeavy = { ...l2, openingBalancePaise: 150000 };
    expect(calculateOpeningBalanceDifference([l1, crHeavy])).toEqual({
      totalDrPaise: 100000,
      totalCrPaise: 150000,
      differencePaise: 50000,
      differenceSide: 'Dr',
    });
  });

  it('covers group update/delete edge cases and ledger update validations', () => {
    const groups = [
      ...createDefaultGroups(NOW),
      {
        id: 'grp_c1',
        name: 'Custom A',
        nameKey: 'custom a',
        parentId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
        nature: 'Asset' as const,
        affectsGrossProfit: false,
        isReserved: false,
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'grp_c2',
        name: 'Custom B',
        nameKey: 'custom b',
        parentId: 'grp_c1',
        nature: 'Asset' as const,
        affectsGrossProfit: false,
        isReserved: false,
        isDeleted: false,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    // Valid custom group update moving to Indirect Expenses
    const moved = prepareGroupUpdate(
      'grp_c1',
      { name: 'Custom A Renamed', parentId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES },
      groups
    );
    expect(moved.nextNature).toBe('Expense');

    // Cycle check: cannot move grp_c1 under its child grp_c2
    expect(() => prepareGroupUpdate('grp_c1', { parentId: 'grp_c2' }, groups)).toThrow(
      /descendant/
    );
    // Duplicate name check on update
    expect(() => prepareGroupUpdate('grp_c1', { name: 'Custom B' }, groups)).toThrow(
      /already exists/i
    );
    // Blank name check
    expect(() => prepareGroupCreate({ name: '   ', parentId: 'grp_c1' }, groups)).toThrow(
      /required/i
    );
    expect(() => prepareGroupUpdate('grp_c1', { name: '   ' }, groups)).toThrow(/required/i);
    // Missing group checks
    expect(() => prepareGroupUpdate('grp_missing', { name: 'X' }, groups)).toThrow(/not found/i);
    expect(() => assertGroupDeletable('grp_missing', groups, [])).toThrow(/not found/i);

    const baseLedgers = createDefaultLedgers(NOW);
    const firstLedger = baseLedgers[0];
    if (!firstLedger) {
      throw new Error('Expected default cash ledger');
    }
    const customLedger = {
      ...firstLedger,
      id: 'ldg_custom',
      name: 'Alpha Vendor',
      nameKey: 'alpha vendor',
      groupId: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
      isSystem: false,
      isBillWise: true,
    };
    const allLedgers = [...baseLedgers, customLedger];

    expect(() =>
      prepareLedgerCreate(
        { name: '  ', groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS },
        groups,
        allLedgers
      )
    ).toThrow(/required/i);
    expect(() =>
      prepareLedgerCreate({ name: 'X', groupId: 'grp_missing' }, groups, allLedgers)
    ).toThrow(/not found/i);
    expect(() =>
      prepareLedgerCreate(
        { name: 'X', groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS, openingBalancePaise: -100 },
        groups,
        allLedgers
      )
    ).toThrow(/negative/i);
    expect(() =>
      prepareLedgerCreate(
        {
          name: 'X',
          groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
          party: { pan: 'BADPAN' },
        },
        groups,
        allLedgers
      )
    ).toThrow(/PAN/);
    expect(() =>
      prepareLedgerCreate(
        {
          name: 'X',
          groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
          party: { creditPeriodDays: -1 },
        },
        groups,
        allLedgers
      )
    ).toThrow(/Credit period/);
    expect(() =>
      prepareLedgerCreate(
        {
          name: 'X',
          groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
          party: { creditLimitPaise: -5 },
        },
        groups,
        allLedgers
      )
    ).toThrow(/Credit limit/);

    const updatedVendor = prepareLedgerUpdate(
      'ldg_custom',
      {
        name: 'Alpha Vendor LLP',
        alias: 'AV',
        party: { gstin: '27ABCDE1234F1Z0', state: 'Maharashtra' },
      },
      groups,
      allLedgers
    );
    expect(updatedVendor.name).toBe('Alpha Vendor LLP');
    expect(updatedVendor.party?.gstin).toBe('27ABCDE1234F1Z0');

    expect(() => prepareLedgerUpdate('ldg_missing', { name: 'Y' }, groups, allLedgers)).toThrow(
      /not found/i
    );
    expect(() => prepareLedgerUpdate('ldg_custom', { name: 'Cash' }, groups, allLedgers)).toThrow(
      /already exists/i
    );
    expect(() =>
      prepareLedgerUpdate(
        'ldg_cash',
        { groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS },
        groups,
        allLedgers
      )
    ).toThrow(/reserved/i);
  });

  it('provides 4 starter business templates', () => {
    expect(STARTER_TEMPLATES.map((t) => t.id)).toEqual([
      'trading',
      'service',
      'ca_practice',
      'general',
    ]);
  });
});
