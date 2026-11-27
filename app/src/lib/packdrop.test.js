import { describe, expect, it, vi } from "vitest";
import { ComputeBudgetProgram, Keypair, PublicKey } from "@solana/web3.js";
import {
  fetchPlayer,
  initializeInstruction,
  openPackInstruction,
  playerPda,
  programIdentityPda,
  sendAndConfirm,
} from "./packdrop.js";
import { PROGRAM_ID } from "./config.js";

describe("instruction builders (no Node Buffer global)", () => {
  it("derives the player PDA", () => {
    const wallet = Keypair.generate().publicKey;
    const pda = playerPda(wallet);
    expect(pda).toBeInstanceOf(PublicKey);
    expect(PublicKey.isOnCurve(pda.toBytes())).toBe(false);
  });

  it("derives the program identity PDA", () => {
    expect(programIdentityPda()).toBeInstanceOf(PublicKey);
  });

  it("builds the initialize instruction with data [0]", () => {
    const wallet = Keypair.generate().publicKey;
    const ix = initializeInstruction(wallet);
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(Array.from(ix.data)).toEqual([0]);
    expect(ix.keys).toHaveLength(3);
  });

  it("builds the open-pack instruction with data [1, seed]", () => {
    const wallet = Keypair.generate().publicKey;
    const ix = openPackInstruction(wallet, 300); // seed masked to a byte
    expect(ix.programId.equals(PROGRAM_ID)).toBe(true);
    expect(Array.from(ix.data)).toEqual([1, 44]);
    expect(ix.keys).toHaveLength(7);
  });
});

describe("fetchPlayer", () => {
  it("returns null when the player account does not exist yet", async () => {
    const connection = { getAccountInfo: vi.fn(async () => null) };
    const wallet = Keypair.generate().publicKey;
    await expect(fetchPlayer(connection, wallet)).resolves.toBeNull();
  });

  it("returns null instead of throwing on malformed account data", async () => {
    const connection = {
      getAccountInfo: vi.fn(async () => ({ data: new Uint8Array(10) })),
    };
    const wallet = Keypair.generate().publicKey;
    await expect(fetchPlayer(connection, wallet)).resolves.toBeNull();
  });

  it("propagates RPC errors so callers can distinguish them", async () => {
    const connection = {
      getAccountInfo: vi.fn(async () => {
        throw new Error("rpc down");
      }),
    };
    const wallet = Keypair.generate().publicKey;
    await expect(fetchPlayer(connection, wallet)).rejects.toThrow("rpc down");
  });
});

describe("sendAndConfirm", () => {
  it("prepends compute-budget instructions before the pack instructions", async () => {
    const walletKeypair = Keypair.generate();
    let capturedTx = null;
    const wallet = {
      publicKey: walletKeypair.publicKey,
      signTransaction: vi.fn(async (tx) => {
        capturedTx = tx;
        return tx;
      }),
    };
    const connection = {
      getLatestBlockhash: vi.fn(async () => ({
        blockhash: "11111111111111111111111111111111",
        lastValidBlockHeight: 1,
      })),
      sendRawTransaction: vi.fn(async () => "sig123"),
      confirmTransaction: vi.fn(async () => ({ value: { err: null } })),
    };
    const ix = initializeInstruction(walletKeypair.publicKey);
    // serialize() needs real signatures; stub it on the captured tx path by
    // signing with the keypair inside signTransaction instead.
    wallet.signTransaction = vi.fn(async (tx) => {
      capturedTx = tx;
      tx.sign(walletKeypair);
      return tx;
    });
    const sig = await sendAndConfirm(connection, wallet, [ix]);
    expect(sig).toBe("sig123");
    expect(capturedTx.instructions).toHaveLength(3);
    expect(
      capturedTx.instructions[0].programId.equals(
        ComputeBudgetProgram.programId
      )
    ).toBe(true);
    expect(
      capturedTx.instructions[1].programId.equals(
        ComputeBudgetProgram.programId
      )
    ).toBe(true);
    expect(capturedTx.instructions[2].programId.equals(PROGRAM_ID)).toBe(
      true
    );
  });
});
