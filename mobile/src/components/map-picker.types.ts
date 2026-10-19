import type { Coords, PickedLocation } from "@/lib/geo";

export type MapPickerProps = {
  visible: boolean;
  initial?: Coords | null;
  title?: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: (location: PickedLocation) => void;
};

export const DEFAULT_DELTA = 0.01;

export const FALLBACK_COORDS: Coords = {
  latitude: 13.0827,
  longitude: 80.2707,
};
