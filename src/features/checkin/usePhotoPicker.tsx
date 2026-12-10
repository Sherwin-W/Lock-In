"use client";

import { useRef } from "react";

/**
 * Hidden file input for picking a proof photo (camera or camera roll).
 * Render `input` once; call `pick(fn)` from a click handler.
 */
export function usePhotoPicker() {
  const inputRef = useRef<HTMLInputElement>(null);
  const handler = useRef<((file: File) => void) | null>(null);

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/*"
      className="hidden"
      aria-hidden
      tabIndex={-1}
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) handler.current?.(file);
      }}
    />
  );

  function pick(fn: (file: File) => void) {
    handler.current = fn;
    inputRef.current?.click();
  }

  return { input, pick };
}
