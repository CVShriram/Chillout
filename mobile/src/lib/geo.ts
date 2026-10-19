import * as Location from "expo-location";

export type Coords = {
  latitude: number;
  longitude: number;
};

export type PickedLocation = {
  latitude: number;
  longitude: number;
  name: string;
};

export type PlaceSuggestion = {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  distanceKm?: number;
};

export function formatCoords(coords: Coords): string {
  return `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
}

export function distanceKm(a: Coords, b: Coords): number {
  const toRad = (value: number) => (value * Math.PI) / 180;

  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);

  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);

  return 2 * R * Math.asin(Math.sqrt(h));
}

function uniqueParts(parts: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of parts) {
    const value = part?.trim();

    if (value && !seen.has(value)) {
      seen.add(value);
      result.push(value);
    }
  }

  return result;
}

/*
 * Forward geocoding / place search.
 *
 * Uses the free OpenStreetMap Photon service (no API key). It understands
 * business/POI names, landmarks, towns, roads and full addresses.
 *
 * The search is restricted to a bounding box around `near` so results stay
 * local (the closest branch of a chain wins) instead of surfacing same-named
 * places in other cities/countries. If the local box finds nothing we retry
 * worldwide and simply sort by distance.
 *
 * NOTE: this is a public demo endpoint. Before scaling up, point PHOTON_URL at a
 * self-hosted Photon instance or swap this function for Google Places.
 */
const PHOTON_URL = "https://photon.komoot.io/api/";

const LOCAL_RADIUS_KM = 60;

function buildPhotonParams(
  query: string,
  limit: number,
  near: Coords | null,
  useBbox: boolean
): string {
  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
    lang: "en",
  });

  if (near) {
    params.set("lat", String(near.latitude));
    params.set("lon", String(near.longitude));

    if (useBbox) {
      const span = LOCAL_RADIUS_KM / 111;

      params.set(
        "bbox",
        [
          near.longitude - span,
          near.latitude - span,
          near.longitude + span,
          near.latitude + span,
        ].join(",")
      );
    }
  }

  return params.toString();
}

async function fetchPhotonFeatures(
  query: string,
  limit: number,
  near: Coords | null,
  useBbox: boolean
): Promise<unknown[]> {
  const response = await fetch(
    `${PHOTON_URL}?${buildPhotonParams(query, limit, near, useBbox)}`
  );

  if (!response.ok) {
    throw new Error(`Place search failed (${response.status})`);
  }

  const data: unknown = await response.json();

  const features =
    typeof data === "object" && data !== null && "features" in data
      ? (data as { features?: unknown }).features
      : null;

  return Array.isArray(features) ? features : [];
}

function featureToSuggestion(
  feature: unknown,
  index: number,
  near: Coords | null
): PlaceSuggestion | null {
  if (typeof feature !== "object" || feature === null) {
    return null;
  }

  const geometry = (feature as { geometry?: unknown }).geometry;
  const properties = (feature as { properties?: unknown }).properties;

  if (typeof geometry !== "object" || geometry === null) {
    return null;
  }

  const coords = (geometry as { coordinates?: unknown }).coordinates;

  if (!Array.isArray(coords) || coords.length < 2) {
    return null;
  }

  const longitude = coords[0];
  const latitude = coords[1];

  if (typeof latitude !== "number" || typeof longitude !== "number") {
    return null;
  }

  const props =
    typeof properties === "object" && properties !== null
      ? (properties as Record<string, unknown>)
      : {};

  const pick = (key: string): string | undefined => {
    const value = props[key];
    return typeof value === "string" ? value : undefined;
  };

  const address = uniqueParts([
    pick("street"),
    pick("housenumber"),
    pick("locality"),
    pick("district"),
    pick("city"),
    pick("state"),
    pick("country"),
  ]).join(", ");

  const name =
    pick("name") || pick("street") || pick("city") || address || "Unnamed place";

  return {
    id: `${latitude.toFixed(5)},${longitude.toFixed(5)},${index}`,
    name,
    address,
    latitude,
    longitude,
    distanceKm: near ? distanceKm(near, { latitude, longitude }) : undefined,
  };
}

export async function searchPlaces(
  query: string,
  near?: Coords | null,
  limit = 8
): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();

  if (trimmed.length < 3) {
    return [];
  }

  const reference = near ?? null;

  let features = await fetchPhotonFeatures(
    trimmed,
    limit * 2,
    reference,
    Boolean(reference)
  );

  if (features.length === 0 && reference) {
    features = await fetchPhotonFeatures(trimmed, limit * 2, reference, false);
  }

  const seen = new Set<string>();
  const results: PlaceSuggestion[] = [];

  features.forEach((feature, index) => {
    const suggestion = featureToSuggestion(feature, index, reference);

    if (!suggestion) {
      return;
    }

    const key = `${suggestion.latitude.toFixed(4)},${suggestion.longitude.toFixed(
      4
    )}`;

    if (seen.has(key)) {
      return;
    }

    seen.add(key);
    results.push(suggestion);
  });

  if (reference) {
    results.sort((a, b) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0));
  }

  return results.slice(0, limit);
}

export function shortNameFromAddress(
  address: Location.LocationGeocodedAddress
): string {
  const name = address.name?.trim();

  if (name) {
    return name;
  }

  const street = address.street?.trim();
  const city = address.city?.trim();

  if (street && city) {
    return `${street}, ${city}`;
  }

  if (street) {
    return street;
  }

  if (city) {
    return city;
  }

  const district = address.district?.trim();

  if (district) {
    return district;
  }

  const formatted = address.formattedAddress?.trim();

  if (formatted) {
    return formatted;
  }

  const region = address.region?.trim();

  if (region) {
    return region;
  }

  return "";
}

export async function ensureForegroundPermission(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();

  return status === "granted";
}

export async function getCurrentCoords(): Promise<Coords | null> {
  const granted = await ensureForegroundPermission();

  if (!granted) {
    return null;
  }

  const lastKnown = await Location.getLastKnownPositionAsync();

  const position =
    lastKnown ??
    (await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    }));

  return {
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
  };
}

export async function reverseGeocodeName(
  coords: Coords
): Promise<string> {
  const results = await Location.reverseGeocodeAsync({
    latitude: coords.latitude,
    longitude: coords.longitude,
  });

  if (!results || results.length === 0) {
    return "";
  }

  return shortNameFromAddress(results[0]);
}

export async function getCurrentLocationWithName(): Promise<PickedLocation | null> {
  const coords = await getCurrentCoords();

  if (!coords) {
    return null;
  }

  let name = "";

  try {
    name = await reverseGeocodeName(coords);
  } catch {
    name = "";
  }

  return {
    latitude: coords.latitude,
    longitude: coords.longitude,
    name: name || "My location",
  };
}
