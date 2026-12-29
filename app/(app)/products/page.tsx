'use client';

import { CatalogueManager } from '@/components/admin-forms';
import { useAuth } from '@/components/auth-provider';
import { Icon } from '@/components/icon';
import { CatalogueSkeleton } from '@/components/skeletons';
import { api } from '@/lib/api/client';
import { useApi } from '@/lib/use-api';

export default function ProductsPage() {
  const { admin, loading: authLoading, openLogin } = useAuth();
  const settings = useApi(
    () => (admin ? api.getSettings() : Promise.resolve(null)),
    admin ? 'products-settings' : '',
  );

  if (authLoading) return <CatalogueSkeleton />;

  if (!admin) {
    return (
      <div className="card mx-auto max-w-md space-y-3 py-8 text-center">
        <h1 className="text-lg font-semibold text-[#302B27]">Products</h1>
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

  if (!settings.data) {
    return (
      <div className="space-y-4">
        <div>
          <h1 className="text-xl font-semibold text-[#302B27]">Products</h1>
          <p className="text-xs text-[#6E654E]">
            Physical products sold independently or alongside memberships. Fixed prices are enforced on the server.
          </p>
        </div>
        <div className="card">
          <CatalogueSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-[#302B27]">Products</h1>
        <p className="text-xs text-[#6E654E]">
          Physical products sold independently or alongside memberships. Fixed prices are enforced on the server.
        </p>
      </div>
      <div className="card">
        <CatalogueManager gstEnabled={settings.data.gstEnabled} productsOnly />
      </div>
    </div>
  );
}
