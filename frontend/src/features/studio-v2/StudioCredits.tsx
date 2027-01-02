"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import styles from "./studio-v2.module.css";

type Balance = { state: "limited"; remaining: number } | { state: "unlimited" | "unavailable" };

export function StudioCredits({ revision, onOpenAccount }: { revision: number; onOpenAccount: () => void }) {
  const [balance, setBalance] = useState<Balance | null>(null);

  useEffect(() => {
    let current: AbortController | undefined;

    async function refresh() {
      current?.abort();
      const request = new AbortController();
      current = request;
      try {
        const usage: { credits_unlimited?: boolean; credits_remaining?: number } | null =
          await api.getUsage(request.signal);
        if (request.signal.aborted) return;
        if (usage?.credits_unlimited === true) {
          setBalance({ state: "unlimited" });
        } else if (typeof usage?.credits_remaining === "number" && Number.isFinite(usage.credits_remaining) && usage.credits_remaining >= 0) {
          setBalance({ state: "limited", remaining: usage.credits_remaining });
        } else {
          setBalance({ state: "unavailable" });
        }
      } catch {
        if (!request.signal.aborted) setBalance({ state: "unavailable" });
      }
    }

    void refresh();
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      current?.abort();
      window.removeEventListener("focus", onFocus);
    };
  }, [revision]);

  return (
    <Link href="/studio-v2?view=account" onClick={(event) => { event.preventDefault(); onOpenAccount(); }} className={styles.creditBadge} title="View credit usage and manage your account">
      <span aria-live="polite">
        {balance?.state === "limited" ? <><strong>{balance.remaining.toLocaleString()}</strong> credits left</>
          : balance?.state === "unlimited" ? <><strong>Unlimited</strong> credits</>
          : balance?.state === "unavailable" ? "Credits unavailable"
          : "Loading credits…"}
      </span>
    </Link>
  );
}
