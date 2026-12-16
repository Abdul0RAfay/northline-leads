"use client";

import { useState } from "react";

export function CopySheet({ text }: { text: string }) {
  const [label, setLabel] = useState("Copy for Sheets");
  return (
    <button
      className="btn btn-secondary"
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setLabel("Copied");
        } catch {
          setLabel("Copy failed");
        }
      }}
    >
      {label}
    </button>
  );
}
