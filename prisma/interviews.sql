CREATE TABLE "InterviewRoom" ("id" TEXT PRIMARY KEY, "host" TEXT NOT NULL REFERENCES "User"(id), "candidate" TEXT REFERENCES "User"(id), "body" JSONB NOT NULL, "updated" TIMESTAMP(3) NOT NULL);
CREATE INDEX "InterviewRoom_host_idx" ON "InterviewRoom"("host");
CREATE INDEX "InterviewRoom_candidate_idx" ON "InterviewRoom"("candidate");
CREATE TABLE "SavedProblem" ("id" TEXT PRIMARY KEY, "host" TEXT NOT NULL REFERENCES "User"(id), "body" JSONB NOT NULL);
CREATE INDEX "SavedProblem_host_idx" ON "SavedProblem"("host");
