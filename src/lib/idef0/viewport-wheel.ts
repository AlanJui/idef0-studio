export const VIEWPORT_ZOOM_STEP = 1.12;

export type ViewportWheelInput = {
  ctrlKey: boolean;
  shiftKey: boolean;
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
};

export type ViewportWheelAction =
  | { type: "zoom"; factor: number }
  | { type: "pan"; dx: number; dy: number };

function pixelDelta(delta: number, deltaMode = 0): number {
  if (deltaMode === 1) return delta * 16;
  if (deltaMode === 2) return delta * 800;
  return delta;
}

function wheelDirection(deltaX: number, deltaY: number): number {
  if (deltaY !== 0) return deltaY;
  return deltaX;
}

export function interpretViewportWheel(
  event: ViewportWheelInput,
): ViewportWheelAction {
  const deltaX = pixelDelta(event.deltaX, event.deltaMode);
  const deltaY = pixelDelta(event.deltaY, event.deltaMode);
  const direction = wheelDirection(deltaX, deltaY);

  if (event.ctrlKey) {
    return {
      type: "zoom",
      factor: direction < 0 ? VIEWPORT_ZOOM_STEP : 1 / VIEWPORT_ZOOM_STEP,
    };
  }

  if (event.shiftKey) {
    const horizontal = deltaX !== 0 ? deltaX : deltaY;
    return { type: "pan", dx: -horizontal, dy: 0 };
  }

  return { type: "pan", dx: 0, dy: -deltaY };
}
