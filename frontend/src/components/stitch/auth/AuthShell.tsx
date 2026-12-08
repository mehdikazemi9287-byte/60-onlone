// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
import Image from "next/image";
import Link from "next/link";
import { Building2, User } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared shell for the auth family (/login, /register, /forgot-password, /join/[code]).
 * Layout follows Stitch screens 73 (desktop) and 76 (mobile): soft blurred canvas, a single
 * centered card (max 480px) with the personal/organisation segmented switch, the brand mark,
 * title and subtitle, then the page's own content. Colors use the megamarket tokens (mm-*, honey).
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  showSwitch = true,
  orgNote = false,
  badge,
}: {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  showSwitch?: boolean;
  /** Show the honest "organisation account" note (links to /business). */
  orgNote?: boolean;
  /** Small chip above the title (mobile Stitch 76 shows one). */
  badge?: React.ReactNode;
}) {
  return (
    <div dir="rtl" className="relative flex min-h-[calc(100vh-160px)] items-start justify-center md:items-center overflow-hidden bg-warm-cream px-4 pb-10 pt-5 md:py-14">
      <div aria-hidden className="pointer-events-none absolute -top-12 right-1/4 h-80 w-80 rounded-full bg-warm-peach opacity-70 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute -bottom-16 left-1/4 h-96 w-96 rounded-full bg-sun-soft opacity-60 blur-3xl" />

      <div className="relative z-10 flex w-full max-w-[480px] flex-col items-center">
        {/* Mobile (Stitch 76): organisation note sits above the card */}
        {orgNote && <OrgNote className="mb-4 w-full md:hidden" />}

        <div className="w-full rounded-2xl bg-white p-5 shadow-[0_12px_40px_rgba(17,45,70,0.10)] sm:p-8 md:p-9">
          {showSwitch && <SegmentSwitch />}

          <div className="mb-6 flex flex-col items-center text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-xl bg-warm-sand shadow-sm">
              <Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} priority className="h-10 w-10" />
            </div>
            {badge && <div className="mb-2">{badge}</div>}
            <h1 className="text-xl font-black tracking-tight text-mm-text md:text-[22px]">{title}</h1>
            {subtitle && <p className="mt-1.5 max-w-xs text-sm leading-6 text-mm-muted">{subtitle}</p>}
          </div>

          {children}

          {/* Desktop (Stitch 73): organisation note inside the card, under the form */}
          {orgNote && <OrgNote className="mt-6 hidden md:flex" />}

          {footer && <div className="mt-5 flex flex-col items-center gap-2 border-t border-warm-beige pt-4 text-center text-xs leading-6 text-mm-muted">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

function SegmentSwitch() {
  return (
    <div className="mb-6 flex justify-center">
      <nav aria-label="نوع حساب" className="inline-flex items-center rounded-full bg-warm-sand p-1">
        <span aria-current="page" className="flex items-center gap-1.5 rounded-full bg-mm-blue px-4 py-1.5 text-xs font-bold text-white shadow-sm">
          <User className="h-4 w-4" strokeWidth={1.9} />
          خرید شخصی
        </span>
        <Link href="/business" className="flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-bold text-mm-muted transition hover:text-mm-text">
          <Building2 className="h-4 w-4" strokeWidth={1.9} />
          پرتال سازمانی
        </Link>
      </nav>
    </div>
  );
}

function OrgNote({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-xl bg-warm-peach p-3.5 text-right", className)}>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-petrol">
        <Building2 className="h-5 w-5" strokeWidth={1.8} />
      </span>
      <div className="text-xs leading-6 text-mm-muted">
        <p className="text-sm font-black text-mm-navy">سازمانی هستید یا خرید شرکتی دارید؟</p>
        <p>
          حساب‌های سازمانی پس از بررسی و عقد قرارداد باز می‌شوند.{" "}
          <Link href="/business/register" className="font-bold text-petrol underline-offset-2 hover:underline">درخواست حساب سازمانی</Link>
        </p>
      </div>
    </div>
  );
}

export function AuthAlert({ children, tone = "error" }: { children: React.ReactNode; tone?: "error" | "info" | "success" }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-xl p-3 text-center text-sm leading-6",
        tone === "error" && "bg-danger-50 text-danger-600",
        tone === "info" && "bg-sun-soft text-mm-navy",
        tone === "success" && "bg-mm-mint text-mm-navy",
      )}
    >
      {children}
    </p>
  );
}

export function AuthDivider({ label }: { label: string }) {
  return (
    <div className="relative my-5 flex items-center justify-center">
      <div className="h-px w-full bg-warm-sand" />
      <span className="absolute bg-white px-3 text-xs font-medium text-mm-muted">{label}</span>
    </div>
  );
}

export const authInput =
  "h-12 w-full rounded-lg border border-transparent bg-warm-sand px-4 text-[15px] text-mm-text placeholder:text-mm-muted/70 transition focus:border-mm-blue focus:bg-white focus:outline-none focus:shadow-md disabled:opacity-70";
export const authLabel = "text-sm font-bold text-mm-text";
export const authPrimaryBtn =
  "flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-mm-blue text-sm font-black text-white shadow-md transition hover:bg-petrol active:scale-[0.99] disabled:opacity-70";
export const authSecondaryBtn =
  "flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-warm-sand text-sm font-bold text-mm-text transition hover:bg-warm-sand disabled:opacity-60";
