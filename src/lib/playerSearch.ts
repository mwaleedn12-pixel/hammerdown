import type {Player} from "@/types/auction";

// Player records are replaced on updates. Let old search entries expire with them.
const labels = new WeakMap<Player, string>();
function fold(text: string) {
  return text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/['’.-]/g, "").replace(/\s+/g, " ").trim();
}

export function playerSearch(input: string) {
  const tokens = fold(input).split(" ").filter(Boolean);
  return (p: Player) => {
    if (!tokens.length) return true;
    let label = labels.get(p);
    if (label === undefined) {
      label = fold(p.name + " " + p.nationality + " " + p.primaryRole);
      labels.set(p, label);
    }
    return tokens.every(word => label.includes(word));
  };
}
