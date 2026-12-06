"use client";

import { Suspense, use } from "react";
import SessionPipelineClient from "@features/admin/pipeline/components/SessionPipelineClient";

export default function AdminInterviewDetailPage({ params }: { params: Promise<{ id: string }> }) {
  // Next 16: route params arrive as a Promise.
  const { id } = use(params);
  return <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-white" aria-hidden="true" />}>
    <SessionPipelineClient sessionId={id} />
  </Suspense>;
}
