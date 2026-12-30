import type { Metadata, Viewport } from "next";
import { Noto_Sans, Noto_Sans_Malayalam, Noto_Sans_Tamil } from "next/font/google";
import { AuthProvider } from "@/components/auth-provider";
import { ConfirmProvider } from "@/components/confirm-provider";
import { GlobalFontLoader } from "@/components/global-font-loader";
import { ToastProvider } from "@/components/toast-provider";
import "./globals.css";

const notoSans = Noto_Sans({
  variable: "--font-noto-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const notoSansMalayalam = Noto_Sans_Malayalam({
  variable: "--font-noto-sans-malayalam",
  subsets: ["malayalam"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

const notoSansTamil = Noto_Sans_Tamil({
  variable: "--font-noto-sans-tamil",
  subsets: ["tamil"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "BAR N BOX · Gym Billing",
  description: "BAR N BOX Gym Billing and Member Management System",
  robots: { index: false, follow: false },
};

// Keep pinch-zoom enabled for accessibility (no userScalable: false / maximumScale: 1).
// viewportFit: "cover" lets env(safe-area-inset-*) report Dynamic Island/notch/home-indicator insets.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#e2dcc7",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${notoSans.variable} ${notoSansMalayalam.variable} ${notoSansTamil.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <GlobalFontLoader />
        <ToastProvider>
          <ConfirmProvider>
            <AuthProvider>{children}</AuthProvider>
          </ConfirmProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
