// Simulate the VRF callback locally (sigVerify off) to prove callback logic works.
import { readFileSync } from "node:fs";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";

const RPC = "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi");
const VRF_PROGRAM_ID = new PublicKey("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");

const payer = Keypair.fromSecretKey(
  Uint8Array.from(JSON.parse(readFileSync(new URL("../keys/dev-wallet.json", import.meta.url))))
);
const connection = new Connection(RPC, "confirmed");
const [player] = PublicKey.findProgramAddressSync(
  [Buffer.from("player"), payer.publicKey.toBuffer()],
  PROGRAM_ID
);
const [scopedIdentity] = PublicKey.findProgramAddressSync(
  [Buffer.from("identity"), PROGRAM_ID.toBuffer()],
  VRF_PROGRAM_ID
);
console.log("scoped identity PDA:", scopedIdentity.toBase58());
console.log("player:", player.toBase58());

const randomness = Buffer.alloc(32, 7);
const data = Buffer.concat([Buffer.from([2]), randomness, Buffer.from([42])]);
const ix = new TransactionInstruction({
  programId: PROGRAM_ID,
  keys: [
    { pubkey: scopedIdentity, isSigner: true, isWritable: false },
    { pubkey: player, isSigner: false, isWritable: true },
  ],
  data,
});
import { ComputeBudgetProgram } from "@solana/web3.js";
const tx = new Transaction()
  .add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1400000 }))
  .add(ix);
tx.feePayer = payer.publicKey;
tx.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
tx.sign(payer);
tx.addSignature(scopedIdentity, Buffer.alloc(64));
const serialized = tx.serialize({ requireAllSignatures: false, verifySignatures: false });

const res = await fetch(RPC, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "simulateTransaction",
    params: [
      serialized.toString("base64"),
      { encoding: "base64", sigVerify: false, commitment: "confirmed" },
    ],
  }),
});
const json = await res.json();
console.log("sim err:", JSON.stringify(json.result?.value?.err));
(json.result?.value?.logs || []).forEach((l) => console.log(" ", l));
