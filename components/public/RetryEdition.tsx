"use client";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";

export default function RetryEdition() {
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    if (pending) return;
    const retry = () => {
      if (document.visibilityState === "visible" && navigator.onLine) start(() => router.refresh());
    };
    const timer = window.setInterval(retry, 60_000 + Math.random() * 15_000);
    window.addEventListener("online", retry);
    return () => { window.clearInterval(timer); window.removeEventListener("online", retry); };
  }, [router, pending]);
  return <button type="button" disabled={pending} onClick={() => start(() => router.refresh())}>
    {pending ? "A atualizar…" : "Voltar a atualizar"}
  </button>;
}
