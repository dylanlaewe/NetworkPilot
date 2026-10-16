"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import {
  NetworkCommandShell,
  type NetworkDestination,
} from "./network-command-shell";

function destinationForPath(pathname: string): NetworkDestination {
  if (pathname.startsWith("/drafts")) return "drafts";
  if (pathname.startsWith("/candidates")) return "candidates";
  if (pathname.startsWith("/sent")) return "sent";
  if (pathname.startsWith("/resumes")) return "resumes";
  if (pathname.startsWith("/today")) return "today";
  return "system";
}

export function WorkspaceStateShell({
  status,
  children,
}: {
  status: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  return (
    <NetworkCommandShell
      current={destinationForPath(pathname)}
      status={status}
    >
      {children}
    </NetworkCommandShell>
  );
}
