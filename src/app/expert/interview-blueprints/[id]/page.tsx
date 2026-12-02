import InterviewBlueprintEditorClient from "@features/admin/components/InterviewBlueprintEditorClient";

export default async function ExpertBlueprintDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <InterviewBlueprintEditorClient id={id} />;
}
