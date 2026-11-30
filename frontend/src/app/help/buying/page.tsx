import {HelpCmsPage} from '@/components/stitch/club-help/HelpShell';
import {publishedContent,contentMetadata} from '@/lib/published-content';
import {SupportEntry} from '@/components/stitch/support/SupportEntry';
export async function generateMetadata(){return contentMetadata(await publishedContent('help-buying'),'راهنمای خرید','/help/buying','راهنمای خرید از شصت‌آنلاین: جستجوی کالا، افزودن به سبد، پرداخت و پیگیری سفارش.')}
export default function Page(){return <HelpCmsPage active="buying" cmsSlug="help-buying" title="راهنمای خرید" message="راهنمای رسمی خرید هنوز منتشر نشده است. برای خرید، محصول موجود را به سبد اضافه کنید و مراحل تسویه‌حساب را ادامه دهید."extra={<SupportEntry/>}/>}
