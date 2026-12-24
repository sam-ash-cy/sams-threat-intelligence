ALTER TABLE "bulletins" ADD COLUMN "aliases" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "bulletins" ADD COLUMN "link_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX "bulletins_aliases_idx" ON "bulletins" USING gin ("aliases");--> statement-breakpoint
CREATE INDEX "bulletins_link_key_idx" ON "bulletins" USING btree ("link_key");