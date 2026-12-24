"use client";
// Every kind of account on one page: buyers, organization members, suppliers and internal staff — what each may and may not do.
// Staff rows come from the server (core/staff_access.py); the buyer side is fixed by the ordering rules and described here.
import { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { Chip, Notice, cx } from "@/components/procurement/ui";
import s from "@/components/procurement/proc.module.css";
import { RoleLimits } from "./RoleLimits";
import type { RoleGuide } from "./StaffAccessPanel";

type Person = { user: { id: number; full_name: string; email: string }; staff_roles: string[]; warnings: string[]; mfa: { enrolled: boolean } };
type Staff = { roles: RoleGuide[]; super_admins: Person[]; staff: Person[] };
const BUYERS: [name: string, may: string, mayNot: string, how: string][] = [
  ["مهمان", "دیدن کالا و قیمت عمومی، فرم درخواست مراسم", "سبد و سفارش، قیمت سازمانی", "بدون ورود"],
  ["خریدار جزء (شخصی)", "سبد، سفارش، کیف پول، مرجوعی و تیکت خودش", "قیمت پلکانی، سفارش دیگران", "ثبت‌نام با موبایل"],
  ["خریدار عمده بدون حساب سازمانی", "استعلام عمده و دیدن پاسخ آن", "قیمت پلکانی تا باز شدن حساب", "صفحهٔ خرید عمده"],
  ["فروشگاه (خرید کلی)", "قیمت پله‌هایی که برایش فعال شده و سفارش", "پلهٔ فعال‌نشده، حساب دیگران", "باز کردن حساب از «حساب‌های سازمانی»"],
];
const ORG: typeof BUYERS = [
  ["مدیر سازمان", "اعضا، سطح خرید هر عضو، قواعد تأیید، مالی و سفارش سازمان", "تعیین قیمت و سقف اعتبار", "دعوت هنگام باز کردن حساب"],
  ["کارپرداز (مأمور خرید)", "درخواست، استعلام، سفارش با پله‌های مجاز", "اعتبار و صورتحساب سازمان، اعضا، تأیید درخواست خودش", "مدیر سازمان"],
  ["مالی سازمان", "فاکتور، صورتحساب، اعتبار و مزایای کارکنان", "قواعد خرید و سطح دسترسی اعضا", "مدیر سازمان"],
  ["تأییدکنندهٔ سازمان", "تأیید یا رد درخواست خرید همکاران", "تأیید درخواست خودش", "نقش خرید در «سازمان‌ها»"],
  ["کارمند سازمان", "خرید پرسنلی، مزایا، پله‌ای که مدیرش باز کرده", "مالی، سفارش همکاران", "دعوت مدیر سازمان"],
];
const SELL: typeof BUYERS = [
  ["تأمین‌کننده / غرفه‌دار", "کالا، قیمت، سفارش و تسویهٔ خودش", "کار تأمین‌کنندهٔ دیگر، پنل سازمان‌ها و مدیریت", "«تأمین‌کنندگان» در همین صفحه"],
  ["همکار فروش", "لینک معرفی و پورسانت خودش", "سفارش و مشتری", "ثبت‌نام همکاری"],
];
const Table = ({ rows }: { rows: typeof BUYERS }) => <div className={s.tableWrap}><table className={cx(s.table, s.cards)}>
  <thead><tr><th>نقش</th><th>می‌تواند</th><th>نمی‌تواند</th><th>از کجا داده می‌شود</th></tr></thead>
  <tbody>{rows.map(([n, a, b, h]) => <tr key={n}><td className={s.full}><b>{n}</b></td><td data-label="می‌تواند">{a}</td><td data-label="نمی‌تواند">{b}</td><td data-label="از کجا">{h}</td></tr>)}</tbody></table></div>;

export function RoleMatrix({ token }: { token: string }) {
  const [d, setD] = useState<Staff | null>(null), [error, setError] = useState("");
  useEffect(() => { apiRequest<Staff>("/admin/staff", { token }).then(setD).catch((e: Error) => setError(e.message)); }, [token]);
  const warned = d?.staff.filter((p) => p.warnings.length) ?? [];
  return <div className={s.stack}>
    {error && <Notice tone="bad">{error}</Notice>}
    {warned.map((p) => <Notice key={p.user.id} tone="bad"><b>{p.user.full_name}</b>: {p.warnings.join("؛ ")}</Notice>)}
    <section className={s.card}><div className={s.sectionHead}><div><h2>کارکنان شصت‌آنلاین</h2><p>هر نقش پیشخوان و منوی خودش را دارد؛ یک نفر می‌تواند چند نقش بگیرد.</p></div>
      <Link className={cx(s.btn, s.sm, s.primary)} href="/admin/users">دادن نقش به شخص</Link></div>
      {d && <div className={s.tableWrap}><table className={cx(s.table, s.cards)}>
        <thead><tr><th>نقش</th><th>می‌تواند</th><th>نمی‌تواند</th><th>چه کسی دارد</th></tr></thead>
        <tbody><tr><td className={s.full}><b>مدیر ارشد</b></td><td data-label="می‌تواند">همه‌چیز، از جمله نقش‌ها، قیمت پلکانی و سقف اعتبار</td><td data-label="نمی‌تواند">—</td><td data-label="چه کسی">{d.super_admins.map((p) => p.user.full_name || p.user.email).join("، ")}</td></tr>
          {d.roles.map((g) => { const who = d.staff.filter((p) => p.staff_roles.includes(g.code)); return <tr key={g.code}><td className={s.full}><b>{g.label}</b></td><td data-label="می‌تواند">{g.may}</td><td data-label="نمی‌تواند">{g.may_not}</td>
            <td data-label="چه کسی">{who.length ? who.map((p) => p.user.full_name || p.user.email).join("، ") : <Chip tone="muted">کسی ندارد</Chip>}</td></tr>; })}</tbody></table></div>}
    </section>
    <RoleLimits token={token} />
    <section className={s.card}><div className={s.sectionHead}><div><h2>خریداران</h2></div></div><Table rows={BUYERS} /></section>
    <section className={s.card}><div className={s.sectionHead}><div><h2>اعضای سازمان</h2></div></div><Table rows={ORG} /></section>
    <section className={s.card}><div className={s.sectionHead}><div><h2>فروشندگان</h2></div></div><Table rows={SELL} /></section>
  </div>;
}
