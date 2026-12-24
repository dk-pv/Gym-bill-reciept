'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { ListSkeleton } from '@/components/skeletons';

function RedirectInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const q = searchParams.get('q');

  useEffect(() => {
    router.replace(q ? `/dashboard?q=${encodeURIComponent(q)}` : '/dashboard');
  }, [router, q]);

  return <ListSkeleton />;
}

/** Legacy route kept as a redirect so old bookmarks land on the Dashboard Saved Receipts section. */
export default function AdminReceiptsRedirectPage() {
  return (
    <Suspense fallback={<ListSkeleton />}>
      <RedirectInner />
    </Suspense>
  );
}
