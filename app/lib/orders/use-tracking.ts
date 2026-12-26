import { useEffect, useState } from "react";
import type { Tracking } from "~/lib/shipping/tracking.server";

type UseTrackingOptions = {
  orderId: string;
  /** Loads again when it changes. */
  trackingNumber: string;
  /** Nothing is loaded while this is false. */
  enabled: boolean;
};

/**
 * Progress of a parcel, or undefined while it loads. A plain request instead of
 * a fetcher, because a fetcher that fails replaces the page with an error.
 */
export function useTracking({
  orderId,
  trackingNumber,
  enabled,
}: UseTrackingOptions): Tracking | undefined {
  const [tracking, setTracking] = useState<Tracking>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setTracking(undefined);
    fetch(`/orders/${orderId}/tracking`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Status ${response.status}`);
        return response.json() as Promise<Tracking>;
      })
      .then(setTracking)
      .catch(() => {
        if (!controller.signal.aborted) setTracking({ state: "unavailable" });
      });
    return () => controller.abort();
  }, [orderId, trackingNumber, enabled]);
  return tracking;
}
