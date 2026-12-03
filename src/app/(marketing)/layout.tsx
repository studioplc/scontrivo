/**
 * Public marketing pages. The header/footer frame is <MarketingShell>, rendered by each page because the locale
 * depends on ?lang= (searchParams), which layouts don't receive. "/" (src/app/page.tsx) uses the same shell.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
