-- AI data management, Learning Hub media, YouTube videos and community membership (patrick01.md, section 3).
-- Additive only: new enums, new tables, new nullable columns. No existing data is changed.
-- Made offline with: prisma migrate diff --from-schema-datamodel <previous schema> --to-schema-datamodel prisma/schema.prisma --script

-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('IMAGE', 'AUDIO', 'VIDEO');

-- CreateEnum
CREATE TYPE "AiContentStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "AiSplit" AS ENUM ('TRAIN', 'TEST');

-- CreateEnum
CREATE TYPE "AiDocumentStatus" AS ENUM ('UPLOADED', 'INDEXED', 'FAILED');

-- CreateEnum
CREATE TYPE "AiReviewStatus" AS ENUM ('NEW', 'ADDED_AS_QUESTION', 'ADDED_AS_PHRASING', 'ALREADY_ANSWERED', 'IGNORED');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "youtubeId" TEXT,
ADD COLUMN     "youtubeUrl" TEXT;

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "youtubeId" TEXT,
ADD COLUMN     "youtubeUrl" TEXT;

-- AlterTable
ALTER TABLE "Article" ADD COLUMN     "youtubeId" TEXT,
ADD COLUMN     "youtubeUrl" TEXT;

-- CreateTable
CREATE TABLE "CommunityMembership" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "spaceId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityMembership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "kind" "MediaKind" NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiQuestion" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "questionEn" TEXT NOT NULL,
    "questionRw" TEXT,
    "answerEn" TEXT NOT NULL,
    "answerRw" TEXT,
    "sources" TEXT[],
    "status" "AiContentStatus" NOT NULL DEFAULT 'DRAFT',
    "publishedSnapshot" JSONB,
    "updatedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiPhrasing" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "text" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    "split" "AiSplit" NOT NULL DEFAULT 'TRAIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiPhrasing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiDocument" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "language" "Language" NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "filePublicId" TEXT,
    "sizeBytes" INTEGER,
    "status" "AiDocumentStatus" NOT NULL DEFAULT 'UPLOADED',
    "uploadedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUnanswered" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    "timesAsked" INTEGER NOT NULL DEFAULT 1,
    "firstAsked" DATE NOT NULL,
    "lastAsked" DATE NOT NULL,
    "status" "AiReviewStatus" NOT NULL DEFAULT 'NEW',
    "linkedQuestionId" UUID,
    "reviewerNotes" TEXT,
    "reviewedById" UUID,

    CONSTRAINT "AiUnanswered_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiDataVersion" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "publishedById" UUID,

    CONSTRAINT "AiDataVersion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommunityMembership_spaceId_idx" ON "CommunityMembership"("spaceId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityMembership_userId_spaceId_key" ON "CommunityMembership"("userId", "spaceId");

-- CreateIndex
CREATE INDEX "MediaAsset_createdAt_idx" ON "MediaAsset"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AiQuestion_code_key" ON "AiQuestion"("code");

-- CreateIndex
CREATE INDEX "AiQuestion_status_idx" ON "AiQuestion"("status");

-- CreateIndex
CREATE INDEX "AiQuestion_topic_idx" ON "AiQuestion"("topic");

-- CreateIndex
CREATE INDEX "AiPhrasing_questionId_idx" ON "AiPhrasing"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "AiUnanswered_key_key" ON "AiUnanswered"("key");

-- CreateIndex
CREATE INDEX "AiUnanswered_status_timesAsked_idx" ON "AiUnanswered"("status", "timesAsked");

-- CreateIndex
CREATE INDEX "AiUnanswered_lastAsked_idx" ON "AiUnanswered"("lastAsked");

-- AddForeignKey
ALTER TABLE "CommunityMembership" ADD CONSTRAINT "CommunityMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMembership" ADD CONSTRAINT "CommunityMembership_spaceId_fkey" FOREIGN KEY ("spaceId") REFERENCES "CommunitySpace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiPhrasing" ADD CONSTRAINT "AiPhrasing_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "AiQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiUnanswered" ADD CONSTRAINT "AiUnanswered_linkedQuestionId_fkey" FOREIGN KEY ("linkedQuestionId") REFERENCES "AiQuestion"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- The one AI data version row
INSERT INTO "AiDataVersion" ("id", "version") VALUES (1, 0) ON CONFLICT ("id") DO NOTHING;
