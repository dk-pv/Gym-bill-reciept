import { Suspense } from 'react';
import { WhenReady } from '@/components/app-shell';
import { ReceiptMakerSkeleton } from '@/components/skeletons';
import ReceiptMaker from './receipt-maker';

/** BAR N BOX Receipt Maker workspace used by both ADMIN and STAFF. */
export default function Home() {
  return (
    <WhenReady>
      <Suspense fallback={<ReceiptMakerSkeleton />}>
        <ReceiptMaker />
      </Suspense>
    </WhenReady>
  );
}
