"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clsx } from "clsx";
import { useEffect, useState } from "react";
import { readActiveDocumentId, writeActiveDocumentId } from "@/src/ui/lib/active-document";

const items = [
  { href: "/", label: "Inicio" },
  { href: "/upload", label: "Upload" },
  { href: "/processing", label: "Processing" },
  { href: "/ask", label: "Ask" },
];

export function AppNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [documentId, setDocumentId] = useState<string | null>(null);

  useEffect(() => {
    const syncDocumentId = () => {
      const params = new URLSearchParams(window.location.search);
      const fromQuery = params.get("documentId");
      if (fromQuery) {
        writeActiveDocumentId(fromQuery);
        setDocumentId(fromQuery);
        return;
      }
      setDocumentId(readActiveDocumentId());
    };

    syncDocumentId();
    window.addEventListener("storage", syncDocumentId);
    window.addEventListener("focus", syncDocumentId);
    return () => {
      window.removeEventListener("storage", syncDocumentId);
      window.removeEventListener("focus", syncDocumentId);
    };
  }, [pathname]);

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <Link href="/" className="text-sm font-semibold tracking-wide text-neutral-900">
          DocTrace RAG
        </Link>
        <div className="flex items-center gap-2">
          {documentId ? (
            <button
              type="button"
              onClick={() => {
                writeActiveDocumentId(null);
                setDocumentId(null);
                router.push("/upload");
              }}
              className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
            >
              Limpiar Documento Activo
            </button>
          ) : null}
          <nav className="flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white p-1 shadow-sm">
          {items.map((item) => {
            const href =
              documentId && (item.href === "/processing" || item.href === "/ask")
                ? `${item.href}?documentId=${encodeURIComponent(documentId)}`
                : item.href;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={href}
                className={clsx(
                  "rounded-full px-3 py-1.5 text-xs font-medium transition",
                  active
                    ? "bg-neutral-900 text-white"
                    : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900",
                )}
              >
                {item.label}
              </Link>
            );
          })}
          </nav>
        </div>
      </div>
    </header>
  );
}
