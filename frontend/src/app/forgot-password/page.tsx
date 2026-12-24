import Link from "next/link";
import { PRIVATE_PAGE } from "@/lib/seo";
export const metadata = { title: "بازیابی رمز عبور", ...PRIVATE_PAGE };
import { ArrowLeft, MessageSquareText } from "lucide-react";
import { AuthAlert, AuthShell, authPrimaryBtn, authSecondaryBtn } from "@/components/stitch/auth/AuthShell";

// Same visual family as /login (Stitch 73/76). The password-reset service is still not live on the
// backend, so this page stays an honest "unavailable" notice; it only points to the existing
// SMS-code login, which works for accounts that have a mobile number.
export default function ForgotPasswordPage() {
  return (
    <AuthShell title="بازیابی رمز عبور" showSwitch={false}>
      <div className="space-y-4">
        <AuthAlert tone="info">
          سرویس بازیابی رمز عبور هنوز فعال نشده است. برای حفظ امنیت حساب، تا زمان راه‌اندازی سرویس تأیید هویت امکان ثبت درخواست بازیابی وجود ندارد.
        </AuthAlert>
        <p className="text-center text-sm leading-7 text-mm-muted">
          اگر شمارهٔ موبایل به حساب شما متصل است، می‌توانید با کد پیامکی وارد شوید.
        </p>
        <Link href="/login" className={authPrimaryBtn}>
          <MessageSquareText className="h-4 w-4" />
          ورود با کد پیامکی
        </Link>
        <Link href="/" className={authSecondaryBtn}>
          بازگشت به صفحهٔ اصلی
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </div>
    </AuthShell>
  );
}
