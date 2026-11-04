import { fetchLivePrices } from "@/lib/db";
import {
  syncPersistentItemReports,
  type PersistentReportSyncResult,
} from "@/lib/persistent-item-reports";

export interface PriceSyncResult {
  /** Whether the collection step reported success. */
  fetched: boolean;
  /**
   * Report sync summary, or null when collection failed and no sync ran.
   * A failed collection never reaches the report writer.
   */
  reports: PersistentReportSyncResult | null;
}

/**
 * Collect live prices, then rebuild the persistent per-item reports.
 *
 * The report sync is idempotent and compares the recorded data before writing,
 * so calling this on every refresh does not create duplicates or rewrite rows
 * whose underlying observations did not change. A failed collection returns
 * early and leaves every stored report untouched.
 */
export async function fetchAndSyncPrices(): Promise<PriceSyncResult> {
  const fetched = await fetchLivePrices();
  if (!fetched) return { fetched: false, reports: null };
  const reports = await syncPersistentItemReports();
  return { fetched: true, reports };
}
