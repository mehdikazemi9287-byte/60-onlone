import {HelpCmsPage} from '@/components/stitch/club-help/HelpShell';
import {publishedContent,contentMetadata} from '@/lib/published-content';
export async function generateMetadata(){return contentMetadata(await publishedContent('help-faq'),'سوالات متداول','/help/faq')}
export default function Page(){return <HelpCmsPage active="faq" cmsSlug="help-faq" title="سوالات متداول" message="پاسخ‌های رسمی این بخش هنوز منتشر نشده‌اند."/>}
