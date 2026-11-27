#!/usr/bin/env bash
# Deploy PackDrop to Solana devnet. Run after the dev wallet is funded
# with at least 2 devnet SOL (faucet.solana.com, GitHub sign-in).
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/program"
cargo build-sbf
cp "$ROOT/keys/program-keypair.json" target/deploy/packdrop-keypair.json
solana config set --url devnet --keypair "$ROOT/keys/dev-wallet.json"
solana balance
solana program deploy target/deploy/packdrop.so --program-id target/deploy/packdrop-keypair.json
echo "Deployed. Program ID: $(solana address -k target/deploy/packdrop-keypair.json)"
echo "Now run: node $ROOT/scripts/test-vrf.mjs"
