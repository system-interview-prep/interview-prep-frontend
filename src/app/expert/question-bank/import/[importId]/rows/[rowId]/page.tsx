import ImportRowEditorClient from "@features/admin/components/ImportRowEditorClient";

export default async function ExpertImportRowPage({ params }: { params: Promise<{ importId: string; rowId: string }> }) {
  const { importId, rowId } = await params;
  return <ImportRowEditorClient importId={importId} rowId={rowId} />;
}
