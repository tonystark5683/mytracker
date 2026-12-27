/**
 * Weather for the band (Cycle 8, D-107): the iPhone's current location (when-in-use permission),
 * a place name from iOS's own geocoder, the forecast from Open-Meteo, and a saved copy in the
 * settings table so the band gets an answer even when no fresh location or network is available.
 */
import type * as LocationModule from 'expo-location';
import { AppState } from 'react-native';

import type { WeatherForecast } from '../band/protocol/weather';
import { getSetting, type HealthDb, setSetting } from '../health/store';
import { fetchForecast, roundCoord } from './open-meteo';

const CACHE = 'weather.cache';
const COORDS = 'weather.coords';
export const WEATHER_MAX_AGE_MS = 60 * 60_000;

export type WeatherStatus = 'ok' | 'no-permission' | 'no-location' | 'offline' | 'needs-build';

/**
 * expo-location's native part arrives with the Cycle 8 build; an older build doesn't have it and
 * importing it would crash the app. So load it only if it's there.
 */
let Location: typeof LocationModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  Location = require('expo-location') as typeof LocationModule;
} catch {
  Location = null;
}
export const weatherAvailable = () => Location !== null;

type Coords = { lat: number; lon: number; atMs: number };

export async function cachedForecast(db: HealthDb): Promise<WeatherForecast | null> {
  const raw = await getSetting(db, CACHE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as WeatherForecast;
  } catch {
    return null;
  }
}

/** Ask for location permission (only call while MyTracker is on screen). */
export async function requestWeatherPermission(): Promise<boolean> {
  if (!Location) return false;
  const p = await Location.requestForegroundPermissionsAsync();
  return p.granted;
}

export async function weatherPermission(): Promise<'granted' | 'denied' | 'undetermined' | 'needs-build'> {
  if (!Location) return 'needs-build';
  const p = await Location.getForegroundPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'undetermined' : 'denied';
}

async function currentCoords(db: HealthDb): Promise<Coords | null> {
  const perm = Location ? await Location.getForegroundPermissionsAsync() : null;
  if (Location && perm?.granted) {
    try {
      // A recent fix is enough for weather; a fresh one only when the app is on screen.
      let pos = await Location.getLastKnownPositionAsync({ maxAge: 30 * 60_000 });
      if (!pos && AppState.currentState === 'active') {
        pos = await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }),
          new Promise<null>((r) => setTimeout(() => r(null), 10_000)),
        ]);
      }
      if (pos) {
        const c = { lat: roundCoord(pos.coords.latitude), lon: roundCoord(pos.coords.longitude), atMs: Date.now() };
        await setSetting(db, COORDS, JSON.stringify(c));
        return c;
      }
    } catch {
      // fall back to the last place below
    }
  }
  // Location turned off: send nothing to Open-Meteo, not even the last place (review, Cycle 8).
  if (!perm?.granted) return null;
  const saved = await getSetting(db, COORDS);
  return saved ? (JSON.parse(saved) as Coords) : null;
}

async function placeName(c: Coords): Promise<{ name: string; region: string; country: string }> {
  try {
    if (!Location) throw new Error('no location module');
    const [a] = await Location.reverseGeocodeAsync({ latitude: c.lat, longitude: c.lon });
    if (a) return { name: a.city ?? a.subregion ?? a.district ?? a.region ?? 'Here', region: a.region ?? '', country: a.country ?? '' };
  } catch {
    // no name: weather still works
  }
  return { name: 'Here', region: '', country: '' };
}

/**
 * A forecast for the band: the saved one if newer than `maxAgeMs`, else a fresh one. Returns the
 * saved one (however old) when a fresh one can't be had, and null with nothing at all.
 */
export async function forecastForBand(db: HealthDb, maxAgeMs = WEATHER_MAX_AGE_MS): Promise<{ forecast: WeatherForecast | null; status: WeatherStatus }> {
  const cached = await cachedForecast(db);
  if (cached && Date.now() - cached.updatedMs < maxAgeMs) return { forecast: cached, status: 'ok' };
  if (!Location) return { forecast: cached, status: 'needs-build' };
  const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
  const coords = await currentCoords(db);
  if (!coords) return { forecast: cached, status: perm?.granted ? 'no-location' : 'no-permission' };
  try {
    const place = await placeName(coords);
    const forecast = await fetchForecast(coords.lat, coords.lon, { ...place, timezone: 'UTC' });
    await setSetting(db, CACHE, JSON.stringify(forecast));
    return { forecast, status: 'ok' };
  } catch {
    return { forecast: cached, status: 'offline' };
  }
}
