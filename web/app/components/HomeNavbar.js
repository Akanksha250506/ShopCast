"use client";

import Link from "next/link";
import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "framer-motion";
import { useState } from "react";
import { Boxes } from "lucide-react";

export default function HomeNavbar() {
  const { scrollY } = useScroll();
  const reducedMotion = useReducedMotion();
  const [compact, setCompact] = useState(false);
  useMotionValueEvent(scrollY, "change", (value) => setCompact(value > 24));

  return (
    <motion.header
      className="sticky top-0 z-30 border-b border-[#12372A]/10 bg-[#FAF7F2]/90 backdrop-blur-xl"
      animate={{ height: compact ? 64 : 82 }}
      transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeOut" }}
    >
      <nav className="mx-auto flex h-full max-w-7xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="ShopCast home">
          <motion.span
            animate={{ width: compact ? 35 : 40, height: compact ? 35 : 40 }}
            className="flex items-center justify-center rounded-xl bg-[#12372A] text-[#C6F36B]"
          >
            <Boxes size={19} />
          </motion.span>
          <span className="text-[18px] font-semibold tracking-tight text-[#12372A]">ShopCast</span>
        </Link>
        <div className="flex items-center gap-1 sm:gap-6">
          <Link href="#features" className="hidden text-sm font-medium text-[#557064] transition hover:text-[#12372A] sm:inline">Features</Link>
          <Link href="#how-it-works" className="hidden text-sm font-medium text-[#557064] transition hover:text-[#12372A] sm:inline">How it works</Link>
          <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-semibold text-[#12372A] transition hover:bg-[#12372A]/[.06]">Log in</Link>
          <Link href="/signup" className="rounded-lg bg-[#12372A] px-3.5 py-2.5 text-sm font-semibold text-[#C6F36B] transition hover:bg-[#1b4937] sm:px-4">Sign up</Link>
        </div>
      </nav>
    </motion.header>
  );
}
