import type { SavedItemType } from "./user-saved-items";

/**
 * Map a saved item (the stable key used by the saved-items store) onto the id
 * that `/api/search` emits. Keeping this mapping in one place means a pinned
 * karat, currency or article is recognised by search without exposing the
 * saved-items payload — only these ids are ever sent with the query.
 */
export function searchIdForSavedItem(itemType: SavedItemType, itemKey: string): string | null {
  switch (itemType) {
    case "karat":
    case "coin":
      return `price-${itemKey}`;
    case "currency":
      return `currency-${itemKey}`;
    case "product":
      return `product-${itemKey}`;
    case "news":
      return `news-${itemKey}`;
    case "comparison":
      return itemKey.startsWith("comparison-") ? itemKey : `comparison-${itemKey}`;
    default:
      return null;
  }
}

export function pinQueryParam(
  items: Array<{ item_type: SavedItemType; item_key: string; pinned?: boolean }>
): string {
  return Array.from(
    new Set(
      items
        .filter((item) => item.pinned)
        .map((item) => searchIdForSavedItem(item.item_type, item.item_key))
        .filter((id): id is string => Boolean(id))
    )
  ).join(",");
}
