-- Private profile fields and call-back referrals (2026-11-23)
-- Additive only: one new column. Nothing is dropped or renamed.
-- `User.fullName` is mapped to the existing "name" column, and `ProReferral.callbackRequested`
-- to the existing "callBack" column (BOOLEAN NOT NULL DEFAULT false, already in the shared DB).
-- The team syncs the DB with `prisma db push`; this file is for review, or to run by hand on a Neon branch.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
