import { PersistentItemReportView } from "@/components/reports/persistent-item-report";
import {
  persistentItemReportJsonLd,
  type PersistentItemReportPageData,
} from "@/lib/persistent-item-report-page";

/**
 * Server wrapper for the stable per-item report URL. Structured data is emitted
 * here; the interactive figures/chart live in the client component.
 */
export function PersistentItemReportRoute({ data }: { data: PersistentItemReportPageData }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(persistentItemReportJsonLd(data)).replace(/</g, "\\u003c"),
        }}
      />
      <PersistentItemReportView report={data.report} />
    </>
  );
}
