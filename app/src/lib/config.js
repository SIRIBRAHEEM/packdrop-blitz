import { PublicKey } from "@solana/web3.js";

// PackDrop program on Solana devnet.
export const PROGRAM_ID = new PublicKey(
  "8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi"
);

// MagicBlock VRF (Solana VRF) constants from the official docs:
// https://docs.magicblock.gg/pages/verifiable-randomness-functions-vrfs/how-to-guide/quickstart
export const VRF_PROGRAM_ID = new PublicKey(
  "Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz"
);
export const VRF_DEFAULT_QUEUE = new PublicKey(
  "Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh"
);

export const RPC_ENDPOINT = "https://api.devnet.solana.com";
export const EXPLORER = "https://explorer.solana.com";
export const PLAYER_SEED = "player";
export const IDENTITY_SEED = "identity";
