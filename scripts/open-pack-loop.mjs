// Repeatedly open a pack until the MagicBlock VRF oracle callback records a drop.
// Devnet VRF requests can expire before the oracle batch runs; retrying is cheap.
// Usage: node scripts/open-pack-loop.mjs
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

async function playerTotal() {
  const info = await connection.getAccountInfo(player);
  return info ? Number(info.data.readBigUInt64LE(10)) : 0;
}

async function sendAndPollConfirm(tx) {
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.feePayer = payer.publicKey;
  tx.sign(payer);
  const sig = await connection.sendRawTransaction(tx.serialize(), { skipPreflight: true });
  for (let i = 0; i < 40; i++) {
    const st = await connection.getSignatureStatuses([sig]);
    const v = st.value[0];
    if (v && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) {
      if (v.err) throw new Error("tx failed: " + JSON.stringify(v.err));
      return sig;
    }
    const height = await connection.getBlockHeight("confirmed");
    if (height > lastValidBlockHeight) throw new Error("tx expired before landing");
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("confirm timeout");
}

const startTotal = await playerTotal();
console.log("player:", player.toBase58(), "total at start:", startTotal);

for (let attempt = 1; attempt <= 8; attempt++) {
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
  let sig;
  try {
    sig = await sendAndPollConfirm(tx);
  } catch (e) {
    console.log(`attempt ${attempt}: request send issue (${e.message}), retrying`);
    continue;
  }
  console.log(`attempt ${attempt}: VRF request tx ${sig}`);
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    const info = await connection.getAccountInfo(player);
    const total = info ? Number(info.data.readBigUInt64LE(10)) : 0;
    if (total > startTotal) {
      console.log(
        `DROP RECORDED: rarity=${RARITY[info.data[1]]} roll=${Number(info.data.readBigUInt64LE(2))} total=${total}`
      );
      const sigs = await connection.getSignaturesForAddress(player, { limit: 6 });
      sigs.forEach((s) => console.log("tx:", s.signature, "slot", s.slot, "err", s.err));
      process.exit(0);
    }
  }
  console.log(`attempt ${attempt}: no callback within 80s, sending a fresh request`);
}
console.error("No drop recorded after 8 attempts.");
process.exit(1);
