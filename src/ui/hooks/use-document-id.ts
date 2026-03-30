"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { readActiveDocumentId, writeActiveDocumentId } from "@/src/ui/lib/active-document";

export function useDocumentIdFromUrl(): string | null {
  const searchParams = useSearchParams();
  const routeParams = useParams<{ id?: string }>();
  const [storedId] = useState<string | null>(() => readActiveDocumentId());

  const resolved = useMemo(() => {
    const fromQuery = searchParams.get("documentId");
    if (fromQuery) {
      return fromQuery;
    }
    if (routeParams?.id) {
      return routeParams.id;
    }
    return storedId;
  }, [searchParams, routeParams, storedId]);

  useEffect(() => {
    if (resolved) {
      writeActiveDocumentId(resolved);
    }
  }, [resolved]);

  return resolved;
}
