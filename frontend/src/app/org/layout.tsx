import type { ReactNode } from "react";
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <div dir="rtl" className="container-page py-8 md:py-14">
      {children}
    </div>
  );
}
