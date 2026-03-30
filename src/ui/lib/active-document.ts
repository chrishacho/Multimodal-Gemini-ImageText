"use client";

const ACTIVE_DOCUMENT_KEY = "doctrace.activeDocumentId";

function canUseBrowserStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

export function readActiveDocumentId(): string | null {
  if (!canUseBrowserStorage()) {
    return null;
  }
  const value = window.localStorage.getItem(ACTIVE_DOCUMENT_KEY);
  if (!value || value.trim().length === 0) {
    return null;
  }
  return value;
}

export function writeActiveDocumentId(documentId: string | null): void {
  if (!canUseBrowserStorage()) {
    return;
  }
  if (!documentId || documentId.trim().length === 0) {
    window.localStorage.removeItem(ACTIVE_DOCUMENT_KEY);
    return;
  }
  window.localStorage.setItem(ACTIVE_DOCUMENT_KEY, documentId);
}

