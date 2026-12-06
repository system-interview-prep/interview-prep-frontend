import { Suspense } from "react";
import AdminSystemFeedbackClient from "@features/admin/components/AdminSystemFeedbackClient";

export default function AdminFeedbackPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl border border-[#DCE4F3] bg-white" aria-hidden="true" />}>
      <AdminSystemFeedbackClient />
    </Suspense>
  );
}
