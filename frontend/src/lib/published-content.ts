import {cache} from 'react';
import type {PageContent} from './content-types';
/** cache(): generateMetadata and the page body share one backend call per request. */
export const publishedContent=cache(async function publishedContent(slug:string){try{const origin=process.env.BACKEND_INTERNAL_URL||'http://127.0.0.1:8000';const r=await fetch(new URL('/api/v1/content/pages/'+encodeURIComponent(slug),origin),{cache:'no-store',signal:AbortSignal.timeout(10000)});if(!r.ok)return null;return await r.json() as {content:PageContent;kind:string}}catch{return null}});
/** SEO for CMS-backed pages. Nothing published (d null) = placeholder page: kept out of the index (thin content)
 *  until the owner publishes the real text. `description` is a short, page-specific fallback (no invented facts). */
export function contentMetadata(d:{content:PageContent}|null,fallback:string,path:string,description?:string){const seo=d?.content.seo;return {title:seo?.title||d?.content.title||fallback,description:seo?.description||description,alternates:{canonical:seo?.canonical||path},robots:!d||seo?.noindex?{index:false,follow:true}:undefined}}
