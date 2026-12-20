"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

type Schema = {
  fields: {
    code: string;
    name_fa: string;
    unit_label?: string;
    data_type: string;
    options: { code: string; label_fa: string }[];
  }[];
  values: Record<string, string | number | boolean>;
};

export default function ProductAttributes({ id }: { id: number }) {
  const { token } = useAuth();
  const [schema, setSchema] = useState<Schema>();
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest<Schema>("/admin/infra/values/" + id, { token })
      .then((data) => {
        if (active) setSchema(data);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, [id, token]);
  return (
    <section>
      <h2>مشخصه‌های دسته</h2>
      {schema?.fields.map((f) => {
        const options =
          f.data_type === "boolean"
            ? [
                { code: "true", label_fa: "بله" },
                { code: "false", label_fa: "خیر" },
              ]
            : f.options;
        const initial = String(schema.values[f.code] ?? "");
        return (
          <form
            key={f.code}
            onSubmit={async (e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get("value");
              if (!token) return;
              try {
                await apiRequest("/admin/infra/values", {
                  token,
                  method: "POST",
                  body: JSON.stringify({ master: id, code: f.code, value }),
                });
                setMessage(f.name_fa + " ثبت شد");
              } catch (error) {
                setMessage((error as Error).message);
              }
            }}
          >
            <label>
              {f.name_fa} {f.unit_label}
              {options.length ? (
                <select required name="value" defaultValue={initial}>
                  <option value="">انتخاب کنید</option>
                  {options.map((o) => (
                    <option key={o.code} value={o.code}>
                      {o.label_fa}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  required
                  name="value"
                  defaultValue={initial}
                  type={f.data_type === "number" ? "number" : "text"}
                  step="any"
                />
              )}
            </label>
            <button type="submit">ذخیره {f.name_fa}</button>
          </form>
        );
      })}
      <output>{message}</output>
    </section>
  );
}
