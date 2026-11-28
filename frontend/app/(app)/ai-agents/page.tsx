import type { Metadata } from "next";
import { AiAgentsPage } from "@/components/ai-agents/ai-agents-page";

export const metadata: Metadata = { title: "AI Agents" };

export default function AiAgentsRoute() {
  return <AiAgentsPage />;
}
