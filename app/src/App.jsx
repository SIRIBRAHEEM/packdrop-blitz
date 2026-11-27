import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import { RARITIES } from "./lib/rarity.js";
import {
  fetchPlayer,
  fetchRecentDrops,
  initializeInstruction,
  openPackInstruction,
  playerPda,
  sendAndConfirm,
} from "./lib/packdrop.js";
import { EXPLORER, PROGRAM_ID } from "./lib/config.js";

const rarityById = (id) => RARITIES.find((r) => r.id === id);

function shortKey(key) {
  const s = key.toString();
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

export default function App() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [player, setPlayer] = useState(null);
  const [drops, setDrops] = useState([]);
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");
  const [lastDrop, setLastDrop] = useState(null);
  const [tab, setTab] = useState("open");
  const [loaded, setLoaded] = useState(false);
  const pollRef = useRef(null);

  const refresh = useCallback(async () => {
    if (!wallet.publicKey) return null;
    // Load player and drops independently: one failing RPC call must not
    // blank or block the other, and neither may crash the page.
    const [pResult, dResult] = await Promise.allSettled([
      fetchPlayer(connection, wallet.publicKey),
      fetchRecentDrops(connection, wallet.publicKey),
    ]);
    let p = null;
    if (pResult.status === "fulfilled") {
      p = pResult.value;
      setPlayer(p);
    } else {
      setMessage(
        `Could not load your player account: ${pResult.reason?.message ?? "unknown error"}`
      );
    }
    if (dResult.status === "fulfilled") {
      setDrops(dResult.value);
    }
    setLoaded(true);
    return p;
  }, [connection, wallet.publicKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => () => clearInterval(pollRef.current), []);

  const openPack = async () => {
    if (!wallet.publicKey || !wallet.signTransaction) return;
    setStatus("working");
    setMessage("");
    setLastDrop(null);
    try {
      const before = await fetchPlayer(connection, wallet.publicKey);
      const instructions = [];
      if (!before) instructions.push(initializeInstruction(wallet.publicKey));
      const seed = Math.floor(Math.random() * 256);
      instructions.push(openPackInstruction(wallet.publicKey, seed));
      const sig = await sendAndConfirm(connection, wallet, instructions);
      setMessage(
        "Randomness requested from the MagicBlock VRF oracle. Waiting for the verified result..."
      );
      const beforeTotal = before ? before.totalOpened : 0;
      let tries = 0;
      pollRef.current = setInterval(async () => {
        tries += 1;
        let p = null;
        try {
          p = await fetchPlayer(connection, wallet.publicKey);
        } catch {
          p = null; // transient RPC error; keep polling
        }
        if (p && p.totalOpened > beforeTotal) {
          clearInterval(pollRef.current);
          setPlayer(p);
          setLastDrop({
            rarity: rarityById(p.lastRarityId),
            roll: p.lastRoll,
            requestTx: sig,
          });
          setStatus("idle");
          setMessage("");
          fetchRecentDrops(connection, wallet.publicKey)
            .then(setDrops)
            .catch(() => {});
        } else if (tries > 45) {
          clearInterval(pollRef.current);
          setStatus("idle");
          setMessage(
            "The oracle is taking longer than usual. Your drop will land onchain shortly; refresh in a moment."
          );
          refresh();
        }
      }, 2000);
    } catch (e) {
      setStatus("idle");
      setMessage(`Transaction failed: ${e.message}`);
    }
  };

  const collection = useMemo(() => {
    if (!player) return [];
    return RARITIES.map((r) => ({ ...r, count: player.counts[r.id] || 0 }));
  }, [player]);

  // Derive the player PDA defensively: a derivation error must never
  // throw during render (that is what blanked the page on connect).
  const playerAddress = useMemo(() => {
    if (!wallet.publicKey) return null;
    try {
      return playerPda(wallet.publicKey);
    } catch {
      return null;
    }
  }, [wallet.publicKey]);

  return (
    <div className="min-h-screen bg-[#0a0a12] text-[#eceaf4] font-body">
      <header className="border-b border-[#23233a]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <div>
            <p className="font-display text-2xl font-bold tracking-tight">
              PACK<span className="text-[#ffb62e]">DROP</span>
            </p>
            <p className="text-xs uppercase tracking-[0.2em] text-[#8b8ba3]">
              Provably fair packs on Solana devnet
            </p>
          </div>
          <WalletMultiButton />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">
        <section className="grid gap-6 md:grid-cols-[1.2fr_1fr]">
          <div className="rounded-2xl border border-[#23233a] bg-[#12121e] p-6">
            <h1 className="font-display text-4xl font-bold leading-tight">
              Open a pack.
              <br />
              The roll is <span className="text-[#ffb62e]">verifiable</span>.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[#b9b9cc]">
              Every pack opening requests randomness from the MagicBlock VRF
              oracle. The oracle returns a cryptographic proof, the VRF
              program verifies it onchain, and only then does our program
              record your drop. Nobody, not even us, can pick your rarity.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                onClick={openPack}
                disabled={!wallet.connected || status === "working"}
                className="rounded-xl bg-[#ffb62e] px-6 py-3 font-display text-base font-bold text-[#14100a] transition hover:bg-[#ffc65c] disabled:cursor-not-allowed disabled:opacity-40"
              >
                {status === "working" ? "Opening..." : "Open pack"}
              </button>
              {!wallet.connected && (
                <p className="text-sm text-[#8b8ba3]">
                  Connect a devnet wallet to play. Packs are free on devnet.
                </p>
              )}
              {wallet.connected && player && (
                <p className="text-sm text-[#8b8ba3]">
                  {player.totalOpened} pack{player.totalOpened === 1 ? "" : "s"} opened
                </p>
              )}
              {wallet.connected && loaded && !player && (
                <p className="text-sm text-[#8b8ba3]">
                  Wallet connected. No player account yet: your first pack
                  opening creates it automatically.
                </p>
              )}
            </div>
            {message && (
              <p className="mt-4 rounded-lg border border-[#2c2c48] bg-[#0e0e1a] px-4 py-3 text-sm text-[#cfcfe0]">
                {message}
              </p>
            )}
            {lastDrop && lastDrop.rarity && (
              <div
                className="mt-5 rounded-xl border px-5 py-4"
                style={{
                  borderColor: lastDrop.rarity.color,
                  boxShadow: `0 0 32px ${lastDrop.rarity.glow}`,
                }}
              >
                <p className="text-xs uppercase tracking-[0.25em] text-[#8b8ba3]">
                  You dropped
                </p>
                <p
                  className="font-display text-3xl font-bold"
                  style={{ color: lastDrop.rarity.color }}
                >
                  {lastDrop.rarity.name}
                </p>
                <p className="mt-1 font-mono text-xs text-[#8b8ba3]">
                  roll {lastDrop.roll} of 9999 · request tx{" "}
                  <a
                    className="underline"
                    href={`${EXPLORER}/tx/${lastDrop.requestTx}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    view
                  </a>
                </p>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#23233a] bg-[#12121e] p-6">
            <h2 className="font-display text-lg font-bold">Published odds</h2>
            <p className="mt-1 text-xs text-[#8b8ba3]">
              Fixed in the program. Roll = first 8 bytes of the verified VRF
              randomness, mod 10000.
            </p>
            <ul className="mt-4 space-y-3">
              {RARITIES.map((r) => (
                <li key={r.id} className="flex items-center gap-3">
                  <span
                    className="h-3 w-3 rounded-sm"
                    style={{ background: r.color }}
                  />
                  <span className="w-24 font-display font-bold">{r.name}</span>
                  <span className="h-2 flex-1 overflow-hidden rounded bg-[#23233a]">
                    <span
                      className="block h-full"
                      style={{ width: `${r.chance}%`, background: r.color }}
                    />
                  </span>
                  <span className="w-12 text-right font-mono text-sm">
                    {r.chance}%
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-6 border-t border-[#23233a] pt-4 font-mono text-[11px] leading-relaxed text-[#8b8ba3]">
              <p>program {shortKey(PROGRAM_ID)}</p>
              <p>vrf Vrf1...QUwGz · queue Cuj9...AxGh</p>
              <p>network Solana devnet</p>
            </div>
          </div>
        </section>

        <nav className="mt-8 flex gap-2">
          {[
            ["open", "Recent drops"],
            ["collection", "My collection"],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`rounded-full px-4 py-2 text-sm font-bold ${
                tab === id
                  ? "bg-[#eceaf4] text-[#0a0a12]"
                  : "border border-[#23233a] text-[#b9b9cc]"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === "collection" ? (
          <section className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {collection.length === 0 && (
              <p className="text-sm text-[#8b8ba3]">
                Connect your wallet and open your first pack to start a
                collection.
              </p>
            )}
            {collection.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-[#23233a] bg-[#12121e] p-5"
                style={{ boxShadow: r.count ? `0 0 24px ${r.glow}` : "none" }}
              >
                <p
                  className="font-display text-xl font-bold"
                  style={{ color: r.color }}
                >
                  {r.name}
                </p>
                <p className="mt-2 font-mono text-4xl">{r.count}</p>
                <p className="mt-1 text-xs text-[#8b8ba3]">
                  {r.chance}% drop chance
                </p>
              </div>
            ))}
          </section>
        ) : (
          <section className="mt-4 rounded-2xl border border-[#23233a] bg-[#12121e] p-5">
            {drops.length === 0 && (
              <p className="text-sm text-[#8b8ba3]">
                No pack transactions yet for this wallet. Your onchain drop
                history will appear here.
              </p>
            )}
            <ul className="divide-y divide-[#23233a]">
              {drops.map((d) => (
                <li
                  key={d.signature}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 font-mono text-xs"
                >
                  <span className="text-[#b9b9cc]">
                    {d.signature.slice(0, 16)}...
                  </span>
                  <span className="text-[#8b8ba3]">slot {d.slot}</span>
                  <span className={d.err ? "text-[#ff6b6b]" : "text-[#7ee08a]"}>
                    {d.err ? "failed" : "confirmed"}
                  </span>
                  <a
                    className="underline"
                    href={`${EXPLORER}/tx/${d.signature}?cluster=devnet`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    explorer
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="mt-10 border-t border-[#23233a] pt-5 text-xs leading-relaxed text-[#8b8ba3]">
          <p>
            Built for Solana Blitz v10 (Entertainment Finance). Randomness by
            MagicBlock Solana VRF: request, proof, onchain verification,
            callback. Devnet only; packs have no monetary value. Never share
            your seed phrase; this site never asks for it and stores nothing
            offchain.
          </p>
          {playerAddress && (
            <p className="mt-2 font-mono">
              your player account {shortKey(playerAddress)}
            </p>
          )}
        </footer>
      </main>
    </div>
  );
}
