import { User, Bell, Building2, Coins, Tags, Users, HardDrive, CreditCard, Workflow, Wallet, FolderSync, MailPlus } from "lucide-react";
import type { MessageKey } from "@/i18n";
import type { Permission } from "@/server/permissions";

export type SettingsItem = { href: string; key: "profile" | "notifications" | "paymentMethods" | "organization" | "automation" | "ai" | "currency" | "categories" | "users" | "storage" | "emailForward" | "googleDrive" | "system" | "billing"; icon: typeof User; group: "personal" | "workspace" | "data"; perm?: Permission };

export const SETTINGS_ITEMS: SettingsItem[] = [
  { href: "/settings/profile", key: "profile", icon: User, group: "personal" },
  { href: "/settings/notifications", key: "notifications", icon: Bell, group: "personal" },
  { href: "/settings/payment-methods", key: "paymentMethods", icon: Wallet, group: "personal" },
  { href: "/settings/organization", key: "organization", icon: Building2, group: "workspace", perm: "settings:org" },
  { href: "/settings/automation", key: "automation", icon: Workflow, group: "workspace" },
  { href: "/settings/currency", key: "currency", icon: Coins, group: "workspace" },
  { href: "/settings/categories", key: "categories", icon: Tags, group: "workspace" },
  { href: "/settings/users", key: "users", icon: Users, group: "workspace", perm: "users:manage" },
  { href: "/settings/billing", key: "billing", icon: CreditCard, group: "workspace", perm: "billing:manage" },
  { href: "/settings/storage", key: "storage", icon: HardDrive, group: "data" },
  { href: "/settings/email-forward", key: "emailForward", icon: MailPlus, group: "data" },
  { href: "/settings/google-drive", key: "googleDrive", icon: FolderSync, group: "data" },
];

export const titleKey = (k: SettingsItem["key"]) => `settings.${k}.title` as MessageKey;
export const descKey = (k: SettingsItem["key"]) => `settings.${k}.description` as MessageKey;
export const groupKey = (g: SettingsItem["group"]) => `settings.groups.${g}` as MessageKey;
