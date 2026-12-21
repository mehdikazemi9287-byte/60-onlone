"use client";
export default function Failure({reset}:{reset:()=>void}){
 return <section className="container-page py-16 text-center" role="alert"><h1 className="text-xl font-black">دریافت اطلاعات انجام نشد</h1><button className="mt-4 rounded-lg bg-st-navy px-5 py-3 text-white" onClick={reset}>تلاش دوباره</button></section>
}
