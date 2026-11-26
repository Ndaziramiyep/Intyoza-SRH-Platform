-- What each age level can see (2026-11-23)
-- Generated with: prisma migrate diff (shared DB -> prisma/schema.prisma)
-- Additive only: one enum, one column with a default, one table. Nothing is dropped.
-- The team syncs the DB with `prisma db push`; this file is for review, or to run by hand on a Neon branch.

-- CreateEnum
CREATE TYPE "AppSection" AS ENUM ('AI_CHAT', 'LEARNING', 'MYTHS', 'COMMUNITY', 'HEALTH_CONNECT', 'PROFESSIONALS');

-- AlterTable
ALTER TABLE "CommunitySpace" ADD COLUMN     "ageGroups" "AgeBand"[] DEFAULT ARRAY[]::"AgeBand"[];

-- CreateTable
CREATE TABLE "AgeBandPolicy" (
    "ageBand" "AgeBand" NOT NULL,
    "sections" "AppSection"[],
    "hiddenCategoryIds" UUID[],
    "notes" TEXT,
    "updatedById" UUID,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgeBandPolicy_pkey" PRIMARY KEY ("ageBand")
);
