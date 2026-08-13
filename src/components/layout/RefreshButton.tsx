"use client"

import { RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

export function RefreshButton() {
  return (
    <div className="fixed bottom-24 left-6 z-50">
      <Button
        onClick={() => window.location.reload()}
        size="icon"
        aria-label="Refresh"
        className="rounded-full bg-gold text-background shadow-lg shadow-gold/20 hover:bg-gold-dark hover:shadow-gold/30"
      >
        <RefreshCw className="size-4" />
      </Button>
    </div>
  )
}
