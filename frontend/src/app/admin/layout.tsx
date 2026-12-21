"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAdmin } from "@/hooks/useAdmin";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LoadingState } from "@/components/LoadingState";

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { isAdmin, isLoading } = useAdmin();

  useEffect(() => {
    if (!isLoading && !isAdmin) {
      router.replace("/access-denied");
    }
  }, [isAdmin, isLoading, router]);

  if (isLoading) {
    return (
      <div aria-busy="true">
        <LoadingState />
      </div>
    );
  }

  if (!isAdmin) {
    return null;
  }

  return (
    <ErrorBoundary
      backLabel="Back to admin streams"
      backHref="/admin/streams"
    >
      {children}
    </ErrorBoundary>
  );
}
