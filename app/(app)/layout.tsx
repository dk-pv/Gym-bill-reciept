import { AppShell } from '@/components/app-shell';

/**
 * Phase 1: one page, no login. The receipt maker opens directly once the server and its database
 * are ready; the Google Sheet is the receipt history. For the front-desk PC only.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  
  return <AppShell>{children}</AppShell>;
}
