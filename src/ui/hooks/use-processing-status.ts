"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDocumentStatus } from "@/src/ui/api-client/documents";
import type { ProcessingStatusResponse } from "@/src/ui/types/api";

export function useProcessingStatus(documentId: string | null, pollMs = 1400) {
  const [data, setData] = useState<ProcessingStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchStatus = useCallback(async () => {
    if (!documentId) return;
    try {
      setLoading(true);
      const status = await getDocumentStatus(documentId);
      setData(status);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected status error");
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    let cancelled = false;
    const loop = async () => {
      if (!documentId || cancelled) return;
      await fetchStatus();
      if (cancelled) return;
      timer.current = setTimeout(loop, pollMs);
    };
    void loop();

    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [documentId, fetchStatus, pollMs]);

  return {
    data,
    loading,
    error,
    refresh: fetchStatus,
  };
}
