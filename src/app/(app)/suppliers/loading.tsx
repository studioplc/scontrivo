import { Skeleton } from "@/components/ui/misc";
export default function Loading() {
  return <div className="space-y-3"><Skeleton className="h-8 w-40" /><Skeleton className="h-9 w-64" />{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-14" />)}</div>;
}
