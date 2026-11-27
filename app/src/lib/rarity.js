// PackDrop rarity logic. Mirrors the onchain program exactly:
// roll = first 8 bytes of the VRF randomness (little endian u64) mod 10000.
// Published odds: Common 60%, Rare 25%, Epic 10%, Legendary 5%.

export const RARITIES = [
  { id: 1, name: "Common", chance: 60, min: 0, max: 5999, color: "#9aa4b2", glow: "rgba(154,164,178,0.35)" },
  { id: 2, name: "Rare", chance: 25, min: 6000, max: 8499, color: "#3fa9f5", glow: "rgba(63,169,245,0.45)" },
  { id: 3, name: "Epic", chance: 10, min: 8500, max: 9499, color: "#b06bf0", glow: "rgba(176,107,240,0.5)" },
  { id: 4, name: "Legendary", chance: 5, min: 9500, max: 9999, color: "#ffb62e", glow: "rgba(255,182,46,0.55)" },
];

export function rarityFromRoll(roll) {
  if (!Number.isInteger(roll) || roll < 0 || roll > 9999) {
    throw new Error("roll must be an integer between 0 and 9999");
  }
  return RARITIES.find((r) => roll >= r.min && roll <= r.max);
}

export function rollFromRandomness(bytes) {
  if (!bytes || bytes.length < 8) {
    throw new Error("randomness must be at least 8 bytes");
  }
  let value = 0n;
  for (let i = 7; i >= 0; i--) {
    value = (value << 8n) | BigInt(bytes[i]);
  }
  return Number(value % 10000n);
}

export function rarityFromRandomness(bytes) {
  const roll = rollFromRandomness(bytes);
  return { roll, rarity: rarityFromRoll(roll) };
}

// Player account layout written by the onchain program (96 bytes):
// bump(0) last_rarity(1) last_roll u64 LE(2..10) total u64(10..18)
// common u64(18..26) rare u64(26..34) epic u64(34..42) legendary u64(42..50)
// last_randomness(50..82)
export function parsePlayerAccount(data) {
  if (!data || data.length < 82) return null;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const u64 = (offset) => Number(view.getBigUint64(offset, true));
  return {
    lastRarityId: data[1],
    lastRoll: u64(2),
    totalOpened: u64(10),
    counts: {
      1: u64(18),
      2: u64(26),
      3: u64(34),
      4: u64(42),
    },
    lastRandomness: Array.from(data.slice(50, 82)),
  };
}
