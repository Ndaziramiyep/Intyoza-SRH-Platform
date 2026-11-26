-- Audience targeting (gender + age) and admin tools (2026-11-23)
-- Generated with: prisma migrate diff (previous prisma/schema.prisma -> new prisma/schema.prisma)
-- Additive: new columns with defaults (empty tag lists = everyone, so no content disappears) and two new tables.
-- The only non-additive step: the Report -> User foreign key is recreated with ON DELETE SET NULL, and Report.reporterId
-- becomes optional, so deleting a user who reported a post keeps the report instead of failing.
-- The team syncs the DB with `prisma db push`; this file is for review, or to run by hand on a Neon branch.

-- DropForeignKey
ALTER TABLE "Report" DROP CONSTRAINT "Report_reporterId_fkey";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "disabledAt" TIMESTAMP(3),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "passwordChangedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Category" ADD COLUMN     "ageGroups" "AgeBand"[] DEFAULT ARRAY[]::"AgeBand"[],
ADD COLUMN     "genders" "Gender"[] DEFAULT ARRAY[]::"Gender"[];

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "genders" "Gender"[] DEFAULT ARRAY[]::"Gender"[];

-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "ageGroups" "AgeBand"[] DEFAULT ARRAY[]::"AgeBand"[],
ADD COLUMN     "genders" "Gender"[] DEFAULT ARRAY[]::"Gender"[];

-- AlterTable
ALTER TABLE "Myth" ADD COLUMN     "ageGroups" "AgeBand"[] DEFAULT ARRAY[]::"AgeBand"[],
ADD COLUMN     "genders" "Gender"[] DEFAULT ARRAY[]::"Gender"[];

-- AlterTable
ALTER TABLE "CommunitySpace" ADD COLUMN     "genders" "Gender"[] DEFAULT ARRAY[]::"Gender"[];

-- AlterTable
ALTER TABLE "Report" ALTER COLUMN "reporterId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "AdminAction" (
    "id" UUID NOT NULL,
    "adminId" UUID,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordReset" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordReset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AdminAction_createdAt_idx" ON "AdminAction"("createdAt");

-- CreateIndex
CREATE INDEX "AdminAction_targetType_targetId_idx" ON "AdminAction"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "AdminAction_adminId_createdAt_idx" ON "AdminAction"("adminId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordReset_tokenHash_key" ON "PasswordReset"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordReset_userId_createdAt_idx" ON "PasswordReset"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminAction" ADD CONSTRAINT "AdminAction_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordReset" ADD CONSTRAINT "PasswordReset_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Report" ADD CONSTRAINT "Report_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Data fix: Course."ageGroups" was created without a default, so older rows may be NULL.
-- NULL would match neither "empty list = everyone" nor any age level, hiding the course from every learner.
UPDATE "Course" SET "ageGroups" = ARRAY[]::"AgeBand"[] WHERE "ageGroups" IS NULL;
