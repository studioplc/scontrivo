"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { commentAction } from "@/app/(app)/reports/actions";

export function CommentForm({ reportId }: { reportId: string }) {
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="mt-5 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await commentAction(reportId, note);
          if (!r.ok) { toast.error(r.error); return; }
          setNote("");
        });
      }}
    >
      <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ajouter un commentaire…" className="min-h-16" maxLength={2000} />
      <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={pending || !note.trim()}>Commenter</Button></div>
    </form>
  );
}
