# Solana Blitz v10 submission

## Project name

PackDrop

## Tagline

Provably fair collectible packs on Solana. The house cannot pick your drop.

## Description

PackDrop is an onchain pack-opening game for the Entertainment Finance theme: collect, compete, and own what you drop, with game mechanics on top. Players open packs on Solana devnet and the rarity of each drop (Common 60%, Rare 25%, Epic 10%, Legendary 5%) is decided by MagicBlock Solana VRF. The oracle produces randomness with a cryptographic proof, the VRF program verifies that proof onchain, and only then does the PackDrop program record the drop in the player's account. The odds are published and fixed in code, the callback cannot be spoofed, and every player's collection and drop history live onchain where anyone can audit them.

What ships in this MVP:

- A native Rust Solana program with three instructions: initialize player, open pack (VRF request via CPI), and the VRF callback that records the verified drop.
- A React front end with wallet connect (Phantom, Solflare), pack opening with live oracle polling, a collection view, a published odds table, and a recent drops feed with explorer links.
- Unit tests on both sides for the rarity mapping and account layout.

## Tech stack

- Solana devnet, native Rust program (`solana-program` 3.0, `ephemeral-vrf-sdk` 0.18)
- MagicBlock Solana VRF (base-layer queue, scoped identity callback)
- React 19, Vite, Tailwind CSS 4, @solana/web3.js, wallet-adapter
- Vitest + cargo test

## MagicBlock integration

- What: Solana VRF (verifiable randomness) from MagicBlock.
- Where: `program/src/lib.rs`. `open_pack` uses `create_request_randomness_ix_const` and CPIs into the VRF program `Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz` with the devnet queue `Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh`, signed by the program identity PDA. `callback_open_pack` validates the scoped VRF identity signer, derives the rarity from the verified randomness, and writes the drop to the player PDA.
- Constants are taken from the official MagicBlock VRF quickstart documentation.

## Links

- Repo: PLACEHOLDER (to be added by Ibrahim)
- Demo: PLACEHOLDER (to be added by Ibrahim)
- Video: PLACEHOLDER (to be added by Ibrahim)
- Program ID (devnet): 8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi
- Deploy transaction: 3aDNC896ZCYDN5zux6p4iPrcc6XnLnNZHF12vHf3tHhsnQmYQ3SPaGBsmSuv32pkkx2h8U5d3PigcckG8qwx37UR (slot 526719868); upgrade: 4jbKHXjUh2Uws5fMA3v25MU4rhk8neg1wtTokV9MnSjjsdSvJM9xZdJskB7NQJbys24g7waNHvKbmUe3oNC2hrWV
- VRF request transaction: 3xUBajiugsHBfinQdSCTAaZ4aNcz4ynGmSVqbiCsjFqvovKNWntLNyRddUEBDz2GZEN3V1YuAE1i2ua7AzvKeY4z (slot 526724196)
- VRF fulfilment transaction: 5da65HRkspYgugdon9T1s7ESByk9pZxDBx1zUVjtLEy4kXoQXBnpHBjHW7tP3R5EYttQ6kiZPKdvbVZQc8uSDReN (slot 526724199) - oracle callback recorded a Rare drop (roll 7245) in player PDA 4AqVs8mB16zP1644DS7hajoysqnT7np2vJ1YsnmC6Rp4

## Builder

Ibrahim Yahaya, solo. Bida, Niger State, Nigeria.

## Payout wallet

Solana: DGRkJe7KjpStG3vShPeHYyga5DaxtcriDEHFNrEY675i
