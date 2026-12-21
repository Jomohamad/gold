import HomeContent from "@/components/home/home-page-content"
import { buildPricesPayload } from "@/lib/pricing/payload"
import type { PricesApiResponse } from "@/hooks/use-gold"

/**
 * Regenerate the static homepage at most every 15 seconds.
 *
 * The prices baked into the HTML are a snapshot for first paint only: as soon
 * as the page hydrates, the client query takes over on its own 10-second
 * cadence. The short revalidate keeps the per-request cost off the hottest
 * route while ensuring no visitor is served HTML with prices older than a
 * few seconds.
 */
export const revalidate = 15

/**
 * The homepage used to be fully client-rendered, so every visitor watched a
 * price skeleton until JS loaded *and* `/api/prices` answered (measured at up
 * to 2.6s on a cold start). The payload is now built on the server and passed
 * down as `initialPrices`, which removes that whole wait. A failure here must
 * never take the homepage down — the client query still fills everything in.
 */
async function readInitialPrices(): Promise<PricesApiResponse | null> {
  try {
    return await buildPricesPayload()
  } catch (error) {
    console.error("[home] initial price payload failed:", error)
    return null
  }
}

export default async function Home() {
  const initialPrices = await readInitialPrices()
  return <HomeContent initialPrices={initialPrices} />
}
