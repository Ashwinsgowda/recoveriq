import type { Metadata } from "next";
import { RecoveryControlRoom } from "@/components/recovery/recovery-control-room";

export const metadata: Metadata = { title: "Recovery Center" };

export default function RecoveryCenterRoute() {
  return <RecoveryControlRoom />;
}
