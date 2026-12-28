"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowRight,
  Boxes,
  ChartNoAxesCombined,
  ClipboardList,
  GitCompareArrows,
  PackageCheck,
  Truck,
} from "lucide-react";
import { motion, useReducedMotion } from "framer-motion";
import HomeNavbar from "./HomeNavbar";
import Reveal from "./Reveal";

const features = [
  {
    icon: ChartNoAxesCombined,
    title: "Plan from your sales",
    description: "Turn your own sales history into a short demand forecast you can inspect product by product.",
    className: "md:col-span-7",
  },
  {
    icon: PackageCheck,
    title: "Keep stock in view",
    description: "Track on-hand inventory and supplier lead times alongside the products you sell.",
    className: "md:col-span-5",
  },
  {
    icon: Truck,
    title: "Know what needs attention",
    description: "See a reorder warning when forecasted demand could use up stock before the next delivery.",
    className: "md:col-span-5",
  },
  {
    icon: GitCompareArrows,
    title: "Check the forecast",
    description: "Compare LightGBM with a simple last-week baseline using held-out sales from your shop.",
    className: "md:col-span-7",
  },
];

const steps = [
  {
    number: "01",
    title: "Bring your sales history",
    description: "Upload a CSV with a date, product name, and units sold. Your shop's data stays in its own account.",
  },
  {
    number: "02",
    title: "Add the stock you have",
    description: "Enter the real count on your shelf and how long a supplier usually takes to deliver.",
  },
  {
    number: "03",
    title: "Review the outlook",
    description: "Compare demand with stock, see reorder suggestions, and check model error against a simple baseline.",
  },
];

function PreviewPanel() {
  const reducedMotion = useReducedMotion();
  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 20, rotate: 1.5 }}
      animate={{ opacity: 1, y: 0, rotate: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.8, delay: reducedMotion ? 0 : 0.12, ease: "easeOut" }}
      className="relative mx-auto w-full max-w-[500px]"
    >
      <div className="absolute -inset-8 rounded-full bg-[#C6F36B]/20 blur-3xl" />
      <div className="relative overflow-hidden rounded-[26px] border border-[#12372A]/10 bg-white p-5 shadow-[0_35px_80px_-42px_rgba(18,55,42,.35)] sm:p-6">
        <div className="flex items-start justify-between gap-4 border-b border-[#12372A]/10 pb-5">
          <div>
            <p className="text-[11px] font-semibold tracking-[.14em] text-[#678074]">INVENTORY SNAPSHOT</p>
            <p className="mt-1.5 text-lg font-semibold text-[#12372A]">A view built from your data</p>
          </div>
          <span className="rounded-full bg-[#F4F1E9] px-2.5 py-1 text-[10px] font-semibold text-[#61766a]">SAMPLE DATA · ILLUSTRATIVE</span>
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <div className="rounded-2xl bg-[#FAF7F2] p-4">
            <div className="flex items-center gap-2 text-[#476558]"><ClipboardList size={15} /><span className="text-xs font-medium">Sales history</span></div>
            <div className="mt-5 flex h-12 items-end gap-1.5" aria-hidden="true">
              {[30, 52, 37, 74, 46, 61, 88, 55, 70].map((height, index) => <span key={index} className="flex-1 rounded-t-sm bg-[#12372A]/70" style={{ height: `${height}%` }} />)}
            </div>
          </div>
          <div className="rounded-2xl bg-[#FAF7F2] p-4">
            <div className="flex items-center gap-2 text-[#476558]"><Boxes size={15} /><span className="text-xs font-medium">Stock &amp; delivery</span></div>
            <div className="mt-5 space-y-2.5" aria-hidden="true">
              <div className="h-2 w-full rounded-full bg-[#12372A]/10"><div className="h-2 w-[67%] rounded-full bg-[#12372A]" /></div>
              <div className="h-2 w-4/5 rounded-full bg-[#12372A]/10" />
              <div className="h-2 w-3/5 rounded-full bg-[#12372A]/10" />
            </div>
          </div>
        </div>
        <div className="mt-3 rounded-2xl border border-[#12372A]/10 bg-[#12372A] p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-[#F8F6EF]"><ChartNoAxesCombined size={16} className="text-[#C6F36B]" /> Demand outlook</div>
            <span className="text-[10px] text-[#c3d2c8]">Sample data</span>
          </div>
          <svg viewBox="0 0 420 75" className="mt-4 h-[72px] w-full" aria-hidden="true">
            <motion.path
              d="M2 57 C38 53 48 32 84 39 S133 62 170 43 S225 28 260 40 S314 49 346 24 S387 31 418 11"
              fill="none"
              stroke="#C6F36B"
              strokeWidth="2.5"
              strokeLinecap="round"
              initial={reducedMotion ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: reducedMotion ? 0 : 1.5, delay: reducedMotion ? 0 : 0.35 }}
            />
          </svg>
          <p className="mt-1 text-[10px] text-[#d3dfd6]/70">Illustrative trend — no shop results or values.</p>
        </div>
      </div>
    </motion.div>
  );
}

function Logo() {
  return (
    <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="ShopCast home">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#12372A] text-[#C6F36B] transition group-hover:bg-[#1b4937]">
        <Boxes size={19} />
      </span>
      <span className="text-[17px] font-semibold tracking-tight text-[#12372A]">ShopCast</span>
    </Link>
  );
}

export default function PublicHome() {
  const reducedMotion = useReducedMotion();
  return (
    <main className="min-h-screen overflow-hidden bg-[#FAF7F2] text-[#12372A]">
      <HomeNavbar />
      <section className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pb-24 pt-16 sm:px-8 sm:pb-32 sm:pt-24 lg:grid-cols-[1.05fr_.95fr] lg:gap-10 lg:pt-28">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.65, ease: "easeOut" }}
          className="relative z-10"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-[#12372A]/10 bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#355d49]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#12372A]" /> Inventory clarity for independent shops
          </div>
          <h1 className="display-heading mt-7 max-w-[680px] text-[clamp(2.9rem,7vw,5.7rem)] font-semibold leading-[.99] tracking-[-.055em] text-[#12372A]">
            Keep the right things <span className="relative z-0 inline-block">in stock.<span className="absolute -bottom-1 left-0 -z-10 h-[27%] w-full rounded-sm bg-[#C6F36B]" /></span>
          </h1>
          <p className="mt-6 max-w-[530px] text-base leading-7 text-[#577164] sm:text-lg sm:leading-8">
            ShopCast turns your sales history into a practical demand outlook, so you can make reorder decisions with your stock and supplier lead times in view.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className="group inline-flex items-center justify-center gap-2 rounded-xl bg-[#12372A] px-5 py-3.5 text-sm font-semibold text-[#C6F36B] transition hover:-translate-y-0.5 hover:bg-[#1b4937]">
              Set up your shop <ArrowRight size={16} className="transition group-hover:translate-x-0.5" />
            </Link>
            <Link href="#how-it-works" className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#12372A]/15 px-5 py-3.5 text-sm font-semibold text-[#12372A] transition hover:border-[#12372A]/30 hover:bg-white/70">
              See how it works <ArrowDown size={15} />
            </Link>
          </div>
          <p className="mt-5 text-xs text-[#71877a]">Your figures come from your data. No demo accuracy claims.</p>
        </motion.div>
        <PreviewPanel />
        <div className="pointer-events-none absolute -left-48 top-20 h-[480px] w-[480px] rounded-full bg-[#C6F36B]/20 blur-[120px]" />
      </section>

      <section id="features" className="border-y border-[#12372A]/10 bg-[#F4F0E8]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#577b60]">Built for the daily decisions</p>
            <h2 className="display-heading mt-4 text-3xl font-semibold tracking-tight text-[#12372A] sm:text-4xl">A calmer way to manage what sells.</h2>
            <p className="mt-4 text-sm leading-7 text-[#5b7165] sm:text-base">A useful assistant starts with the records and stock counts you actually have — not generic retail assumptions.</p>
          </div>
          <div className="mt-11 grid gap-4 md:grid-cols-12">
            {features.map(({ icon: Icon, title, description, className }, index) => (
              <Reveal key={title} delay={index * 80} className={className}>
                <motion.article
                  whileHover={reducedMotion ? undefined : { y: -4 }}
                  transition={{ duration: reducedMotion ? 0 : 0.2 }}
                  className="h-full min-h-[205px] rounded-2xl border border-[#12372A]/10 bg-[#FFFEFB] p-6 shadow-[0_8px_25px_-24px_rgba(18,55,42,.35)] sm:p-7"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#C6F36B]/50 text-[#12372A]"><Icon size={20} /></span>
                  <h3 className="display-heading mt-6 text-xl font-semibold text-[#12372A]">{title}</h3>
                  <p className="mt-2 max-w-xl text-sm leading-6 text-[#61756a]">{description}</p>
                </motion.article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-28">
        <div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr] lg:gap-20">
          <Reveal className="max-w-md">
            <p className="text-xs font-semibold uppercase tracking-[.18em] text-[#557b5f]">How it works</p>
            <h2 className="display-heading mt-4 text-3xl font-semibold leading-tight tracking-tight text-[#12372A] sm:text-4xl">From sales records to a clearer next step.</h2>
            <p className="mt-4 text-sm leading-7 text-[#5b7165]">ShopCast shows its inputs and limits, so you stay in control of every reorder decision.</p>
            <Link href="/signup" className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-[#12372A] transition hover:text-[#426c50]">
              Create your workspace <ArrowRight size={16} />
            </Link>
          </Reveal>
          <div className="space-y-3">
            {steps.map((step, index) => (
              <Reveal key={step.number} delay={index * 80}>
                <motion.article whileHover={reducedMotion ? undefined : { x: 4 }} transition={{ duration: reducedMotion ? 0 : 0.18 }} className="grid gap-4 rounded-2xl border border-[#12372A]/10 bg-white/70 p-5 sm:grid-cols-[52px_1fr] sm:gap-5 sm:p-6">
                  <span className="font-mono text-sm font-semibold text-[#577b60]">{step.number}</span>
                  <div><h3 className="display-heading font-semibold text-[#12372A]">{step.title}</h3><p className="mt-2 text-sm leading-6 text-[#61756a]">{step.description}</p></div>
                </motion.article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="px-5 pb-20 sm:px-8 sm:pb-28">
        <Reveal className="mx-auto max-w-7xl">
          <div className="relative overflow-hidden rounded-[28px] bg-[#12372A] px-6 py-10 sm:px-12 sm:py-14">
            <div className="absolute -right-10 -top-24 h-72 w-72 rounded-full bg-[#C6F36B]/15 blur-3xl" />
            <div className="relative flex flex-col justify-between gap-7 md:flex-row md:items-center">
              <div className="max-w-xl"><p className="text-xs font-semibold uppercase tracking-[.17em] text-[#C6F36B]">Start with what you know</p><h2 className="display-heading mt-3 text-3xl font-semibold tracking-tight text-[#FAF7F2] sm:text-4xl">Your shop. Your sales. Your call.</h2><p className="mt-3 text-sm leading-6 text-[#d2dfd5]">Bring your own data and see where a forecast can help — without made-up results.</p></div>
              <Link href="/signup" className="relative inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-[#C6F36B] px-5 py-3.5 text-sm font-semibold text-[#12372A] transition hover:-translate-y-0.5 hover:bg-[#d3f78e]">Sign up for ShopCast <ArrowRight size={16} /></Link>
            </div>
          </div>
        </Reveal>
      </section>

      <footer className="border-t border-[#12372A]/10 bg-[#F4F0E8]">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 py-7 sm:flex-row sm:items-center sm:justify-between sm:px-8">
          <Logo />
          <p className="text-xs text-[#71877a]">A practical inventory assistant for small shops.</p>
          <div className="flex gap-5 text-xs font-medium text-[#577064]"><Link href="/login" className="hover:text-[#12372A]">Log in</Link><Link href="/signup" className="hover:text-[#12372A]">Sign up</Link></div>
        </div>
      </footer>
    </main>
  );
}
