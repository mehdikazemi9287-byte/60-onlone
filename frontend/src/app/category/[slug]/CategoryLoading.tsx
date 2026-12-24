export default function Loading() {
  return (
    <div role="status" aria-label="در حال دریافت کالاها" className="container-page py-6">
      <div className="skeleton h-14 rounded-2xl" />
      <div className="mt-5 grid grid-cols-2 gap-4 md:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-64 rounded-2xl" />)}
      </div>
      <span className="sr-only">در حال دریافت اطلاعات…</span>
    </div>
  );
}
