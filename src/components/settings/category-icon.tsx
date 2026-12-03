import {
  Plane, BedDouble, PlaneTakeoff, CarTaxiFront, Utensils, Paperclip, AppWindow, Server, Smartphone, Megaphone, Briefcase, GraduationCap, Monitor,
  ShieldCheck, Landmark, Repeat, Stethoscope, User, Tag, Coffee, Train, Bus, Fuel, ParkingCircle, ShoppingBag, Gift, Wifi, Building2, Book, Wrench,
  Package, Ticket, Wine, Dumbbell, Heart, Globe, Cloud, Printer, Truck, Receipt, type LucideIcon,
} from "lucide-react";

/** Curated icon set available for categories (kebab-case names stored in DB). */
export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  plane: Plane, "bed-double": BedDouble, "plane-takeoff": PlaneTakeoff, "car-taxi-front": CarTaxiFront, utensils: Utensils, paperclip: Paperclip,
  "app-window": AppWindow, server: Server, smartphone: Smartphone, megaphone: Megaphone, briefcase: Briefcase, "graduation-cap": GraduationCap,
  monitor: Monitor, "shield-check": ShieldCheck, landmark: Landmark, repeat: Repeat, stethoscope: Stethoscope, user: User, tag: Tag, coffee: Coffee,
  train: Train, bus: Bus, fuel: Fuel, "parking-circle": ParkingCircle, "shopping-bag": ShoppingBag, gift: Gift, wifi: Wifi, "building-2": Building2,
  book: Book, wrench: Wrench, package: Package, ticket: Ticket, wine: Wine, dumbbell: Dumbbell, heart: Heart, globe: Globe, cloud: Cloud,
  printer: Printer, truck: Truck, receipt: Receipt,
};

export function CategoryIcon({ name, color, className = "size-4" }: { name: string; color?: string; className?: string }) {
  const I = CATEGORY_ICONS[name] ?? Tag;
  return <I className={className} style={color ? { color } : undefined} strokeWidth={1.8} />;
}

export function CategoryChip({ name, icon, color }: { name: string; icon: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="grid size-7 place-items-center rounded-lg" style={{ background: `${color}1f` }}><CategoryIcon name={icon} color={color} /></span>
      <span className="truncate">{name}</span>
    </span>
  );
}
