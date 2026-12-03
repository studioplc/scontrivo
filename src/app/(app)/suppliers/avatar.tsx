import { initials } from "@/lib/utils";

/** Supplier logo only when one is stored; otherwise deterministic coloured initials. */
export function SupplierAvatar({ name, logoUrl, size = 36 }: { name: string; logoUrl?: string | null; size?: number }) {
  if (logoUrl) return <img src={logoUrl} alt="" width={size} height={size} className="shrink-0 rounded-xl border border-border object-contain" />;
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  return (
    <span aria-hidden className="grid shrink-0 place-items-center rounded-xl text-[12px] font-semibold" style={{ width: size, height: size, background: `oklch(0.94 0.04 ${hue})`, color: `oklch(0.42 0.12 ${hue})` }}>
      {initials(name) || "?"}
    </span>
  );
}
