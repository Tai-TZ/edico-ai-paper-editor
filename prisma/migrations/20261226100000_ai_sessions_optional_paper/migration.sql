-- AI used outside a paper, or on a paper deleted since, still counts towards the quota.
-- Only the catalogue changes: no table scan, no rewrite.
ALTER TABLE "ai_sessions" ALTER COLUMN "paper_id" DROP NOT NULL;
