"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CircleHelp, Download, Eye, LoaderCircle, LogOut, Plus, Printer, Receipt, Search, Trash2 } from "lucide-react";
import { apiRequest, downloadFile } from "../lib/api";
import { MobileWorkspaceNavigation, WorkspaceSidebar } from "../components/WorkspaceNavigation";

function scaled(value, places) {
  const text = String(value ?? "").trim();
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (!match || (match[2] || "").length > places) return null;
  const factor = 10n ** BigInt(places);
  return BigInt(match[1]) * factor + BigInt(((match[2] || "") + "0".repeat(places)).slice(0, places) || "0");
}

function roundedDivide(numerator, denominator) {
  return (numerator + denominator / 2n) / denominator;
}

function centsText(cents) {
  return `${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`;
}

function previewTotals(lines, discountPercent, taxPercent) {
  let subtotalCents = 0n;
  for (const line of lines) {
    const quantity = scaled(line.quantity, 3);
    const price = scaled(line.unit_price, 2);
    if (quantity === null || price === null) return null;
    subtotalCents += roundedDivide(quantity * price, 1000n);
  }
  const discountRate = scaled(discountPercent || "0", 2);
  const taxRate = scaled(taxPercent || "0", 2);
  if (discountRate === null || taxRate === null) return null;
  const discount = roundedDivide(subtotalCents * discountRate, 10000n);
  const taxable = subtotalCents - discount;
  const tax = roundedDivide(taxable * taxRate, 10000n);
  return {
    subtotal: centsText(subtotalCents),
    discount: centsText(discount),
    taxable: centsText(taxable),
    tax: centsText(tax),
    total: centsText(taxable + tax),
  };
}

function today() {
  const current = new Date();
  return `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, "0")}-${String(current.getDate()).padStart(2, "0")}`;
}

export default function BillingPage() {
  const router = useRouter();
  const [token, setToken] = useState(null);
  const [user, setUser] = useState(null);
  const [products, setProducts] = useState([]);
  const [bills, setBills] = useState([]);
  const [cart, setCart] = useState([]);
  const [selectedBill, setSelectedBill] = useState(null);
  const [query, setQuery] = useState("");
  const [discountPercent, setDiscountPercent] = useState("0.00");
  const [taxPercent, setTaxPercent] = useState("0.00");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
    Promise.all([
      apiRequest("/dashboard", { headers: { Authorization: `Bearer ${savedToken}` } }),
      apiRequest("/bills", { headers: { Authorization: `Bearer ${savedToken}` } }),
    ]).then(([dashboard, history]) => {
      setProducts(dashboard.products);
      setBills(history);
    }).catch((cause) => {
      if (cause.status === 401) {
        window.localStorage.removeItem("shopcast_token");
        window.localStorage.removeItem("shopcast_user");
        router.replace("/login");
      } else {
        setError(cause.message);
      }
    }).finally(() => setLoading(false));
  }, [router]);

  const filteredProducts = useMemo(
    () => products.filter((product) => product.item.toLowerCase().includes(query.trim().toLowerCase())),
    [products, query],
  );
  const totals = useMemo(
    () => previewTotals(cart, discountPercent, taxPercent),
    [cart, discountPercent, taxPercent],
  );

  function signOut() {
    window.localStorage.removeItem("shopcast_token");
    window.localStorage.removeItem("shopcast_user");
    router.replace("/");
  }

  function addProduct(product) {
    if (!product.stock_entered) {
      setError(`Enter stock for ${product.item} before adding it to a bill.`);
      return;
    }
    setError("");
    setCart((current) => current.some((line) => line.product_id === product.id)
      ? current
      : [...current, {
        product_id: product.id,
        item: product.item,
        available: product.stock,
        quantity: "",
        unit_price: product.price ?? "",
      }]);
  }

  function changeLine(productId, field, value) {
    setCart((current) => current.map((line) => line.product_id === productId ? { ...line, [field]: value } : line));
  }

  async function refreshProducts(activeToken = token) {
    const dashboard = await apiRequest("/dashboard", { headers: { Authorization: `Bearer ${activeToken}` } });
    setProducts(dashboard.products);
  }

  async function saveBill(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await apiRequest("/bills", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          discount_percent: discountPercent || "0",
          tax_percent: taxPercent || "0",
          lines: cart.map((line) => ({
            product_id: line.product_id,
            quantity: line.quantity,
            unit_price: line.unit_price,
          })),
        }),
      });
      setSelectedBill(created);
      setBills((current) => [created, ...current]);
      setCart([]);
      setDiscountPercent("0.00");
      setTaxPercent("0.00");
      setNotice(`Saved bill ${created.bill_number}.`);
      await refreshProducts(token);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function viewBill(billId) {
    setBusy(true);
    setError("");
    try {
      setSelectedBill(await apiRequest(`/bills/${billId}`, { headers: { Authorization: `Bearer ${token}` } }));
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function cancelBill(bill) {
    if (!window.confirm(`Cancel ${bill.bill_number} and restore its stock?`)) return;
    setBusy(true);
    setError("");
    try {
      const cancelled = await apiRequest(`/bills/${bill.id}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      setBills((current) => current.map((entry) => entry.id === cancelled.id ? cancelled : entry));
      setSelectedBill(cancelled);
      await refreshProducts(token);
      setNotice(`${cancelled.bill_number} was cancelled and its stock restored.`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function downloadBill(bill) {
    setBusy(true);
    setError("");
    try {
      await downloadFile(`/bills/${bill.id}/pdf`, token, `${bill.bill_number}.pdf`);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <main className="flex min-h-screen items-center justify-center bg-[#FAF7F2]" aria-label="Loading billing"><LoaderCircle className="motion-safe:animate-spin" size={28} /></main>;
  }
  if (!token) return <main className="min-h-screen bg-[#FAF7F2]" aria-label="Redirecting to login" />;

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#12372A]">
      <div className="flex min-h-screen">
        <WorkspaceSidebar activePage="billing" onSignOut={signOut} />
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-[#12372A]/10 bg-[#FAF7F2]/95 px-5 backdrop-blur sm:px-8">
            <div className="flex items-center gap-3 lg:hidden">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#12372A] text-[#C6F36B]"><Receipt size={19} /></span>
              <span className="display-heading font-bold">Billing</span>
            </div>
            <div className="hidden text-sm text-[#667c70] lg:block">{user?.shop_name} <span className="mx-2 text-[#aebbb0]">/</span><span className="font-semibold text-[#12372A]">Billing</span></div>
            <div className="flex items-center gap-3">
              <span className="hidden max-w-[180px] truncate text-sm text-[#667c70] sm:block">{user?.email}</span>
              <button onClick={signOut} aria-label="Sign out" className="rounded-lg p-2 text-[#557064] hover:bg-[#12372A]/[.06] lg:hidden"><LogOut size={18} /></button>
            </div>
          </header>
          <MobileWorkspaceNavigation activePage="billing" />
          <div className="mx-auto max-w-[1440px] px-5 py-7 pb-24 sm:px-8 sm:py-9 lg:pb-9">
            <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[.15em] text-[#557b5f]">Shop checkout</p>
                <h1 className="display-heading mt-2 text-3xl font-semibold">Billing</h1>
                <p className="mt-2 text-sm text-[#667c70]">Prices and totals are calculated and validated by the API.</p>
              </div>
              <p className="text-xs text-[#829287]">Discount applies to the whole subtotal; tax is calculated after discount.</p>
            </section>

            {error && <div role="alert" className="mt-5 flex items-start gap-2 rounded-xl border border-[#8e3b2b]/20 bg-[#8e3b2b]/[.06] px-3.5 py-3 text-sm text-[#8e3b2b]"><CircleHelp size={16} className="mt-0.5 shrink-0" /> {error}</div>}
            {notice && <p role="status" className="mt-5 rounded-xl bg-[#e8efdf] px-4 py-3 text-sm text-[#315d3e]">{notice}</p>}

            <div className="mt-6 grid items-start gap-5 xl:grid-cols-[.8fr_1.2fr]">
              <section className="dashboard-card rounded-2xl border p-5 sm:p-6">
                <div className="flex items-center gap-2"><Search size={17} className="text-[#829287]" /><h2 className="display-heading font-semibold">Find products</h2></div>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search products..." className="mt-4 w-full rounded-xl border border-[#12372A]/15 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#12372A]/50" />
                <div className="mt-3 max-h-[440px] space-y-2 overflow-y-auto">
                  {filteredProducts.map((product) => (
                    <div key={product.id} className="flex items-center justify-between gap-3 rounded-xl border border-[#12372A]/[.08] bg-white p-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#244b39]">{product.item}</p>
                        <p className="mt-1 text-xs text-[#829287]">
                          {!product.stock_entered ? "Enter stock first" : product.stock <= 0 ? "Out of stock" : `${product.stock} in stock`}
                          <span className="mx-1.5">·</span>
                          {product.price == null ? "No default price" : `Price ${product.price}`}
                        </p>
                      </div>
                      <button disabled={!product.stock_entered || product.stock <= 0 || cart.some((line) => line.product_id === product.id)} onClick={() => addProduct(product)} className="flex shrink-0 items-center gap-1 rounded-lg bg-[#12372A] px-2.5 py-2 text-xs font-semibold text-[#C6F36B] disabled:cursor-not-allowed disabled:opacity-40"><Plus size={14} /> Add</button>
                    </div>
                  ))}
                  {!filteredProducts.length && <p className="rounded-xl bg-[#F4F0E8] p-4 text-sm text-[#667c70]">{products.length ? "No products match your search." : "Import sales history to create products first."}</p>}
                </div>
                {products.some((product) => !product.stock_entered) && <p className="mt-4 flex gap-2 text-xs leading-5 text-[#829287]"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> Billing is disabled for products until you enter their stock in the dashboard.</p>}
              </section>

              <form onSubmit={saveBill} className="dashboard-card rounded-2xl border p-5 sm:p-6">
                <div className="flex items-start justify-between gap-3">
                  <div><h2 className="display-heading font-semibold">Current bill</h2><p className="mt-1 text-xs text-[#829287]">Set quantities and line prices. Existing product prices are defaults only.</p></div>
                  <span className="rounded-lg bg-[#e8efdf] px-2.5 py-1 text-[11px] font-semibold text-[#315d3e]">{cart.length} item{cart.length === 1 ? "" : "s"}</span>
                </div>
                {!cart.length ? (
                  <p className="mt-5 rounded-xl border border-dashed border-[#12372A]/15 p-8 text-center text-sm text-[#829287]">Search and add a stocked product to begin.</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {cart.map((line) => (
                      <div key={line.product_id} className="grid gap-3 rounded-xl border border-[#12372A]/[.08] bg-white p-3 sm:grid-cols-[1fr_110px_125px_auto] sm:items-end">
                        <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#244b39]">{line.item}</p><p className="mt-1 text-xs text-[#829287]">Available: {line.available}</p></div>
                        <label className="text-xs font-semibold text-[#557064]">Quantity<input required type="number" min="0.001" max={line.available} step="0.001" value={line.quantity} onChange={(event) => changeLine(line.product_id, "quantity", event.target.value)} className="mt-1.5 w-full rounded-lg border border-[#12372A]/15 bg-[#FFFEFB] px-2.5 py-2 text-sm font-normal text-[#12372A]" /></label>
                        <label className="text-xs font-semibold text-[#557064]">Unit price<input required type="number" min="0" step="0.01" value={line.unit_price} onChange={(event) => changeLine(line.product_id, "unit_price", event.target.value)} className="mt-1.5 w-full rounded-lg border border-[#12372A]/15 bg-[#FFFEFB] px-2.5 py-2 text-sm font-normal text-[#12372A]" /></label>
                        <button type="button" aria-label={`Remove ${line.item}`} onClick={() => setCart((current) => current.filter((entry) => entry.product_id !== line.product_id))} className="flex h-9 w-9 items-center justify-center rounded-lg text-[#9b432f] hover:bg-[#FF7A45]/10"><Trash2 size={16} /></button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold text-[#557064]">Whole-bill discount (%)<input type="number" min="0" max="100" step="0.01" value={discountPercent} onChange={(event) => setDiscountPercent(event.target.value)} className="mt-1.5 w-full rounded-lg border border-[#12372A]/15 bg-white px-3 py-2.5 text-sm font-normal text-[#12372A]" /></label>
                  <label className="text-xs font-semibold text-[#557064]">Tax rate (%)<input type="number" min="0" step="0.01" value={taxPercent} onChange={(event) => setTaxPercent(event.target.value)} className="mt-1.5 w-full rounded-lg border border-[#12372A]/15 bg-white px-3 py-2.5 text-sm font-normal text-[#12372A]" /></label>
                </div>

                <div className="mt-5 rounded-xl bg-[#F4F0E8] p-4">
                  {[
                    ["Subtotal", totals?.subtotal],
                    [`Discount (${discountPercent || "0"}%)`, totals?.discount],
                    ["Taxable amount", totals?.taxable],
                    [`Tax (${taxPercent || "0"}%)`, totals?.tax],
                  ].map(([label, amount]) => <div key={label} className="flex justify-between gap-3 py-1.5 text-sm text-[#667c70]"><span>{label}</span><span>{amount ?? "Enter valid prices and quantities"}</span></div>)}
                  <div className="mt-2 flex justify-between border-t border-[#12372A]/10 pt-3 text-base font-bold text-[#12372A]"><span>Total</span><span>{totals?.total ?? "—"}</span></div>
                </div>
                <button disabled={busy || !cart.length || !totals} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#12372A] px-4 py-3 font-semibold text-[#C6F36B] transition hover:bg-[#1b4937] disabled:cursor-not-allowed disabled:opacity-50">
                  {busy ? <><LoaderCircle size={16} className="motion-safe:animate-spin" /> Saving bill...</> : "Save bill"}
                </button>
              </form>
            </div>

            <section className="dashboard-card mt-6 rounded-2xl border p-5 sm:p-6">
              <div><h2 className="display-heading font-semibold">Bill history</h2><p className="mt-1 text-xs text-[#829287]">Bills are scoped to this shop. Cancelled bills remain in history.</p></div>
              {!bills.length ? <p className="mt-5 rounded-xl bg-[#F4F0E8] p-5 text-center text-sm text-[#667c70]">No bills have been saved yet.</p> : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead><tr className="border-y border-[#12372A]/10 text-[11px] font-semibold uppercase tracking-wide text-[#829287]"><th className="py-3 pr-4">Bill number</th><th className="py-3 pr-4">Date</th><th className="py-3 pr-4">Total</th><th className="py-3 pr-4">Status</th><th className="py-3">Actions</th></tr></thead>
                    <tbody>{bills.map((bill) => (
                      <tr key={bill.id} className="border-b border-[#12372A]/[.05] last:border-0">
                        <td className="py-3 pr-4 font-semibold text-[#244b39]">{bill.bill_number}</td>
                        <td className="py-3 pr-4 text-[#667c70]">{bill.bill_date}</td>
                        <td className="py-3 pr-4 text-[#244b39]">{bill.total}</td>
                        <td className="py-3 pr-4"><span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${bill.status === "active" ? "bg-[#e8efdf] text-[#315d3e]" : "bg-[#F4F0E8] text-[#829287]"}`}>{bill.status}</span></td>
                        <td className="py-3"><div className="flex gap-1">
                          <button aria-label={`View ${bill.bill_number}`} onClick={() => viewBill(bill.id)} className="rounded-lg p-2 text-[#557064] hover:bg-[#12372A]/[.06]"><Eye size={16} /></button>
                          <button aria-label={`Download ${bill.bill_number} PDF`} onClick={() => downloadBill(bill)} className="rounded-lg p-2 text-[#557064] hover:bg-[#12372A]/[.06]"><Download size={16} /></button>
                          {bill.status === "active" && <button aria-label={`Cancel ${bill.bill_number}`} onClick={() => cancelBill(bill)} className="rounded-lg p-2 text-[#9b432f] hover:bg-[#FF7A45]/10"><Trash2 size={16} /></button>}
                        </div></td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </section>

            {selectedBill && <section id="bill-print-view" className="dashboard-card mt-6 rounded-2xl border p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-[.15em] text-[#557b5f]">Bill details</p><h2 className="display-heading mt-1 text-xl font-semibold">{selectedBill.bill_number}</h2><p className="mt-1 text-xs text-[#829287]">{selectedBill.bill_date} · {selectedBill.status}</p></div>
                <div className="no-print flex gap-2">
                  <button onClick={() => window.print()} className="flex items-center gap-1.5 rounded-lg border border-[#12372A]/15 px-3 py-2 text-xs font-semibold text-[#315d3e]"><Printer size={15} /> Print</button>
                  <button onClick={() => downloadBill(selectedBill)} className="flex items-center gap-1.5 rounded-lg bg-[#12372A] px-3 py-2 text-xs font-semibold text-[#C6F36B]"><Download size={15} /> PDF</button>
                </div>
              </div>
              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead><tr className="border-y border-[#12372A]/10 text-[11px] uppercase tracking-wide text-[#829287]"><th className="py-2.5 pr-3">Product</th><th className="py-2.5 pr-3">Qty</th><th className="py-2.5 pr-3">Unit price</th><th className="py-2.5">Line total</th></tr></thead>
                  <tbody>{selectedBill.lines.map((line, index) => <tr key={`${line.product_id}-${index}`} className="border-b border-[#12372A]/[.05]"><td className="py-2.5 pr-3">{line.item}</td><td className="py-2.5 pr-3">{line.quantity}</td><td className="py-2.5 pr-3">{line.unit_price}</td><td className="py-2.5">{line.line_subtotal}</td></tr>)}</tbody>
                </table>
              </div>
              <div className="ml-auto mt-4 max-w-xs space-y-1.5 text-sm">
                <div className="flex justify-between"><span>Subtotal</span><span>{selectedBill.subtotal}</span></div>
                <div className="flex justify-between"><span>Discount ({selectedBill.discount_percent}%)</span><span>{selectedBill.discount_amount}</span></div>
                <div className="flex justify-between"><span>Taxable amount</span><span>{selectedBill.taxable_amount}</span></div>
                <div className="flex justify-between"><span>Tax ({selectedBill.tax_percent}%)</span><span>{selectedBill.tax_amount}</span></div>
                <div className="flex justify-between border-t border-[#12372A]/15 pt-2 font-bold"><span>Total</span><span>{selectedBill.total}</span></div>
              </div>
            </section>}
          </div>
        </div>
      </div>
    </main>
  );
}
