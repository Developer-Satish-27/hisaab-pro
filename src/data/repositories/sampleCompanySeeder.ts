import { DEFAULT_GROUP_IDS } from '../../accounting/defaultGroups';
import { DEFAULT_GODOWN_ID } from '../../accounting/defaultLedgers';
import { getFinancialYearRange, todayIso } from '../../core/dates';
import type { CompanyRecord } from '../../accounting/types';
import { computeGstinCheckChar } from '../../core/validation';
import { createCompany, deleteCompany, listCompanies } from './companyRepository';
import { createStockGroup, createStockItem, createUnit } from './inventoryRepository';
import { createLedger } from './ledgerRepository';
import { createStandardTaxLedgers } from './taxRepository';
import { createVoucher } from './voucherRepository';

function makeValidGstin(prefix14: string): string {
  const chk = computeGstinCheckChar(prefix14) ?? '0';
  return `${prefix14}${chk}`;
}

/**
 * Creates a realistic sample Indian trader company ("Bharat Hardware & Electricals (Demo)")
 * pre-populated with parties, inventory items, GST rates, Sales/Purchase/Payment/Receipt vouchers
 * so first-time users can explore Reports, GST Summary, and Invoice Print immediately offline.
 */
export async function seedSampleDemoCompany(): Promise<CompanyRecord> {
  const existing = await listCompanies();
  const baseName = 'Bharat Hardware & Electricals (Demo)';
  let companyName = baseName;
  let counter = 2;
  while (existing.some((c) => c.name.toLowerCase() === companyName.toLowerCase())) {
    companyName = `Bharat Hardware & Electricals (Demo ${String(counter)})`;
    counter += 1;
  }

  const fyStartIso = getFinancialYearRange(todayIso()).startIso;
  const company = await createCompany({
    name: companyName,
    address: 'Shop 14, Lamington Market, Grant Road East, Mumbai 400007',
    state: 'Maharashtra',
    fyStartIso,
    booksBeginIso: fyStartIso,
    gstin: makeValidGstin('27AABCB1234F1Z'),
    gstRegistrationType: 'Regular',
    currencySymbol: '₹',
    features: {
      enableGst: true,
      enableInventory: true,
      enableGodowns: true,
      enableBillWise: true,
    },
  });

  const dbName = company.dbName;

  try {
    // Standard GST + TDS + Round-Off ledgers under Duties & Taxes / Indirect Expenses
    const taxRes = await createStandardTaxLedgers(dbName, { includeTds: true });
    const allTaxLedgers = [...taxRes.created, ...taxRes.existing];
    const cgstOutLedger =
      allTaxLedgers.find((l) => l.taxLedgerRole === 'cgst_output') ??
      allTaxLedgers.find((l) => l.name.toLowerCase().includes('cgst'));
    const sgstOutLedger =
      allTaxLedgers.find((l) => l.taxLedgerRole === 'sgst_output') ??
      allTaxLedgers.find((l) => l.name.toLowerCase().includes('sgst'));
    const cgstInLedger =
      allTaxLedgers.find((l) => l.taxLedgerRole === 'cgst_input') ?? cgstOutLedger;
    const sgstInLedger =
      allTaxLedgers.find((l) => l.taxLedgerRole === 'sgst_input') ?? sgstOutLedger;

    // Opening Stock total = 50*₹90 (₹4,500) + 40*₹75 (₹3,000) = ₹7,500 (750,000 paise)
    // Kept balanced between Stock-in-Hand (Dr) and Proprietor Capital A/c (Cr)
    const openingStockPaise = 750_000;

    // Core chart of accounts for sample business
    const [capitalLedger, bankLedger, salesLedger, purchaseLedger, rentLedger, debtor, creditor] =
      await Promise.all([
        createLedger(dbName, {
          name: 'Proprietor Capital A/c',
          groupId: DEFAULT_GROUP_IDS.CAPITAL_ACCOUNT,
          openingBalancePaise: openingStockPaise,
          openingBalanceSide: 'Cr',
          isBillWise: false,
        }),
        createLedger(dbName, {
          name: 'SBI Current A/c',
          groupId: DEFAULT_GROUP_IDS.BANK_ACCOUNTS,
          openingBalancePaise: 0,
          openingBalanceSide: 'Dr',
          isBillWise: false,
          bank: {
            bankName: 'State Bank of India',
            accountNumber: '309900112233',
            ifsc: 'SBIN0000300',
          },
        }),
        createLedger(dbName, {
          name: 'Local Sales 18%',
          groupId: DEFAULT_GROUP_IDS.SALES_ACCOUNTS,
          openingBalancePaise: 0,
          openingBalanceSide: 'Cr',
          isBillWise: false,
          gstRateBps: 1800,
        }),
        createLedger(dbName, {
          name: 'Local Purchase 18%',
          groupId: DEFAULT_GROUP_IDS.PURCHASE_ACCOUNTS,
          openingBalancePaise: 0,
          openingBalanceSide: 'Dr',
          isBillWise: false,
          gstRateBps: 1800,
        }),
        createLedger(dbName, {
          name: 'Shop Rent',
          groupId: DEFAULT_GROUP_IDS.INDIRECT_EXPENSES,
          openingBalancePaise: 0,
          openingBalanceSide: 'Dr',
          isBillWise: false,
        }),
        createLedger(dbName, {
          name: 'Sharma Builders & Co.',
          alias: 'Sharma',
          groupId: DEFAULT_GROUP_IDS.SUNDRY_DEBTORS,
          openingBalancePaise: 0,
          openingBalanceSide: 'Dr',
          isBillWise: true,
          party: {
            state: 'Maharashtra',
            gstin: makeValidGstin('27AABCS4567K1Z'),
            gstRegistrationType: 'Regular',
            address: 'Plot 21, Andheri West, Mumbai',
            phone: '9820012345',
            creditPeriodDays: 30,
          },
        }),
        createLedger(dbName, {
          name: 'Metro Electricals Pvt Ltd',
          alias: 'Metro',
          groupId: DEFAULT_GROUP_IDS.SUNDRY_CREDITORS,
          openingBalancePaise: 0,
          openingBalanceSide: 'Cr',
          isBillWise: true,
          party: {
            state: 'Maharashtra',
            gstin: makeValidGstin('27AABCM7890P1Z'),
            gstRegistrationType: 'Regular',
            address: 'Bhiwandi Industrial Estate, Thane',
            phone: '9820098765',
            creditPeriodDays: 15,
          },
        }),
        createLedger(dbName, {
          name: 'Stock-in-Hand',
          groupId: DEFAULT_GROUP_IDS.STOCK_IN_HAND,
          openingBalancePaise: openingStockPaise,
          openingBalanceSide: 'Dr',
          isBillWise: false,
        }),
      ]);

    // Inventory masters: Pcs, Box (= 12 Pcs), Electricals group, 2 items
    const pcsUnit = await createUnit(dbName, { name: 'Pieces', symbol: 'Pcs', decimalPlaces: 0 });
    await createUnit(dbName, {
      name: 'Box',
      symbol: 'Box',
      isCompound: true,
      baseUnitId: pcsUnit.id,
      conversionFactor: 12,
      decimalPlaces: 0,
    });
    const elecGroup = await createStockGroup(dbName, { name: 'Electricals' });
    const bulbItem = await createStockItem(dbName, {
      name: 'LED Bulb 9W',
      stockGroupId: elecGroup.id,
      unitId: pcsUnit.id,
      hsnCode: '8539',
      gstRateBps: 1800,
      openingQtyMilli: 50_000,
      openingRatePaise: 9000,
      openingGodownId: DEFAULT_GODOWN_ID,
      reorderLevelMilli: 15_000,
    });
    await createStockItem(dbName, {
      name: 'PVC Conduit Pipe 20mm',
      stockGroupId: elecGroup.id,
      unitId: pcsUnit.id,
      hsnCode: '3917',
      gstRateBps: 1800,
      openingQtyMilli: 40_000,
      openingRatePaise: 7500,
      openingGodownId: DEFAULT_GODOWN_ID,
      reorderLevelMilli: 10_000,
    });

    // Sample vouchers dated inside the active FY
    const capDate = fyStartIso;
    const txDate = todayIso() >= fyStartIso ? todayIso() : fyStartIso;

    // 1. Capital Receipt ₹2,00,000 into SBI Bank
    await createVoucher(dbName, {
      voucherTypeCode: 'RECEIPT',
      dateIso: capDate,
      narration: 'Proprietor opening business capital',
      entries: [
        { ledgerId: bankLedger.id, amountPaise: 20_000_000, side: 'Dr', bankDateIso: capDate },
        { ledgerId: capitalLedger.id, amountPaise: 20_000_000, side: 'Cr' },
      ],
    });

    // 2. Purchase 20 Pcs LED Bulb @ ₹95 + 18% CGST+SGST = ₹1,900 + ₹171 + ₹171 = ₹2,242
    if (cgstInLedger && sgstInLedger) {
      await createVoucher(dbName, {
        voucherTypeCode: 'PURCHASE',
        dateIso: txDate,
        referenceNo: 'ME/INV-101',
        narration: 'Sample wholesale purchase with GST',
        placeOfSupply: 'Maharashtra',
        entries: [
          { ledgerId: purchaseLedger.id, amountPaise: 190_000, side: 'Dr' },
          { ledgerId: cgstInLedger.id, amountPaise: 17_100, side: 'Dr' },
          { ledgerId: sgstInLedger.id, amountPaise: 17_100, side: 'Dr' },
          { ledgerId: creditor.id, amountPaise: 224_200, side: 'Cr' },
        ],
        stockLines: [
          {
            stockItemId: bulbItem.id,
            godownId: DEFAULT_GODOWN_ID,
            direction: 'in',
            enteredQtyMilli: 20_000,
            enteredUnitId: pcsUnit.id,
            baseQtyMilli: 20_000,
            ratePaise: 9500,
            discountBps: 0,
            amountPaise: 190_000,
          },
        ],
        gstLines: [
          {
            supplyDirection: 'input',
            supplyType: 'intra',
            partyLedgerId: creditor.id,
            partyGstin: creditor.party?.gstin,
            partyRegistrationType: 'Regular',
            placeOfSupply: 'Maharashtra',
            isReverseCharge: false,
            hsnCode: '8539',
            taxablePaise: 190_000,
            gstRateBps: 1800,
            cessRateBps: 0,
            cgstPaise: 17_100,
            sgstPaise: 17_100,
            igstPaise: 0,
            cessPaise: 0,
            roundOffPaise: 0,
          },
        ],
      });
    }

    // 3. Sales 15 Pcs LED Bulb @ ₹150 + 18% CGST+SGST = ₹2,250 + ₹202.50 + ₹202.50 = ₹2,655
    if (cgstOutLedger && sgstOutLedger) {
      await createVoucher(dbName, {
        voucherTypeCode: 'SALES',
        dateIso: txDate,
        referenceNo: 'BHE/001',
        narration: 'Sample B2B GST invoice to Sharma Builders',
        placeOfSupply: 'Maharashtra',
        entries: [
          { ledgerId: debtor.id, amountPaise: 265_500, side: 'Dr' },
          { ledgerId: salesLedger.id, amountPaise: 225_000, side: 'Cr' },
          { ledgerId: cgstOutLedger.id, amountPaise: 20_250, side: 'Cr' },
          { ledgerId: sgstOutLedger.id, amountPaise: 20_250, side: 'Cr' },
        ],
        stockLines: [
          {
            stockItemId: bulbItem.id,
            godownId: DEFAULT_GODOWN_ID,
            direction: 'out',
            enteredQtyMilli: 15_000,
            enteredUnitId: pcsUnit.id,
            baseQtyMilli: 15_000,
            ratePaise: 15_000,
            discountBps: 0,
            amountPaise: 225_000,
          },
        ],
        gstLines: [
          {
            supplyDirection: 'output',
            supplyType: 'intra',
            partyLedgerId: debtor.id,
            partyGstin: debtor.party?.gstin,
            partyRegistrationType: 'Regular',
            placeOfSupply: 'Maharashtra',
            isReverseCharge: false,
            hsnCode: '8539',
            taxablePaise: 225_000,
            gstRateBps: 1800,
            cessRateBps: 0,
            cgstPaise: 20_250,
            sgstPaise: 20_250,
            igstPaise: 0,
            cessPaise: 0,
            roundOffPaise: 0,
          },
        ],
      });
    }

    // 4. Payment ₹8,000 Shop Rent via SBI Bank
    await createVoucher(dbName, {
      voucherTypeCode: 'PAYMENT',
      dateIso: txDate,
      referenceNo: 'CHQ-1041',
      narration: 'Monthly shop rent payment',
      entries: [
        { ledgerId: rentLedger.id, amountPaise: 800_000, side: 'Dr' },
        { ledgerId: bankLedger.id, amountPaise: 800_000, side: 'Cr' },
      ],
    });

    return company;
  } catch (err) {
    await deleteCompany(company.id).catch(() => undefined);
    throw err;
  }
}
