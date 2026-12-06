"use client";

import { Suspense, use } from "react";
import AdminUserDetailClient from "@features/admin/components/AdminUserDetailClient";

export default function AdminUserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  // Next 16: route params arrive as a Promise.
  const { id } = use(params);
  return <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-white" aria-hidden="true" />}>
    <AdminUserDetailClient userId={id} />
  </Suspense>;
}
