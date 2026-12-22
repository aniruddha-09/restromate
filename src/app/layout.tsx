import type { Metadata, Viewport } from "next";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow/500.css";
import "./globals.css";
import { MotionConfig } from "motion/react";
import { NoticeBar } from "@/components/notice-bar";
import { AccountProvider } from "@/features/account/account-provider";
import { Gate } from "@/features/account/gate";
import { StoreProvider } from "@/store/provider";

export const metadata: Metadata = {
  title: "Restromate",
  description: "Orders, tables, kitchen and billing for one restaurant, on one live system.",
};

export const viewport: Viewport = { themeColor: "#1d2224" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <AccountProvider>
          <Gate>
            <StoreProvider>
              <MotionConfig reducedMotion="user">{children}</MotionConfig>
              <NoticeBar />
            </StoreProvider>
          </Gate>
        </AccountProvider>
      </body>
    </html>
  );
}
