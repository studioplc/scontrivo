import { LayoutDashboard, Inbox, ReceiptText, Images, FileStack, ChartNoAxesCombined, Store, Settings, ShieldCheck, Home, Camera, FileText, User, Wallet } from "lucide-react";

export const NAV = [
  { href: "/dashboard", label: "Tableau de bord", icon: LayoutDashboard },
  { href: "/inbox", label: "Boîte de réception", icon: Inbox, badge: "inbox" as const },
  { href: "/expenses", label: "Toutes les dépenses", icon: ReceiptText },
  { href: "/receipts", label: "Justificatifs", icon: Images },
  { href: "/reports", label: "Notes de frais", icon: FileStack },
  { href: "/analytics", label: "Analyses", icon: ChartNoAxesCombined },
  { href: "/suppliers", label: "Fournisseurs", icon: Store },
  { href: "/settings", label: "Paramètres", icon: Settings },
];

/** Only shown to platform super administrators (SUPER_ADMIN_EMAILS). */
export const ADMIN_NAV = { href: "/admin", label: "Administration", icon: ShieldCheck, badge: undefined };

export const MOBILE_NAV = [
  { href: "/dashboard", label: "Accueil", icon: Home },
  { href: "/expenses", label: "Dépenses", icon: Wallet },
  { href: "/capture", label: "Capturer", icon: Camera, primary: true },
  { href: "/reports", label: "Notes", icon: FileText },
  { href: "/settings/profile", label: "Profil", icon: User },
];
