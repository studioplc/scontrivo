"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CalendarRange, ListChecks, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { ExpensePicker, type PickableExpense } from "@/components/reports/expense-picker";
import { createReportAction } from "../actions";
import { cn, formatDate } from "@/lib/utils";

function monthBounds() {
  const d = new Date();
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10), label: formatDate(first, undefined, { month: "long", year: "numeric" }) };
}

export function NewReportForm({ expenses, projects, baseCurrency, preselected }: { expenses: PickableExpense[]; projects: { id: string; name: string }[]; baseCurrency: string; preselected: string[] }) {
  const router = useRouter();
  const m = monthBounds();
  const [mode, setMode] = useState<"manual" | "period">("manual");
  const [title, setTitle] = useState(preselected.length ? "" : `Dépenses — ${m.label}`);
  const [from, setFrom] = useState(m.from);
  const [to, setTo] = useState(m.to);
  const [projectId, setProjectId] = useState("");
  const [comments, setComments] = useState("");
  const [selected, setSelected] = useState(new Set(preselected));
  const [pending, start] = useTransition();

  const visible = useMemo(() => (projectId ? expenses.filter((e) => e.projectId === projectId) : expenses), [expenses, projectId]);
  const inPeriod = useMemo(() => visible.filter((e) => e.date.slice(0, 10) >= from && e.date.slice(0, 10) <= to), [visible, from, to]);

  const submit = () =>
    start(async () => {
      const res = await createReportAction({
        title, mode, projectId: projectId || null, comments: comments || null,
        periodStart: mode === "period" ? from : null, periodEnd: mode === "period" ? to : null,
        expenseIds: mode === "manual" ? [...selected].filter((id) => visible.some((e) => e.id === id)) : [],
      });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Note de frais créée");
      router.push(`/reports/${res.data!.id}`);
    });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        {([["manual", ListChecks, "Sélectionner des dépenses", "Choisissez précisément les dépenses à inclure"], ["period", CalendarRange, "Automatique par période", "Incluez toutes les dépenses non rattachées sur une période"]] as const).map(([id, Icon, label, desc]) => (
          <button key={id} type="button" onClick={() => setMode(id)} className={cn("rounded-2xl border p-4 text-left transition", mode === id ? "border-brand bg-brand-soft/40 ring-4 ring-[var(--ring)]" : "border-border bg-surface hover:border-border-strong")}>
            <Icon className={cn("mb-2 size-5", mode === id ? "text-brand" : "text-muted")} />
            <div className="text-sm font-medium">{label}</div>
            <div className="text-xs text-muted">{desc}</div>
          </button>
        ))}
      </div>
      <Card>
        <CardContent className="grid gap-4 pt-5 sm:grid-cols-2">
          <Field label="Titre" className="sm:col-span-2"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Déplacement client à Tokyo — novembre" required maxLength={160} /></Field>
          <Field label="Projet" hint="Facultatif — limite les dépenses à ce projet">
            <NativeSelect value={projectId} onChange={(e) => setProjectId(e.target.value)}>
              <option value="">Tous les projets</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          </Field>
          {mode === "period" ? (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Du"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
              <Field label="Au"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            </div>
          ) : <div className="hidden sm:block" />}
          <Field label="Commentaires" className="sm:col-span-2"><Textarea value={comments} onChange={(e) => setComments(e.target.value)} placeholder="Contexte pour l’approbateur (facultatif)" maxLength={2000} /></Field>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-5">
          {mode === "manual" ? (
            <ExpensePicker expenses={visible} selected={selected} onChange={setSelected} baseCurrency={baseCurrency} />
          ) : (
            <p className="text-sm text-muted"><span className="tabular font-semibold text-fg">{inPeriod.length}</span> dépense{inPeriod.length > 1 ? "s" : ""} non rattachée{inPeriod.length > 1 ? "s" : ""} entre le {formatDate(`${from}T00:00:00Z`)} et le {formatDate(`${to}T00:00:00Z`)}{projectId ? " pour ce projet" : ""} {inPeriod.length > 1 ? "seront incluses" : "sera incluse"}.</p>
          )}
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => router.back()}>Annuler</Button>
        <Button onClick={submit} disabled={pending || !title.trim() || (mode === "manual" ? selected.size === 0 : inPeriod.length === 0)}>
          {pending && <Loader2 className="animate-spin" />}Créer le brouillon
        </Button>
      </div>
    </div>
  );
}
