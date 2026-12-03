"use client";
import * as S from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

export function Switch({ className, ...p }: S.SwitchProps) {
  return (
    <S.Root className={cn("relative h-5 w-9 shrink-0 rounded-full bg-border-strong transition data-[state=checked]:bg-brand disabled:opacity-50", className)} {...p}>
      <S.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow transition data-[state=checked]:translate-x-[18px]" />
    </S.Root>
  );
}
