import {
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

export function playerPda(wallet) {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(PLAYER_SEED), wallet.toBuffer()],
    PROGRAM_ID
  )[0];
}

export function programIdentityPda() {
  return PublicKey.findProgramAddressSync(
    [Buffer.from(IDENTITY_SEED)],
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
    data: Buffer.from([0]),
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
    data: Buffer.from([1, clientSeed & 0xff]),
  });
}

export async function fetchPlayer(connection, wallet) {
  const info = await connection.getAccountInfo(playerPda(wallet));
  if (!info) return null;
  return parsePlayerAccount(info.data);
}

export async function sendAndConfirm(connection, wallet, instructions) {
  const tx = new Transaction().add(...instructions);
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
