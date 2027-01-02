import { describe, expect, it } from 'vitest';
import { addDaysIso, todayIso } from '../../core/dates';
import { QTY_SCALE } from '../../accounting/stock/units';
import { createCompany } from './companyRepository';
import { listVouchersWithEntries } from './voucherRepository';
import {
  convertProformaToTaxInvoice,
  loadCtrlBooksSnapshot,
  saveCtrlBill,
  setCtrlPartyLost,
  setDefaultCtrlBank,
  upsertCtrlBankAccount,
  upsertCtrlItem,
  upsertCtrlParty,
  upsertCtrlTeamMember,
} from './ctrlbooksRepository';

describe('CtrlBooks Company Mode Repository', () => {
  it('manages parties, custom-field items, banks, team members, balanced bills, proforma conversion, renewals, and lost status', async () => {
    const company = await createCompany({
      name: 'Apex Tech Private Limited',
      state: 'Maharashtra',
      fyStartIso: '2026-04-01',
      booksBeginIso: '2026-04-01',
      currencySymbol: '₹',
      features: { enableGst: true, enableInventory: true, enableBillWise: true },
    });

    // 1. Add Team Member & Default Bank
    const rep = await upsertCtrlTeamMember(company.dbName, {
      name: 'Rahul Sharma',
      email: 'rahul@apextech.in',
      role: 'sales',
      approvalMode: 'without_approval',
    });
    expect(rep.name).toBe('Rahul Sharma');

    const bank = await upsertCtrlBankAccount(company.dbName, {
      bankName: 'HDFC Bank',
      accountHolderName: company.name,
      accountNumber: '50200011223344',
      ifsc: 'HDFC0001234',
      branchName: 'Fort Mumbai',
      isDefaultBank: true,
    });
    await setDefaultCtrlBank(company.dbName, bank.id);

    // 2. Create Customer (To Collect) & Supplier (To Pay)
    const customer = await upsertCtrlParty(company.dbName, {
      partyType: 'Customer',
      name: 'Vikram Mehta',
      companyName: 'Mehta Retail',
      phone: '9876543210',
      email: 'accounts@mehtaretail.in',
      gstin: '27ABCDE1234F1Z0',
      salesRepName: rep.name,
      openingBalancePaise: 50000, // ₹500 opening collect
      balanceMode: 'collect',
    });

    const supplier = await upsertCtrlParty(company.dbName, {
      partyType: 'Supplier',
      name: 'Kiran Wholesalers',
      phone: '9123456789',
      email: 'kiran@wholesalers.in',
      openingBalancePaise: 20000, // ₹200 opening pay
      balanceMode: 'pay',
    });

    // 3. Create Item with Custom Field (Batch No.)
    const item = await upsertCtrlItem(company.dbName, {
      name: 'Cloud POS Subscription',
      hsnCode: '998314',
      qtyMilli: 10 * QTY_SCALE,
      ratePaise: 100000, // ₹1000
      unitSymbol: 'NOS',
      godownName: 'Main',
      taxKind: 'GST',
      gstRateBps: 1800, // 18%
      supplyType: 'Services',
      customFields: { 'Batch No.': 'BATCH-2026-01' },
    });
    expect(item.customFields?.['Batch No.']).toBe('BATCH-2026-01');

    // Before billing: both Customer & Supplier appear in partiesWithoutBills
    let snap = await loadCtrlBooksSnapshot(company);
    expect(snap.partiesWithoutBills.map((p) => p.ledger.id)).toContain(customer.id);
    expect(snap.defaultBankId).toBe(bank.id);

    // 4. Create Proforma Invoice first -> must NOT post double-entry ledger voucher
    const today = todayIso();
    const proforma = await saveCtrlBill(company, {
      kind: 'proforma',
      customerLedgerId: customer.id,
      bankLedgerId: bank.id,
      taxType: 'intra',
      billingDateIso: today,
      renewalDateIso: addDaysIso(today, 30),
      invoiceTemplate: 'modern',
      status: 'approved',
      salesRepName: rep.name,
      addToBill: true,
      lines: [
        {
          stockItemId: item.id,
          itemName: item.name,
          qtyMilli: 2 * QTY_SCALE,
          ratePaise: 100000,
          unitSymbol: 'NOS',
          hsnCode: '998314',
          gstRateBps: 1800,
          batchNo: 'BATCH-2026-01',
        },
      ],
    });
    expect(proforma.kind).toBe('proforma');
    expect(proforma.taxablePaise).toBe(200000);
    expect(proforma.taxPaise).toBe(36000);
    expect(proforma.totalPaise).toBe(236000);

    let vouchers = await listVouchersWithEntries(company.dbName);
    expect(vouchers).toHaveLength(0);

    // 5. Convert Proforma -> Tax Invoice -> posts balanced SALES voucher
    const convertedBill = await convertProformaToTaxInvoice(company, proforma.id);
    expect(convertedBill.kind).toBe('tax_invoice');
    expect(convertedBill.totalPaise).toBe(236000);
    expect(convertedBill.voucherId).toBeTruthy();

    vouchers = await listVouchersWithEntries(company.dbName);
    expect(vouchers).toHaveLength(1);
    const salesBundle = vouchers[0];
    if (!salesBundle) throw new Error('Expected linked SALES voucher bundle');
    const drTotal = salesBundle.entries
      .filter((e) => e.side === 'Dr')
      .reduce((acc, e) => acc + e.amountPaise, 0);
    const crTotal = salesBundle.entries
      .filter((e) => e.side === 'Cr')
      .reduce((acc, e) => acc + e.amountPaise, 0);
    expect(drTotal).toBe(crTotal);
    expect(drTotal).toBe(236000);

    // Verify Dashboard Revenue, Parties Without Bills, and Upcoming Renewal updated
    snap = await loadCtrlBooksSnapshot(company);
    expect(snap.metrics.overallRevenuePaise).toBe(236000);
    expect(snap.metrics.overallBillsCount).toBe(1);
    expect(snap.metrics.approvedBillsCount).toBe(1);
    expect(snap.partiesWithoutBills.map((p) => p.ledger.id)).not.toContain(customer.id);
    expect(snap.upcomingRenewals.some((b) => b.id === convertedBill.id)).toBe(true);
    expect(snap.metrics.toCollectPaise).toBe(286000); // ₹500 opening + ₹2360 bill
    expect(snap.metrics.toPayPaise).toBe(20000); // ₹200 supplier opening

    // 6. Mark supplier as Lost Party -> appears in lostParties & disappears from partiesWithoutBills
    await setCtrlPartyLost(company.dbName, supplier, true);
    snap = await loadCtrlBooksSnapshot(company);
    expect(snap.lostParties.map((p) => p.ledger.id)).toContain(supplier.id);
    expect(snap.partiesWithoutBills.map((p) => p.ledger.id)).not.toContain(supplier.id);

    await setCtrlPartyLost(company.dbName, supplier, false);
    snap = await loadCtrlBooksSnapshot(company);
    expect(snap.lostParties).toHaveLength(0);

    // 7. Create Purchase Bill with attachment/QR metadata -> posts balanced PURCHASE voucher & INCREASES stock
    const purchaseBill = await saveCtrlBill(company, {
      kind: 'purchase',
      customerLedgerId: supplier.id,
      bankLedgerId: bank.id,
      taxType: 'intra',
      billingDateIso: today,
      invoiceTemplate: 'tally',
      addToBill: true,
      supplierInvoiceNo: 'SUP-INV-77',
      billAttachmentDataUrl: 'data:image/jpeg;base64,ZmFrZQ==',
      scannedQrRaw: '{"billNo":"SUP-INV-77"}',
      lines: [
        {
          stockItemId: item.id,
          itemName: item.name,
          qtyMilli: 3 * QTY_SCALE,
          ratePaise: 50000, // ₹500
          unitSymbol: 'NOS',
          hsnCode: '998314',
          gstRateBps: 1800,
        },
      ],
    });
    expect(purchaseBill.kind).toBe('purchase');
    expect(purchaseBill.billNumber).toMatch(/^PUR-INV-/);
    expect(purchaseBill.supplierInvoiceNo).toBe('SUP-INV-77');
    expect(purchaseBill.totalPaise).toBe(177000); // ₹1500 + 18% GST ₹270 = ₹1770

    vouchers = await listVouchersWithEntries(company.dbName);
    expect(vouchers).toHaveLength(2);
    const purBundle = vouchers.find((v) => v.voucher.id === purchaseBill.voucherId);
    expect(purBundle?.voucher.voucherNumber).toMatch(/^PUR-INV-/);
    const purDr =
      purBundle?.entries
        .filter((e) => e.side === 'Dr')
        .reduce((acc, e) => acc + e.amountPaise, 0) ?? 0;
    const purCr =
      purBundle?.entries
        .filter((e) => e.side === 'Cr')
        .reduce((acc, e) => acc + e.amountPaise, 0) ?? 0;
    expect(purDr).toBe(purCr);
    expect(purDr).toBe(177000);

    snap = await loadCtrlBooksSnapshot(company);
    expect(snap.purchaseBills).toHaveLength(1);
    expect(snap.metrics.overallRevenuePaise).toBe(236000); // Sales revenue unchanged
    expect(snap.metrics.toPayPaise).toBe(197000); // ₹200 opening + ₹1770 purchase payable
    const updatedItem = snap.items.find((i) => i.item.id === item.id);
    // Opening 10 - Sales 2 + Purchase 3 = 11 units
    expect(updatedItem?.currentQtyMilli).toBe(11 * QTY_SCALE);
  });
});
