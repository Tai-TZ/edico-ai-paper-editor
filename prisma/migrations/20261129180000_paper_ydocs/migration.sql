-- Collaboration Phase B: persisted Yjs state per shared paper (see the design doc).

-- CreateTable
CREATE TABLE "paper_ydocs" (
    "paper_id" UUID NOT NULL,
    "state" BYTEA NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "paper_ydocs_pkey" PRIMARY KEY ("paper_id")
);

-- AddForeignKey
ALTER TABLE "paper_ydocs" ADD CONSTRAINT "paper_ydocs_paper_id_fkey" FOREIGN KEY ("paper_id") REFERENCES "papers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

