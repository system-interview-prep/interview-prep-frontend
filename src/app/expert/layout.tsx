import ExpertPortalShell from "@features/expert/components/ExpertPortalShell";

export default function ExpertLayout({ children }: { children: React.ReactNode }) {
  return <ExpertPortalShell>{children}</ExpertPortalShell>;
}
