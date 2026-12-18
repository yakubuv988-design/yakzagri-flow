#!/usr/bin/env node
/**
 * Validates the canonical Soroban event schema at
 * `schemas/events/amana_escrow.events.json`.
 *
 * Ensures structural integrity: schemaVersion, contract name, non-empty
 * events array, unique event names, non-empty topic arrays, and valid
 * field definitions.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../..");
const EVENTS_SCHEMA_PATH = path.join(
  REPO_ROOT,
  "schemas",
  "events",
  "amana_escrow.events.json",
);

const errors = [];

function fail(message) {
  errors.push(message);
}

if (!fs.existsSync(EVENTS_SCHEMA_PATH)) {
  console.error(`Missing event schema file: ${EVENTS_SCHEMA_PATH}`);
  process.exit(1);
}

let schema;
try {
  schema = JSON.parse(fs.readFileSync(EVENTS_SCHEMA_PATH, "utf8"));
} catch (err) {
  console.error(`Failed to parse ${EVENTS_SCHEMA_PATH}: ${err.message}`);
  process.exit(1);
}

if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
  fail("Root schema must be a JSON object.");
}

if (typeof schema.schemaVersion !== "number" || schema.schemaVersion < 1) {
  fail("`schemaVersion` must be a positive number.");
}

if (typeof schema.contract !== "string" || schema.contract.trim().length === 0) {
  fail("`contract` must be a non-empty string.");
}

if (!Array.isArray(schema.events) || schema.events.length === 0) {
  fail("`events` must be a non-empty array.");
} else {
  const seenNames = new Set();
  for (const [idx, evt] of schema.events.entries()) {
    const label = `events[${idx}]`;
    if (typeof evt !== "object" || evt === null) {
      fail(`${label} must be an object.`);
      continue;
    }
    if (typeof evt.name !== "string" || evt.name.trim().length === 0) {
      fail(`${label}.name must be a non-empty string.`);
    } else if (seenNames.has(evt.name)) {
      fail(`Duplicate event name: ${evt.name}`);
    } else {
      seenNames.add(evt.name);
    }

    if (typeof evt.rustStruct !== "string" || evt.rustStruct.trim().length === 0) {
      fail(`${label}.rustStruct must be a non-empty string.`);
    }

    if (
      !Array.isArray(evt.topics) ||
      evt.topics.length === 0 ||
      evt.topics.some((t) => typeof t !== "string" || t.trim().length === 0)
    ) {
      fail(`${label}.topics must be a non-empty array of non-empty strings.`);
    }

    if (!Array.isArray(evt.fields)) {
      fail(`${label}.fields must be an array.`);
    } else {
      for (const [fIdx, field] of evt.fields.entries()) {
        if (
          typeof field !== "object" ||
          field === null ||
          typeof field.name !== "string" ||
          field.name.trim().length === 0 ||
          typeof field.type !== "string" ||
          field.type.trim().length === 0
        ) {
          fail(`${label}.fields[${fIdx}] must have non-empty string name and type.`);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error("Schema validation failed:");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Validated ${schema.events.length} events in schemas/events/amana_escrow.events.json (v${schema.schemaVersion}).`,
);
