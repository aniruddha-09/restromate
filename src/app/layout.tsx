import type { Metadata } from "next";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow/500.css";
import "./globals.css";
import { NoticeBar } from "@/components/notice-bar";
import { StoreProvider } from "@/store/provider";

export const metadata: Metadata = {
  title: "Pass",
  description: "Orders, tables, kitchen and billing for one restaurant, on one live system.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>
          {children}
          <NoticeBar />
        </StoreProvider>
      </body>
    </html>
  );
}
