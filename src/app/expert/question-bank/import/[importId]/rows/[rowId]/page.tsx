import { Suspense } from "react";
import ImportRowEditorClient from "@features/admin/components/ImportRowEditorClient";

export default async function ExpertImportRowPage({ params }: { params: Promise<{ importId: string; rowId: string }> }) {
  const { importId, rowId } = await params;
  return (
    <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl border border-[#DCE4F3] bg-white motion-reduce:animate-none" aria-hidden="true" />}>
      <ImportRowEditorClient importId={importId} rowId={rowId} />
    </Suspense>
  );
}
