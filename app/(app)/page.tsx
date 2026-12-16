import { Suspense } from 'react';
import { WhenReady } from '@/components/app-shell';
import ReceiptMaker from './receipt-maker';

/** The BAR N BOX receipt maker: the app's one working page. Opens once the server and database are ready. */
export default function Home() {
  return (
    <WhenReady>
      <Suspense fallback={<p className="text-sm text-slate-500">Loading…</p>}>
        <ReceiptMaker />
      </Suspense>
    </WhenReady>
  );
}
