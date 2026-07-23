import type { Metadata } from "next";
import HistoryContent from "./history-content";

export const metadata: Metadata = {
  title: "سجل الأسعار | Price History",
  description: "سجل تاريخي لأسعار الذهب في السوق المصري",
};

export default function HistoryPage() {
  return <HistoryContent />;
}
