'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { useAuth } from '@/components/auth-provider';
import { BnbReceipt } from '@/components/bnb-receipt';
import { Icon } from '@/components/icon';
import { PanelRowSkeleton, SettingsSkeleton } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import type { GymSettings, Receipt } from '@/lib/api/types';
import { useApi } from '@/lib/use-api';

const TabLoading = () => <PanelRowSkeleton rows={4} />;
const BusinessDetailsForm = dynamic(
  () => import('@/components/admin-forms').then((m) => m.BusinessDetailsForm),
  { ssr: false, loading: TabLoading },
);
const ReceiptDesignForm = dynamic(
  () => import('@/components/admin-forms').then((m) => m.ReceiptDesignForm),
  { ssr: false, loading: TabLoading },
);
const CatalogueManager = dynamic(
  () => import('@/components/admin-forms').then((m) => m.CatalogueManager),
  { ssr: false, loading: TabLoading },
);
const AdminManagement = dynamic(
  () => import('@/components/admin-management').then((m) => m.AdminManagement),
  { ssr: false, loading: TabLoading },
);
const MemberIdConfigForm = dynamic(
  () => import('@/components/admin-plan-member-forms').then((m) => m.MemberIdConfigForm),
  { ssr: false, loading: TabLoading },
);
const MembershipPlansManager = dynamic(
  () => import('@/components/admin-plan-member-forms').then((m) => m.MembershipPlansManager),
  { ssr: false, loading: TabLoading },
);
const PaperSettingsForm = dynamic(
  () => import('@/components/admin-plan-member-forms').then((m) => m.PaperSettingsForm),
  { ssr: false, loading: TabLoading },
);

type SettingsTab =
  | 'business'
  | 'design'
  | 'paper'
  | 'plans'
  | 'member-id'
  | 'catalogue'
  | 'admins';

const SETTINGS_TABS: { id: SettingsTab; label: string; adminOnly?: boolean }[] = [
  { id: 'business', label: 'Business Information' },
  { id: 'design', label: 'Receipt Design' },
  { id: 'paper', label: 'Paper Settings' },
  { id: 'plans', label: 'Membership Plans' },
  { id: 'member-id', label: 'Member ID Configuration' },
  { id: 'catalogue', label: 'Catalogue Management' },
  { id: 'admins', label: 'Admin Management', adminOnly: true },
];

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
  const { admin, isAdmin, loading: authLoading, openLogin } = useAuth();
  const settings = useApi(
    () => (admin ? api.getSettings() : Promise.resolve(null)),
    admin ? 'admin-settings' : '',
  );
  const [tab, setTab] = useState<SettingsTab>('business');

  if (authLoading) return <SettingsSkeleton />;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold text-[#302B27]">Settings</h1>
        <p className="text-sm text-[#6E654E]">Admin login required.</p>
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
  if (!settings.data) return <SettingsSkeleton />;

  const s = settings.data;
  const visibleTabs = SETTINGS_TABS.filter((t) => !t.adminOnly || isAdmin);
  const showPreview = tab !== 'admins';

  return (
    <div
      className={
        showPreview
          ? 'grid items-start gap-6 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)]'
          : 'space-y-5'
      }
    >
      <div className="min-w-0 space-y-5">
        <div className="space-y-3">
          <h1 className="text-xl font-semibold text-[#302B27]">Settings</h1>
          <nav aria-label="Settings sections" className="flex flex-wrap gap-1.5">
            {visibleTabs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`min-h-9 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                    active
                      ? 'border-[#51463F] bg-[#51463F] text-white shadow-xs'
                      : 'border-[#DDD6C5] bg-white text-[#51463F] hover:bg-[#F7F5EE]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>

        {tab === 'business' && (
          <section className="card space-y-4">
            <h2 className="text-base font-semibold text-[#302B27]">Business details</h2>
            <BusinessDetailsForm settings={s} onSaved={() => settings.reload()} />
          </section>
        )}

        {tab === 'design' && (
          <section className="card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#302B27]">Receipt design &amp; assets</h2>
              <span className="text-xs text-[#6E654E]">
                Storage: {s.storageMode === 's3' ? 'Object storage' : 'PostgreSQL binary'}
              </span>
            </div>
            <ReceiptDesignForm settings={s} onSaved={() => settings.reload()} />
          </section>
        )}

        {tab === 'paper' && (
          <section className="card space-y-4">
            <h2 className="text-base font-semibold text-[#302B27]">Paper width settings</h2>
            <PaperSettingsForm settings={s} onSaved={() => settings.reload()} />
          </section>
        )}

        {tab === 'plans' && (
          <section className="card space-y-4">
            <h2 className="text-base font-semibold text-[#302B27]">Membership plans</h2>
            <MembershipPlansManager onChanged={() => settings.reload()} />
          </section>
        )}

        {tab === 'member-id' && (
          <section className="card space-y-4">
            <h2 className="text-base font-semibold text-[#302B27]">Member ID configuration</h2>
            <MemberIdConfigForm settings={s} onSaved={() => settings.reload()} />
          </section>
        )}

        {tab === 'catalogue' && (
          <section id="catalogue" className="card space-y-4">
            <h2 className="text-base font-semibold text-[#302B27]">Catalogue management</h2>
            <CatalogueManager gstEnabled={s.gstEnabled} />
          </section>
        )}

        {tab === 'admins' && isAdmin && (
          <section id="admin-management" className="card space-y-4">
            <AdminManagement />
          </section>
        )}
      </div>

      {showPreview && (
        <aside className="preview-stage overflow-x-auto rounded-2xl border border-[#DDD6C5] bg-stage px-3 py-4 sm:px-6 sm:py-6 lg:sticky lg:top-28">
          <p className="mb-3 text-center text-xs text-[#51463F]">
            Sample {s.paperWidthMm ?? 100} mm preview
          </p>
          <div className="receipt-sheet mx-auto w-fit" data-width={s.paperWidthMm ?? 100}>
            <BnbReceipt r={{ ...sampleReceipt(s), paperWidthMm: s.paperWidthMm ?? 100 }} />
          </div>
        </aside>
      )}
    </div>
  );
}
