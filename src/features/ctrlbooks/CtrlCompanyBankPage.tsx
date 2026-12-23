import { useState, type ChangeEvent, type SyntheticEvent } from 'react';
import { Building2, Check, Landmark, Pencil, Plus, Trash2, Upload, X } from 'lucide-react';
import type { CompanyRecord, LedgerRecord } from '../../accounting/types';
import {
  deleteCtrlLedgerSafe,
  setDefaultCtrlBank,
  updateCtrlCompanyProfile,
  upsertCtrlBankAccount,
} from '../../data/repositories/ctrlbooksRepository';
import { useCompany } from '../company/useCompany';
import { useCtrlBooks } from './useCtrlBooks';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(new Error('Could not read image file'));
    };
    reader.readAsDataURL(file);
  });
}

export function CtrlCompanyBankPage() {
  const { companies, activeCompany, switchCompany, openWizard, removeCompany, refreshCompanies } =
    useCompany();
  const { snapshot, refresh } = useCtrlBooks();

  const [editingCompany, setEditingCompany] = useState<CompanyRecord | null>(null);
  const [compName, setCompName] = useState('');
  const [compMobile, setCompMobile] = useState('');
  const [compEmail, setCompEmail] = useState('');
  const [compWebsite, setCompWebsite] = useState('');
  const [compGstin, setCompGstin] = useState('');
  const [compPan, setCompPan] = useState('');
  const [compCin, setCompCin] = useState('');
  const [compMsme, setCompMsme] = useState('');
  const [compState, setCompState] = useState('');
  const [compAddress, setCompAddress] = useState('');
  const [logoDataUrl, setLogoDataUrl] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');

  const [bankModalOpen, setBankModalOpen] = useState(false);
  const [editingBank, setEditingBank] = useState<LedgerRecord | null>(null);
  const [bankName, setBankName] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [swiftCode, setSwiftCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [isDefaultBank, setIsDefaultBank] = useState(false);
  const [saving, setSaving] = useState(false);

  const openEditCompany = (c: CompanyRecord) => {
    setEditingCompany(c);
    setCompName(c.name);
    setCompMobile(c.mobile ?? '');
    setCompEmail(c.email ?? '');
    setCompWebsite(c.website ?? '');
    setCompGstin(c.gstin ?? '');
    setCompPan(c.pan ?? '');
    setCompCin(c.cin ?? '');
    setCompMsme(c.msmeNumber ?? '');
    setCompState(c.state);
    setCompAddress(c.address);
    setLogoDataUrl(c.logoDataUrl ?? '');
    setSignatureDataUrl(c.signatureDataUrl ?? '');
  };

  const handleImageUpload = async (
    e: ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = await readFileAsDataUrl(file);
    setter(url);
  };

  const handleSaveCompany = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!editingCompany) return;
    setSaving(true);
    try {
      await updateCtrlCompanyProfile(editingCompany.id, {
        name: compName,
        mobile: compMobile,
        email: compEmail,
        website: compWebsite,
        gstin: compGstin,
        pan: compPan,
        cin: compCin,
        msmeNumber: compMsme,
        state: compState,
        address: compAddress,
        logoDataUrl,
        signatureDataUrl,
      });
      await refreshCompanies();
      await refresh();
      setEditingCompany(null);
    } finally {
      setSaving(false);
    }
  };

  const openAddBank = (b?: LedgerRecord) => {
    setEditingBank(b ?? null);
    setBankName(b?.bank?.bankName ?? b?.name ?? '');
    setAccountHolderName(b?.bank?.accountHolderName ?? activeCompany?.name ?? '');
    setAccountNumber(b?.bank?.accountNumber ?? '');
    setIfsc(b?.bank?.ifsc ?? '');
    setSwiftCode(b?.bank?.swiftCode ?? '');
    setBranchName(b?.bank?.branchName ?? '');
    setIsDefaultBank(Boolean(b?.bank?.isDefaultBank));
    setBankModalOpen(true);
  };

  const handleSaveBank = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (!activeCompany || !bankName.trim() || !accountNumber.trim()) return;
    setSaving(true);
    try {
      await upsertCtrlBankAccount(activeCompany.dbName, {
        ledgerId: editingBank?.id,
        bankName,
        accountHolderName,
        accountNumber,
        ifsc,
        swiftCode,
        branchName,
        isDefaultBank,
      });
      await refresh();
      setBankModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5" data-testid="ctrl-company-bank-page">
      <div className="flex items-center gap-2">
        <Building2 className="size-6 text-primary" aria-hidden="true" />
        <h1 className="text-xl font-bold">Company & Bank</h1>
      </div>

      {/* Companies Table */}
      <Card className="border-border shadow-sm">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
          <div>
            <CardTitle className="text-base">Companies</CardTitle>
            <CardDescription>
              Only the company marked as default is used for new invoices.
            </CardDescription>
          </div>
          <Button type="button" className="min-h-[44px]" onClick={openWizard}>
            <Plus className="mr-1.5 size-4" aria-hidden="true" />
            Add Company
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-muted-foreground">
                  <th className="py-2 pr-3">Company Name</th>
                  <th className="py-2 pr-3">GSTIN</th>
                  <th className="py-2 pr-3">State</th>
                  <th className="py-2 pr-3">Default</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {companies.map((c) => {
                  const isDefault = c.id === activeCompany?.id;
                  return (
                    <tr key={c.id}>
                      <td className="py-2.5 pr-3 font-medium">
                        <div>{c.name}</div>
                        {c.email && <div className="text-xs text-muted-foreground">{c.email}</div>}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-xs">{c.gstin || '-'}</td>
                      <td className="py-2.5 pr-3">{c.state}</td>
                      <td className="py-2.5 pr-3">
                        {isDefault ? (
                          <Badge variant="default" className="gap-1">
                            <Check className="size-3" aria-hidden="true" />
                            Default
                          </Badge>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              void switchCompany(c.id);
                            }}
                          >
                            Set as default
                          </Button>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <div className="inline-flex gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              openEditCompany(c);
                            }}
                            aria-label={`Edit ${c.name}`}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          {companies.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="text-destructive"
                              onClick={() => {
                                void removeCompany(c.id);
                              }}
                              aria-label={`Delete ${c.name}`}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Bank Accounts Table */}
      {activeCompany && snapshot && (
        <Card className="border-border shadow-sm">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Landmark className="size-4 text-primary" aria-hidden="true" />
                <span>Bank Accounts — {activeCompany.name}</span>
              </CardTitle>
              <CardDescription>
                Only the bank marked as default is shown on invoices for this company.
              </CardDescription>
            </div>
            <Button
              type="button"
              className="min-h-[44px]"
              onClick={() => {
                openAddBank();
              }}
              data-testid="ctrl-add-bank-btn"
            >
              <Plus className="mr-1.5 size-4" aria-hidden="true" />
              Add Bank
            </Button>
          </CardHeader>
          <CardContent>
            {snapshot.banks.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No bank accounts yet. Click &quot;Add Bank&quot; to display bank details on
                invoices.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-border text-xs text-muted-foreground">
                      <th className="py-2 pr-3">Bank Name</th>
                      <th className="py-2 pr-3">Account Holder</th>
                      <th className="py-2 pr-3">Account Number</th>
                      <th className="py-2 pr-3">IFSC Code</th>
                      <th className="py-2 pr-3">Under</th>
                      <th className="py-2 pr-3">Default</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {snapshot.banks.map((b) => {
                      const isDef = b.id === snapshot.defaultBankId;
                      return (
                        <tr key={b.id}>
                          <td className="py-2.5 pr-3 font-medium">{b.bank?.bankName ?? b.name}</td>
                          <td className="py-2.5 pr-3">
                            {b.bank?.accountHolderName ?? activeCompany.name}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-xs">
                            {b.bank?.accountNumber ?? '-'}
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-xs">{b.bank?.ifsc ?? '-'}</td>
                          <td className="py-2.5 pr-3 text-xs">Bank Accounts</td>
                          <td className="py-2.5 pr-3">
                            {isDef ? (
                              <Badge variant="default">Default</Badge>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  void setDefaultCtrlBank(activeCompany.dbName, b.id).then(refresh);
                                }}
                              >
                                Set Default
                              </Button>
                            )}
                          </td>
                          <td className="py-2.5 text-right">
                            <div className="inline-flex gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  openAddBank(b);
                                }}
                              >
                                <Pencil className="size-4" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-destructive"
                                onClick={() => {
                                  void deleteCtrlLedgerSafe(activeCompany.dbName, b.id).then(
                                    refresh
                                  );
                                }}
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Edit Company Profile & Branding Modal */}
      {editingCompany && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Edit Company Profile & Branding</h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setEditingCompany(null);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>

            <form
              onSubmit={(e) => {
                void handleSaveCompany(e);
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-xs font-semibold">Company Logo (200×200 PNG/JPG)</p>
                  {logoDataUrl && (
                    <img
                      src={logoDataUrl}
                      alt="Logo"
                      className="mb-2 h-14 w-auto rounded object-contain"
                    />
                  )}
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-input px-3 text-xs font-semibold hover:bg-muted">
                    <Upload className="size-3.5" aria-hidden="true" />
                    <span>Upload Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        void handleImageUpload(e, setLogoDataUrl);
                      }}
                    />
                  </label>
                </div>

                <div className="rounded-xl border border-border p-3">
                  <p className="mb-2 text-xs font-semibold">Authorised Signature</p>
                  {signatureDataUrl && (
                    <img
                      src={signatureDataUrl}
                      alt="Signature"
                      className="mb-2 h-14 w-auto rounded object-contain"
                    />
                  )}
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-lg border border-input px-3 text-xs font-semibold hover:bg-muted">
                    <Upload className="size-3.5" aria-hidden="true" />
                    <span>Upload Signature</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => {
                        void handleImageUpload(e, setSignatureDataUrl);
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Company Name *</label>
                  <Input
                    value={compName}
                    onChange={(e) => {
                      setCompName(e.target.value);
                    }}
                    className="h-11"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">State *</label>
                  <Input
                    value={compState}
                    onChange={(e) => {
                      setCompState(e.target.value);
                    }}
                    className="h-11"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Mobile</label>
                  <Input
                    value={compMobile}
                    onChange={(e) => {
                      setCompMobile(e.target.value);
                    }}
                    className="h-11"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Email</label>
                  <Input
                    type="email"
                    value={compEmail}
                    onChange={(e) => {
                      setCompEmail(e.target.value);
                    }}
                    className="h-11"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Website (optional)</label>
                  <Input
                    value={compWebsite}
                    onChange={(e) => {
                      setCompWebsite(e.target.value);
                    }}
                    className="h-11"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Address</label>
                  <Input
                    value={compAddress}
                    onChange={(e) => {
                      setCompAddress(e.target.value);
                    }}
                    className="h-11"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">GSTIN</label>
                  <Input
                    value={compGstin}
                    onChange={(e) => {
                      setCompGstin(e.target.value);
                    }}
                    className="h-11 uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">PAN</label>
                  <Input
                    value={compPan}
                    onChange={(e) => {
                      setCompPan(e.target.value);
                    }}
                    className="h-11 uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">CIN</label>
                  <Input
                    value={compCin}
                    onChange={(e) => {
                      setCompCin(e.target.value);
                    }}
                    className="h-11 uppercase"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">MSME Number</label>
                  <Input
                    value={compMsme}
                    onChange={(e) => {
                      setCompMsme(e.target.value);
                    }}
                    className="h-11 uppercase"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    setEditingCompany(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" className="min-h-[44px]" disabled={saving}>
                  Save Company
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Bank Modal */}
      {bankModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3"
          role="dialog"
          aria-modal="true"
          data-testid="ctrl-bank-modal"
        >
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">
                {editingBank ? 'Edit Bank Account' : 'Add Bank Account'}
              </h2>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => {
                  setBankModalOpen(false);
                }}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>

            <form
              onSubmit={(e) => {
                void handleSaveBank(e);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Bank Name *</label>
                  <Input
                    value={bankName}
                    onChange={(e) => {
                      setBankName(e.target.value);
                    }}
                    className="h-11"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Under *</label>
                  <Input value="Bank Accounts" readOnly className="h-11 bg-muted/40" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Account Holder Name *</label>
                  <Input
                    value={accountHolderName}
                    onChange={(e) => {
                      setAccountHolderName(e.target.value);
                    }}
                    className="h-11"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Account Number *</label>
                  <Input
                    value={accountNumber}
                    onChange={(e) => {
                      setAccountNumber(e.target.value);
                    }}
                    className="h-11"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">IFSC Code *</label>
                  <Input
                    value={ifsc}
                    onChange={(e) => {
                      setIfsc(e.target.value);
                    }}
                    className="h-11 uppercase"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">SWIFT Code (optional)</label>
                  <Input
                    value={swiftCode}
                    onChange={(e) => {
                      setSwiftCode(e.target.value);
                    }}
                    className="h-11 uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Branch Name (optional)</label>
                  <Input
                    value={branchName}
                    onChange={(e) => {
                      setBranchName(e.target.value);
                    }}
                    className="h-11"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-border p-3 text-sm">
                <input
                  type="checkbox"
                  checked={isDefaultBank}
                  onChange={(e) => {
                    setIsDefaultBank(e.target.checked);
                  }}
                />
                <span>Set as default bank (shown on invoices for this company)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => {
                    setBankModalOpen(false);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit" className="min-h-[44px]" disabled={saving}>
                  {editingBank ? 'Save Bank' : 'Add Bank'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
