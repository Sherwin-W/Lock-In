"use client";

import { useState } from "react";

export function PasswordField({
  label,
  autoComplete,
  minLength,
}: {
  label: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <label htmlFor="password" className="label">
        {label}
      </label>
      <div className="relative">
        <input
          id="password"
          name="password"
          type={visible ? "text" : "password"}
          required
          minLength={minLength}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          className="field pr-16"
        />
        <button
          type="button"
          onClick={() => setVisible(!visible)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 px-4 text-sm font-semibold text-[var(--muted-c)]"
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
    </div>
  );
}
