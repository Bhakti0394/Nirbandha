import { useEffect, useState } from "react";

export type CameraLive = { eye: boolean; gesture: boolean };

/**
 * Tracks whether the eye and gesture engines actually hold a camera stream.
 * Settings alone are not enough: permission can be blocked or no camera can be
 * present, and the indicator must not claim the camera is active then.
 */
export function useCameraLive() {
  const [live, setLive] = useState<CameraLive>({ eye: false, gesture: false });

  useEffect(() => {
    const onStatus = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: "eye" | "gesture"; active?: boolean }>)
        .detail;
      if (!detail?.source) return;
      setLive((prev) => ({
        ...prev,
        [detail.source as "eye" | "gesture"]: Boolean(detail.active),
      }));
    };
    window.addEventListener("ableo:hands-free-camera", onStatus);
    return () => window.removeEventListener("ableo:hands-free-camera", onStatus);
  }, []);

  return live;
}
