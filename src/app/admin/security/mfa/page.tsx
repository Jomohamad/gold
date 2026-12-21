"use client";

import { MfaManager } from "@/components/mfa/MfaManager";

export default function AdminMfaPage() {
  return (
    <div className="mx-auto flex max-w-md flex-col gap-4">
      <MfaManager variant="admin" />
    </div>
  );
}
