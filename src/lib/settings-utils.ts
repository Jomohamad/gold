export type DurationUnit = "seconds" | "minutes" | "hours" | "days"

export const DURATION_UNITS: DurationUnit[] = ["seconds", "minutes", "hours", "days"]

export function durationUnitMs(unit: string): number {
  switch (unit) {
    case "seconds":
      return 1000
    case "hours":
      return 60 * 60 * 1000
    case "days":
      return 24 * 60 * 60 * 1000
    case "minutes":
    default:
      return 60 * 1000
  }
}

export function hasExpired(
  startedAt: string | undefined,
  durationValue: string | undefined,
  durationUnit: string | undefined
): boolean {
  if (!startedAt) return false
  const started = new Date(startedAt).getTime()
  if (Number.isNaN(started)) return false
  const value = Number(durationValue)
  if (!Number.isFinite(value) || value <= 0) return false
  return Date.now() - started >= value * durationUnitMs(durationUnit ?? "minutes")
}

export function isMaintenanceActive(settings: Record<string, string>): boolean {
  if (settings.maintenance_mode !== "1") return false
  if (
    hasExpired(
      settings.maintenance_started_at,
      settings.maintenance_duration_value,
      settings.maintenance_duration_unit
    )
  ) {
    return false
  }
  return true
}

export function isTickerHidden(settings: Record<string, string>): boolean {
  if (settings.ticker_enabled === "0") return true
  if (settings.ticker_temporarily_hidden === "1") {
    if (
      hasExpired(
        settings.ticker_temporarily_hidden_started_at,
        settings.ticker_temporarily_hidden_value,
        settings.ticker_temporarily_hidden_unit
      )
    ) {
      return false
    }
    return true
  }
  return false
}