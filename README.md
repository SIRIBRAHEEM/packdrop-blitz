# PackDrop

Provably fair collectible pack opening on Solana devnet, powered by MagicBlock Solana VRF.

Built for Solana Blitz v10 (Entertainment Finance).

## What it is

PackDrop is an onchain pack-opening game. A player connects a devnet wallet, opens a pack, and the rarity of the drop (Common, Rare, Epic, Legendary) is decided by verifiable randomness from the MagicBlock VRF oracle, not by a server and not by the house. The published odds are fixed in the program: Common 60%, Rare 25%, Epic 10%, Legendary 5%. Every drop is recorded in the player's onchain account, so the collection and the full drop history are public and auditable.

## How MagicBlock VRF is used

The integration follows the official MagicBlock VRF quickstart (docs.magicblock.gg, Solana VRF):

1. `open_pack` (program instruction 1) builds a request-randomness instruction with `create_request_randomness_ix_const` from `ephemeral-vrf-sdk` 0.18 and CPIs into the VRF program (`Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz`), targeting the base-layer queue `Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh` on devnet. The request is signed by the program identity PDA (`["identity"]` under the PackDrop program).
2. The VRF oracle generates randomness with a cryptographic proof. The VRF program verifies the proof onchain, then calls back into PackDrop instruction 2 with the verified 32 random bytes.
3. The callback only accepts calls signed by the scoped VRF identity PDA (`["identity", packdrop_program_id]` under the VRF program), so nobody can spoof a drop.
4. The callback derives the roll (first 8 bytes, little endian, mod 10000), maps it to a rarity using the published odds, and updates the player PDA: last rarity, last roll, total packs, per-rarity counts, and the raw randomness bytes.

Code: `program/src/lib.rs` (request in `open_pack`, callback in `callback_open_pack`).

## Layout

- `program/` native Rust Solana program (no Anchor), `cargo build-sbf`
- `app/` React + Vite + Tailwind front end with wallet-adapter (Phantom, Solflare), devnet
- `scripts/deploy.sh` build + deploy to devnet
- `scripts/test-vrf.mjs` end-to-end proof: initialize, request, wait for oracle callback, print the drop

## Program

- Program ID: `8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi`
- Network: Solana devnet
- Deploy status: deployed 2026-11-27 (slot 526719868), upgraded same day, upgrade authority `Fwp64Geb6PxEkCoXHvmxfefoz2r5j74Q8uLNJ4672a8E`
- Deploy transaction: `3aDNC896ZCYDN5zux6p4iPrcc6XnLnNZHF12vHf3tHhsnQmYQ3SPaGBsmSuv32pkkx2h8U5d3PigcckG8qwx37UR`
- Upgrade transaction: `4jbKHXjUh2Uws5fMA3v25MU4rhk8neg1wtTokV9MnSjjsdSvJM9xZdJskB7NQJbys24g7waNHvKbmUe3oNC2hrWV`
- Explorer: https://explorer.solana.com/address/8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi?cluster=devnet

## Run it

Front end:

```bash
cd app
npm install
npm run dev
```

Tests:

```bash
cd app && npm test        # rarity mapping, account parsing (8 tests)
cd program && cargo test  # onchain rarity boundaries (3 tests)
```

Deploy + proof (needs about 2 devnet SOL in `keys/dev-wallet.json`):

```bash
bash scripts/deploy.sh
node scripts/test-vrf.mjs
```

## STATUS

- Program compiles with `cargo build-sbf`; Rust unit tests pass (3/3).
- Front end builds; Vitest suite passes (8/8).
- Deployed to Solana devnet on 2026-11-27. Deploy transaction: `3aDNC896ZCYDN5zux6p4iPrcc6XnLnNZHF12vHf3tHhsnQmYQ3SPaGBsmSuv32pkkx2h8U5d3PigcckG8qwx37UR`.
- Live VRF proof (end to end, finalized):
  - Initialize player + first request: `4THTVjnKufZtYMPFeruG9woRWX3f46ZCas2reQxHXPLSEQ8dxJoVPaWMFw5F6QemuCDegDLEVUbimNXevd28RJQa`
  - Request: `3xUBajiugsHBfinQdSCTAaZ4aNcz4ynGmSVqbiCsjFqvovKNWntLNyRddUEBDz2GZEN3V1YuAE1i2ua7AzvKeY4z` (slot 526724196)
  - Fulfilment: `5da65HRkspYgugdon9T1s7ESByk9pZxDBx1zUVjtLEy4kXoQXBnpHBjHW7tP3R5EYttQ6kiZPKdvbVZQc8uSDReN` (slot 526724199) - oracle callback recorded a Rare drop, roll 7245, in player PDA `4AqVs8mB16zP1644DS7hajoysqnT7np2vJ1YsnmC6Rp4`
- Note: the first deployed version derived the scoped VRF identity PDA at runtime in the callback, which cost ~590k CU and exceeded the oracle's fulfilment budget, so callbacks never landed. The upgrade (`4jbKHXjUh2Uws5fMA3v25MU4rhk8neg1wtTokV9MnSjjsdSvJM9xZdJskB7NQJbys24g7waNHvKbmUe3oNC2hrWV`) precomputes that PDA; the callback now uses 2,960 CU.
