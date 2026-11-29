-- Collaboration Phase C: comments anchored to passages of a shared paper (see the design doc).

-- CreateTable
CREATE TABLE "paper_comments" (
    "id" UUID NOT NULL,
    "paper_id" UUID NOT NULL,
    "author_id" UUID,
    "parent_id" UUID,
    "file_path" VARCHAR(512) NOT NULL,
    "anchor_start" VARCHAR(512),
    "anchor_end" VARCHAR(512),
    "quote" VARCHAR(2000) NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolved_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "paper_comments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "paper_comments_paper_id_created_at_idx" ON "paper_comments"("paper_id", "created_at");

-- CreateIndex
CREATE INDEX "paper_comments_parent_id_idx" ON "paper_comments"("parent_id");

-- CreateIndex
CREATE INDEX "paper_comments_author_id_idx" ON "paper_comments"("author_id");

-- AddForeignKey
ALTER TABLE "paper_comments" ADD CONSTRAINT "paper_comments_paper_id_fkey" FOREIGN KEY ("paper_id") REFERENCES "papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paper_comments" ADD CONSTRAINT "paper_comments_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paper_comments" ADD CONSTRAINT "paper_comments_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "paper_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

