import {HelpCmsPage} from '@/components/stitch/club-help/HelpShell';
import {publishedContent,contentMetadata} from '@/lib/published-content';
import {SupportEntry} from '@/components/stitch/support/SupportEntry';
export async function generateMetadata(){return contentMetadata(await publishedContent('help-privacy'),'حریم خصوصی','/help/privacy','سیاست حریم خصوصی و نگهداری اطلاعات کاربران در شصت‌آنلاین.')}
export default function Page(){return <HelpCmsPage active="privacy" cmsSlug="help-privacy" title="حریم خصوصی" message="سیاست رسمی حریم خصوصی هنوز از سوی 60Online منتشر نشده است. این صفحه عمداً بدون متن حقوقی ساختگی نمایش داده می‌شود."extra={<SupportEntry/>}/>}
