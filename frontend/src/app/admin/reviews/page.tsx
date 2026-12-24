import AdminQuestions from "@/components/stitch/reviews/AdminQuestions";
import AdminReviews from "@/components/stitch/reviews/AdminReviews";

export const metadata = { title: "نظرات مشتریان | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return <div className="container-wide py-6"><AdminReviews /><div className="mt-6"><AdminQuestions /></div></div>;
}
