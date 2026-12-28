"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, Boxes, ChartNoAxesCombined, CircleHelp, LoaderCircle, ShieldCheck } from "lucide-react";
import { apiRequest } from "../lib/api";

export function AuthIllustration() {
  const reducedMotion = useReducedMotion();
  return (
    <aside className="relative order-2 flex min-h-[420px] items-center justify-center overflow-hidden bg-[#12372A] px-6 py-12 md:min-h-screen md:px-10 lg:px-14">
      <div className="absolute -right-32 -top-20 h-96 w-96 rounded-full bg-[#C6F36B]/10 blur-3xl" />
      <motion.div
        initial={reducedMotion ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.65 }}
        className="relative w-full max-w-[520px]"
      >
        <div className="rounded-[26px] border border-white/10 bg-[#183F30] p-5 shadow-[0_35px_80px_-40px_rgba(0,0,0,.7)] sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C6F36B]/15 px-2.5 py-1 text-[10px] font-bold tracking-[.13em] text-[#D8F5A5]">SAMPLE DATA</span>
              <h2 className="display-heading mt-4 text-2xl font-semibold text-[#FAF7F2] sm:text-3xl">A clearer view of demand.</h2>
            </div>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#C6F36B]/10 text-[#C6F36B]"><ChartNoAxesCombined size={19} /></span>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#c5d5c9]">A sample illustration of how ShopCast presents a forecast from sales history.</p>
          <svg viewBox="0 0 480 210" className="mt-8 w-full overflow-visible" role="img" aria-label="Illustrative sample chart with no shop values">
            {[42, 88, 134, 180].map((y) => <line key={y} x1="5" x2="475" y1={y} y2={y} stroke="white" strokeOpacity=".1" strokeDasharray="4 6" />)}
            <motion.path
              d="M8 156 C48 148 63 116 102 125 S163 164 203 116 S266 90 303 112 S363 137 397 76 S447 82 472 44 L472 190 L8 190 Z"
              fill="url(#authChartFill)"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reducedMotion ? 0 : 0.8, delay: reducedMotion ? 0 : 0.7 }}
            />
            <motion.path
              d="M8 156 C48 148 63 116 102 125 S163 164 203 116 S266 90 303 112 S363 137 397 76 S447 82 472 44"
              fill="none"
              stroke="#C6F36B"
              strokeWidth="3"
              strokeLinecap="round"
              initial={reducedMotion ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: reducedMotion ? 0 : 1.7, delay: reducedMotion ? 0 : 0.3 }}
            />
            <defs><linearGradient id="authChartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#C6F36B" stopOpacity=".2" /><stop offset="100%" stopColor="#C6F36B" stopOpacity="0" /></linearGradient></defs>
          </svg>
          <div className="mt-2 flex items-center justify-between border-t border-white/10 pt-4 text-[11px] text-[#b8cdbd]">
            <span>Illustrative shape only</span><span>No real sales or accuracy values</span>
          </div>
        </div>
        <p className="mt-6 flex items-center justify-center gap-2 text-xs text-[#c6d6ca]"><ShieldCheck size={15} className="text-[#C6F36B]" /> Your account sees only its own shop data</p>
      </motion.div>
    </aside>
  );
}

export default function AuthForm({ mode }) {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const isSignup = mode === "signup";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [shopName, setShopName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest(`/auth/${isSignup ? "register" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(isSignup ? { shop_name: shopName } : {}),
        }),
      });
      window.localStorage.setItem("shopcast_token", result.token);
      window.localStorage.setItem("shopcast_user", JSON.stringify(result.user));
      router.replace("/dashboard");
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#FAF7F2] text-[#12372A] md:grid md:grid-cols-2">
      <motion.section
        initial={reducedMotion ? false : { opacity: 0, x: -14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: reducedMotion ? 0 : 0.45 }}
        className="order-1 flex min-h-[720px] items-center justify-center px-5 py-10 sm:px-10 md:min-h-screen lg:px-16"
      >
        <div className="w-full max-w-[440px]">
          <Link href="/" className="mb-10 inline-flex items-center gap-2 text-sm font-medium text-[#597165] transition hover:text-[#12372A]">
            <ArrowLeft size={16} /> Back to home
          </Link>
          <Link href="/" className="mb-8 flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#12372A] text-[#C6F36B]"><Boxes size={22} /></span>
            <span><span className="display-heading block text-xl font-semibold tracking-tight">ShopCast</span><span className="text-xs text-[#71877a]">A little more foresight for your shop.</span></span>
          </Link>
          <p className="text-xs font-semibold uppercase tracking-[.17em] text-[#557b5f]">{isSignup ? "New workspace" : "Your workspace"}</p>
          <h1 className="display-heading mt-2 text-3xl font-semibold tracking-tight text-[#12372A]">{isSignup ? "Create your shop account" : "Welcome back"}</h1>
          <p className="mt-2 text-sm leading-6 text-[#5b7165]">{isSignup ? "Your shop's inventory and sales stay separate from every other account." : "Sign in to pick up where you left off."}</p>

          <form className="mt-7 space-y-4" onSubmit={submit}>
            {isSignup && (
              <label className="block text-sm font-semibold text-[#244b39]">
                Shop name
                <input required maxLength={120} value={shopName} onChange={(event) => setShopName(event.target.value)} className="mt-2 w-full rounded-xl border border-[#12372A]/15 bg-white px-4 py-3 font-normal text-[#12372A] outline-none transition placeholder:text-[#92a197] focus:border-[#12372A]/50" placeholder="Corner Market" />
              </label>
            )}
            <label className="block text-sm font-semibold text-[#244b39]">
              Email
              <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-[#12372A]/15 bg-white px-4 py-3 font-normal text-[#12372A] outline-none transition placeholder:text-[#92a197] focus:border-[#12372A]/50" placeholder="you@shop.com" />
            </label>
            <label className="block text-sm font-semibold text-[#244b39]">
              Password
              <input required minLength={8} type="password" autoComplete={isSignup ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-xl border border-[#12372A]/15 bg-white px-4 py-3 font-normal text-[#12372A] outline-none transition placeholder:text-[#92a197] focus:border-[#12372A]/50" placeholder="At least 8 characters" />
            </label>
            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-xl border border-[#8e3b2b]/20 bg-[#8e3b2b]/[.06] px-3.5 py-3 text-sm text-[#8e3b2b]">
                <CircleHelp className="mt-0.5 shrink-0" size={16} /><span>{error}</span>
              </div>
            )}
            <button disabled={busy} className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#12372A] px-4 py-3.5 font-semibold text-[#C6F36B] transition hover:bg-[#1b4937] disabled:cursor-wait disabled:opacity-70">
              {busy ? <><LoaderCircle className="motion-safe:animate-spin" size={17} /> {isSignup ? "Creating account…" : "Signing you in…"}</> : isSignup ? "Create account" : "Log in"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-[#667c70]">
            {isSignup ? "Already have an account?" : "New to ShopCast?"}{" "}
            <Link className="font-semibold text-[#12372A] underline decoration-[#C6F36B] decoration-2 underline-offset-4" href={isSignup ? "/login" : "/signup"}>
              {isSignup ? "Log in" : "Sign up"}
            </Link>
          </p>
          <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-[#71877a]"><ShieldCheck size={14} /> Passwords are hashed; shop data is account-scoped.</p>
        </div>
      </motion.section>
      <AuthIllustration />
    </main>
  );
}
