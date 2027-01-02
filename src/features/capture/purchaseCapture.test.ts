import { describe, expect, it } from 'vitest';
import { parseCreditorBillQr, parseIndianBillText } from './purchaseCapture';

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

describe('purchaseCapture — Creditor QR & Bill Text OCR Parser', () => {
  it('decodes Indian GST e-Invoice signed JWT QR into Supplier GSTIN, Bill No, Date, HSN, and Total', () => {
    const header = toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const payload = toBase64Url(
      JSON.stringify({
        data: JSON.stringify({
          SellerGstin: '27AAACP1234A1Z5',
          BuyerGstin: '27AABCU9603R1ZM',
          DocNo: 'INV/26-27/089',
          DocDt: '15/12/2026',
          TotInvVal: 14750,
          MainHsnCode: '8517',
          Irn: 'abc123irn',
        }),
      })
    );
    const jwt = `${header}.${payload}.fakesig`;

    const parsed = parseCreditorBillQr(jwt, '27AABCU9603R1ZM');
    expect(parsed).not.toBeNull();
    expect(parsed?.gstin).toBe('27AAACP1234A1Z5');
    expect(parsed?.billNo).toBe('INV/26-27/089');
    expect(parsed?.billingDateIso).toBe('2026-12-15');
    expect(parsed?.totalAmount).toBe(14750);
    expect(parsed?.taxType).toBe('intra');
    expect(parsed?.items[0]?.hsnCode).toBe('8517');
  });

  it('decodes structured JSON creditor bill QR with multi-line items & inter-state detection', () => {
    const jsonQr = JSON.stringify({
      supplierName: 'Delhi Wholesale Hub',
      gstin: '07AAACD9999B1Z2',
      phone: '9811223344',
      billNo: 'DL-402',
      date: '2026-12-29',
      items: [
        { itemName: 'Smart Router', qty: 4, rate: 1200, hsnCode: '8517', gstPct: 18 },
        { itemName: 'CAT6 Cable Box', qty: 2, rate: 2500, gstPct: 18 },
      ],
    });

    const parsed = parseCreditorBillQr(jsonQr, '27AABCU9603R1ZM');
    expect(parsed).not.toBeNull();
    expect(parsed?.supplierName).toBe('Delhi Wholesale Hub');
    expect(parsed?.gstin).toBe('07AAACD9999B1Z2');
    expect(parsed?.taxType).toBe('inter');
    expect(parsed?.items).toHaveLength(2);
    expect(parsed?.items[0]).toMatchObject({
      itemName: 'Smart Router',
      qty: 4,
      rate: 1200,
      gstPct: 18,
    });
  });

  it('decodes UPI creditor payment QR and pipe-delimited supplier QR', () => {
    const upi = 'upi://pay?pa=sharma@okaxis&pn=Sharma%20Distributors&am=4500&tn=BILL-91';
    const upiParsed = parseCreditorBillQr(upi);
    expect(upiParsed).not.toBeNull();
    expect(upiParsed?.supplierName).toBe('Sharma Distributors');
    expect(upiParsed?.billNo).toBe('BILL-91');
    expect(upiParsed?.totalAmount).toBe(4500);

    const pipe = '27AAACP1234A1Z5|BILL-550|28-12-2026|9200';
    const pipeParsed = parseCreditorBillQr(pipe, '27AABCU9603R1ZM');
    expect(pipeParsed?.gstin).toBe('27AAACP1234A1Z5');
    expect(pipeParsed?.billNo).toBe('BILL-550');
    expect(pipeParsed?.billingDateIso).toBe('2026-12-28');
    expect(pipeParsed?.totalAmount).toBe(9200);
  });

  it('extracts supplier, GSTIN, bill no, date, items & grand total from Indian bill OCR text', () => {
    const ocrText = `
      Bharat Electronics Traders
      GSTIN: 27AAACB1234F1Z9
      Phone: +91 9822334455
      Invoice No: BET-2026-118
      Date: 30/12/2026
      1. LED Bulb 9W 10 pcs @ 95 18%
      2. Extension Board 2 pcs @ 350 18%
      Grand Total: ₹ 1,947.00
    `;

    const parsed = parseIndianBillText(ocrText, '27AABCU9603R1ZM');
    expect(parsed).not.toBeNull();
    expect(parsed?.supplierName).toBe('Bharat Electronics Traders');
    expect(parsed?.gstin).toBe('27AAACB1234F1Z9');
    expect(parsed?.phone).toBe('9822334455');
    expect(parsed?.billNo).toBe('BET-2026-118');
    expect(parsed?.billingDateIso).toBe('2026-12-30');
    expect(parsed?.totalAmount).toBe(1947);
    expect(parsed?.items).toHaveLength(2);
    expect(parsed?.items[0]).toMatchObject({
      itemName: 'LED Bulb 9W',
      qty: 10,
      rate: 95,
      gstPct: 18,
    });
  });
});
