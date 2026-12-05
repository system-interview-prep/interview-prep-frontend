import { Suspense } from "react";
import AdminRubricsClient from "@features/admin/components/AdminRubricsClient";

export default function ExpertRubricsPage() {
  return <Suspense fallback={<div className="h-80 animate-pulse rounded-2xl bg-white" />}><AdminRubricsClient /></Suspense>;
}
