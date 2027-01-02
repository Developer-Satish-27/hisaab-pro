import { useMemo, useState, type SyntheticEvent } from 'react';
import { Minus, Plus, X } from 'lucide-react';
import type {
  CompanyRecord,
  CtrlBillKind,
  CtrlBillRecord,
  CtrlInvoiceTemplate,
  CtrlTeamApprovalMode,
  CtrlTeamRole,
  LedgerRecord,
  StockItemRecord,
} from '../../accounting/types';
import { fromQtyMilli, QTY_SCALE, toQtyMilli } from '../../accounting/stock/units';
import { todayIso } from '../../core/dates';
import { formatINR, roundHalfUpRatio, toPaise } from '../../core/money';
import {
  saveCtrlBill,
  upsertCtrlItem,
  upsertCtrlParty,
  upsertCtrlTeamMember,
  type CtrlBooksSnapshot,
} from '../../data/repositories/ctrlbooksRepository';
import { useCtrlBooks } from './useCtrlBooks';
import { InvoicePreviewModal } from './InvoicePreviewModal';
import { PurchaseCapturePanel } from '../capture/PurchaseCapturePanel';
import { VoiceSalesBar } from '../capture/VoiceSalesBar';
import type { CapturedPurchaseBill } from '../capture/purchaseCapture';
import type { ParsedVoiceSalesItem } from '../capture/voiceSalesParser';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

function formatNumInput(paise: number): string {
  if (!paise) return '';
  return (paise / 100).toFixed(paise % 100 === 0 ? 0 : 2);
}

export interface CtrlPartyPrefill {
  readonly partyType?: 'Customer' | 'Supplier';
  readonly name?: string;
  readonly companyName?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly gstin?: string;
  readonly balanceMode?: 'collect' | 'pay';
}

export function CtrlPartyModal({
  dbName,
  existing,
  prefill,
  defaultSalesRep,
  onSaved,
  onClose,
}: {
  readonly dbName: string;
  readonly existing?: LedgerRecord;
  readonly prefill?: CtrlPartyPrefill;
  readonly defaultSalesRep: string;
  readonly onSaved: (ledger: LedgerRecord) => Promise<void> | void;
  readonly onClose: () => void;
}) {
  const isSupplier =
    prefill?.partyType === 'Supplier' || existing?.groupId === 'grp_sundry_creditors';
  const [partyType, setPartyType] = useState<'Customer' | 'Supplier'>(
    prefill?.partyType ?? (isSupplier ? 'Supplier' : 'Customer')
  );
  const [name, setName] = useState(
    existing?.party?.representativeName ?? existing?.name ?? prefill?.name ?? ''
  );
  const [companyName, setCompanyName] = useState(
    existing?.party?.companyName ?? prefill?.companyName ?? ''
  );
  const [phone, setPhone] = useState(existing?.party?.phone ?? prefill?.phone ?? '');
  const [email, setEmail] = useState(existing?.party?.email ?? prefill?.email ?? '');
  const [country, setCountry] = useState(existing?.party?.country ?? 'India');
  const [address, setAddress] = useState(existing?.party?.address ?? '');
  const [gstin, setGstin] = useState(existing?.party?.gstin ?? prefill?.gstin ?? '');
  const [salesRepName, setSalesRepName] = useState(
    existing?.party?.salesRepName ?? defaultSalesRep
  );
  const [openingText, setOpeningText] = useState(
    existing ? formatNumInput(existing.openingBalancePaise) : '0'
  );
  const [balanceMode, setBalanceMode] = useState<'collect' | 'pay'>(
    prefill?.balanceMode ?? (existing?.openingBalanceSide === 'Cr' ? 'pay' : 'collect')
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !email.trim()) {
      setError('Party Name, Phone, and Email are required.');
      return;
    }
    let openingPaise = 0;
    if (openingText.trim()) {
      try {
        openingPaise = Math.max(0, toPaise(openingText));
      } catch {
        setError('Invalid opening balance amount.');
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const saved = await upsertCtrlParty(dbName, {
        ledgerId: existing?.id,
        partyType,
        name,
        companyName,
        phone,
        email,
        country,
        address,
        gstin,
        salesRepName,
        openingBalancePaise: openingPaise,
        balanceMode,
      });
      await onSaved(saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="ctrl-party-modal"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{existing ? 'Edit Party' : 'Create Party'}</h2>
          <Button type="button" variant="ghost" size="icon" onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Party Name *</label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                className="h-11"
                required
                data-testid="ctrl-party-name"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Party Type *</label>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant={partyType === 'Customer' ? 'default' : 'outline'}
                  className="h-11"
                  onClick={() => {
                    setPartyType('Customer');
                  }}
                >
                  Customer
                </Button>
                <Button
                  type="button"
                  variant={partyType === 'Supplier' ? 'default' : 'outline'}
                  className="h-11"
                  onClick={() => {
                    setPartyType('Supplier');
                  }}
                >
                  Supplier
                </Button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Company Name (optional)</label>
              <Input
                value={companyName}
                onChange={(e) => {
                  setCompanyName(e.target.value);
                }}
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Phone *</label>
              <Input
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                }}
                className="h-11"
                required
                data-testid="ctrl-party-phone"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Email *</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                }}
                className="h-11"
                required
                data-testid="ctrl-party-email"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Country *</label>
              <select
                value={country}
                onChange={(e) => {
                  setCountry(e.target.value);
                }}
                className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="India">India</option>
                <option value="UAE">UAE</option>
                <option value="USA">USA</option>
                <option value="UK">UK</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Address (optional)</label>
              <Input
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                }}
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">GST Number (optional)</label>
              <Input
                value={gstin}
                onChange={(e) => {
                  setGstin(e.target.value);
                }}
                placeholder="22AAAAA0000A1Z5"
                className="h-11 uppercase"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Sales Representative Name</label>
              <Input
                value={salesRepName}
                onChange={(e) => {
                  setSalesRepName(e.target.value);
                }}
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Opening Balance</label>
              <div className="flex gap-1.5">
                <Input
                  type="text"
                  inputMode="decimal"
                  value={openingText}
                  onChange={(e) => {
                    setOpeningText(e.target.value);
                  }}
                  className="h-11 flex-1"
                />
                <Button
                  type="button"
                  variant={balanceMode === 'collect' ? 'default' : 'outline'}
                  className="h-11 px-3"
                  onClick={() => {
                    setBalanceMode('collect');
                  }}
                >
                  Collect
                </Button>
                <Button
                  type="button"
                  variant={balanceMode === 'pay' ? 'destructive' : 'outline'}
                  className="h-11 px-3"
                  onClick={() => {
                    setBalanceMode('pay');
                  }}
                >
                  Pay
                </Button>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="min-h-[44px]"
              disabled={saving}
              data-testid="ctrl-party-submit"
            >
              {saving ? 'Saving...' : existing ? 'Save Party' : 'Create Party'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CtrlItemModal({
  snapshot,
  existing,
  onSaved,
  onClose,
}: {
  readonly snapshot: CtrlBooksSnapshot;
  readonly existing?: StockItemRecord;
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}) {
  const existingSummary = snapshot.items.find((i) => i.item.id === existing?.id);
  const [name, setName] = useState(existing?.name ?? '');
  const [hsnCode, setHsnCode] = useState(existing?.hsnCode ?? '');
  const [qtyText, setQtyText] = useState(existing ? fromQtyMilli(existing.openingQtyMilli) : '1');
  const [rateText, setRateText] = useState(
    existing ? formatNumInput(existing.openingRatePaise) : ''
  );
  const [unitSymbol, setUnitSymbol] = useState(existingSummary?.unitSymbol ?? 'NOS');
  const [godownName, setGodownName] = useState(existingSummary?.godownName ?? 'Main');
  const [taxKind, setTaxKind] = useState<'GST' | 'VAT'>(existing?.taxKind ?? 'GST');
  const [taxPctText, setTaxPctText] = useState(
    existing?.gstRateBps !== undefined ? String(existing.gstRateBps / 100) : '5'
  );
  const [supplyType, setSupplyType] = useState<'Goods' | 'Services'>(
    existing?.supplyType ?? 'Goods'
  );
  const [customValues, setCustomValues] = useState<Record<string, string>>(() => ({
    ...(existing?.customFields ?? {}),
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const computedValue = useMemo(() => {
    try {
      const q = toQtyMilli(qtyText || '0');
      const r = rateText.trim() ? toPaise(rateText) : 0;
      const val = Math.round((q * r) / QTY_SCALE);
      return formatINR(val, { showSymbol: false });
    } catch {
      return '0.00';
    }
  }, [qtyText, rateText]);

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Item Name is required.');
      return;
    }
    let qtyMilli = 0;
    let ratePaise = 0;
    try {
      qtyMilli = qtyText.trim() ? toQtyMilli(qtyText) : 0;
      ratePaise = rateText.trim() ? toPaise(rateText) : 0;
    } catch {
      setError('Please enter valid numeric Quantity and Rate.');
      return;
    }
    const taxPct = Number(taxPctText || '0');
    const gstRateBps = Number.isFinite(taxPct) ? Math.round(taxPct * 100) : 0;

    setSaving(true);
    setError(null);
    try {
      await upsertCtrlItem(snapshot.company.dbName, {
        itemId: existing?.id,
        name,
        hsnCode,
        qtyMilli,
        ratePaise,
        unitSymbol,
        godownName,
        taxKind,
        gstRateBps,
        supplyType,
        customFields: customValues,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="ctrl-item-modal"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{existing ? 'Edit Item' : 'Add Item'}</h2>
          <Button type="button" variant="ghost" size="icon" onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Item Name *</label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                }}
                className="h-11"
                required
                data-testid="ctrl-item-name"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">HSN Code</label>
              <Input
                value={hsnCode}
                onChange={(e) => {
                  setHsnCode(e.target.value);
                }}
                placeholder="e.g. 1111 / 2106"
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Quantity</label>
              <Input
                type="number"
                min="0"
                step="any"
                value={qtyText}
                onChange={(e) => {
                  setQtyText(e.target.value);
                }}
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Rate (₹)</label>
              <Input
                type="text"
                inputMode="decimal"
                value={rateText}
                onChange={(e) => {
                  setRateText(e.target.value);
                }}
                className="h-11"
                data-testid="ctrl-item-rate"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Value (Quantity × Rate)</label>
              <Input value={computedValue} readOnly className="h-11 bg-muted/40" />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Units</label>
              <Input
                value={unitSymbol}
                onChange={(e) => {
                  setUnitSymbol(e.target.value);
                }}
                placeholder="NOS, KGS, PCS..."
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Godown</label>
              <Input
                value={godownName}
                onChange={(e) => {
                  setGodownName(e.target.value);
                }}
                className="h-11"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Tax Rate</label>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={taxKind === 'GST' ? 'default' : 'outline'}
                  className="h-11"
                  onClick={() => {
                    setTaxKind('GST');
                  }}
                >
                  GST
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={taxKind === 'VAT' ? 'default' : 'outline'}
                  className="h-11"
                  onClick={() => {
                    setTaxKind('VAT');
                  }}
                >
                  VAT
                </Button>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  value={taxPctText}
                  onChange={(e) => {
                    setTaxPctText(e.target.value);
                  }}
                  className="h-11 flex-1"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Type of Supply</label>
              <select
                value={supplyType}
                onChange={(e) => {
                  setSupplyType(e.target.value as 'Goods' | 'Services');
                }}
                className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
              >
                <option value="Goods">Goods</option>
                <option value="Services">Services</option>
              </select>
            </div>
          </div>

          {snapshot.customItemFields.length > 0 && (
            <div className="rounded-xl border border-border bg-muted/20 p-3">
              <p className="mb-2 text-[11px] font-bold uppercase text-muted-foreground">
                Additional Fields
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {snapshot.customItemFields.map((field) => (
                  <div key={field}>
                    <label className="mb-1 block text-xs font-medium">{field}</label>
                    <Input
                      value={customValues[field] ?? ''}
                      onChange={(e) => {
                        setCustomValues((prev) => ({ ...prev, [field]: e.target.value }));
                      }}
                      className="h-10 bg-background"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="min-h-[44px]"
              disabled={saving}
              data-testid="ctrl-item-submit"
            >
              {saving ? 'Saving...' : existing ? 'Save Item' : 'Add Item'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function CtrlTeamModal({
  dbName,
  onSaved,
  onClose,
}: {
  readonly dbName: string;
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<CtrlTeamRole>('sales');
  const [approvalMode, setApprovalMode] = useState<CtrlTeamApprovalMode>('with_approval');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setError('Name and Email are required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await upsertCtrlTeamMember(dbName, {
        name,
        email,
        role,
        approvalMode,
      });
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
      role="dialog"
      aria-modal="true"
      data-testid="ctrl-team-modal"
    >
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-5 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Create Team Members</h2>
          <Button type="button" variant="ghost" size="icon" onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-3"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold">Name *</label>
            <Input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
              }}
              className="h-11"
              required
              data-testid="ctrl-team-name"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Email *</label>
            <Input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
              }}
              className="h-11"
              required
              data-testid="ctrl-team-email"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Access Passcode (local ref)</label>
            <Input
              type="password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
              }}
              placeholder="Verified via Email OTP on multi-device"
              className="h-11"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Role</label>
            <select
              value={role}
              onChange={(e) => {
                setRole(e.target.value as CtrlTeamRole);
              }}
              className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="sales">Sales</option>
              <option value="admin">Admin</option>
              <option value="accountant">Accountant</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Approval</label>
            <select
              value={approvalMode}
              onChange={(e) => {
                setApprovalMode(e.target.value as CtrlTeamApprovalMode);
              }}
              className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
            >
              <option value="with_approval">With Approval (Approval Required)</option>
              <option value="without_approval">Without Approval</option>
            </select>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="min-h-[44px]"
              disabled={saving}
              data-testid="ctrl-team-submit"
            >
              {saving ? 'Saving...' : 'Create Team Members'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface BillRowDraft {
  readonly id: string;
  readonly stockItemId: string;
  readonly itemName: string;
  readonly qty: number;
  readonly rateText: string;
  readonly unitSymbol: string;
  readonly hsnCode: string;
  readonly godownName: string;
  readonly gstPctText: string;
  readonly batchNo: string;
}

export function CtrlBillModal({
  snapshot,
  kind,
  existing,
  onSaved,
  onClose,
}: {
  readonly snapshot: CtrlBooksSnapshot;
  readonly kind: CtrlBillKind;
  readonly existing?: CtrlBillRecord;
  readonly onSaved: () => Promise<void>;
  readonly onClose: () => void;
}) {
  const isPurchase = kind === 'purchase';
  const orderedParties = useMemo(() => {
    if (!isPurchase) return snapshot.parties;
    return [...snapshot.parties].sort((a, b) => {
      if (a.partyType === b.partyType) return a.companyName.localeCompare(b.companyName);
      return a.partyType === 'Supplier' ? -1 : 1;
    });
  }, [isPurchase, snapshot.parties]);

  const [customerId, setCustomerId] = useState(
    existing?.customerLedgerId ?? orderedParties[0]?.ledger.id ?? ''
  );
  const [bankId, setBankId] = useState(existing?.bankLedgerId ?? snapshot.defaultBankId ?? '');
  const [taxType, setTaxType] = useState<'intra' | 'inter'>(existing?.taxType ?? 'intra');
  const [billingDateIso, setBillingDateIso] = useState(existing?.billingDateIso ?? todayIso());
  const [renewalDateIso, setRenewalDateIso] = useState(existing?.renewalDateIso ?? '');
  const [template, setTemplate] = useState<CtrlInvoiceTemplate>(
    existing?.invoiceTemplate ?? 'tally'
  );
  const [salesRepName, setSalesRepName] = useState(existing?.salesRepName ?? snapshot.company.name);
  const [addToBill, setAddToBill] = useState(existing?.addToBill ?? true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [consigneeName, setConsigneeName] = useState(existing?.consigneeName ?? '');
  const [consigneeAddress, setConsigneeAddress] = useState(existing?.consigneeAddress ?? '');
  const [dispatchDetails, setDispatchDetails] = useState(existing?.dispatchDetails ?? '');
  const [orderNo, setOrderNo] = useState(existing?.orderNo ?? '');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState(existing?.supplierInvoiceNo ?? '');
  const [billAttachmentDataUrl, setBillAttachmentDataUrl] = useState<string | undefined>(
    existing?.billAttachmentDataUrl
  );
  const [scannedQrRaw, setScannedQrRaw] = useState<string | undefined>(existing?.scannedQrRaw);
  const [capturedSupplierDraft, setCapturedSupplierDraft] = useState<CtrlPartyPrefill | null>(null);
  const [remark, setRemark] = useState(existing?.remark ?? '');
  const [showInlineParty, setShowInlineParty] = useState(false);

  const [rows, setRows] = useState<BillRowDraft[]>(() => {
    if (existing && existing.lines.length > 0) {
      return existing.lines.map((l) => ({
        id: l.id,
        stockItemId: l.stockItemId ?? '',
        itemName: l.itemName,
        qty: l.qtyMilli / QTY_SCALE,
        rateText: formatNumInput(l.ratePaise),
        unitSymbol: l.unitSymbol,
        hsnCode: l.hsnCode ?? '',
        godownName: l.godownName ?? 'Main',
        gstPctText: String(l.gstRateBps / 100),
        batchNo: l.batchNo ?? '',
      }));
    }
    const firstItem = snapshot.items[0];
    return [
      {
        id: 'row-1',
        stockItemId: firstItem?.item.id ?? '',
        itemName: firstItem?.item.name ?? '',
        qty: 1,
        rateText: firstItem ? formatNumInput(firstItem.item.openingRatePaise) : '0',
        unitSymbol: firstItem?.unitSymbol ?? 'NOS',
        hsnCode: firstItem?.item.hsnCode ?? '',
        godownName: firstItem?.godownName ?? 'Main',
        gstPctText: firstItem ? String((firstItem.item.gstRateBps ?? 500) / 100) : '5',
        batchNo: firstItem?.item.customFields?.['Batch No.'] ?? '',
      },
    ];
  });

  const [rowsTouched, setRowsTouched] = useState(Boolean(existing));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const updateRow = (idx: number, patch: Partial<BillRowDraft>) => {
    setRowsTouched(true);
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const handleSelectStockItem = (idx: number, stockItemId: string) => {
    const found = snapshot.items.find((it) => it.item.id === stockItemId);
    if (!found) {
      updateRow(idx, { stockItemId: '' });
      return;
    }
    updateRow(idx, {
      stockItemId: found.item.id,
      itemName: found.item.name,
      rateText: formatNumInput(found.item.openingRatePaise),
      unitSymbol: found.unitSymbol,
      hsnCode: found.item.hsnCode ?? '',
      godownName: found.godownName,
      gstPctText: String((found.item.gstRateBps ?? 500) / 100),
      batchNo: found.item.customFields?.['Batch No.'] ?? '',
    });
  };

  const totals = useMemo(() => {
    let taxable = 0;
    let tax = 0;
    for (const r of rows) {
      let ratePaise = 0;
      try {
        ratePaise = r.rateText.trim() ? toPaise(r.rateText) : 0;
      } catch {
        ratePaise = 0;
      }
      const qtyMilli = Math.max(1, Math.round(r.qty * QTY_SCALE));
      const gstBps = Math.round((Number(r.gstPctText || '0') || 0) * 100);
      const tVal = roundHalfUpRatio(ratePaise, qtyMilli, QTY_SCALE);
      const tTax = roundHalfUpRatio(tVal, gstBps, 10_000);
      taxable += tVal;
      tax += tTax;
    }
    return { taxable, tax, total: taxable + tax };
  }, [rows]);

  const handlePurchaseCaptured = (captured: CapturedPurchaseBill, nextPhoto?: string) => {
    if (nextPhoto) setBillAttachmentDataUrl(nextPhoto);
    if (captured.rawPayload) setScannedQrRaw(captured.rawPayload);
    if (captured.billingDateIso) setBillingDateIso(captured.billingDateIso);
    if (captured.billNo) setSupplierInvoiceNo(captured.billNo);
    if (captured.taxType) setTaxType(captured.taxType);

    if (captured.gstin || captured.supplierName || captured.phone) {
      const capGstin = captured.gstin?.toUpperCase();
      const capPhone = captured.phone;
      const capName = captured.supplierName?.toLowerCase();
      const matched = snapshot.parties.find((p) => {
        if (capGstin && p.gstin.toUpperCase() === capGstin) return true;
        if (capPhone && p.phone === capPhone) return true;
        if (capName && p.companyName.toLowerCase().includes(capName)) return true;
        return false;
      });

      if (matched) {
        setCustomerId(matched.ledger.id);
        setCapturedSupplierDraft(null);
      } else {
        setCapturedSupplierDraft({
          partyType: 'Supplier',
          balanceMode: 'pay',
          name: captured.supplierName ?? 'Creditor Supplier',
          companyName: captured.supplierName ?? 'Creditor Supplier',
          phone: captured.phone ?? '9999999999',
          email: captured.supplierName
            ? `${
                captured.supplierName
                  .toLowerCase()
                  .replace(/[^a-z0-9]/g, '')
                  .slice(0, 14) || 'supplier'
              }@vendor.local`
            : 'supplier@vendor.local',
          gstin: captured.gstin,
        });
      }
    }

    if (captured.items.length > 0) {
      const mappedRows: BillRowDraft[] = captured.items.map((cap, i) => {
        const lowerName = cap.itemName.toLowerCase();
        const catalogHit = snapshot.items.find(
          (it) =>
            (cap.hsnCode && it.item.hsnCode === cap.hsnCode) ||
            it.item.name.toLowerCase().includes(lowerName) ||
            lowerName.includes(it.item.name.toLowerCase())
        );
        return {
          id: `cap-${String(Date.now())}-${String(i)}`,
          stockItemId: catalogHit?.item.id ?? '',
          itemName: catalogHit?.item.name ?? cap.itemName,
          qty: Math.max(1, cap.qty),
          rateText: String(cap.rate),
          unitSymbol: cap.unitSymbol ?? catalogHit?.unitSymbol ?? 'NOS',
          hsnCode: cap.hsnCode ?? catalogHit?.item.hsnCode ?? '',
          godownName: catalogHit?.godownName ?? 'Main',
          gstPctText: String(
            cap.gstPct ?? (catalogHit ? (catalogHit.item.gstRateBps ?? 0) / 100 : 0)
          ),
          batchNo: '',
        };
      });
      setRows(mappedRows);
    }
  };

  const handleVoiceItemsAdded = (voiceItems: readonly ParsedVoiceSalesItem[]) => {
    const newRows: BillRowDraft[] = voiceItems.map((v, i) => {
      const catalogHit = v.stockItemId
        ? snapshot.items.find((it) => it.item.id === v.stockItemId)
        : undefined;
      return {
        id: `voice-${String(Date.now())}-${String(i)}`,
        stockItemId: catalogHit?.item.id ?? '',
        itemName: catalogHit?.item.name ?? v.itemName,
        qty: Math.max(1, v.qty),
        rateText:
          v.rate !== null
            ? String(v.rate)
            : catalogHit
              ? formatNumInput(catalogHit.item.openingRatePaise)
              : '0',
        unitSymbol: v.unitSymbol ?? catalogHit?.unitSymbol ?? 'NOS',
        hsnCode: v.hsnCode ?? catalogHit?.item.hsnCode ?? '',
        godownName: v.godownName ?? catalogHit?.godownName ?? 'Main',
        gstPctText: String(
          v.gstPct ?? (catalogHit ? (catalogHit.item.gstRateBps ?? 500) / 100 : 5)
        ),
        batchNo: '',
      };
    });

    setRows((prev) => {
      const firstRow = prev[0];
      const isBlankRow =
        prev.length === 1 &&
        Boolean(
          firstRow &&
          !firstRow.itemName.trim() &&
          (!firstRow.rateText.trim() || firstRow.rateText === '0')
        );
      if ((!rowsTouched && prev.length === 1) || isBlankRow) {
        return newRows;
      }
      return [...prev, ...newRows];
    });
    setRowsTouched(true);
  };

  const handleSubmit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!customerId) {
      setError(
        isPurchase
          ? 'Please select or add a Supplier / Creditor.'
          : 'Please select or add a Customer.'
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const parsedLines = rows.map((r) => ({
        stockItemId: r.stockItemId || undefined,
        itemName: r.itemName.trim() || 'Item',
        qtyMilli: Math.max(QTY_SCALE, Math.round(r.qty * QTY_SCALE)),
        ratePaise: r.rateText.trim() ? toPaise(r.rateText) : 0,
        unitSymbol: r.unitSymbol || 'NOS',
        hsnCode: r.hsnCode,
        godownName: r.godownName,
        gstRateBps: Math.round((Number(r.gstPctText || '0') || 0) * 100),
        batchNo: r.batchNo,
      }));

      await saveCtrlBill(snapshot.company, {
        billId: existing?.id,
        kind,
        customerLedgerId: customerId,
        bankLedgerId: bankId || undefined,
        taxType,
        billingDateIso,
        renewalDateIso: renewalDateIso || undefined,
        invoiceTemplate: template,
        salesRepName,
        addToBill,
        consigneeName,
        consigneeAddress,
        dispatchDetails,
        orderNo,
        supplierInvoiceNo,
        billAttachmentDataUrl,
        scannedQrRaw,
        remark,
        lines: parsedLines,
      });

      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      role="dialog"
      aria-modal="true"
      data-testid="ctrl-bill-modal"
    >
      <div className="max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-border bg-card p-4 shadow-2xl sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">
            {existing
              ? isPurchase
                ? 'Edit Purchase Bill'
                : 'Edit Bill'
              : kind === 'proforma'
                ? 'Create Proforma Invoice'
                : isPurchase
                  ? 'Create Purchase Bill'
                  : 'Create Bill'}
          </h2>
          <Button type="button" variant="ghost" size="icon" onClick={onClose}>
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSubmit(e);
          }}
          className="space-y-4"
        >
          {isPurchase && (
            <PurchaseCapturePanel
              companyGstin={snapshot.company.gstin}
              photoDataUrl={billAttachmentDataUrl}
              onPhotoChanged={setBillAttachmentDataUrl}
              onCaptured={handlePurchaseCaptured}
            />
          )}

          {/* Customer / Supplier + Invoice Details */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold">
                  {isPurchase ? 'Supplier / Creditor *' : 'Customer *'}
                </label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setShowInlineParty(true);
                  }}
                >
                  <Plus className="mr-1 size-3" aria-hidden="true" />
                  {isPurchase ? 'Add Supplier' : 'Add Party'}
                </Button>
              </div>
              <select
                value={customerId}
                onChange={(e) => {
                  setCustomerId(e.target.value);
                }}
                className="h-11 w-full rounded-lg border border-input bg-background px-3 text-sm"
                data-testid="ctrl-bill-customer"
              >
                <option value="">
                  {isPurchase
                    ? 'Select Supplier / Creditor...'
                    : 'Search customer name or phone...'}
                </option>
                {orderedParties.map((p) => (
                  <option key={p.ledger.id} value={p.ledger.id}>
                    {p.companyName} ({p.partyType === 'Supplier' ? 'Creditor' : p.phone})
                  </option>
                ))}
              </select>

              {isPurchase && capturedSupplierDraft && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="w-full text-xs font-semibold"
                  onClick={() => {
                    setShowInlineParty(true);
                  }}
                  data-testid="purchase-add-captured-supplier-btn"
                >
                  + Add Captured Supplier: {capturedSupplierDraft.companyName}
                  {capturedSupplierDraft.gstin ? ` (${capturedSupplierDraft.gstin})` : ''}
                </Button>
              )}

              {isPurchase && (
                <div>
                  <label className="mb-1 block text-[11px] font-semibold">
                    Supplier Bill / Inv No.
                  </label>
                  <Input
                    value={supplierInvoiceNo}
                    onChange={(e) => {
                      setSupplierInvoiceNo(e.target.value);
                    }}
                    placeholder="Creditor Invoice No."
                    className="h-10 text-xs"
                    data-testid="ctrl-bill-supplier-inv"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-xl border border-border p-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Company</label>
                <Input
                  value={snapshot.company.name}
                  readOnly
                  className="h-10 bg-muted/40 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Bank Account</label>
                <select
                  value={bankId}
                  onChange={(e) => {
                    setBankId(e.target.value);
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="">Default</option>
                  {snapshot.banks.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bank?.bankName ?? b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Tax Type</label>
                <select
                  value={taxType}
                  onChange={(e) => {
                    setTaxType(e.target.value as 'intra' | 'inter');
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="intra">CGST + SGST</option>
                  <option value="inter">IGST</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-semibold">Billing Date *</label>
                <Input
                  type="date"
                  value={billingDateIso}
                  onChange={(e) => {
                    setBillingDateIso(e.target.value);
                  }}
                  className="h-10 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">
                  Renewal Date (Optional)
                </label>
                <Input
                  type="date"
                  value={renewalDateIso}
                  onChange={(e) => {
                    setRenewalDateIso(e.target.value);
                  }}
                  className="h-10 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold">Invoice Template</label>
                <select
                  value={template}
                  onChange={(e) => {
                    setTemplate(e.target.value as CtrlInvoiceTemplate);
                  }}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="tally">Tally</option>
                  <option value="minimal">Minimal</option>
                  <option value="modern">Modern</option>
                  <option value="classic">Classic</option>
                  <option value="wholesale">Wholesale</option>
                </select>
              </div>
            </div>
          </div>

          {/* Advanced Details & Add-to-bill Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2">
            <button
              type="button"
              className="text-xs font-semibold text-primary underline"
              onClick={() => {
                setShowAdvanced((v) => !v);
              }}
            >
              {showAdvanced ? '▼ Hide' : '▶'} Advanced Details (Consignee / Ship To, Dispatch,
              Order)
            </button>

            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={addToBill}
                onChange={(e) => {
                  setAddToBill(e.target.checked);
                }}
              />
              <span>Add to bill (post accounting entry)</span>
            </label>
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-1 gap-2 rounded-xl border border-border p-3 sm:grid-cols-4">
              <Input
                value={consigneeName}
                onChange={(e) => {
                  setConsigneeName(e.target.value);
                }}
                placeholder="Consignee Name"
                className="h-10 text-xs"
              />
              <Input
                value={consigneeAddress}
                onChange={(e) => {
                  setConsigneeAddress(e.target.value);
                }}
                placeholder="Ship To Address"
                className="h-10 text-xs"
              />
              <Input
                value={dispatchDetails}
                onChange={(e) => {
                  setDispatchDetails(e.target.value);
                }}
                placeholder="Dispatch / LR No."
                className="h-10 text-xs"
              />
              <Input
                value={orderNo}
                onChange={(e) => {
                  setOrderNo(e.target.value);
                }}
                placeholder="Order No."
                className="h-10 text-xs"
              />
            </div>
          )}

          {!isPurchase && (
            <VoiceSalesBar
              catalogItems={snapshot.items.map((it) => ({
                id: it.item.id,
                name: it.item.name,
                unitSymbol: it.unitSymbol,
                hsnCode: it.item.hsnCode,
                godownName: it.godownName,
                openingRatePaise: it.item.openingRatePaise,
                gstRateBps: it.item.gstRateBps,
              }))}
              onAddVoiceItems={handleVoiceItemsAdded}
            />
          )}

          {/* Line Items */}
          <div className="space-y-2 rounded-xl border border-border p-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Items</span>
              <span className="text-xs text-muted-foreground">
                Sales Rep:{' '}
                <input
                  value={salesRepName}
                  onChange={(e) => {
                    setSalesRepName(e.target.value);
                  }}
                  className="ml-1 rounded border border-input bg-background px-2 py-1 text-xs"
                />
              </span>
            </div>

            {rows.map((r, idx) => (
              <div
                key={r.id}
                className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-muted/15 p-2 sm:grid-cols-8"
              >
                <div className="col-span-2">
                  <label className="block text-[10px] font-medium">Item</label>
                  <select
                    value={r.stockItemId}
                    onChange={(e) => {
                      handleSelectStockItem(idx, e.target.value);
                    }}
                    className="h-10 w-full rounded border border-input bg-background px-2 text-xs"
                    data-testid={`ctrl-bill-item-select-${String(idx)}`}
                  >
                    <option value="">-- Custom / Manual --</option>
                    {snapshot.items.map((it) => (
                      <option key={it.item.id} value={it.item.id}>
                        {it.item.name}
                      </option>
                    ))}
                  </select>
                  {!r.stockItemId && (
                    <Input
                      value={r.itemName}
                      onChange={(e) => {
                        updateRow(idx, { itemName: e.target.value });
                      }}
                      placeholder="Item or service name"
                      className="mt-1 h-9 text-xs"
                      data-testid={`ctrl-bill-item-name-${String(idx)}`}
                    />
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-medium">Qty</label>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-10 w-8"
                      onClick={() => {
                        updateRow(idx, { qty: Math.max(1, r.qty - 1) });
                      }}
                    >
                      <Minus className="size-3" aria-hidden="true" />
                    </Button>
                    <Input
                      type="number"
                      min="1"
                      value={String(r.qty)}
                      onChange={(e) => {
                        updateRow(idx, { qty: Math.max(1, Number(e.target.value || '1')) });
                      }}
                      className="h-10 text-center text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-10 w-8"
                      onClick={() => {
                        updateRow(idx, { qty: r.qty + 1 });
                      }}
                    >
                      <Plus className="size-3" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-medium">Rate (₹)</label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    value={r.rateText}
                    onChange={(e) => {
                      updateRow(idx, { rateText: e.target.value });
                    }}
                    className="h-10 text-xs"
                    data-testid={`ctrl-bill-item-rate-${String(idx)}`}
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-medium">HSN / Unit</label>
                  <Input
                    value={r.hsnCode}
                    onChange={(e) => {
                      updateRow(idx, { hsnCode: e.target.value });
                    }}
                    placeholder={r.unitSymbol}
                    className="h-10 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-medium">GST %</label>
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    value={r.gstPctText}
                    onChange={(e) => {
                      updateRow(idx, { gstPctText: e.target.value });
                    }}
                    className="h-10 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-medium">Batch No.</label>
                  <Input
                    value={r.batchNo}
                    onChange={(e) => {
                      updateRow(idx, { batchNo: e.target.value });
                    }}
                    className="h-10 text-xs"
                  />
                </div>

                <div className="flex items-end justify-end">
                  {rows.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-10 text-destructive"
                      onClick={() => {
                        setRows((prev) => prev.filter((_, i) => i !== idx));
                      }}
                    >
                      <X className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-[40px]"
              onClick={() => {
                setRows((prev) => [
                  ...prev,
                  {
                    id: `row-${String(Date.now())}`,
                    stockItemId: '',
                    itemName: '',
                    qty: 1,
                    rateText: '0',
                    unitSymbol: 'NOS',
                    hsnCode: '',
                    godownName: 'Main',
                    gstPctText: '5',
                    batchNo: '',
                  },
                ]);
              }}
            >
              <Plus className="mr-1 size-4" aria-hidden="true" />
              Add Item Row
            </Button>
          </div>

          {/* Remark & Summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Remark (Optional)</label>
              <Input
                value={remark}
                onChange={(e) => {
                  setRemark(e.target.value);
                }}
                placeholder="Enter an optional note for this bill"
                className="h-11"
              />
            </div>

            <div className="space-y-1 rounded-xl border border-border bg-muted/30 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Taxable Amount</span>
                <span>{formatINR(totals.taxable)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">
                  Tax ({taxType === 'intra' ? 'CGST+SGST' : 'IGST'})
                </span>
                <span>{formatINR(totals.tax)}</span>
              </div>
              <div className="flex justify-between border-t border-border pt-1 text-base font-bold">
                <span>Total</span>
                <span>{formatINR(totals.total)}</span>
              </div>
            </div>
          </div>

          {error && <p className="text-xs text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-[44px]" onClick={onClose}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="min-h-[44px]"
              disabled={saving}
              data-testid="ctrl-bill-submit"
            >
              {saving
                ? 'Saving...'
                : existing
                  ? 'Save Changes'
                  : kind === 'proforma'
                    ? 'Create Proforma'
                    : isPurchase
                      ? 'Save Purchase Bill'
                      : 'Create Bill'}
            </Button>
          </div>
        </form>

        {showInlineParty && (
          <CtrlPartyModal
            dbName={snapshot.company.dbName}
            prefill={
              capturedSupplierDraft ??
              (isPurchase ? { partyType: 'Supplier', balanceMode: 'pay' } : undefined)
            }
            defaultSalesRep={snapshot.company.name}
            onSaved={async (ledger) => {
              setShowInlineParty(false);
              setCapturedSupplierDraft(null);
              setCustomerId(ledger.id);
              await onSaved();
            }}
            onClose={() => {
              setShowInlineParty(false);
            }}
          />
        )}
      </div>
    </div>
  );
}

export function CtrlBooksGlobalModals({
  activeCompany,
}: {
  readonly activeCompany: CompanyRecord | null;
}) {
  const { snapshot, modal, closeModal, refresh } = useCtrlBooks();

  if (!snapshot || !activeCompany || modal.type === 'none') return null;

  if (modal.type === 'party') {
    return (
      <CtrlPartyModal
        dbName={activeCompany.dbName}
        existing={modal.party}
        defaultSalesRep={activeCompany.name}
        onSaved={async () => {
          closeModal();
          await refresh();
        }}
        onClose={closeModal}
      />
    );
  }

  if (modal.type === 'item') {
    return (
      <CtrlItemModal
        snapshot={snapshot}
        existing={modal.item}
        onSaved={refresh}
        onClose={closeModal}
      />
    );
  }

  if (modal.type === 'team') {
    return <CtrlTeamModal dbName={activeCompany.dbName} onSaved={refresh} onClose={closeModal} />;
  }

  if (modal.type === 'bill') {
    return (
      <CtrlBillModal
        snapshot={snapshot}
        kind={modal.kind}
        existing={modal.bill}
        onSaved={refresh}
        onClose={closeModal}
      />
    );
  }

  const customer = snapshot.parties.find(
    (p) => p.ledger.id === modal.bill.customerLedgerId
  )?.ledger;
  const bank =
    snapshot.banks.find((b) => b.id === modal.bill.bankLedgerId) ??
    snapshot.banks.find((b) => b.id === snapshot.defaultBankId);

  return (
    <InvoicePreviewModal
      bill={modal.bill}
      company={snapshot.company}
      customer={customer}
      bank={bank}
      onClose={closeModal}
    />
  );
}
