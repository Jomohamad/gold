import { ItemDailyReport } from "@/components/reports/item-daily-report";
import { itemReportJsonLd, type ItemReportPageData } from "@/lib/item-report-page";

/**
 * Server wrapper shared by `/news/gold/[karat]/[date]` and
 * `/news/currency/[code]/[date]`. The interactive figures/chart live in the
 * client component; structured data is rendered here on the server.
 */
export function ItemReportRoute({ data }: { data: ItemReportPageData }) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(itemReportJsonLd(data)).replace(/</g, "\\u003c"),
        }}
      />
      <ItemDailyReport
        report={data.report}
        previousDate={data.previousDate}
        nextDate={data.nextDate}
      />
    </>
  );
}
