-- Uploaded images get rows of their own instead of sitting in papers.metadata, where every save of the
-- text read and rewrote them. Only the table is added here: a paper's images move the next time its
-- metadata is written (src/services/paper_assets.py). So nothing is locked for long, and a server still
-- running the previous version keeps working; it only does not show the images this one has moved.
--
-- Going back to that version: it reads papers.metadata.assets only. Stop the servers of this version,
-- which would move the images again, put the images back, then start the previous one.
--   WITH moved AS (DELETE FROM paper_assets RETURNING *),
--   lists AS (
--     SELECT paper_id, jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
--       'name', name, 'mimeType', mime_type, 'dataUrl', data_url)) ORDER BY position) AS images
--     FROM moved GROUP BY paper_id
--   )
--   UPDATE papers
--   SET metadata = jsonb_set(metadata, '{assets}', images || COALESCE(metadata -> 'assets', '[]'))
--   FROM lists WHERE lists.paper_id = papers.id;

-- CreateTable
CREATE TABLE "paper_assets" (
    "id" UUID NOT NULL,
    "paper_id" UUID NOT NULL,
    "name" VARCHAR(512) NOT NULL,
    "mime_type" TEXT,
    "data_url" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paper_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "paper_assets_paper_id_name_key" ON "paper_assets"("paper_id", "name");

-- AddForeignKey
ALTER TABLE "paper_assets" ADD CONSTRAINT "paper_assets_paper_id_fkey" FOREIGN KEY ("paper_id") REFERENCES "papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
