import React from "react";
import { AppTopNav } from "@/components/AppTopNav";
import { AppSidebar } from "@/components/AppSidebar";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-primary">
      <AppSidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        <AppTopNav />
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 overflow-y-auto h-full pt-2 focus:outline-none"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
