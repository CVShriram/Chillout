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

export function formatCoords(coords: Coords): string {
  return `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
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
