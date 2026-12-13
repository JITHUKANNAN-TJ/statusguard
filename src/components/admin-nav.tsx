"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/user", label: "Overview" },
  { href: "/user/orders", label: "Orders" },
  { href: "/user/exceptions", label: "Exceptions" },
  { href: "/user/shipments", label: "Shipments" },
  { href: "/user/analytics", label: "Analytics" },
  { href: "/user/audit", label: "Audit trail" },
];

export default function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label="Console sections">
      {TABS.map((tab) => {
        const active =
          tab.href === "/user"
            ? pathname === "/user"
            : pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              active
                ? "bg-brand-50 text-brand-800"
                : "text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
