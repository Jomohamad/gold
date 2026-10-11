"use client";

import { MfaManager } from "@/components/mfa/MfaManager";

export default function AdminMfaPage() {
  return (
    <div className="mx-auto max-w-md">
      <MfaManager variant="admin" />
    </div>
  );
}