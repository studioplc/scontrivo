"use client";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";
import { MotionConfig } from "motion/react";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <MotionConfig reducedMotion="user">
        {children}
        <Toaster position="top-center" richColors closeButton containerAriaLabel="Notifications" toastOptions={{ className: "!rounded-xl !border-border !shadow-pop", closeButtonAriaLabel: "Fermer la notification" }} />
      </MotionConfig>
    </ThemeProvider>
  );
}
