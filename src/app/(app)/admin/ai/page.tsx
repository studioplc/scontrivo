import { adminAiUsage } from "@/server/admin";
import { platformAi, envMistralKey } from "@/server/ai/usage";
import { AI_MODELS, isAiModel, DEFAULT_MODEL } from "@/server/ai/pricing";
import { PlatformAiConfig, PlatformAiKey, PlatformAiUsage } from "@/components/admin/ai";

export const metadata = { title: "IA · Administration" };

export default async function AdminAiPage() {
  const [s, usage] = await Promise.all([platformAi(), adminAiUsage()]);
  const env = envMistralKey();
  const model = isAiModel(s.aiModel) ? s.aiModel : DEFAULT_MODEL;
  const budget = Number(s.aiMonthlyBudgetUsd);
  return (
    <div className="space-y-6">
      <PlatformAiKey last4={s.mistralKeyLast4} source={s.mistralKeyEncrypted ? "admin" : env ? "env" : null} envLast4={env ? env.slice(-4) : null} />
      <PlatformAiConfig
        models={AI_MODELS.map((m) => ({ id: m.id, label: m.label, input: m.input, output: m.output }))}
        initial={{ aiEnabled: s.aiEnabled, aiAutoAnalyze: s.aiAutoAnalyze, aiModel: model, aiReviewThreshold: Number(s.aiReviewThreshold), aiMonthlyBudgetUsd: budget }}
      />
      <PlatformAiUsage usage={usage} budget={budget} model={model} />
      <p className="text-xs text-subtle">Les documents analysés sont envoyés à Mistral AI (images lues par le modèle de vision, PDF transcrits par Mistral OCR). En tant qu’exploitant, vous êtes responsable de l’information des utilisateurs.</p>
    </div>
  );
}
