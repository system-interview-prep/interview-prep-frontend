import ExpertAgentSessionClient from "@features/expert/components/ExpertAgentSessionClient";

export default async function ExpertAgentSessionPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  return <ExpertAgentSessionClient sessionId={sessionId} />;
}
