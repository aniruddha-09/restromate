import { MotionConfig } from "motion/react";
import { NoticeBar } from "@/components/notice-bar";
import { AccountProvider } from "@/features/account/account-provider";
import { Gate } from "@/features/account/gate";
import { OrderBell } from "@/features/orders/order-bell";
import { StoreProvider } from "@/store/provider";

/** Everything here needs a login. The customer pages in app/menu do not. */
export default function StaffLayout({ children }: { children: React.ReactNode }) {
  return (
    <AccountProvider>
      <Gate>
        <StoreProvider>
          <MotionConfig reducedMotion="user">{children}</MotionConfig>
          <NoticeBar />
          <OrderBell />
        </StoreProvider>
      </Gate>
    </AccountProvider>
  );
}
