-- Collaboration Phase A (docs/superpowers/specs/2026-11-29-realtime-collaboration-design.md):
-- roles + invites, and papers.version for optimistic locking of shared papers. The new
-- AuditActionType values are not used in this migration, so adding them here is safe.

-- CreateEnum
CREATE TYPE "CollaboratorRole" AS ENUM ('EDITOR', 'COMMENTER', 'VIEWER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditActionType" ADD VALUE 'COLLABORATOR_INVITED';
ALTER TYPE "AuditActionType" ADD VALUE 'COLLABORATOR_JOINED';
ALTER TYPE "AuditActionType" ADD VALUE 'COLLABORATOR_ROLE_CHANGED';
ALTER TYPE "AuditActionType" ADD VALUE 'COLLABORATOR_REMOVED';

-- AlterTable
ALTER TABLE "papers" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "paper_collaborators" (
    "id" UUID NOT NULL,
    "paper_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "CollaboratorRole" NOT NULL,
    "invited_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paper_collaborators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paper_invites" (
    "id" UUID NOT NULL,
    "paper_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "CollaboratorRole" NOT NULL,
    "token_hash" TEXT NOT NULL,
    "invited_by" UUID,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paper_invites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "paper_collaborators_user_id_idx" ON "paper_collaborators"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "paper_collaborators_paper_id_user_id_key" ON "paper_collaborators"("paper_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "paper_invites_token_hash_key" ON "paper_invites"("token_hash");

-- CreateIndex
CREATE INDEX "paper_invites_paper_id_idx" ON "paper_invites"("paper_id");

-- CreateIndex
CREATE INDEX "paper_invites_email_idx" ON "paper_invites"("email");

-- AddForeignKey
ALTER TABLE "paper_collaborators" ADD CONSTRAINT "paper_collaborators_paper_id_fkey" FOREIGN KEY ("paper_id") REFERENCES "papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paper_collaborators" ADD CONSTRAINT "paper_collaborators_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paper_invites" ADD CONSTRAINT "paper_invites_paper_id_fkey" FOREIGN KEY ("paper_id") REFERENCES "papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

