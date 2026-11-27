// Open one pack (fresh VRF request) and watch for the oracle callback.
// Usage: node scripts/open-pack-watch.mjs
import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_SLOT_HASHES_PUBKEY,
  Transaction,
  TransactionInstruction,
  ComputeBudgetProgram,
  sendAndConfirmTransaction,
} from "@solana/web3.js";

const RPC = "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi");
const VRF_PROGRAM_ID = new PublicKey("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
const VRF_QUEUE = new PublicKey("Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh");
const RARITY = ["None", "Common", "Rare", "Epic", "Legendary"];

const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(new URL("../keys/dev-wallet.json", import.meta.url))))
);
const connection = new Connection(RPC, "confirmed");
const [player] = PublicKey.findProgramAddressSync(
  [Buffer.from("player"), payer.publicKey.toBuffer()],
  PROGRAM_ID
);
const [identity] = PublicKey.findProgramAddressSync([Buffer.from("identity")], PROGRAM_ID);

const before = await connection.getAccountInfo(player);
const beforeTotal = before ? Number(before.data.readBigUInt64LE(10)) : 0;
console.log("player:", player.toBase58(), "total before:", beforeTotal);

const tx = new Transaction()
  .add(ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 100000 }))
  .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 400000 }))
  .add(
    new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: payer.publicKey, isSigner: true, isWritable: true },
        { pubkey: player, isSigner: false, isWritable: true },
        { pubkey: VRF_QUEUE, isSigner: false, isWritable: true },
        { pubkey: identity, isSigner: false, isWritable: false },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
        { pubkey: SYSVAR_SLOT_HASHES_PUBKEY, isSigner: false, isWritable: false },
        { pubkey: VRF_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([1, Math.floor(Math.random() * 256)]),
    })
  );

const requestSig = await sendAndConfirmTransaction(connection, tx, [payer], {
  commitment: "confirmed",
});
console.log("VRF request tx:", requestSig);
console.log(`https://explorer.solana.com/tx/${requestSig}?cluster=devnet`);

for (let i = 0; i < 75; i++) {
  await new Promise((r) => setTimeout(r, 4000));
  const info = await connection.getAccountInfo(player);
  if (!info) continue;
  const total = Number(info.data.readBigUInt64LE(10));
  if (total > beforeTotal) {
    const rarityId = info.data[1];
    const roll = Number(info.data.readBigUInt64LE(2));
    console.log(`DROP RECORDED: rarity=${RARITY[rarityId]} roll=${roll} total=${total}`);
    const sigs = await connection.getSignaturesForAddress(player, { limit: 5 });
    sigs.forEach((s) => console.log("tx:", s.signature, "slot", s.slot, "err", s.err));
    process.exit(0);
  }
  console.log(`waiting for oracle callback... (${i + 1}) total=${total}`);
}
console.error("Callback not seen within 5 minutes.");
process.exit(1);
