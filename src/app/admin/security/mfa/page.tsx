"use client";

import { MfaManager } from "@/components/mfa/MfaManager";
import { MfaPolicyCard } from "@/components/mfa/MfaPolicyCard";

export default function AdminMfaPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <MfaPolicyCard />
      <MfaManager variant="admin" />
    </div>
  );
}
