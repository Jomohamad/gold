export interface StoredAlert {
  id: string;
  karat: string;
  target: number;
  direction: "above" | "below";
  createdAt: string;
  triggeredAt: string | null;
}

const STORAGE_KEY = "price_alerts_v1";
export const ALERTS_CHANGED_EVENT = "price-alerts-changed";

export function loadAlerts(): StoredAlert[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredAlert[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (a) =>
        typeof a?.id === "string" &&
        typeof a?.karat === "string" &&
        typeof a?.target === "number" &&
        (a.direction === "above" || a.direction === "below")
    );
  } catch {
    return [];
  }
}

function persist(alerts: StoredAlert[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(alerts));
  } catch {}
  window.dispatchEvent(new CustomEvent(ALERTS_CHANGED_EVENT));
}

export function addAlert(karat: string, target: number, direction: "above" | "below"): StoredAlert {
  const alert: StoredAlert = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    karat,
    target,
    direction,
    createdAt: new Date().toISOString(),
    triggeredAt: null,
  };
  persist([...loadAlerts(), alert]);
  return alert;
}

export function removeAlert(id: string): void {
  persist(loadAlerts().filter((a) => a.id !== id));
}

export function rearmAlert(id: string): void {
  persist(
    loadAlerts().map((a) => (a.id === id ? { ...a, triggeredAt: null } : a))
  );
}

export function markTriggered(id: string): void {
  const alerts = loadAlerts();
  const target = alerts.find((a) => a.id === id);
  if (!target || target.triggeredAt) return;
  persist(
    alerts.map((a) =>
      a.id === id ? { ...a, triggeredAt: new Date().toISOString() } : a
    )
  );
}
