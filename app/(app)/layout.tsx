import { AppShell } from '@/components/app-shell';

/** Shared application shell layout for BAR N BOX Gym Billing. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
