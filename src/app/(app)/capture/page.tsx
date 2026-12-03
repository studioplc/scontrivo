import { CaptureFlow } from "@/components/capture/capture-flow";
import { requirePageContext } from "@/server/tenancy";

export const metadata = { title: "Capturer" };

export default async function CapturePage() {
  await requirePageContext("expense:write:own");
  return <CaptureFlow />;
}
