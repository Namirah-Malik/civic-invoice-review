import type { FieldStatus, OverallStatus } from "@/lib/types";

export type BadgeStatus = FieldStatus | OverallStatus;

interface StatusBadgeProps {
  status: BadgeStatus;
  size?: "sm" | "md" | "lg";
}

const STATUS_CONFIG: Record<
  BadgeStatus,
  { label: string; className: string; icon: "check" | "warn" | "duplicate" | "missing" }
> = {
  ok: {
    label: "OK",
    className: "bg-emerald-100 text-emerald-950 border-emerald-400",
    icon: "check",
  },
  needs_review: {
    label: "Needs review",
    className: "bg-amber-100 text-amber-950 border-amber-500",
    icon: "warn",
  },
  possible_duplicate: {
    label: "Possible duplicate",
    className: "bg-rose-100 text-rose-950 border-rose-500",
    icon: "duplicate",
  },
  could_not_extract: {
    label: "Could not extract",
    className: "bg-orange-100 text-orange-950 border-orange-500",
    icon: "missing",
  },
};

const SIZE_CLASSES: Record<"sm" | "md" | "lg", string> = {
  sm: "px-2.5 py-0.5 text-xs gap-1.5",
  md: "px-3 py-1 text-xs gap-1.5",
  lg: "px-3.5 py-1.5 text-sm gap-2",
};

function StatusIcon({ type, size }: { type: "check" | "warn" | "duplicate" | "missing"; size: "sm" | "md" | "lg" }) {
  const dim = size === "lg" ? "h-4 w-4" : "h-3.5 w-3.5";

  if (type === "check") {
    return (
      <svg className={dim} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.25 7.3a1 1 0 0 1-1.42.004L3.29 9.29a1 1 0 1 1 1.414-1.414l4.037 4.036 6.543-6.588a1 1 0 0 1 1.42-.034Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }

  if (type === "warn") {
    return (
      <svg className={dim} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M8.485 2.495c.673-1.167 2.357-1.167 3.03 0l6.28 10.875c.673 1.167-.17 2.625-1.516 2.625H3.72c-1.347 0-2.189-1.458-1.515-2.625L8.485 2.495ZM10 6a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6Zm0 8a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }

  if (type === "duplicate") {
    return (
      <svg className={dim} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
        <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h6A1.5 1.5 0 0 1 16 3.5v9A1.5 1.5 0 0 1 14.5 14h-6A1.5 1.5 0 0 1 7 12.5v-9Z" />
        <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H6v7.5A2.5 2.5 0 0 0 8.5 15H13v1.5A1.5 1.5 0 0 1 11.5 18h-6A1.5 1.5 0 0 1 4 16.5v-10Z" />
      </svg>
    );
  }

  // "missing" (could_not_extract)
  return (
    <svg className={dim} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-8-3a.75.75 0 0 0-.75.75v.5a.75.75 0 0 1-1.5 0v-.5a2.25 2.25 0 1 1 3.74 1.682l-.382.345a1.5 1.5 0 0 0-.496 1.116v.357a.75.75 0 0 1-1.5 0v-.357a3 3 0 0 1 .992-2.23l.383-.346A.75.75 0 0 0 10 7Zm0 7.75a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/**
 * High-visibility status badge pairing color, icon, and explicit text label
 * so flagged invoice items are never communicated by color or icon alone.
 */
export function StatusBadge({ status, size = "md" }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full border font-bold tracking-wide uppercase whitespace-nowrap ${SIZE_CLASSES[size]} ${config.className}`}
    >
      <StatusIcon type={config.icon} size={size} />
      <span>{config.label}</span>
    </span>
  );
}
