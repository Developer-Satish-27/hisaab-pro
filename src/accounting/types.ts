import type { IsoDate } from '../core/dates';
import type { Paise } from '../core/money';

export type AccountNature = 'Asset' | 'Liability' | 'Income' | 'Expense';
export type BalanceSide = 'Dr' | 'Cr';

export function normalSideForNature(nature: AccountNature): BalanceSide {
  return nature === 'Asset' || nature === 'Expense' ? 'Dr' : 'Cr';
}

export type GstRegistrationType = 'Regular' | 'Composition' | 'Unregistered';
export type PartyGstRegistrationType = 'Regular' | 'Composition' | 'Unregistered' | 'Consumer';
export type GstRoundingPolicy = 'line' | 'invoice';
export type TaxLedgerRole =
  | 'cgst_output'
  | 'sgst_output'
  | 'igst_output'
  | 'cess_output'
  | 'cgst_input'
  | 'sgst_input'
  | 'igst_input'
  | 'cess_input'
  | 'round_off'
  | 'tds_payable';
export type TdsDeducteeCategory = 'ind_huf' | 'others';

export interface CompanyFeatures {
  readonly enableGst: boolean;
  readonly enableInventory: boolean;
  readonly enableBillWise: boolean;
  readonly enableGodowns?: boolean;
  readonly enableTds?: boolean;
}

export type CompanyProfileMode = 'company' | 'simple';

export interface CompanyRecord {
  readonly id: string;
  readonly dbName: string;
  readonly name: string;
  readonly nameKey: string;
  readonly address: string;
  readonly state: string;
  readonly fyStartIso: IsoDate;
  readonly booksBeginIso: IsoDate;
  readonly gstin?: string;
  readonly gstRegistrationType?: GstRegistrationType;
  readonly currencySymbol: string;
  readonly profileMode?: CompanyProfileMode;
  readonly features: CompanyFeatures;
  readonly mobile?: string;
  readonly email?: string;
  readonly website?: string;
  readonly pan?: string;
  readonly cin?: string;
  readonly msmeNumber?: string;
  readonly logoDataUrl?: string;
  readonly signatureDataUrl?: string;
  readonly isDefaultBilling?: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface FyOpeningLedgerSnapshot {
  readonly ledgerId: string;
  readonly openingBalancePaise: Paise;
  readonly openingBalanceSide: BalanceSide;
}

export interface FyOpeningStockSnapshot {
  readonly stockItemId: string;
  readonly openingQtyMilli: number;
  readonly openingRatePaise: Paise;
  readonly openingValuePaise: Paise;
}

export interface FinancialYearRecord {
  readonly id: string;
  readonly label: string;
  readonly startIso: IsoDate;
  readonly endIso: IsoDate;
  readonly isActive: boolean;
  readonly isClosed?: boolean;
  readonly closedAt?: string;
  readonly transferToLedgerId?: string;
  readonly closedNetProfitPaise?: Paise;
  readonly closedStockValuePaise?: Paise;
  readonly carriedLedgerOpenings?: readonly FyOpeningLedgerSnapshot[];
  readonly carriedStockOpenings?: readonly FyOpeningStockSnapshot[];
  readonly createdAt: string;
}

export interface GroupRecord {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly parentId: string | null;
  readonly nature: AccountNature;
  readonly affectsGrossProfit: boolean;
  readonly isReserved: boolean;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface BankLedgerDetails {
  readonly bankName?: string;
  readonly accountHolderName?: string;
  readonly accountNumber?: string;
  readonly ifsc?: string;
  readonly swiftCode?: string;
  readonly branchName?: string;
  readonly isDefaultBank?: boolean;
}

export interface PartyLedgerDetails {
  readonly gstin?: string;
  readonly gstRegistrationType?: PartyGstRegistrationType;
  readonly pan?: string;
  readonly state?: string;
  readonly country?: string;
  readonly companyName?: string;
  readonly representativeName?: string;
  readonly salesRepName?: string;
  readonly isLost?: boolean;
  readonly address?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly creditPeriodDays?: number;
  readonly creditLimitPaise?: Paise;
  readonly tdsDeducteeCategory?: TdsDeducteeCategory;
}

export interface LedgerRecord {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly alias?: string;
  readonly groupId: string;
  readonly openingBalancePaise: Paise;
  readonly openingBalanceSide: BalanceSide;
  readonly isBillWise: boolean;
  readonly isSystem: boolean;
  readonly isDeleted: boolean;
  readonly hsnCode?: string;
  readonly gstRateBps?: number;
  readonly taxLedgerRole?: TaxLedgerRole;
  readonly tdsDeductible?: boolean;
  readonly defaultTdsNatureId?: string;
  readonly party?: PartyLedgerDetails;
  readonly bank?: BankLedgerDetails;
  readonly importBatchId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type VoucherTypeCode =
  | 'CONTRA'
  | 'PAYMENT'
  | 'RECEIPT'
  | 'JOURNAL'
  | 'SALES'
  | 'PURCHASE'
  | 'CREDIT_NOTE'
  | 'DEBIT_NOTE'
  | 'STOCK_JOURNAL';

export interface VoucherTypeRecord {
  readonly id: string;
  readonly code: VoucherTypeCode;
  readonly name: string;
  readonly nameKey: string;
  readonly isReserved: boolean;
  readonly numberingPrefix: string;
  readonly nextNumber: number;
}

export interface VoucherRecord {
  readonly id: string;
  readonly voucherTypeId: string;
  readonly voucherNumber: string;
  readonly referenceNo?: string;
  readonly dateIso: IsoDate;
  readonly financialYearId: string;
  readonly narration: string;
  readonly status: 'posted' | 'cancelled';
  readonly placeOfSupply?: string;
  readonly isReverseCharge?: boolean;
  readonly companyGstTypeSnapshot?: GstRegistrationType;
  readonly isDeleted: boolean;
  readonly importBatchId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface VoucherCounterRecord {
  readonly id: string;
  readonly voucherTypeId: string;
  readonly financialYearId: string;
  readonly nextNumber: number;
}

export interface VoucherEntryRecord {
  readonly id: string;
  readonly voucherId: string;
  readonly ledgerId: string;
  readonly amountPaise: Paise;
  readonly side: BalanceSide;
  readonly sequence: number;
  readonly bankDateIso?: IsoDate;
}

export type BillRefType = 'New Ref' | 'Agst Ref' | 'Advance' | 'On Account';

export interface BillRefRecord {
  readonly id: string;
  readonly ledgerId: string;
  readonly voucherId: string;
  readonly refName: string;
  readonly type: BillRefType;
  readonly amountPaise: Paise;
  readonly side: BalanceSide;
  readonly dueDateIso?: IsoDate;
  readonly importBatchId?: string;
}

export type StockValuationMethod = 'weighted_average' | 'fifo';

export interface UnitRecord {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly symbol: string;
  readonly isCompound: boolean;
  readonly baseUnitId?: string;
  /** Number of base units in 1 compound unit (e.g. Box = 12 Pcs -> conversionFactor = 12). */
  readonly conversionFactor?: number;
  readonly decimalPlaces: number;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StockGroupRecord {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly parentId: string | null;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface GodownRecord {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly location?: string;
  readonly isDefault: boolean;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StockItemRecord {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly alias?: string;
  readonly stockGroupId: string | null;
  readonly unitId: string;
  readonly hsnCode?: string;
  /** GST rate in basis points (e.g. 18% = 1800). */
  readonly gstRateBps?: number;
  /** Reorder level in base milli-units (1 unit = 1000). */
  readonly reorderLevelMilli?: number;
  readonly valuationMethod?: StockValuationMethod;
  /** Opening quantity in base milli-units (1 unit = 1000). */
  readonly openingQtyMilli: number;
  /** Opening rate per base unit in paise. */
  readonly openingRatePaise: Paise;
  /** Exact opening valuation in paise. */
  readonly openingValuePaise: Paise;
  readonly openingGodownId?: string;
  readonly taxKind?: 'GST' | 'VAT';
  readonly supplyType?: 'Goods' | 'Services';
  readonly godownName?: string;
  readonly customFields?: Readonly<Record<string, string>>;
  readonly importBatchId?: string;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type StockDirection = 'in' | 'out';

export interface StockLineRecord {
  readonly id: string;
  readonly voucherId: string;
  readonly stockItemId: string;
  readonly godownId: string;
  readonly direction: StockDirection;
  /** Quantity entered in invoice row scaled x1000. */
  readonly enteredQtyMilli: number;
  readonly enteredUnitId: string;
  /** Normalized quantity in item's base unit scaled x1000. */
  readonly baseQtyMilli: number;
  /** Rate per entered unit in paise. */
  readonly ratePaise: Paise;
  /** Discount in basis points (10% = 1000). */
  readonly discountBps: number;
  /** Final line amount in integer paise after discount. */
  readonly amountPaise: Paise;
  readonly sequence: number;
}

export interface HsnSacRecord {
  readonly id: string;
  readonly code: string;
  readonly codeKey: string;
  readonly kind: 'HSN' | 'SAC';
  readonly description: string;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type GstRateScope = 'default' | 'hsn' | 'ledger' | 'stock_item';

export interface GstRateRuleRecord {
  readonly id: string;
  readonly scope: GstRateScope;
  readonly targetKey?: string; // hsnCode (normalized), ledgerId, or stockItemId when scope != 'default'
  readonly label: string;
  readonly gstRateBps: number;
  readonly cessRateBps: number;
  readonly effectiveFromIso: IsoDate;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface VoucherGstLineRecord {
  readonly id: string;
  readonly voucherId: string;
  readonly supplyDirection: 'output' | 'input';
  readonly supplyType: 'intra' | 'inter';
  readonly partyLedgerId?: string;
  readonly partyGstin?: string;
  readonly partyRegistrationType: PartyGstRegistrationType;
  readonly placeOfSupply: string;
  readonly isReverseCharge: boolean;
  readonly hsnCode?: string;
  readonly taxablePaise: Paise;
  readonly gstRateBps: number;
  readonly cessRateBps: number;
  readonly cgstPaise: Paise;
  readonly sgstPaise: Paise;
  readonly igstPaise: Paise;
  readonly cessPaise: Paise;
  readonly roundOffPaise: Paise;
  readonly sequence: number;
}

export interface TdsNatureRecord {
  readonly id: string;
  readonly section: string;
  readonly name: string;
  readonly nameKey: string;
  readonly rateIndHufBps: number;
  readonly rateOthersBps: number;
  readonly noPanRateBps: number;
  readonly singleThresholdPaise: Paise;
  readonly annualThresholdPaise: Paise;
  readonly effectiveFromIso: IsoDate;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface TdsEntryRecord {
  readonly id: string;
  readonly voucherId: string;
  readonly dateIso: IsoDate;
  readonly tdsNatureId: string;
  readonly section: string;
  readonly partyLedgerId: string;
  readonly expenseOrSourceLedgerId?: string;
  readonly grossAmountPaise: Paise;
  readonly tdsRateBps: number;
  readonly tdsAmountPaise: Paise;
  readonly withoutPan: boolean;
  readonly settledVoucherId?: string;
}

export interface AuditLogRecord {
  readonly id: string;
  readonly entityType:
    | 'company'
    | 'group'
    | 'ledger'
    | 'voucher'
    | 'settings'
    | 'import_batch'
    | 'unit'
    | 'stock_group'
    | 'stock_item'
    | 'godown'
    | 'hsn_sac'
    | 'gst_rate'
    | 'tds_nature'
    | 'financial_year';
  readonly entityId: string;
  readonly action:
    'create' | 'update' | 'soft_delete' | 'cancel' | 'bulk_create' | 'year_end_close';
  readonly summary: string;
  readonly beforeJson?: string;
  readonly afterJson?: string;
  readonly timestamp: string;
}

export type ImportBatchKind = 'ledgers' | 'parties' | 'vouchers' | 'bank_statement' | 'stock_items';

export interface ImportBatchRecord {
  readonly id: string;
  readonly kind: ImportBatchKind;
  readonly fileName?: string;
  readonly totalRows: number;
  readonly importedCount?: number;
  readonly skippedCount?: number;
  readonly errorCount?: number;
  readonly status?: 'committed' | 'undone';
  readonly metadataJson?: string;
  readonly createdAt: string;
  readonly undoneAt?: string;
}

export interface SettingRecord {
  readonly key: string;
  readonly value: unknown;
}

export type CtrlInvoiceTemplate = 'minimal' | 'tally' | 'modern' | 'classic' | 'wholesale';
export type CtrlBillStatus = 'approved' | 'pending_approval' | 'correction';
export type CtrlBillKind = 'tax_invoice' | 'proforma' | 'purchase';

export interface CtrlBillLineRecord {
  readonly id: string;
  readonly stockItemId?: string;
  readonly itemName: string;
  readonly qtyMilli: number;
  readonly ratePaise: Paise;
  readonly unitSymbol: string;
  readonly hsnCode?: string;
  readonly godownName?: string;
  readonly gstRateBps: number;
  readonly batchNo?: string;
  readonly customFields?: Readonly<Record<string, string>>;
  readonly taxablePaise: Paise;
  readonly taxPaise: Paise;
  readonly totalPaise: Paise;
}

export interface CtrlBillRecord {
  readonly id: string;
  readonly kind: CtrlBillKind;
  readonly billNumber: string;
  readonly voucherId?: string;
  readonly companyId: string;
  readonly customerLedgerId: string;
  readonly customerName: string;
  readonly bankLedgerId?: string;
  readonly taxType: 'intra' | 'inter';
  readonly billingDateIso: IsoDate;
  readonly renewalDateIso?: IsoDate;
  readonly invoiceTemplate: CtrlInvoiceTemplate;
  readonly status: CtrlBillStatus;
  readonly salesRepName?: string;
  readonly addToBill: boolean;
  readonly consigneeName?: string;
  readonly consigneeAddress?: string;
  readonly dispatchDetails?: string;
  readonly orderNo?: string;
  readonly supplierInvoiceNo?: string;
  readonly billAttachmentDataUrl?: string;
  readonly scannedQrRaw?: string;
  readonly remark?: string;
  readonly taxablePaise: Paise;
  readonly taxPaise: Paise;
  readonly roundOffPaise: Paise;
  readonly totalPaise: Paise;
  readonly lines: readonly CtrlBillLineRecord[];
  readonly createdByName: string;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type CtrlTeamRole = 'super_admin' | 'admin' | 'sales' | 'accountant';
export type CtrlTeamApprovalMode = 'with_approval' | 'without_approval';

export interface CtrlTeamMemberRecord {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: CtrlTeamRole;
  readonly approvalMode: CtrlTeamApprovalMode;
  readonly isDeleted: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}
