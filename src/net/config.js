/** Public browser key for the shared erd-games project. Channels stay under tankle:. */

export const SUPABASE_URL = 'https://qhiddojozadcdafzaptx.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_CLr8K1b9RJwGGDkqMtnQYg__fYYarZa';

export const CHANNEL_PREFIX = 'tankle:';
export const ROOM_CAP = 12;
export const ROOM_POOL = 8;
export const LOBBY_MS = 60_000;
export const JOIN_TIMEOUT_MS = 7000;

export const NET = {
  ticksPerSnapshot: 4,
  fullResyncMs: 3000,
  interpMs: 90,
  inputMinMs: 66,
  inputHeartbeatMs: 250,
  inputStaleMs: 1200,
  snapLead: 0.08,
  snapDist: 200,
};
