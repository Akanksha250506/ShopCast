"use client";

import Link from "next/link";
import {
  Activity,
  Boxes,
  ChartNoAxesCombined,
  FileText,
  LayoutDashboard,
  LogOut,
  Package,
  Receipt,
  ShoppingBasket,
  Wifi,
} from "lucide-react";

const links = [
  { label: "Overview", href: "/dashboard#overview", icon: LayoutDashboard, page: "dashboard" },
  { label: "Inventory", href: "/dashboard#inventory", icon: Package, page: "dashboard" },
  { label: "Sales history", href: "/dashboard#sales", icon: ShoppingBasket, page: "dashboard" },
  { label: "Forecast", href: "/dashboard#forecast", icon: ChartNoAxesCombined, page: "dashboard" },
  { label: "Billing", href: "/billing", icon: Receipt, page: "billing" },
  { label: "Reports", href: "/reports", icon: FileText, page: "reports" },
];

export function WorkspaceSidebar({ activePage, alertCount = 0, onSignOut }) {
  return (
    <aside className="hidden min-h-screen w-[248px] shrink-0 flex-col border-r border-white/10 bg-[#12372A] px-5 py-6 text-[#FAF7F2] lg:flex">
      <Link href="/dashboard" className="flex items-center gap-3 px-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C6F36B] text-[#12372A]"><Boxes size={21} /></div>
        <span className="display-heading text-lg font-bold tracking-tight text-[#FAF7F2]">ShopCast</span>
      </Link>
      <div className="mt-9 px-2 text-[10px] font-bold uppercase tracking-[.15em] text-[#a5b9ab]">Workspace</div>
      <nav className="mt-3 space-y-1">
        {links.map(({ label, href, icon: Icon, page }) => (
          <Link
            key={label}
            href={href}
            className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition ${
              page === activePage
                ? "bg-white/10 font-semibold text-[#C6F36B]"
                : "font-medium text-[#d3e0d6] hover:bg-white/[.07]"
            }`}
          >
            <span className="flex items-center gap-3"><Icon size={17} /> {label}</span>
            {label === "Inventory" && alertCount > 0 && <span className="rounded-full bg-[#FF7A45] px-2 py-0.5 text-[10px] font-semibold text-[#12372A]">{alertCount}</span>}
          </Link>
        ))}
      </nav>
      <div className="mt-auto rounded-2xl border border-white/10 bg-white/[.06] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#FAF7F2]"><Wifi size={16} className="text-[#C6F36B]" /> Live inventory</div>
        <p className="mt-1.5 text-xs leading-5 text-[#b3c5b8]">Stock and alerts refresh after sales, bills, and inventory edits.</p>
      </div>
      <button onClick={onSignOut} className="mt-5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] hover:bg-white/[.07]"><LogOut size={17} /> Sign out</button>
    </aside>
  );
}

export function MobileWorkspaceNavigation({ activePage }) {
  return (
    <nav aria-label="Shop navigation" className="sticky top-[72px] z-10 flex gap-1 overflow-x-auto border-b border-[#12372A]/10 bg-[#FAF7F2]/95 px-3 py-2 backdrop-blur lg:hidden">
      {[
        { label: "Dashboard", href: "/dashboard", page: "dashboard", icon: Activity },
        { label: "Billing", href: "/billing", page: "billing", icon: Receipt },
        { label: "Reports", href: "/reports", page: "reports", icon: FileText },
      ].map(({ label, href, page, icon: Icon }) => (
        <Link key={page} href={href} aria-current={activePage === page ? "page" : undefined} className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${activePage === page ? "bg-[#12372A] text-[#C6F36B]" : "text-[#557064] hover:bg-[#12372A]/[.06]"}`}>
          <Icon size={14} /> {label}
        </Link>
      ))}
    </nav>
  );
}
