"use client";

import { useEffect } from "react";
import { AuthProvider } from "@/lib/auth-context";
import { ThemeProvider } from "@/lib/theme-context";
import { ToastProvider } from "@/lib/toast-context";
import { ToastContainer } from "@/components/toast";

export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    function openDatePicker(event: MouseEvent) {
      const input = event.target;
      if (
        event.defaultPrevented || event.button !== 0 ||
        !(input instanceof HTMLInputElement) || input.type !== "date" ||
        input.matches(":disabled") || input.readOnly ||
        typeof input.showPicker !== "function"
      ) return;

      try {
        input.showPicker();
        // Avoid opening the native picker a second time when its icon was clicked.
        event.preventDefault();
      } catch {
        // Keep the browser's normal date input behavior if opening is unsupported.
      }
    }

    document.addEventListener("click", openDatePicker);
    return () => document.removeEventListener("click", openDatePicker);
  }, []);

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>{children}</AuthProvider>
        <ToastContainer />
      </ToastProvider>
    </ThemeProvider>
  );
}
