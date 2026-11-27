import { describe, expect, it } from "vitest";
import {
  RARITIES,
  parsePlayerAccount,
  rarityFromRandomness,
  rarityFromRoll,
  rollFromRandomness,
} from "./rarity.js";

describe("rarityFromRoll", () => {
  it("maps boundary rolls to the published rarities", () => {
    expect(rarityFromRoll(0).name).toBe("Common");
    expect(rarityFromRoll(5999).name).toBe("Common");
    expect(rarityFromRoll(6000).name).toBe("Rare");
    expect(rarityFromRoll(8499).name).toBe("Rare");
    expect(rarityFromRoll(8500).name).toBe("Epic");
    expect(rarityFromRoll(9499).name).toBe("Epic");
    expect(rarityFromRoll(9500).name).toBe("Legendary");
    expect(rarityFromRoll(9999).name).toBe("Legendary");
  });

  it("rejects out of range rolls", () => {
    expect(() => rarityFromRoll(-1)).toThrow();
    expect(() => rarityFromRoll(10000)).toThrow();
    expect(() => rarityFromRoll(1.5)).toThrow();
  });

  it("published chances add up to 100", () => {
    expect(RARITIES.reduce((sum, r) => sum + r.chance, 0)).toBe(100);
  });
});

describe("rollFromRandomness", () => {
  it("reads the first 8 bytes little endian mod 10000", () => {
    const bytes = new Uint8Array(32);
    bytes[0] = 0x2a; // 42
    expect(rollFromRandomness(bytes)).toBe(42);
    bytes[0] = 0xff;
    bytes[1] = 0xff; // 65535 mod 10000 = 5535
    expect(rollFromRandomness(bytes)).toBe(5535);
  });

  it("always returns a roll in range for random bytes", () => {
    for (let i = 0; i < 200; i++) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      const roll = rollFromRandomness(bytes);
      expect(roll).toBeGreaterThanOrEqual(0);
      expect(roll).toBeLessThan(10000);
    }
  });

  it("distribution roughly matches published odds", () => {
    const counts = { Common: 0, Rare: 0, Epic: 0, Legendary: 0 };
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      counts[rarityFromRandomness(bytes).rarity.name]++;
    }
    expect(counts.Common / n).toBeGreaterThan(0.56);
    expect(counts.Common / n).toBeLessThan(0.64);
    expect(counts.Legendary / n).toBeGreaterThan(0.03);
    expect(counts.Legendary / n).toBeLessThan(0.07);
  });
});

describe("parsePlayerAccount", () => {
  it("parses the onchain layout", () => {
    const data = new Uint8Array(96);
    data[0] = 254;
    data[1] = 4;
    const view = new DataView(data.buffer);
    view.setBigUint64(2, 9876n, true);
    view.setBigUint64(10, 7n, true);
    view.setBigUint64(18, 4n, true);
    view.setBigUint64(26, 2n, true);
    view.setBigUint64(34, 0n, true);
    view.setBigUint64(42, 1n, true);
    data[50] = 0xab;
    const parsed = parsePlayerAccount(data);
    expect(parsed.lastRarityId).toBe(4);
    expect(parsed.lastRoll).toBe(9876);
    expect(parsed.totalOpened).toBe(7);
    expect(parsed.counts).toEqual({ 1: 4, 2: 2, 3: 0, 4: 1 });
    expect(parsed.lastRandomness[0]).toBe(0xab);
  });

  it("returns null for short data", () => {
    expect(parsePlayerAccount(new Uint8Array(10))).toBeNull();
  });
});
