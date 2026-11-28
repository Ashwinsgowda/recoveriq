import type { Metadata } from "next";
import { ReceivablesPage } from "@/components/receivables/receivables-page";

export const metadata: Metadata = { title: "Receivables" };

export default function ReceivablesRoute() {
  return <ReceivablesPage />;
}
