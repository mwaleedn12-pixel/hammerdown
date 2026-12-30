import entries from "./iplPortraits.json";

// The same IDs are used in IPL and International snapshots.
const portraits = new Map(entries.map(([id, name, country]) => [id, { name, country }]));

export function iplPortrait(id: string, name: string, country: string) {
  const entry = portraits.get(id);
  return entry && entry.name === name && entry.country === country
    ? "/ipl/players/" + id + ".webp"
    : "";
}
