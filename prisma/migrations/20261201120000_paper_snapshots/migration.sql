-- Document history: saved versions of a paper's text files (manual, or auto while editing).

-- CreateTable
CREATE TABLE "paper_snapshots" (
    "id" UUID NOT NULL,
    "paper_id" UUID NOT NULL,
    "author_id" UUID,
    "label" VARCHAR(200),
    "kind" VARCHAR(16) NOT NULL DEFAULT 'manual',
    "files" JSONB NOT NULL,
    "main_file" VARCHAR(512) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paper_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "paper_snapshots_paper_id_created_at_idx" ON "paper_snapshots"("paper_id", "created_at");

-- CreateIndex
CREATE INDEX "paper_snapshots_author_id_idx" ON "paper_snapshots"("author_id");

-- AddForeignKey
ALTER TABLE "paper_snapshots" ADD CONSTRAINT "paper_snapshots_paper_id_fkey" FOREIGN KEY ("paper_id") REFERENCES "papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paper_snapshots" ADD CONSTRAINT "paper_snapshots_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
