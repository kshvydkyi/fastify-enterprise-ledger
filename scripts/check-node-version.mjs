#!/usr/bin/env node
/**
 * Fail fast unless the active Node.js runtime matches the repo pin (see .nvmrc / package.json engines).
 */
const REQUIRED = "24.11.1";
const current = process.version.replace(/^v/, "");
if (current !== REQUIRED) {
  console.error(
    `[fastify-enterprise-ledger] Node.js v${REQUIRED} required. Current: ${process.version}. Use: source scripts/use-node-24.sh (from repo root) or nvm / fnm / Volta per README.`,
  );
  process.exit(1);
}
