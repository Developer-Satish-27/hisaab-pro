import { describe, expect, it } from 'vitest';
import { parseVoiceSalesCommand, type VoiceCatalogItem } from './voiceSalesParser';

const CATALOG: readonly VoiceCatalogItem[] = [
  {
    id: 'item-1',
    name: 'LED Bulb 9W',
    unitSymbol: 'PCS',
    hsnCode: '8539',
    openingRatePaise: 12000,
    gstRateBps: 1800,
  },
  {
    id: 'item-2',
    name: 'Basmati Rice',
    unitSymbol: 'KG',
    hsnCode: '1006',
    openingRatePaise: 9000,
    gstRateBps: 500,
  },
  {
    id: 'item-3',
    name: 'Smart Router',
    unitSymbol: 'NOS',
    hsnCode: '8517',
    openingRatePaise: 150000,
    gstRateBps: 1800,
  },
];

describe('voiceSalesParser — Hindi / English / Hinglish Stock + Price + Qty Speech Parser', () => {
  it('parses English spoken item, qty, price and matches catalog item', () => {
    const res = parseVoiceSalesCommand('Add 5 pcs LED Bulb price 140', CATALOG);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      stockItemId: 'item-1',
      itemName: 'LED Bulb 9W',
      qty: 5,
      rate: 140,
      unitSymbol: 'PCS',
      gstPct: 18,
    });
  });

  it('parses Hindi & Hinglish phrases with Devanagari numbers and number words', () => {
    const res = parseVoiceSalesCommand('दो किलो Basmati Rice दाम 110 रुपये', CATALOG);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      stockItemId: 'item-2',
      itemName: 'Basmati Rice',
      qty: 2,
      rate: 110,
      unitSymbol: 'KG',
    });

    const multiSau = parseVoiceSalesCommand('तीन पीस Smart Router कीमत 1200', CATALOG);
    expect(multiSau[0]).toMatchObject({
      stockItemId: 'item-3',
      itemName: 'Smart Router',
      qty: 3,
      rate: 1200,
    });
  });

  it('handles multiple items in one spoken sentence and catalog price fallback', () => {
    const res = parseVoiceSalesCommand('2 kg Rice and 3 pcs LED Bulb @ 110', CATALOG);
    expect(res).toHaveLength(2);
    expect(res[0]).toMatchObject({
      stockItemId: 'item-2',
      itemName: 'Basmati Rice',
      qty: 2,
      rate: 90, // catalog default rate ₹90
    });
    expect(res[1]).toMatchObject({
      stockItemId: 'item-1',
      itemName: 'LED Bulb 9W',
      qty: 3,
      rate: 110,
    });
  });

  it('supports custom non-catalog spoken stock names and bare number ordering', () => {
    const res = parseVoiceSalesCommand('Copper Wire 4 box 650', CATALOG);
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({
      stockItemId: undefined,
      itemName: 'Copper Wire',
      qty: 4,
      rate: 650,
      unitSymbol: 'BOX',
    });
  });
});
