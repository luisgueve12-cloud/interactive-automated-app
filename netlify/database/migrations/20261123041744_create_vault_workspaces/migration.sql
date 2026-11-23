CREATE TABLE "vault_workspaces" (
	"owner_id" text PRIMARY KEY,
	"revision" integer NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
