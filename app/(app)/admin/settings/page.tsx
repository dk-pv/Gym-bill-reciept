'use client';

import { useState } from 'react';
import { BusinessDetailsForm, CatalogueManager, ReceiptDesignForm } from '@/components/admin-forms';
import { useAuth } from '@/components/auth-provider';
import { BnbReceipt } from '@/components/bnb-receipt';
import { Icon } from '@/components/icon';
import { api, errorMessage } from '@/lib/api/client';
import type { GymSettings, Receipt } from '@/lib/api/types';
import { useApi } from '@/lib/use-api';

function sampleReceipt(s: GymSettings): Receipt {
  return {
    id: 'preview',
    receiptNumber: `${s.receiptPrefix}/26-27/00001`,
    financialYear: '26-27',
    status: 'ISSUED',
    issuedAt: new Date().toISOString(),
    memberName: 'Arjun Menon',
    memberCode: 'BNB-0042',
    memberPhone: null,
    membershipType: 'Monthly',
    membershipStart: null,
    membershipEnd: '2027-01-15',
    subtotal: '1500.00',
    discount: '0.00',
    taxableAmount: '1500.00',
    cgstAmount: '0.00',
    sgstAmount: '0.00',
    total: '1500.00',
    paymentMethod: 'CASH',
    cardType: null,
    cardLastFour: null,
    upiId: null,
    showPaymentDetails: true,
    amountReceived: '1500.00',
    changeDue: '0.00',
    gstApplied: s.gstEnabled,
    pricesIncludeGst: s.pricesIncludeGst,
    issuer: {
      businessName: s.businessName,
      address: s.address,
      city: s.city,
      state: s.state,
      pinCode: s.pinCode,
      phone: s.phone,
      email: s.email,
      headerText: s.headerText,
      receiptHeading: s.receiptHeading,
      validityLabel: s.validityLabel,
      thankYouMessage: s.thankYouMessage,
      showLogo: s.showLogo,
      logoSha256: s.logoSha256,
      logoAssetId: s.logoAssetId,
      logoUrl: s.logoUrl,
      headerImageAssetId: s.headerImageAssetId,
      headerImageUrl: s.headerImageUrl,
      receiptAssetId: s.receiptAssetId,
      receiptAssetUrl: s.receiptAssetUrl,
      gstin: s.gstEnabled ? s.gstin : null,
      gstLegalName: s.gstEnabled ? s.gstLegalName : null,
      receiptFooter: s.receiptFooter,
    },
    notes: null,
    voidedAt: null,
    voidReason: null,
    items: [
      {
        id: 'sample-1',
        lineNo: 1,
        catalogueItemId: 'sample',
        name: 'Monthly Membership',
        sacCode: null,
        unitPrice: '1500.00',
        quantity: 1,
        amount: '1500.00',
        discount: '0.00',
        gstRate: '0.00',
        taxableValue: '1500.00',
        cgstAmount: '0.00',
        sgstAmount: '0.00',
        lineTotal: '1500.00',
      },
    ],
    reissuedFrom: null,
    reissuedAs: null,
  };
}

export default function AdminSettingsPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();
  const settings = useApi(() => api.getSettings(), 'admin-settings');
  const sheets = useApi(() => (admin ? api.sheetsStatus() : Promise.resolve(null)), `admin-sheets:${!!admin}`);
  const [retrying, setRetrying] = useState(false);
  const [sheetsNote, setSheetsNote] = useState<string>();

  if (authLoading) return <p className="text-sm text-slate-500">Loading…</p>;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold">Admin Settings</h1>
        <p className="text-sm text-slate-600">Admin login required.</p>
        <button type="button" className="btn-primary" onClick={openLogin}>
          <Icon name="login" />
          Admin Login
        </button>
      </div>
    );
  }

  if (settings.error) {
    return (
      <div className="alert space-y-2" role="alert">
        <p>{settings.error}</p>
        <button type="button" className="btn" onClick={settings.reload}>
          Retry
        </button>
      </div>
    );
  }
  if (!settings.data) return <p className="text-sm text-slate-500">Loading…</p>;

  const s = settings.data;

  async function retrySheets() {
    setRetrying(true);
    setSheetsNote(undefined);
    try {
      const res = await api.retrySheets();
      setSheetsNote(`Queued ${res.requeued} failed receipt(s) for sync.`);
      sheets.reload();
    } catch (err) {
      setSheetsNote(errorMessage(err));
    } finally {
      setRetrying(false);
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]">
      <div className="min-w-0 space-y-6">
        <h1 className="text-xl font-semibold">Admin Settings</h1>

        <section className="card space-y-4">
          <h2 className="text-base font-semibold">Business details</h2>
          <BusinessDetailsForm settings={s} onSaved={() => settings.reload()} />
        </section>

        <section className="card space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Receipt design &amp; assets</h2>
            <span className="text-xs text-slate-500">
              Storage: {s.storageMode === 's3' ? 'Object storage' : 'PostgreSQL binary'}
            </span>
          </div>
          <ReceiptDesignForm settings={s} onSaved={() => settings.reload()} />
        </section>

        <section id="catalogue" className="card space-y-4">
          <h2 className="text-base font-semibold">Catalogue management</h2>
          <CatalogueManager gstEnabled={s.gstEnabled} />
        </section>

        <section className="card space-y-3">
          <h2 className="text-base font-semibold">Google Sheets integration</h2>
          {sheets.data && (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="space-y-0.5 text-slate-600">
                <p>
                  Status:{' '}
                  <strong className="text-slate-900">
                    {{
                      not_configured: 'Not connected',
                      not_verified: 'Ready',
                      connected: 'Connected',
                      pending: 'Syncing',
                      google_unavailable: 'Unavailable',
                      failed: 'Failed',
                    }[sheets.data.state]}
                  </strong>
                </p>
                <p>
                  Synced: {sheets.data.synced} · Pending: {sheets.data.pending} · Failed: {sheets.data.failed}
                </p>
                {sheets.data.lastError && <p className="text-red-700">{sheets.data.lastError}</p>}
              </div>
              {sheets.data.configured && (
                <button type="button" className="btn" disabled={retrying} onClick={retrySheets}>
                  {retrying ? 'Retrying…' : 'Retry sync'}
                </button>
              )}
            </div>
          )}
          {sheetsNote && <p className="text-xs text-slate-600">{sheetsNote}</p>}
        </section>
      </div>

      <aside className="preview-stage rounded-2xl border border-stone-200 bg-stage px-3 py-4 sm:px-6 sm:py-6 lg:sticky lg:top-4">
        <p className="mb-3 text-center text-xs text-slate-500">Sample 80 mm preview</p>
        <div className="receipt-sheet mx-auto w-fit">
          <BnbReceipt r={sampleReceipt(s)} />
        </div>
      </aside>
    </div>
  );
}
