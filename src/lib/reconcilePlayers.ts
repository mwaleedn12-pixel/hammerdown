import type { Player } from "@/types/auction";
import { applyLocalCaps } from "@/data/localCaps";

// Room updates include the full pool even when only the timer or a bid changed.
// Compare flat fields directly. Only optional nested stats/history need serialization.
function samePlayer(a: Player, b: Player) {
  if (a === b) return true;
  if (a.id !== b.id) return false;
  const keys = Object.keys(a) as (keyof Player)[];
  if (keys.length !== Object.keys(b).length) return false;
  for (const key of keys) {
    const x = a[key], y = b[key];
    if (x === y && (x !== undefined || Object.prototype.hasOwnProperty.call(b, key))) continue;
    if (!x || !y || typeof x !== "object" || typeof y !== "object" ||
        JSON.stringify(x) !== JSON.stringify(y)) return false;
  }
  return true;
}

export function reconcilePlayers(previous: Player[], incoming: Player[]) {
  let next: Player[] | undefined;
  for (let i = 0; i < incoming.length; i++) {
    const player = applyLocalCaps(incoming[i]);
    if (previous[i] && samePlayer(previous[i], player)) continue;
    next ??= previous.slice(0, incoming.length);
    next[i] = player;
  }
  return next ?? (incoming.length === previous.length ? previous : previous.slice(0, incoming.length));
}
