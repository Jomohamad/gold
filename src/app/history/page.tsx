import type { Metadata } from "next";
import HistoryContent from "./history-content";
import { requirePageEnabled } from "@/lib/page-guard";
import { AdminManageLink } from "@/components/admin/AdminManageLink";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "سجل الأسعار | Price History",
  description: "سجل تاريخي لأسعار الذهب في السوق المصري",
};

export default async function HistoryPage() {
  await requirePageEnabled("history");
  return (
    <>
      <HistoryContent />
      <AdminManageLink href="/admin/market" />
    </>
  );
}
