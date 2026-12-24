"use client";
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";

export function Notify({ slug }: { slug: string }) {
  const { token, loading } = useAuth();
  const [status, setStatus] = useState<"idle" | "busy" | "saved" | "failed">(
    "idle",
  );
  async function subscribe() {
    if (!token) return;
    setStatus("busy");
    try {
      await apiRequest(
        "/storefront/products/" + encodeURIComponent(slug) + "/alert",
        { token, method: "POST", body: "{}" },
      );
      setStatus("saved");
    } catch {
      setStatus("failed");
    }
  }
  if (!token)
    return (
      <Link
        className="font-bold underline"
        href={
          "/login?next=" +
          encodeURIComponent("/products/" + encodeURIComponent(slug))
        }
      >
        موجود شد خبرم کن
      </Link>
    );
  return (
    <button
      aria-live="polite"
      type="button"
      className="font-bold underline"
      disabled={loading || status === "busy" || status === "saved"}
      onClick={subscribe}
    >
      {status === "saved"
        ? "درخواست ثبت شد"
        : status === "failed"
          ? "ثبت نشد، تلاش دوباره"
          : "موجود شد خبرم کن"}
    </button>
  );
}
