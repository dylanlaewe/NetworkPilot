import type { ReactNode, SVGProps } from "react";

export type IconName =
  | "today"
  | "drafts"
  | "candidates"
  | "sent"
  | "resumes"
  | "system"
  | "search"
  | "refresh"
  | "reply"
  | "bounce"
  | "clock"
  | "check"
  | "attention"
  | "chevron"
  | "back";

export function Icon({
  name,
  ...props
}: { name: IconName } & SVGProps<SVGSVGElement>) {
  const paths: Record<IconName, ReactNode> = {
    today: <><path d="M4 5.5h16M7 3v5M17 3v5M5 9.5h14v10H5z" /><path d="M8 13h3M8 16h6" /></>,
    drafts: <><path d="M5 4h14v16H5z" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
    candidates: <><circle cx="9" cy="8" r="3" /><path d="M3.5 19c.5-4 2.3-6 5.5-6s5 2 5.5 6M16 8h5M18.5 5.5v5" /></>,
    sent: <><path d="m3 11 18-7-6.5 16-3.2-6.7z" /><path d="M11.3 13.3 21 4" /></>,
    resumes: <><path d="M6 3h9l3 3v15H6z" /><path d="M15 3v4h4M9 11h6M9 15h6" /></>,
    system: <><circle cx="12" cy="12" r="3" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" /></>,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
    refresh: <><path d="M19 7V3l-2 2.1A8 8 0 1 0 20 12" /><path d="M19 3h-4" /></>,
    reply: <><path d="m9 8-5 4 5 4" /><path d="M5 12h8a6 6 0 0 1 6 6" /></>,
    bounce: <><path d="M12 3 3.5 19h17z" /><path d="M12 9v4M12 16h.01" /></>,
    clock: <><circle cx="12" cy="12" r="8" /><path d="M12 7v5l3 2" /></>,
    check: <><circle cx="12" cy="12" r="8" /><path d="m8.5 12 2.2 2.2 4.8-5" /></>,
    attention: <><circle cx="12" cy="12" r="8" /><path d="M12 7v6M12 16h.01" /></>,
    chevron: <path d="m9 6 6 6-6 6" />,
    back: <><path d="m10 6-6 6 6 6" /><path d="M5 12h15" /></>,
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {paths[name]}
    </svg>
  );
}
