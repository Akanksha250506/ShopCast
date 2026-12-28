"use client";

import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  Boxes,
  ChartNoAxesCombined,
  CircleHelp,
  LayoutDashboard,
  LogOut,
  LoaderCircle,
  Package,
  Plus,
  Receipt,
  Search,
  ShoppingBasket,
  FileText,
  Upload,
  Wifi,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { API, apiRequest } from "../lib/api";
import { MobileWorkspaceNavigation } from "../components/WorkspaceNavigation";

const emptyDashboard = { products: [], sales: [], forecast: [], accuracy: null, shop_name: "" };

function dateToday() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function errorText(value) {
  return value == null ? "Not enough sales history to measure" : `${Number(value).toFixed(1)}% WAPE`;
}

function makeChartPoints(points, width, height) {
  const max = Math.max(1, ...points.map((point) => point.units));
  return points.map((point, index) => ({
    ...point,
    x: 8 + (index / Math.max(1, points.length - 1)) * (width - 16),
    y: height - 12 - (point.units / max) * (height - 28),
  }));
}

function smoothPath(points) {
  if (!points.length) return "";
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1];
    const middle = (previous.x + point.x) / 2;
    return `${path} C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
  }, "");
}

function AreaChart({ points, label, color, gradientId }) {
  const reducedMotion = useReducedMotion();
  if (!points?.length || points.every((point) => point.units === 0)) return null;
  const width = 620;
  const height = 190;
  const coordinates = makeChartPoints(points, width, height);
  const line = smoothPath(coordinates);
  const area = `${line} L ${width - 8} ${height - 5} L 8 ${height - 5} Z`;
  return (
    <div className="w-full">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full overflow-visible" role="img" aria-label={label}>
        <defs>
          <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity=".25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((fraction) => (
          <line key={fraction} x1="8" x2={width - 8} y1={height - 12 - fraction * (height - 28)} y2={height - 12 - fraction * (height - 28)} stroke="#12372A" strokeOpacity=".09" strokeDasharray="4 5" />
        ))}
        <motion.path d={area} fill={`url(#${gradientId})`} initial={reducedMotion ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reducedMotion ? 0 : 0.7 }} />
        <motion.path d={line} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" initial={reducedMotion ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reducedMotion ? 0 : 1.2, ease: "easeOut" }} />
        {coordinates.map((point) => (
          <circle key={point.date} cx={point.x} cy={point.y} r="3" fill={color} stroke="#fffefb" strokeWidth="2"><title>{point.date}: {point.units} units</title></circle>
        ))}
      </svg>
      <div className="flex justify-between px-1 text-[11px] text-slate-400">
        <span>{points[0].date}</span><span>{points[Math.floor(points.length / 2)].date}</span><span>{points.at(-1).date}</span>
      </div>
    </div>
  );
}

function SalesChart({ points }) {
  if (!points?.length || points.every((point) => point.units === 0)) return <ChartEmpty message="Import sales history to see daily sales." />;
  return <AreaChart points={points} label="Daily units sold from imported sales" color="#12372A" gradientId="sales-area-fill" />;
}

function ForecastChart({ points }) {
  if (!points?.length) return <ChartEmpty message="A forecast appears after at least 60 days of sales history per product." />;
  return (
    <div>
      <AreaChart points={points} label="Forecast demand by day for the next seven days" color="#557B39" gradientId="forecast-area-fill" />
      <div className="flex justify-between px-1 text-[11px] text-slate-400">
        {points.map((point) => <span key={point.date}>{new Date(`${point.date}T12:00:00`).toLocaleDateString(undefined, { weekday: "short" })}</span>)}
      </div>
    </div>
  );
}

function ChartEmpty({ message }) {
  return <div className="flex h-56 items-center justify-center rounded-xl border border-dashed border-slate-200 px-8 text-center text-sm text-slate-500">{message}</div>;
}

function ErrorBanner({ message, onDismiss }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#f1d5ca] bg-[#fff7f4] px-3.5 py-3 text-sm text-[#9b432f]">
      <CircleHelp className="mt-0.5 shrink-0" size={16} /><span className="flex-1">{message}</span>
      {onDismiss && <button aria-label="Dismiss error" onClick={onDismiss} className="text-xs font-semibold">Dismiss</button>}
    </div>
  );
}

function CountUp({ value }) {
  const reducedMotion = useReducedMotion();
  const target = Number(value);
  const number = useMotionValue(reducedMotion || !Number.isFinite(target) ? target || 0 : 0);
  const rounded = useTransform(number, (current) => Math.round(current).toLocaleString());
  useEffect(() => {
    if (!Number.isFinite(target)) return undefined;
    if (reducedMotion) {
      number.set(target);
      return undefined;
    }
    const controls = animate(number, target, { duration: 0.65, ease: "easeOut" });
    return () => controls.stop();
  }, [number, reducedMotion, target]);
  return Number.isFinite(target) ? <motion.span>{rounded}</motion.span> : <span>{value}</span>;
}

function Sparkline({ points, color = "#12372A" }) {
  const reducedMotion = useReducedMotion();
  if (!points || points.length < 2 || points.every((point) => point === 0)) return null;
  const values = points.map((units, index) => ({ units, x: (index / (points.length - 1)) * 100, y: 30 - (units / Math.max(1, ...points)) * 26 }));
  const path = smoothPath(values);
  return (
    <svg viewBox="0 0 100 34" className="h-9 w-[92px] shrink-0" aria-hidden="true">
      <motion.path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" initial={reducedMotion ? false : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reducedMotion ? 0 : 0.9, ease: "easeOut" }} />
    </svg>
  );
}

function Metric({ label, value, note, icon: Icon, tone, sparkline }) {
  const reducedMotion = useReducedMotion();
  return (
    <motion.section initial={reducedMotion ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: reducedMotion ? 0 : 0.35 }} className="dashboard-card rounded-2xl border bg-[#FFFEFB] p-5">
      <div className="flex items-start justify-between">
        <div><p className="text-sm font-medium text-[#667c70]">{label}</p><p className="display-heading mt-3 text-[30px] font-semibold leading-none tracking-tight text-[#12372A]"><CountUp value={value} /></p></div>
        <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${tone}`}><Icon size={19} /></div>
      </div>
      <div className="mt-3 flex items-end justify-between gap-2"><p className="text-xs text-[#829287]">{note}</p>{sparkline?.length > 1 && <Sparkline points={sparkline} />}</div>
    </motion.section>
  );
}

function Sidebar({ alertCount, onSignOut }) {
  return (
    <aside className="hidden min-h-screen w-[248px] shrink-0 flex-col border-r border-white/10 bg-[#12372A] px-5 py-6 text-[#FAF7F2] lg:flex">
      <a href="#" className="flex items-center gap-3 px-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#C6F36B] text-[#12372A]"><Boxes size={21} /></div>
        <span className="display-heading text-lg font-bold tracking-tight text-[#FAF7F2]">ShopCast</span>
      </a>
      <div className="mt-9 px-2 text-[10px] font-bold uppercase tracking-[.15em] text-[#a5b9ab]">Workspace</div>
      <nav className="mt-3 space-y-1">
        <a href="#overview" className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 text-sm font-semibold text-[#C6F36B]"><LayoutDashboard size={17} /> Overview</a>
        <a href="#inventory" className="flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] transition hover:bg-white/[.07]"><span className="flex items-center gap-3"><Package size={17} /> Inventory</span>{alertCount > 0 && <span className="rounded-full bg-[#FF7A45] px-2 py-0.5 text-[10px] font-semibold text-[#12372A]">{alertCount}</span>}</a>
        <a href="#sales" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] transition hover:bg-white/[.07]"><ShoppingBasket size={17} /> Sales history</a>
        <a href="#forecast" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] transition hover:bg-white/[.07]"><ChartNoAxesCombined size={17} /> Forecast</a>
        <a href="/billing" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] transition hover:bg-white/[.07]"><Receipt size={17} /> Billing</a>
        <a href="/reports" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] transition hover:bg-white/[.07]"><FileText size={17} /> Reports</a>
      </nav>
      <div className="mt-auto rounded-2xl border border-white/10 bg-white/[.06] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-[#FAF7F2]"><Wifi size={16} className="text-[#C6F36B]" /> Live inventory</div>
        <p className="mt-1.5 text-xs leading-5 text-[#b3c5b8]">Stock and alerts refresh after sales, bills, and inventory edits.</p>
      </div>
      <button onClick={onSignOut} className="mt-5 flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-[#d3e0d6] hover:bg-white/[.07]"><LogOut size={17} /> Sign out</button>
    </aside>
  );
}

export default function Dashboard() {
  const router = useRouter();
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [dashboard, setDashboard] = useState(emptyDashboard);
  const [busy, setBusy] = useState(false);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [sale, setSale] = useState({ item: "", date: dateToday(), units: "" });

  useEffect(() => {
    const savedToken = window.localStorage.getItem("shopcast_token");
    const savedUser = window.localStorage.getItem("shopcast_user");
    if (!savedToken || !savedUser) {
      router.replace("/login");
      setSessionReady(true);
      return;
    }
    try {
      const savedProfile = JSON.parse(savedUser);
      setToken(savedToken);
      setUser(savedProfile);
    } catch {
      window.localStorage.removeItem("shopcast_token");
      window.localStorage.removeItem("shopcast_user");
      router.replace("/login");
    }
    setSessionReady(true);
  }, [router]);

  const loadDashboard = useCallback(async (activeToken, showSpinner = true) => {
    if (!activeToken) return;
    if (showSpinner) setLoadingDashboard(true);
    try {
      const result = await apiRequest("/dashboard", { headers: { Authorization: `Bearer ${activeToken}` } });
      setDashboard(result);
      setError("");
    } catch (cause) {
      if (cause.status === 401) {
        window.localStorage.removeItem("shopcast_token");
        window.localStorage.removeItem("shopcast_user");
        router.replace("/login");
        return;
      }
      setError(cause.message);
    } finally {
      if (showSpinner) setLoadingDashboard(false);
    }
  }, [router, user?.email]);

  useEffect(() => {
    if (!token) return;
    loadDashboard(token);
    const socketUrl = `${API.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(token)}`;
    const socket = new WebSocket(socketUrl);
    socket.onmessage = () => loadDashboard(token, false);
    return () => socket.close();
  }, [token, loadDashboard]);

  const signOut = () => {
    window.localStorage.removeItem("shopcast_token");
    window.localStorage.removeItem("shopcast_user");
    setToken(null);
    setUser(null);
    setDashboard(emptyDashboard);
    setError("");
    router.replace("/");
  };

  const visibleProducts = useMemo(() => dashboard.products.filter((product) => product.item.toLowerCase().includes(query.trim().toLowerCase())), [dashboard.products, query]);
  const alerts = dashboard.products.filter((product) => product.reorder_alert);
  const forecastTotal = dashboard.products.reduce((sum, product) => sum + (product.next_week ?? 0), 0);
  const salesTotal = dashboard.sales.reduce((sum, point) => sum + point.units, 0);
  const salesSparkline = dashboard.sales.map((point) => point.units);
  const forecastSparkline = dashboard.forecast.map((point) => point.units);

  async function uploadFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const updated = await apiRequest("/sales/import", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
      setDashboard(updated);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
      event.target.value = "";
    }
  }

  async function recordSale(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/sales", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ ...sale, units: Number(sale.units) }),
      });
      setSale({ item: "", date: dateToday(), units: "" });
      await loadDashboard(token, false);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveProduct(product) {
    if (product.stock === "" || product.lead_days === "") {
      setError("Enter a stock count and supplier delivery time before saving.");
      return;
    }
    try {
      await apiRequest(`/products/${product.id}`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          stock: Number(product.stock),
          lead_days: Number(product.lead_days),
          price: product.price === "" ? null : product.price,
        }),
      });
      await loadDashboard(token, false);
    } catch (cause) {
      setError(cause.message);
    }
  }

  function editProduct(id, key, value) {
    setDashboard((current) => ({ ...current, products: current.products.map((product) => product.id === id ? { ...product, [key]: value } : product) }));
  }

  if (!sessionReady || !token) {
    return <main className="flex min-h-screen items-center justify-center bg-[#FAF7F2]" aria-label="Loading dashboard"><LoaderCircle className="text-[#12372A] motion-safe:animate-spin" size={28} /></main>;
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#12372A]">
      <div className="flex min-h-screen">
        <Sidebar alertCount={alerts.length} onSignOut={signOut} />
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 flex h-[72px] items-center justify-between border-b border-[#12372A]/10 bg-[#FAF7F2]/95 px-5 backdrop-blur sm:px-8">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#12372A] text-[#C6F36B]"><Boxes size={19} /></span>
              <span className="display-heading font-bold">ShopCast</span>
            </div>
            <div className="hidden text-sm text-[#667c70] lg:block">{user?.shop_name || dashboard.shop_name} <span className="mx-2 text-[#aebbb0]">/</span><span className="font-semibold text-[#12372A]">Overview</span></div>
            <div className="flex items-center gap-3">
              <span className="hidden items-center gap-1.5 text-xs font-semibold text-[#3d6b4c] sm:flex"><span className="h-2 w-2 rounded-full bg-[#6b9b57]" /> Live</span>
              <span className="hidden max-w-[180px] truncate text-sm text-[#667c70] sm:block">{user?.email}</span>
              <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-[#557064] hover:bg-[#12372A]/[.06] lg:hidden"><LogOut size={18} /></button>
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#C6F36B] text-sm font-semibold text-[#12372A]">{user?.shop_name?.slice(0, 1)?.toUpperCase() || "S"}</div>
            </div>
          </header>
          <MobileWorkspaceNavigation activePage="dashboard" />

          <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9">
            <section id="overview" className="flex flex-col justify-between gap-5 md:flex-row md:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.15em] text-[#557b5f]">Inventory overview</p>
                <h1 className="display-heading mt-2 text-[28px] font-semibold tracking-tight text-[#12372A] sm:text-[34px]">Good to see you, {user?.shop_name || "shop owner"}</h1>
                <p className="mt-2 text-sm text-[#667c70]">Your sales, stock position, and demand outlook in one place.</p>
              </div>
              <label className={`inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#12372A] px-4 py-2.5 text-sm font-semibold text-[#C6F36B] shadow-sm transition hover:bg-[#1b4937] ${busy ? "pointer-events-none opacity-60" : ""}`}>
                {busy ? <LoaderCircle size={16} className="motion-safe:animate-spin" /> : <Upload size={16} />} {busy ? "Working…" : "Import sales CSV"}
                <input type="file" accept=".csv,text/csv" className="sr-only" onChange={uploadFile} disabled={busy} />
              </label>
            </section>

            {error && <div className="mt-6"><ErrorBanner message={error} onDismiss={() => setError("")} /></div>}

            {loadingDashboard ? (
              <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Loading dashboard data">
                {[1, 2, 3, 4].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl border border-[#e8e1d6] bg-[#fffefb]" />)}
              </section>
            ) : (
              <>
                <section className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <Metric label="Sales · latest 30 days" value={salesSparkline.some((value) => value > 0) ? salesTotal : "—"} note="Units from your saved sales" icon={ShoppingBasket} tone="bg-[#12372A] text-[#C6F36B]" sparkline={salesSparkline} />
                  <Metric label="Products tracked" value={dashboard.products.length} note="Products in this shop" icon={Package} tone="bg-[#e8efdf] text-[#315d3e]" />
                  <Metric label="Forecast · next 7 days" value={dashboard.products.some((product) => product.next_week !== null) ? Math.ceil(forecastTotal) : "—"} note="Estimated units from saved history" icon={ChartNoAxesCombined} tone="bg-[#edf2e8] text-[#315d3e]" sparkline={forecastSparkline} />
                  <Metric label="Reorder warnings" value={alerts.length} note={alerts.length ? "Projected stockout before delivery" : "No stockout warning from current data"} icon={AlertTriangle} tone={alerts.length ? "bg-[#FF7A45]/15 text-[#FF7A45]" : "bg-[#e8efdf] text-[#315d3e]"} />
                </section>

                {alerts.length > 0 && <section className="mt-6 rounded-2xl border border-[#FF7A45]/35 bg-[#FF7A45]/[.07] p-5">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#8c3d1c]"><AlertTriangle size={17} className="text-[#FF7A45]" /> Reorder soon</div>
                  <div className="mt-3 flex flex-wrap gap-2">{alerts.map((product) => <span key={product.id} className="rounded-lg border border-[#FF7A45]/30 bg-[#FFFEFB] px-3 py-2 text-sm text-[#6d341e]"><b>{product.item}</b> · {product.alert_message} · supplier lead {product.lead_days}d</span>)}</div>
                </section>}

                <section className="mt-6 grid gap-5 xl:grid-cols-[1.4fr_1fr]">
                  <div id="sales" className="dashboard-card rounded-2xl border p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div><h2 className="display-heading font-semibold text-[#12372A]">Sales over time</h2><p className="mt-1 text-xs text-[#829287]">Daily units from the latest 30 days of imported history</p></div>
                      <span className="rounded-lg bg-[#e8efdf] px-2.5 py-1 text-[11px] font-semibold text-[#315d3e]">Historical</span>
                    </div>
                    <div className="mt-4"><SalesChart points={dashboard.sales} /></div>
                  </div>
                  <div id="forecast" className="dashboard-card rounded-2xl border p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div><h2 className="display-heading font-semibold text-[#12372A]">7-day demand forecast</h2><p className="mt-1 text-xs text-[#829287]">LightGBM estimate across products</p></div>
                      <span className="rounded-lg bg-[#C6F36B]/45 px-2.5 py-1 text-[11px] font-semibold text-[#315d3e]">Forecast</span>
                    </div>
                    <ForecastChart points={dashboard.forecast} />
                  </div>
                </section>

                <section className="dashboard-card mt-5 rounded-2xl border p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                    <div><h2 className="display-heading font-semibold text-[#12372A]">Model check: LightGBM vs. last week</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-[#829287]">Weighted absolute percentage error (WAPE) from rolling 7-day holdouts. Lower is better. These are measured from your saved sales, not a promise of future accuracy.</p></div>
                    <div className="shrink-0 rounded-xl bg-[#F4F0E8] px-3.5 py-2.5 text-xs text-[#667c70]"><span className="font-semibold text-[#12372A]">{dashboard.accuracy?.weeks_evaluated || 0}</span> past weeks evaluated <span className="mx-1.5 text-[#b8c2b9]">·</span> Model <b className="text-[#12372A]">{errorText(dashboard.accuracy?.model_error_pct)}</b> <span className="mx-1.5 text-[#b8c2b9]">·</span> Baseline <b className="text-[#12372A]">{errorText(dashboard.accuracy?.baseline_error_pct)}</b></div>
                  </div>
                  {dashboard.products.length > 0 && <div className="mt-5 overflow-x-auto">
                    <table className="w-full min-w-[680px] text-left text-sm">
                      <thead><tr className="border-y border-[#12372A]/10 text-[11px] font-semibold uppercase tracking-wide text-[#829287]"><th className="py-3 pr-4">Product</th><th className="py-3 pr-4">LightGBM error</th><th className="py-3 pr-4">Last-week error</th><th className="py-3">Relative result</th></tr></thead>
                      <tbody>{dashboard.products.map((product) => <tr key={product.id} className="border-b border-[#12372A]/[.05] last:border-0"><td className="py-3 pr-4 font-medium text-[#244b39]">{product.item}</td><td className="py-3 pr-4 text-[#557064]">{errorText(product.model_error_pct)}</td><td className="py-3 pr-4 text-[#557064]">{errorText(product.baseline_error_pct)}</td><td className="py-3">{product.model_error_pct == null || product.baseline_error_pct == null ? <span className="text-[#829287]">Not enough evaluable weeks</span> : product.model_error_pct < product.baseline_error_pct ? <span className="font-medium text-[#315d3e]">Model lower error</span> : product.model_error_pct > product.baseline_error_pct ? <span className="font-medium text-[#52685b]">Baseline lower error</span> : <span className="text-[#667c70]">Equal measured error</span>}</td></tr>)}</tbody>
                    </table>
                  </div>}
                  {!dashboard.products.length && <p className="mt-5 rounded-xl bg-[#F4F0E8] p-4 text-sm text-[#667c70]">Import real sales history to calculate product-level errors. At least 60 days of data are needed for a forecast.</p>}
                </section>

                <section id="inventory" className="dashboard-card mt-5 rounded-2xl border p-5 sm:p-6">
                  <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                    <div><h2 className="display-heading font-semibold text-[#12372A]">Product inventory</h2><p className="mt-1 text-xs text-[#829287]">Stock and supplier lead time drive reorder warnings.</p></div>
                    <label className="relative block w-full sm:w-[260px]"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#829287]" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products…" className="w-full rounded-xl border border-[#12372A]/15 bg-white py-2.5 pl-9 pr-3 text-sm text-[#12372A] outline-none focus:border-[#12372A]/50" /></label>
                  </div>
                  {!dashboard.products.length ? (
                    <div className="mt-6 rounded-2xl border border-dashed border-slate-200 px-5 py-12 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#C6F36B]/45 text-[#12372A]"><ArrowDownToLine size={21} /></div>
                      <h3 className="display-heading mt-4 font-semibold text-[#12372A]">Start with your sales history</h3>
                      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#667c70]">Import a CSV with <code className="rounded bg-[#F4F0E8] px-1 py-0.5 text-xs">date,item,units</code> columns. ShopCast saves it to your shop and forecasts when enough history is available.</p>
                      <p className="mt-3 text-xs text-[#829287]">Stock stays unknown until you enter your real on-hand count.</p>
                    </div>
                  ) : !visibleProducts.length ? (
                    <p className="mt-5 rounded-xl bg-[#F4F0E8] p-5 text-center text-sm text-[#667c70]">No products match “{query}”.</p>
                  ) : (
                    <div className="mt-5 overflow-x-auto">
                      <table className="w-full min-w-[900px] text-left text-sm">
                        <thead><tr className="border-y border-[#12372A]/10 text-[11px] font-semibold uppercase tracking-wide text-[#829287]"><th className="py-3 pr-4">Product</th><th className="py-3 pr-4">Next 7 days</th><th className="py-3 pr-4">Stock on hand</th><th className="py-3 pr-4">Price</th><th className="py-3 pr-4">Supplier lead (days)</th><th className="py-3 pr-4">Stock status</th><th className="py-3">Update</th></tr></thead>
                        <tbody>{visibleProducts.map((product) => <tr key={product.id} className="border-b border-[#12372A]/[.05] last:border-0">
                          <td className="py-3.5 pr-4 font-semibold text-[#244b39]">{product.item}</td>
                          <td className="py-3.5 pr-4 text-[#557064]">{product.next_week == null ? <span className="text-xs text-[#829287]">History needed</span> : `${product.next_week} units`}</td>
                          <td className="py-3.5 pr-4"><input aria-label={`${product.item} stock on hand`} type="number" min="0" step="any" placeholder="Enter stock" value={product.stock_entered ? product.stock : product.stock || ""} onChange={(event) => editProduct(product.id, "stock", event.target.value)} className="w-[100px] rounded-lg border border-[#12372A]/15 bg-white px-2.5 py-2 text-sm text-[#12372A] outline-none focus:border-[#12372A]/50" /></td>
                          <td className="py-3.5 pr-4"><input aria-label={`${product.item} default price`} type="number" min="0" step="0.01" placeholder="Set price" value={product.price ?? ""} onChange={(event) => editProduct(product.id, "price", event.target.value)} className="w-[105px] rounded-lg border border-[#12372A]/15 bg-white px-2.5 py-2 text-sm text-[#12372A] outline-none focus:border-[#12372A]/50" /></td>
                          <td className="py-3.5 pr-4"><input aria-label={`${product.item} supplier delivery days`} type="number" min="0" max="365" value={product.lead_days} onChange={(event) => editProduct(product.id, "lead_days", event.target.value)} className="w-[92px] rounded-lg border border-[#12372A]/15 bg-white px-2.5 py-2 text-sm text-[#12372A] outline-none focus:border-[#12372A]/50" /></td>
                          <td className="py-3.5 pr-4">{!product.stock_entered ? <span className="inline-flex rounded-full bg-[#e8efdf] px-2.5 py-1 text-[11px] font-semibold text-[#52685b]">Enter stock</span> : product.stock <= 0 ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF7A45]/15 px-2.5 py-1 text-[11px] font-semibold text-[#7b341b]"><AlertTriangle size={13} className="text-[#FF7A45]" /> Out of stock</span> : product.reorder_alert ? <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FF7A45]/15 px-2.5 py-1 text-[11px] font-semibold text-[#7b341b]"><AlertTriangle size={13} className="text-[#FF7A45]" /> {product.alert_message}</span> : product.next_week == null ? <span className="text-xs text-[#829287]">No forecast yet</span> : <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e8efdf] px-2.5 py-1 text-[11px] font-semibold text-[#315d3e]"><Activity size={13} /> In range</span>}</td>
                          <td className="py-3.5"><button onClick={() => saveProduct(product)} className="rounded-lg border border-[#12372A]/15 px-3 py-2 text-xs font-semibold text-[#315d3e] hover:border-[#12372A]/35 hover:bg-[#F4F0E8]">Save</button></td>
                        </tr>)}</tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="dashboard-card mb-10 mt-5 rounded-2xl border p-5 sm:p-6">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#C6F36B]/45 text-[#12372A]"><Plus size={19} /></div>
                    <div><h2 className="display-heading font-semibold text-[#12372A]">Record a sale</h2><p className="mt-1 text-xs text-[#829287]">Saves sales, reduces stock, and refreshes open ShopCast screens.</p></div>
                  </div>
                  <form onSubmit={recordSale} className="mt-5 grid gap-3 sm:grid-cols-[1.2fr_1fr_1fr_auto]">
                    <select required disabled={!dashboard.products.length} value={sale.item} onChange={(event) => setSale({ ...sale, item: event.target.value })} className="rounded-xl border border-[#12372A]/15 bg-white px-3 py-2.5 text-sm text-[#12372A]">
                      <option value="">Choose product</option>{dashboard.products.map((product) => <option key={product.id} value={product.item}>{product.item}</option>)}
                    </select>
                    <input type="date" required value={sale.date} onChange={(event) => setSale({ ...sale, date: event.target.value })} className="rounded-xl border border-[#12372A]/15 bg-white px-3 py-2.5 text-sm text-[#12372A]" />
                    <input type="number" required min="0.01" step="any" placeholder="Units sold" value={sale.units} onChange={(event) => setSale({ ...sale, units: event.target.value })} className="rounded-xl border border-[#12372A]/15 bg-white px-3 py-2.5 text-sm text-[#12372A]" />
                    <button disabled={busy || !dashboard.products.length} className="flex items-center justify-center gap-2 rounded-xl bg-[#12372A] px-4 py-2.5 text-sm font-semibold text-[#C6F36B] hover:bg-[#1b4937] disabled:opacity-50"><Plus size={16} /> Add sale</button>
                  </form>
                </section>
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
