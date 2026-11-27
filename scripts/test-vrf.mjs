// End-to-end devnet proof: initialize player, open a pack (VRF request),
// wait for the MagicBlock VRF oracle callback, print the recorded drop.
// Usage: node scripts/test-vrf.mjs   (run from repo root, after deploy)
import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_SLOT_HASHES_PUBKEY,
  Transaction,
  TransactionInstruction,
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

console.log("payer:", payer.publicKey.toBase58());
console.log("player PDA:", player.toBase58());
console.log("balance:", (await connection.getBalance(payer.publicKey)) / 1e9, "SOL");

const existing = await connection.getAccountInfo(player);
const instructions = [];
if (!existing) {
  instructions.push(
    new TransactionInstruction({
      programId: PROGRAM_ID,
      keys: [
        { pubkey: payer.publicKey, isSigner: true, isWritable: true },
        { pubkey: player, isSigner: false, isWritable: true },
        { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      ],
      data: Buffer.from([0]),
    })
  );
}
instructions.push(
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

const requestSig = await sendAndConfirmTransaction(
  connection,
  new Transaction().add(...instructions),
  [payer]
);
console.log("VRF request tx:", requestSig);
console.log(`https://explorer.solana.com/tx/${requestSig}?cluster=devnet`);

const before = existing ? Number(existing.data.readBigUInt64LE(10)) : 0;
for (let i = 0; i < 45; i++) {
  await new Promise((r) => setTimeout(r, 2000));
  const info = await connection.getAccountInfo(player);
  if (!info) continue;
  const total = Number(info.data.readBigUInt64LE(10));
  if (total > before) {
    const rarityId = info.data[1];
    const roll = Number(info.data.readBigUInt64LE(2));
    console.log(`DROP RECORDED: rarity=${RARITY[rarityId]} roll=${roll} total=${total}`);
    const sigs = await connection.getSignaturesForAddress(player, { limit: 3 });
    console.log("recent player txs:", sigs.map((s) => s.signature));
    process.exit(0);
  }
  console.log(`waiting for oracle callback... (${i + 1})`);
}
console.error("Callback not seen within 90 seconds. Check the player account on explorer.");
process.exit(1);
