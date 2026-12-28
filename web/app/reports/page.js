"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ChartNoAxesCombined, CircleHelp, Download, FileText, LoaderCircle, LogOut, Receipt, ShoppingBasket } from "lucide-react";
import { apiRequest, downloadFile } from "../lib/api";
import { MobileWorkspaceNavigation, WorkspaceSidebar } from "../components/WorkspaceNavigation";

function localDate(value) {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

function defaultRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 29);
  return { start: localDate(start), end: localDate(end) };
}

export default function ReportsPage() {
  const router = useRouter();
  const [initialRange] = useState(defaultRange);
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [startDate, setStartDate] = useState(initialRange.start);
  const [endDate, setEndDate] = useState(initialRange.end);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const loadReport = useCallback(async (activeToken, start, end) => {
    if (!activeToken) return;
    setError("");
    try {
      const result = await apiRequest(`/reports?start_date=${encodeURIComponent(start)}&end_date=${encodeURIComponent(end)}`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      setReport(result);
    } catch (cause) {
      if (cause.status === 401) {
        window.localStorage.removeItem("shopcast_token");
        window.localStorage.removeItem("shopcast_user");
        router.replace("/login");
      } else {
        setError(cause.message);
      }
    }
  }, [router]);

  useEffect(() => {
    const savedToken = window.localStorage.getItem("shopcast_token");
    const savedUser = window.localStorage.getItem("shopcast_user");
    if (!savedToken || !savedUser) {
      router.replace("/login");
      setLoading(false);
      return;
    }
    setToken(savedToken);
    try {
      setUser(JSON.parse(savedUser));
    } catch {
      window.localStorage.removeItem("shopcast_token");
      window.localStorage.removeItem("shopcast_user");
      router.replace("/login");
      setLoading(false);
      return;
    }
    loadReport(savedToken, initialRange.start, initialRange.end).finally(() => setLoading(false));
  }, [initialRange.end, initialRange.start, loadReport, router]);

  function signOut() {
    window.localStorage.removeItem("shopcast_token");
    window.localStorage.removeItem("shopcast_user");
    router.replace("/");
  }

  async function applyRange(event) {
    event.preventDefault();
    if (startDate > endDate) {
      setError("Start date must be on or before end date.");
      return;
    }
    setBusy(true);
    await loadReport(token, startDate, endDate);
    setBusy(false);
  }

  async function downloadReport(format) {
    setBusy(true);
    setError("");
    try {
      const path = `/reports.${format}?start_date=${encodeURIComponent(startDate)}&end_date=${encodeURIComponent(endDate)}`;
      const filename = `shopcast-report-${startDate}-${endDate}.${format}`;
      await downloadFile(path, token, filename);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center bg-[#FAF7F2]" aria-label="Loading reports"><LoaderCircle className="motion-safe:animate-spin" size={28} /></main>;
  }
  if (!token) return <main className="min-h-screen bg-[#FAF7F2]" aria-label="Redirecting to login" />;

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#12372A]">
      <div className="flex min-h-screen">
        <WorkspaceSidebar activePage="reports" onSignOut={signOut} />
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-[#12372A]/10 bg-[#FAF7F2]/95 px-5 backdrop-blur sm:px-8">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#12372A] text-[#C6F36B]"><FileText size={19} /></span>
              <span className="display-heading font-bold">Reports</span>
            </div>
            <div className="hidden text-sm text-[#667c70] lg:block">{user?.shop_name} <span className="mx-2 text-[#aebbb0]">/</span><span className="font-semibold text-[#12372A]">Reports</span></div>
            <div className="flex items-center gap-3">
              <span className="hidden max-w-[180px] truncate text-sm text-[#667c70] sm:block">{user?.email}</span>
              <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-[#557064] hover:bg-[#12372A]/[.06] lg:hidden"><LogOut size={18} /></button>
            </div>
          </header>
          <MobileWorkspaceNavigation activePage="reports" />
          <div className="mx-auto max-w-[1440px] px-5 py-7 pb-24 sm:px-8 sm:py-9 lg:pb-9">
            <section className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.15em] text-[#557b5f]">Shop performance</p>
                <h1 className="display-heading mt-2 text-3xl font-semibold">Reports</h1>
                <p className="mt-2 text-sm text-[#667c70]">Revenue includes saved bills only; imported sales have no stored prices.</p>
              </div>
              <form onSubmit={applyRange} className="flex flex-wrap items-end gap-2">
                <label className="text-xs font-semibold text-[#557064]">From<input type="date" required value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 block rounded-lg border border-[#12372A]/15 bg-white px-2.5 py-2 text-sm font-normal text-[#12372A]" /></label>
                <label className="text-xs font-semibold text-[#557064]">To<input type="date" required value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 block rounded-lg border border-[#12372A]/15 bg-white px-2.5 py-2 text-sm font-normal text-[#12372A]" /></label>
                <button disabled={busy} className="rounded-lg bg-[#12372A] px-3.5 py-2.5 text-sm font-semibold text-[#C6F36B] disabled:opacity-50">{busy ? "Updating..." : "Apply"}</button>
              </form>
            </section>

            {error && <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-[#8e3b2b]/20 bg-[#8e3b2b]/[.06] px-3.5 py-3 text-sm text-[#8e3b2b]"><CircleHelp size={16} className="mt-0.5 shrink-0" /> {error}</div>}

            {report && <>
              <section className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  { label: "Sales total", value: report.sales_total, note: "Active billed revenue only", icon: ChartNoAxesCombined },
                  { label: "Bills", value: report.bill_count, note: "Active bills in selected period", icon: Receipt },
                  { label: "Units sold", value: report.units_sold, note: "Imported sales and active bills", icon: ShoppingBasket },
                  { label: "Current low stock", value: report.low_stock.length, note: "Known stock needing attention", icon: AlertTriangle },
                ].map(({ label, value, note, icon: Icon }) => (
                  <section key={label} className="dashboard-card rounded-2xl border bg-[#FFFEFB] p-5">
                    <div className="flex items-start justify-between">
                      <div><p className="text-sm font-medium text-[#667c70]">{label}</p><p className="display-heading mt-3 text-[30px] font-semibold leading-none text-[#12372A]">{value}</p></div>
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#e8efdf] text-[#315d3e]"><Icon size={19} /></span>
                    </div>
                    <p className="mt-3 text-xs text-[#829287]">{note}</p>
                  </section>
                ))}
              </section>

              <section className="dashboard-card mt-5 rounded-2xl border p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div><h2 className="display-heading font-semibold">Top products</h2><p className="mt-1 text-xs text-[#829287]">Units sold during {report.start_date} to {report.end_date}.</p></div>
                  <div className="flex gap-2">
                    <button disabled={busy} onClick={() => downloadReport("csv")} className="flex items-center gap-1.5 rounded-lg border border-[#12372A]/15 px-3 py-2 text-xs font-semibold text-[#315d3e] disabled:opacity-50"><Download size={15} /> CSV</button>
                    <button disabled={busy} onClick={() => downloadReport("pdf")} className="flex items-center gap-1.5 rounded-lg bg-[#12372A] px-3 py-2 text-xs font-semibold text-[#C6F36B] disabled:opacity-50"><Download size={15} /> PDF</button>
                  </div>
                </div>
                {!report.top_products.length ? <p className="mt-5 rounded-xl bg-[#F4F0E8] p-5 text-center text-sm text-[#667c70]">No sales recorded in this date range.</p> : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[400px] text-left text-sm">
                      <thead><tr className="border-y border-[#12372A]/10 text-[11px] font-semibold uppercase tracking-wide text-[#829287]"><th className="py-3 pr-4">Product</th><th className="py-3">Units sold</th></tr></thead>
                      <tbody>{report.top_products.map((product) => <tr key={product.item} className="border-b border-[#12372A]/[.05] last:border-0"><td className="py-3 pr-4 font-medium text-[#244b39]">{product.item}</td><td className="py-3 text-[#557064]">{product.units}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="dashboard-card mt-5 rounded-2xl border p-5 sm:p-6">
                <div><h2 className="display-heading font-semibold">Current low stock</h2><p className="mt-1 text-xs text-[#829287]">Based on saved stock, forecast demand, and supplier lead time; products with unknown stock are excluded.</p></div>
                {!report.low_stock.length ? <p className="mt-5 rounded-xl bg-[#F4F0E8] p-5 text-center text-sm text-[#667c70]">No current low-stock warnings.</p> : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[400px] text-left text-sm">
                      <thead><tr className="border-y border-[#12372A]/10 text-[11px] font-semibold uppercase tracking-wide text-[#829287]"><th className="py-3 pr-4">Product</th><th className="py-3 pr-4">Stock</th><th className="py-3">Warning</th></tr></thead>
                      <tbody>{report.low_stock.map((product) => <tr key={product.item} className="border-b border-[#12372A]/[.05] last:border-0"><td className="py-3 pr-4 font-medium text-[#244b39]">{product.item}</td><td className="py-3 pr-4">{product.stock}</td><td className="py-3 text-[#8c3d1c]">{product.message}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </section>
            </>}
          </div>
        </div>
      </div>
    </main>
  );
}
