import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

import type { PickedLocation } from "@/lib/geo";

const STORAGE_KEY = "hangout.viewerLocation";

type LocationContextValue = {
  /** The location the viewer is browsing from, or null if not set yet. */
  viewerLocation: PickedLocation | null;
  /** True while restoring the persisted location on cold start. */
  loading: boolean;
  setViewerLocation: (location: PickedLocation) => Promise<void>;
  clearViewerLocation: () => Promise<void>;
};

const LocationContext = createContext<LocationContextValue | null>(null);

export function LocationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [viewerLocation, setState] = useState<PickedLocation | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);

        if (active && raw) {
          setState(JSON.parse(raw) as PickedLocation);
        }
      } catch {
        // Ignore malformed/unavailable storage.
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const setViewerLocation = useCallback(
    async (location: PickedLocation) => {
      setState(location);

      try {
        await AsyncStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(location)
        );
      } catch {
        // Persisting is best-effort.
      }
    },
    []
  );

  const clearViewerLocation = useCallback(async () => {
    setState(null);

    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch {
      // Clearing is best-effort.
    }
  }, []);

  const value = useMemo(
    () => ({
      viewerLocation,
      loading,
      setViewerLocation,
      clearViewerLocation,
    }),
    [viewerLocation, loading, setViewerLocation, clearViewerLocation]
  );

  return (
    <LocationContext.Provider value={value}>
      {children}
    </LocationContext.Provider>
  );
}

export function useViewerLocation(): LocationContextValue {
  const context = useContext(LocationContext);

  if (!context) {
    throw new Error(
      "useViewerLocation must be used within a LocationProvider"
    );
  }

  return context;
}
