-- Add manager roles to the RoleName enum.
-- Kept separate from the migration that inserts role rows: Postgres cannot use
-- a new enum value inside the same transaction that added it.
ALTER TYPE "RoleName" ADD VALUE IF NOT EXISTS 'ASM';
ALTER TYPE "RoleName" ADD VALUE IF NOT EXISTS 'ZSM';
