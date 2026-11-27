//! PackDrop: onchain collectible pack opening with MagicBlock VRF.
//!
//! Instructions:
//! - 0 = Initialize player account (PDA seeded by ["player", payer])
//! - 1 = Open pack: CPI into the MagicBlock VRF program to request randomness
//! - 2 = VRF callback: only callable by the MagicBlock VRF program (scoped
//!       identity PDA signer). Derives the pack rarity from the verified
//!       randomness and records the drop in the player account.

use ephemeral_vrf_sdk::consts::{DEFAULT_QUEUE, IDENTITY, VRF_PROGRAM_ID};
use ephemeral_vrf_sdk::instructions::{
    create_request_randomness_ix_const, RequestRandomnessParams,
};
use ephemeral_vrf_sdk::types::SerializableAccountMeta;
use solana_program::{
    account_info::{next_account_info, AccountInfo},
    entrypoint,
    entrypoint::ProgramResult,
    msg,
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey::Pubkey,
    rent::Rent,
    sysvar::Sysvar,
};
use solana_system_interface::instruction as system_instruction;

solana_program::declare_id!("8AEq7rnPc1mjw5k2WoY4UqBy74cTmVrQYBryCFexfkTi");

pub const PLAYER_SEED: &[u8] = b"player";
pub const PLAYER_SPACE: usize = 96;

// Rarity ids stored onchain.
pub const RARITY_NONE: u8 = 0;
pub const RARITY_COMMON: u8 = 1;
pub const RARITY_RARE: u8 = 2;
pub const RARITY_EPIC: u8 = 3;
pub const RARITY_LEGENDARY: u8 = 4;

// Published odds, roll is 0..=9999: Common 60%, Rare 25%, Epic 10%, Legendary 5%.
pub fn rarity_from_roll(roll: u64) -> u8 {
    match roll {
        0..=5999 => RARITY_COMMON,
        6000..=8499 => RARITY_RARE,
        8500..=9499 => RARITY_EPIC,
        _ => RARITY_LEGENDARY,
    }
}

pub fn roll_from_randomness(randomness: &[u8; 32]) -> u64 {
    let mut bytes = [0u8; 8];
    bytes.copy_from_slice(&randomness[..8]);
    u64::from_le_bytes(bytes) % 10_000
}

entrypoint!(process_instruction);

pub fn process_instruction(
    program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    if instruction_data.is_empty() {
        return Err(ProgramError::InvalidInstructionData);
    }
    match instruction_data[0] {
        0 => initialize(program_id, accounts),
        1 => open_pack(program_id, accounts, instruction_data),
        2 => callback_open_pack(program_id, accounts, instruction_data),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

fn player_pda(payer: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[PLAYER_SEED, payer.as_ref()], &crate::id())
}

fn initialize(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let accounts_iter = &mut accounts.iter();
    let payer = next_account_info(accounts_iter)?;
    let player = next_account_info(accounts_iter)?;
    let system_program = next_account_info(accounts_iter)?;

    if !payer.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    let (expected_player, bump) = player_pda(payer.key);
    if *player.key != expected_player {
        return Err(ProgramError::InvalidSeeds);
    }
    if player.lamports() > 0 {
        msg!("Player already initialized");
        return Ok(());
    }
    let rent = Rent::get()?;
    let lamports = rent.minimum_balance(PLAYER_SPACE);
    let ix = system_instruction::create_account(
        payer.key,
        player.key,
        lamports,
        PLAYER_SPACE as u64,
        program_id,
    );
    invoke_signed(
        &ix,
        &[payer.clone(), player.clone(), system_program.clone()],
        &[&[PLAYER_SEED, payer.key.as_ref(), &[bump]]],
    )?;
    player.data.borrow_mut()[0] = bump;
    msg!("Player initialized: {}", player.key);
    Ok(())
}

fn open_pack(
    _program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    let accounts_iter = &mut accounts.iter();
    let payer = next_account_info(accounts_iter)?;
    let player = next_account_info(accounts_iter)?;
    let oracle_queue = next_account_info(accounts_iter)?;
    let program_identity = next_account_info(accounts_iter)?;
    let system_program = next_account_info(accounts_iter)?;
    let slot_hashes = next_account_info(accounts_iter)?;
    let vrf_program = next_account_info(accounts_iter)?;

    if !payer.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if *oracle_queue.key != DEFAULT_QUEUE {
        return Err(ProgramError::InvalidAccountData);
    }
    if *vrf_program.key != VRF_PROGRAM_ID {
        return Err(ProgramError::InvalidAccountData);
    }
    let (expected_player, _) = player_pda(payer.key);
    if *player.key != expected_player || player.lamports() == 0 {
        return Err(ProgramError::UninitializedAccount);
    }
    // Program identity PDA (Cnq9QbgF6rnvR6ZYTF8TQVBhZXTFt6bx61q7CYMsKgEa, bump 255).
    // Derived with the syscall instead of the SDK const helper, which costs
    // ~300k CU.
    let identity_bump = 255u8;
    let identity_key =
        Pubkey::create_program_address(&[IDENTITY, &[identity_bump]], &crate::id())
            .map_err(|_| ProgramError::InvalidSeeds)?;
    if program_identity.key != &identity_key {
        return Err(ProgramError::InvalidSeeds);
    }

    let client_seed = if instruction_data.len() > 1 {
        instruction_data[1]
    } else {
        0
    };
    // Mix the payer key with the client seed so concurrent players never
    // collide on the same caller seed.
    let mut caller_seed = [0u8; 32];
    for (i, b) in payer.key.to_bytes().iter().enumerate() {
        caller_seed[i] = b ^ client_seed;
    }

    let params = RequestRandomnessParams {
        payer: *payer.key,
        oracle_queue: *oracle_queue.key,
        callback_program_id: crate::id(),
        callback_discriminator: vec![2],
        accounts_metas: Some(vec![SerializableAccountMeta {
            pubkey: *player.key,
            is_signer: false,
            is_writable: true,
        }]),
        caller_seed,
        callback_args: Some(vec![client_seed]),
    };
    let ix = create_request_randomness_ix_const(params, identity_key);

    // invoke_signed_vrf equivalent: the request is signed by this program's
    // identity PDA, which only this program can sign for.
    invoke_signed(
        &ix,
        &[
            payer.clone(),
            program_identity.clone(),
            oracle_queue.clone(),
            system_program.clone(),
            slot_hashes.clone(),
            vrf_program.clone(),
        ],
        &[&[IDENTITY, &[identity_bump]]],
    )?;
    msg!("PackDrop: randomness requested for player {}", player.key);
    Ok(())
}

fn callback_open_pack(
    _program_id: &Pubkey,
    accounts: &[AccountInfo],
    instruction_data: &[u8],
) -> ProgramResult {
    let accounts_iter = &mut accounts.iter();
    let vrf_identity = next_account_info(accounts_iter)?;
    let player = next_account_info(accounts_iter)?;

    // Only the MagicBlock VRF program can sign for the scoped identity PDA
    // derived from this program's id, so a direct caller cannot spoof a drop.
    // The expected PDA is precomputed (BHrqixpekmyyQXxEtB9FPG1Mwh29pnZJrrAv6g8Q1zTR):
    // deriving it at runtime with the SDK const helper costs ~590k CU, more
    // than the oracle's fulfilment budget, so the callback would never land.
    const EXPECTED_VRF_IDENTITY: [u8; 32] = [
        152, 230, 132, 60, 65, 117, 43, 30, 175, 6, 11, 175, 134, 55, 228, 246, 155, 241, 48, 146,
        36, 53, 92, 169, 18, 35, 114, 136, 27, 209, 154, 16,
    ];
    if vrf_identity.key.to_bytes() != EXPECTED_VRF_IDENTITY || !vrf_identity.is_signer {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if player.owner != &crate::id() {
        return Err(ProgramError::InvalidAccountOwner);
    }
    // Data layout: [2][randomness: 32 bytes][client_seed: 1 byte]
    if instruction_data.len() < 33 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let mut randomness = [0u8; 32];
    randomness.copy_from_slice(&instruction_data[1..33]);

    let roll = roll_from_randomness(&randomness);
    let rarity = rarity_from_roll(roll);

    let mut data = player.data.borrow_mut();
    // Layout: bump(0) last_rarity(1) last_roll u64(2..10) total u64(10..18)
    // common u64(18..26) rare u64(26..34) epic u64(34..42) legendary u64(42..50)
    // last_randomness(50..82)
    data[1] = rarity;
    data[2..10].copy_from_slice(&roll.to_le_bytes());
    let bump_counter = |data: &mut [u8], offset: usize| {
        let mut b = [0u8; 8];
        b.copy_from_slice(&data[offset..offset + 8]);
        let v = u64::from_le_bytes(b).saturating_add(1);
        data[offset..offset + 8].copy_from_slice(&v.to_le_bytes());
    };
    bump_counter(&mut data, 10);
    let counter_offset = match rarity {
        RARITY_COMMON => 18,
        RARITY_RARE => 26,
        RARITY_EPIC => 34,
        _ => 42,
    };
    bump_counter(&mut data, counter_offset);
    data[50..82].copy_from_slice(&randomness);

    msg!(
        "PackDrop: drop recorded. roll={} rarity={} player={}",
        roll,
        rarity,
        player.key
    );
    Ok(())
}

// Keep `invoke` referenced for the system CPI path in initialize on targets
// where invoke_signed is preferred; silence unused warnings on host builds.
#[allow(dead_code)]
fn _unused(_: &AccountInfo) {
    let _ = invoke;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rarity_boundaries() {
        assert_eq!(rarity_from_roll(0), RARITY_COMMON);
        assert_eq!(rarity_from_roll(5999), RARITY_COMMON);
        assert_eq!(rarity_from_roll(6000), RARITY_RARE);
        assert_eq!(rarity_from_roll(8499), RARITY_RARE);
        assert_eq!(rarity_from_roll(8500), RARITY_EPIC);
        assert_eq!(rarity_from_roll(9499), RARITY_EPIC);
        assert_eq!(rarity_from_roll(9500), RARITY_LEGENDARY);
        assert_eq!(rarity_from_roll(9999), RARITY_LEGENDARY);
    }

    #[test]
    fn roll_is_in_range() {
        for seed in 0u8..=255 {
            let randomness = [seed; 32];
            let roll = roll_from_randomness(&randomness);
            assert!(roll < 10_000);
        }
    }
}
