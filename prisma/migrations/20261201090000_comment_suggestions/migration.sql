-- Suggested edits in comments: the text a reviewer proposes for the commented passage. Nullable
-- with no default, so adding it does not rewrite the table.

-- AlterTable
ALTER TABLE "paper_comments" ADD COLUMN "suggestion" TEXT;
