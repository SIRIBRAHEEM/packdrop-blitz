import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  SYSVAR_SLOT_HASHES_PUBKEY,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  IDENTITY_SEED,
  PLAYER_SEED,
  PROGRAM_ID,
  VRF_DEFAULT_QUEUE,
  VRF_PROGRAM_ID,
} from "./config.js";
import { parsePlayerAccount } from "./rarity.js";

// NOTE: never use the Node `Buffer` global in browser code. Vite does not
// polyfill it, so `Buffer.from(...)` throws "Buffer is not defined" in the
// browser and crashes the render. TextEncoder / Uint8Array work everywhere
// and are accepted by web3.js for seeds and instruction data.
const encoder = new TextEncoder();

export function playerPda(wallet) {
  return PublicKey.findProgramAddressSync(
    [encoder.encode(PLAYER_SEED), wallet.toBuffer()],
    PROGRAM_ID
  )[0];
}

export function programIdentityPda() {
  return PublicKey.findProgramAddressSync(
    [encoder.encode(IDENTITY_SEED)],
    PROGRAM_ID
  )[0];
}

export function initializeInstruction(wallet) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: wallet, isSigner: true, isWritable: true },
      { pubkey: playerPda(wallet), isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: new Uint8Array([0]),
  });
}

export function openPackInstruction(wallet, clientSeed) {
  return new TransactionInstruction({
    programId: PROGRAM_ID,
    keys: [
      { pubkey: wallet, isSigner: true, isWritable: true },
      { pubkey: playerPda(wallet), isSigner: false, isWritable: true },
      { pubkey: VRF_DEFAULT_QUEUE, isSigner: false, isWritable: true },
      { pubkey: programIdentityPda(), isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_SLOT_HASHES_PUBKEY, isSigner: false, isWritable: false },
      { pubkey: VRF_PROGRAM_ID, isSigner: false, isWritable: false },
    ],
    data: new Uint8Array([1, clientSeed & 0xff]),
  });
}

// Returns the parsed player account, or null when the account does not exist
// yet (new wallet). RPC/network errors still throw so callers can tell
// "no account yet" apart from "could not check".
export async function fetchPlayer(connection, wallet) {
  const info = await connection.getAccountInfo(playerPda(wallet));
  if (!info) return null;
  try {
    return parsePlayerAccount(info.data);
  } catch {
    return null;
  }
}

export async function sendAndConfirm(connection, wallet, instructions) {
  // Devnet is congested: bare transactions expire before landing. Set an
  // explicit compute budget and priority fee so the pack request lands.
  const budget = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 400_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100_000 }),
  ];
  const tx = new Transaction().add(...budget, ...instructions);
  const { blockhash, lastValidBlockHeight } =
    await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = wallet.publicKey;
  const signed = await wallet.signTransaction(tx);
  const signature = await connection.sendRawTransaction(signed.serialize());
  await connection.confirmTransaction(
    { signature, blockhash, lastValidBlockHeight },
    "confirmed"
  );
  return signature;
}

export async function fetchRecentDrops(connection, wallet, limit = 8) {
  const signatures = await connection.getSignaturesForAddress(
    playerPda(wallet),
    { limit }
  );
  return signatures.map((s) => ({
    signature: s.signature,
    slot: s.slot,
    blockTime: s.blockTime,
    err: s.err,
  }));
}
