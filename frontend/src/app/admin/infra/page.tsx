"use client";
import {useState, type FormEvent, type ReactNode} from "react";
import {useAuth} from "@/lib/auth-context";
import {apiRequest} from "@/lib/api";

function Editor({path,title,children}:{path:string;title:string;children:ReactNode}){
 const {token}=useAuth();
 const [message,setMessage]=useState("");
 const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!token||busy)return;
  setBusy(true);
  try{
   const data=new FormData(e.currentTarget);
   const file=data.get("file");
   if(file instanceof File){
    data.delete("file");
    if(file.size){
     if(file.size>1000000)throw Error("حداکثر یک مگابایت");
     const reader=new FileReader();
     data.set("file",await new Promise<string>((resolve,reject)=>{
      reader.onload=()=>resolve(String(reader.result).split(",")[1]);
      reader.onerror=()=>reject(Error("خطای خواندن فایل"));
      reader.readAsDataURL(file);
     }));
    }
   }
   const result=await apiRequest<Record<string,unknown>>("/admin/infra/"+path,{token,method:"POST",body:JSON.stringify(Object.fromEntries(data))});
   setMessage("ثبت شد "+JSON.stringify(result));
  }catch(error){setMessage((error as Error).message)}finally{setBusy(false)}
 }
 return <form className="grid gap-3 rounded-xl border p-5" onSubmit={submit}><h2 className="font-bold">{title}</h2>{children}<button disabled={busy} className="rounded bg-slate-800 p-2 text-white">{title}</button><output>{message}</output></form>
}
function Field({name,label,type="text",optional=false}:{name:string;label:string;type?:string;optional?:boolean}){
 return <label>{label} <input className="rounded border p-2" name={name} type={type} required={!optional&&type!=="checkbox"}/></label>
}
export default function Infra(){
 const {user}=useAuth();
 if(user?.role!=="admin")return <p>ورود مدیر لازم است</p>;
 return <main dir="rtl" className="container-wide grid gap-5 py-6">
 <h1>مدیریت زیرساخت فروش</h1>
 <a href="/admin/taxonomy">مدیریت دسته‌ها</a>
 <Editor path="define" title="تعریف مشخصه">
 <Field name="category" label="شناسه دسته"/><Field name="code" label="کد لاتین"/><Field name="name" label="نام"/>
 <select name="kind" aria-label="نوع"><option value="text">متن</option><option value="number">عدد</option><option value="boolean">بله یا خیر</option><option value="enum">انتخابی</option></select>
 <Field name="unit" label="واحد" optional/><Field name="options" label="گزینه‌ها با ویرگول" optional/>
 <Field name="filter" type="checkbox" label="قابل فیلتر"/><Field name="tile" type="checkbox" label="کاشی کلیدی"/>
 </Editor>
 <Editor path="values" title="ثبت یا ویرایش مشخصه کالا"><Field name="master" label="شناسه کالای مرجع"/><Field name="code" label="کد"/><Field name="value" label="مقدار"/></Editor>
 <Editor path="values" title="ورود گروهی"><label>CSV یا XLSX با ستون‌های master,code,value <input required type="file" name="file" accept=".csv,.xlsx"/></label></Editor>
 <Editor path="listing" title="مشخصات عرضه عمومی"><Field name="product" label="شناسه کالا"/><Field name="color" label="رنگ"/><Field name="seller_type" label="نوع فروشنده"/><Field name="fast" type="checkbox" label="تحویل سریع"/><Field name="list_minor" label="قیمت فهرست عمومی به واحد خرد"/></Editor>
 </main>
}
