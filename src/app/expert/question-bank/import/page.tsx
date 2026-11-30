import { Suspense } from "react";
import QuestionImportClient from "@features/admin/components/QuestionImportClient";

export default function ExpertQuestionImportPage() {
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl border border-[#DCE4F3] bg-white motion-reduce:animate-none" aria-hidden="true" />}>
      <QuestionImportClient />
    </Suspense>
  );
}
