/** Writes one JSON Schema per workspace data file into schema/, for people and tools that do not read TypeScript. */
import { mkdirSync, writeFileSync } from "node:fs";
import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { Config, Event, MediaItem, Picks, Trip } from "../shared/schema";

const files: Record<string, z.ZodTypeAny> = {
  "reel.config": Config,
  events: z.array(Event.extend({ id: z.string().optional() })),
  trips: z.array(Trip),
  media: z.array(MediaItem),
  picks: Picks,
};

mkdirSync("schema", { recursive: true });
for (const [name, schema] of Object.entries(files)) {
  writeFileSync(`schema/${name}.schema.json`, JSON.stringify(zodToJsonSchema(schema, name), null, 2) + "\n");
}
console.log(`Wrote ${Object.keys(files).length} schemas to schema/`);
