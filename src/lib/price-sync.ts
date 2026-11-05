import {
  syncPersistentItemReports,
  type PersistentReportSyncResult,
} from "@/lib/persistent-item-reports";
import { collectPrices } from "@/lib/pricing/collector";
import type { CollectionRunSummary } from "@/lib/pricing/types";

export interface PriceSyncResult {
  /** Whether the collection step reported success. */
  fetched: boolean;
  /**
   * Report sync summary, or null when collection failed and no sync ran.
   * A failed collection never reaches the report writer.
   */
  reports: PersistentReportSyncResult | null;
  /** Detailed run summary for admin/status surfaces. */
  collection: CollectionRunSummary;
}

/**
 * Collect live prices through the centralised provider collector, then rebuild
 * the persistent per-item reports.
 *
 * The report sync is idempotent and compares the recorded data before writing,
 * so calling this on every refresh does not create duplicates or rewrite rows
 * whose underlying observations did not change. A failed collection returns
 * early and leaves every stored report untouched.
 */
export async function fetchAndSyncPrices(
  options: { force?: boolean; triggeredBy?: string } = {}
): Promise<PriceSyncResult> {
  const collection = await collectPrices({
    triggeredBy: options.triggeredBy ?? "fetch_prices",
    force: options.force === true,
  });

  const fetched = collection.status === "success" || collection.status === "partial";
  if (!fetched) return { fetched: false, reports: null, collection };

  const reports = await syncPersistentItemReports();
  return { fetched: true, reports, collection };
}
