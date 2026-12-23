import {
  DuplicateNameError,
  NotFoundError,
  ReservedEntityError,
  ValidationError,
} from '../core/errors';
import { addPaise, assertPaise, type Paise } from '../core/money';
import {
  extractStateFromGstin,
  isValidGstin,
  isValidIfsc,
  isValidPan,
  normalizeName,
  toNameKey,
} from '../core/validation';
import { isDebtorOrCreditorGroup } from './groups';
import {
  normalSideForNature,
  type BalanceSide,
  type BankLedgerDetails,
  type GroupRecord,
  type LedgerRecord,
  type PartyLedgerDetails,
  type TaxLedgerRole,
} from './types';

export interface CreateLedgerInput {
  readonly name: string;
  readonly alias?: string;
  readonly groupId: string;
  readonly openingBalancePaise?: Paise;
  readonly openingBalanceSide?: BalanceSide;
  readonly isBillWise?: boolean;
  readonly hsnCode?: string;
  readonly gstRateBps?: number;
  readonly taxLedgerRole?: TaxLedgerRole;
  readonly tdsDeductible?: boolean;
  readonly defaultTdsNatureId?: string;
  readonly party?: PartyLedgerDetails;
  readonly bank?: BankLedgerDetails;
}

export interface UpdateLedgerInput {
  readonly name?: string;
  readonly alias?: string;
  readonly groupId?: string;
  readonly openingBalancePaise?: Paise;
  readonly openingBalanceSide?: BalanceSide;
  readonly isBillWise?: boolean;
  readonly hsnCode?: string;
  readonly gstRateBps?: number;
  readonly taxLedgerRole?: TaxLedgerRole;
  readonly tdsDeductible?: boolean;
  readonly defaultTdsNatureId?: string;
  readonly party?: PartyLedgerDetails;
  readonly bank?: BankLedgerDetails;
}

export interface OpeningBalanceSummary {
  readonly totalDrPaise: Paise;
  readonly totalCrPaise: Paise;
  readonly differencePaise: Paise;
  /**
   * Agar Dr != Cr ho to difference kis side par dikhakar balance barabar hoga:
   * Dr > Cr -> 'Cr' side par "Difference in Opening Balances"
   * Cr > Dr -> 'Dr' side par "Difference in Opening Balances"
   */
  readonly differenceSide: BalanceSide | null;
}

function cleanOptionalString(val: string | undefined): string | undefined {
  if (val === undefined) return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function validatePartyDetails(
  party: PartyLedgerDetails | undefined
): PartyLedgerDetails | undefined {
  if (!party) return undefined;
  const gstin = cleanOptionalString(party.gstin)?.toUpperCase();
  if (gstin && !isValidGstin(gstin)) {
    throw new ValidationError('Invalid GSTIN format', { field: 'gstin' });
  }
  const pan = cleanOptionalString(party.pan)?.toUpperCase();
  if (pan && !isValidPan(pan)) {
    throw new ValidationError('Invalid PAN format', { field: 'pan' });
  }
  if (party.creditPeriodDays !== undefined) {
    if (!Number.isInteger(party.creditPeriodDays) || party.creditPeriodDays < 0) {
      throw new ValidationError('Credit period must be 0 or more days', {
        field: 'creditPeriodDays',
      });
    }
  }
  if (party.creditLimitPaise !== undefined) {
    assertPaise(party.creditLimitPaise, 'creditLimitPaise');
    if (party.creditLimitPaise < 0) {
      throw new ValidationError('Credit limit cannot be negative', { field: 'creditLimitPaise' });
    }
  }

  const resolvedState =
    cleanOptionalString(party.state) ?? (gstin ? extractStateFromGstin(gstin) : undefined);

  return {
    gstin,
    gstRegistrationType: party.gstRegistrationType ?? (gstin ? 'Regular' : undefined),
    pan,
    state: resolvedState,
    country: cleanOptionalString(party.country),
    companyName: cleanOptionalString(party.companyName),
    representativeName: cleanOptionalString(party.representativeName),
    salesRepName: cleanOptionalString(party.salesRepName),
    isLost: party.isLost,
    address: cleanOptionalString(party.address),
    phone: cleanOptionalString(party.phone),
    email: cleanOptionalString(party.email),
    creditPeriodDays: party.creditPeriodDays,
    creditLimitPaise: party.creditLimitPaise,
    tdsDeducteeCategory: party.tdsDeducteeCategory,
  };
}

function validateBankDetails(bank: BankLedgerDetails | undefined): BankLedgerDetails | undefined {
  if (!bank) return undefined;
  const ifsc = cleanOptionalString(bank.ifsc)?.toUpperCase();
  if (ifsc && !isValidIfsc(ifsc)) {
    throw new ValidationError('Invalid IFSC code format', { field: 'ifsc' });
  }
  return {
    bankName: cleanOptionalString(bank.bankName),
    accountHolderName: cleanOptionalString(bank.accountHolderName),
    accountNumber: cleanOptionalString(bank.accountNumber),
    ifsc,
    swiftCode: cleanOptionalString(bank.swiftCode)?.toUpperCase(),
    branchName: cleanOptionalString(bank.branchName),
    isDefaultBank: bank.isDefaultBank,
  };
}

export function prepareLedgerCreate(
  input: CreateLedgerInput,
  groups: readonly GroupRecord[],
  existingLedgers: readonly LedgerRecord[]
): Omit<LedgerRecord, 'id' | 'createdAt' | 'updatedAt'> {
  const name = normalizeName(input.name);
  if (name.length === 0) {
    throw new ValidationError('Ledger name is required', { field: 'name' });
  }
  const nameKey = toNameKey(name);

  const activeLedgers = existingLedgers.filter((l) => !l.isDeleted);
  if (activeLedgers.some((l) => l.nameKey === nameKey)) {
    throw new DuplicateNameError('Ledger', name);
  }

  const group = groups.find((g) => !g.isDeleted && g.id === input.groupId);
  if (!group) {
    throw new NotFoundError('Group', input.groupId);
  }

  const openingBalancePaise = assertPaise(input.openingBalancePaise ?? 0, 'openingBalancePaise');
  if (openingBalancePaise < 0) {
    throw new ValidationError('Opening balance cannot be negative', {
      field: 'openingBalancePaise',
    });
  }

  const openingBalanceSide = input.openingBalanceSide ?? normalSideForNature(group.nature);
  const isBillWise = input.isBillWise ?? isDebtorOrCreditorGroup(group.id, groups);

  return {
    name,
    nameKey,
    alias: cleanOptionalString(input.alias),
    groupId: group.id,
    openingBalancePaise,
    openingBalanceSide,
    isBillWise,
    isSystem: false,
    isDeleted: false,
    hsnCode: cleanOptionalString(input.hsnCode)?.toUpperCase(),
    gstRateBps: input.gstRateBps,
    taxLedgerRole: input.taxLedgerRole,
    tdsDeductible: input.tdsDeductible,
    defaultTdsNatureId: cleanOptionalString(input.defaultTdsNatureId),
    party: validatePartyDetails(input.party),
    bank: validateBankDetails(input.bank),
  };
}

export function prepareLedgerUpdate(
  ledgerId: string,
  patch: UpdateLedgerInput,
  groups: readonly GroupRecord[],
  existingLedgers: readonly LedgerRecord[]
): LedgerRecord {
  const activeLedgers = existingLedgers.filter((l) => !l.isDeleted);
  const target = activeLedgers.find((l) => l.id === ledgerId);
  if (!target) {
    throw new NotFoundError('Ledger', ledgerId);
  }

  const nextName = patch.name !== undefined ? normalizeName(patch.name) : target.name;
  if (nextName.length === 0) {
    throw new ValidationError('Ledger name is required', { field: 'name' });
  }
  if (target.isSystem && nextName !== target.name) {
    throw new ReservedEntityError('rename', target.name);
  }
  const nextNameKey = toNameKey(nextName);
  if (activeLedgers.some((l) => l.id !== ledgerId && l.nameKey === nextNameKey)) {
    throw new DuplicateNameError('Ledger', nextName);
  }

  const nextGroupId = patch.groupId ?? target.groupId;
  if (target.isSystem && nextGroupId !== target.groupId) {
    throw new ReservedEntityError('move', target.name);
  }
  const group = groups.find((g) => !g.isDeleted && g.id === nextGroupId);
  if (!group) {
    throw new NotFoundError('Group', nextGroupId);
  }

  const openingBalancePaise = assertPaise(
    patch.openingBalancePaise ?? target.openingBalancePaise,
    'openingBalancePaise'
  );
  if (openingBalancePaise < 0) {
    throw new ValidationError('Opening balance cannot be negative', {
      field: 'openingBalancePaise',
    });
  }

  return {
    ...target,
    name: nextName,
    nameKey: nextNameKey,
    alias: patch.alias !== undefined ? cleanOptionalString(patch.alias) : target.alias,
    groupId: nextGroupId,
    openingBalancePaise,
    openingBalanceSide: patch.openingBalanceSide ?? target.openingBalanceSide,
    isBillWise: patch.isBillWise ?? target.isBillWise,
    hsnCode:
      patch.hsnCode !== undefined
        ? cleanOptionalString(patch.hsnCode)?.toUpperCase()
        : target.hsnCode,
    gstRateBps: patch.gstRateBps !== undefined ? patch.gstRateBps : target.gstRateBps,
    taxLedgerRole: patch.taxLedgerRole !== undefined ? patch.taxLedgerRole : target.taxLedgerRole,
    tdsDeductible: patch.tdsDeductible !== undefined ? patch.tdsDeductible : target.tdsDeductible,
    defaultTdsNatureId:
      patch.defaultTdsNatureId !== undefined
        ? cleanOptionalString(patch.defaultTdsNatureId)
        : target.defaultTdsNatureId,
    party: patch.party !== undefined ? validatePartyDetails(patch.party) : target.party,
    bank: patch.bank !== undefined ? validateBankDetails(patch.bank) : target.bank,
  };
}

/**
 * Calculates total Dr & Cr opening balances across active ledgers.
 * Agar Dr != Cr ho to Tally ki tarah "Difference in Opening Balances" report karta hai.
 */
export function calculateOpeningBalanceDifference(
  ledgers: readonly LedgerRecord[]
): OpeningBalanceSummary {
  let totalDrPaise = 0;
  let totalCrPaise = 0;

  for (const ledger of ledgers) {
    if (ledger.isDeleted || ledger.openingBalancePaise === 0) continue;
    if (ledger.openingBalanceSide === 'Dr') {
      totalDrPaise = addPaise(totalDrPaise, ledger.openingBalancePaise);
    } else {
      totalCrPaise = addPaise(totalCrPaise, ledger.openingBalancePaise);
    }
  }

  if (totalDrPaise === totalCrPaise) {
    return { totalDrPaise, totalCrPaise, differencePaise: 0, differenceSide: null };
  }

  if (totalDrPaise > totalCrPaise) {
    return {
      totalDrPaise,
      totalCrPaise,
      differencePaise: totalDrPaise - totalCrPaise,
      differenceSide: 'Cr',
    };
  }

  return {
    totalDrPaise,
    totalCrPaise,
    differencePaise: totalCrPaise - totalDrPaise,
    differenceSide: 'Dr',
  };
}
