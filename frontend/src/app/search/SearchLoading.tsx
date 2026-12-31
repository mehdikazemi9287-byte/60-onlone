// Kept, but deliberately NOT named loading.tsx (2026-12-31): with that file in place, a filter or sort click on /search
// got its answer from the server and then never appeared on screen (2 of 10 filters, 4 of 10 sort links worked; 12 of 12
// after the rename). The moving bar of NavProgress and the filter button's own «در حال اعمال…» show the wait instead.
// Guarded by e2e/journey_m_filters_guest.py.
export default function Loading(){return <p role="status" className="container-page py-16 text-center">در حال دریافت اطلاعات…</p>}
