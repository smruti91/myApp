/**
 * Geofence arithmetic. No React Native or Expo imports on purpose — this is the
 * code that decides whether attendance is allowed, and keeping it free of the
 * native runtime means it can be exercised directly rather than only by standing
 * in a car park with a phone.
 *
 * The fences themselves are not constants: an admin sets coordinates and a
 * radius per site in the panel (the `sites` table), sign-in returns the ones the
 * employee is posted to, and /auth/my-sites refreshes them mid-session.
 */

/** One assignable site, as the server sends it. Numerics arrive as strings. */
export type GeoSite = {
  locationName: string;
  siteName?: string;
  latitude: string;
  longitude: string;
  allowedRadiusMeters: string;
};

/** A site resolved against the current position, in metres. */
export type Fence = { name: string; distance: number; radius: number };

// Used only when a site row somehow carries an unusable radius (0, null, or
// non-numeric). The column is notNull with a default and a `> 0` check
// constraint, so this should be unreachable — but treating a bad radius as
// "no limit" would let anyone punch in from anywhere.
export const FALLBACK_RADIUS_M = 100;

/** Great-circle distance in metres. */
export function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Resolves a position against every site the employee is posted to.
 *
 * `inside` is the nearest site whose *own* radius contains the position, not
 * simply the nearest site: an employee standing well inside a large warehouse's
 * zone should be let in even when a small neighbouring site's centre happens to
 * be a few metres closer.
 *
 * `closest` is what the "you are Nm away" message quotes. It ranks by how far
 * outside each fence the position is, rather than by raw distance, so it names
 * the site the employee is most plausibly heading for.
 *
 * A site with unparseable coordinates is skipped rather than treated as (0, 0) —
 * null island is thousands of kilometres from anywhere and would make every
 * distance in the message nonsense.
 */
export function resolveFence(
  sites: GeoSite[],
  lat: number,
  lng: number
): { inside: Fence | null; closest: Fence | null } {
  const candidates: Fence[] = [];

  for (const site of sites) {
    const siteLat = Number(site.latitude);
    const siteLng = Number(site.longitude);
    if (!Number.isFinite(siteLat) || !Number.isFinite(siteLng)) continue;

    const parsedRadius = Number(site.allowedRadiusMeters);
    candidates.push({
      name: site.siteName || site.locationName,
      distance: haversineDistance(lat, lng, siteLat, siteLng),
      radius: Number.isFinite(parsedRadius) && parsedRadius > 0 ? parsedRadius : FALLBACK_RADIUS_M,
    });
  }

  if (candidates.length === 0) return { inside: null, closest: null };

  const inside =
    candidates
      .filter((c) => c.distance <= c.radius)
      .sort((a, b) => a.distance - b.distance)[0] ?? null;

  const closest = [...candidates].sort(
    (a, b) => (a.distance - a.radius) - (b.distance - b.radius)
  )[0]!;

  return { inside, closest };
}
