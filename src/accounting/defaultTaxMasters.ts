import { DEFAULT_GROUP_IDS } from './defaultGroups';
import type {
  BalanceSide,
  GstRateRuleRecord,
  HsnSacRecord,
  TaxLedgerRole,
  TdsNatureRecord,
} from './types';
import { toNameKey } from '../core/validation';

export const GST_TDS_RATES_VERIFIED_ISO = '2026-12-12';

export interface StandardTaxLedgerSpec {
  readonly role: TaxLedgerRole;
  readonly name: string;
  readonly groupId: string;
  readonly defaultSide: BalanceSide;
}

export const STANDARD_TAX_LEDGER_SPECS: readonly StandardTaxLedgerSpec[] = [
  {
    role: 'cgst_output',
    name: 'Output CGST',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Cr',
  },
  {
    role: 'sgst_output',
    name: 'Output SGST',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Cr',
  },
  {
    role: 'igst_output',
    name: 'Output IGST',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Cr',
  },
  {
    role: 'cess_output',
    name: 'Output Cess',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Cr',
  },
  {
    role: 'cgst_input',
    name: 'Input CGST',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Dr',
  },
  {
    role: 'sgst_input',
    name: 'Input SGST',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Dr',
  },
  {
    role: 'igst_input',
    name: 'Input IGST',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Dr',
  },
  {
    role: 'cess_input',
    name: 'Input Cess',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Dr',
  },
  {
    role: 'tds_payable',
    name: 'TDS Payable',
    groupId: DEFAULT_GROUP_IDS.DUTIES_TAXES,
    defaultSide: 'Cr',
  },
  {
    role: 'round_off',
    name: 'Round-Off',
    groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
    defaultSide: 'Dr',
  },
];

/**
 * Editable default GST rate slabs seeded per company (verified against CBIC GST 2.0 notifications up to 2026-12-12).
 */
export function createDefaultGstRateRules(nowIso: string): GstRateRuleRecord[] {
  return [
    {
      id: 'gst_rate_default_18',
      scope: 'default',
      label: 'Standard Rate (18%)',
      gstRateBps: 1800,
      cessRateBps: 0,
      effectiveFromIso: '2025-09-22',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gst_rate_hsn_1006',
      scope: 'hsn',
      targetKey: '1006',
      label: 'Food Grains / Rice (5%)',
      gstRateBps: 500,
      cessRateBps: 0,
      effectiveFromIso: '2025-09-22',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gst_rate_hsn_8517',
      scope: 'hsn',
      targetKey: '8517',
      label: 'Electronics / Telecom (18%)',
      gstRateBps: 1800,
      cessRateBps: 0,
      effectiveFromIso: '2025-09-22',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gst_rate_hsn_7113',
      scope: 'hsn',
      targetKey: '7113',
      label: 'Jewellery & Precious Metals (3%)',
      gstRateBps: 300,
      cessRateBps: 0,
      effectiveFromIso: '2025-09-22',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gst_rate_sac_9983',
      scope: 'hsn',
      targetKey: '9983',
      label: 'Professional & IT Services (18%)',
      gstRateBps: 1800,
      cessRateBps: 0,
      effectiveFromIso: '2025-09-22',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'gst_rate_hsn_2402',
      scope: 'hsn',
      targetKey: '2402',
      label: 'Demerit / Sin Goods (40%)',
      gstRateBps: 4000,
      cessRateBps: 0,
      effectiveFromIso: '2025-09-22',
      isDeleted: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
}

export function createDefaultHsnSacCodes(nowIso: string): HsnSacRecord[] {
  const rows: readonly { id: string; code: string; kind: 'HSN' | 'SAC'; description: string }[] = [
    { id: 'hsn_1006', code: '1006', kind: 'HSN', description: 'Rice / Food Grains (Pre-packaged)' },
    {
      id: 'hsn_8517',
      code: '8517',
      kind: 'HSN',
      description: 'Telephones, Mobiles & Telecom Gear',
    },
    {
      id: 'hsn_7113',
      code: '7113',
      kind: 'HSN',
      description: 'Articles of Jewellery (Precious Metals)',
    },
    { id: 'hsn_2402', code: '2402', kind: 'HSN', description: 'Tobacco & Luxury Demerit Goods' },
    {
      id: 'sac_9983',
      code: '9983',
      kind: 'SAC',
      description: 'Professional, Technical & Consulting Services',
    },
    {
      id: 'sac_9965',
      code: '9965',
      kind: 'SAC',
      description: 'Goods Transport Agency (GTA) Services',
    },
  ];
  return rows.map((r) => ({
    ...r,
    codeKey: toNameKey(r.code),
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}

/**
 * Editable default TDS Nature of Payment master (verified against Income Tax TDS chart up to 2026-12-12).
 */
export function createDefaultTdsNatures(nowIso: string): TdsNatureRecord[] {
  const seeds: readonly Omit<
    TdsNatureRecord,
    'nameKey' | 'isDeleted' | 'createdAt' | 'updatedAt'
  >[] = [
    {
      id: 'tds_194c',
      section: '194C',
      name: 'Payment to Contractors',
      rateIndHufBps: 100,
      rateOthersBps: 200,
      noPanRateBps: 2000,
      singleThresholdPaise: 3_000_000, // ₹30,000 single payment
      annualThresholdPaise: 10_000_000, // ₹1,00,000 annual aggregate
      effectiveFromIso: '2025-04-01',
    },
    {
      id: 'tds_194j_prof',
      section: '194J(b)',
      name: 'Fees for Professional Services',
      rateIndHufBps: 1000,
      rateOthersBps: 1000,
      noPanRateBps: 2000,
      singleThresholdPaise: 0,
      annualThresholdPaise: 5_000_000, // ₹50,000 FY threshold (updated Finance Act 2025)
      effectiveFromIso: '2025-04-01',
    },
    {
      id: 'tds_194j_tech',
      section: '194J(a)',
      name: 'Fees for Technical Services',
      rateIndHufBps: 200,
      rateOthersBps: 200,
      noPanRateBps: 2000,
      singleThresholdPaise: 0,
      annualThresholdPaise: 5_000_000,
      effectiveFromIso: '2025-04-01',
    },
    {
      id: 'tds_194h',
      section: '194H',
      name: 'Commission or Brokerage',
      rateIndHufBps: 200,
      rateOthersBps: 200,
      noPanRateBps: 2000,
      singleThresholdPaise: 0,
      annualThresholdPaise: 2_000_000, // ₹20,000 FY threshold
      effectiveFromIso: '2025-04-01',
    },
    {
      id: 'tds_194i_land',
      section: '194I(b)',
      name: 'Rent — Land, Building or Furniture',
      rateIndHufBps: 1000,
      rateOthersBps: 1000,
      noPanRateBps: 2000,
      singleThresholdPaise: 5_000_000, // ₹50,000 per month threshold
      annualThresholdPaise: 60_000_000,
      effectiveFromIso: '2025-04-01',
    },
    {
      id: 'tds_194i_mach',
      section: '194I(a)',
      name: 'Rent — Plant, Machinery or Equipment',
      rateIndHufBps: 200,
      rateOthersBps: 200,
      noPanRateBps: 2000,
      singleThresholdPaise: 5_000_000,
      annualThresholdPaise: 60_000_000,
      effectiveFromIso: '2025-04-01',
    },
  ];

  return seeds.map((s) => ({
    ...s,
    nameKey: toNameKey(s.name),
    isDeleted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));
}
