import { z } from "zod";
import {
  conflictErrorResponseSchema,
  internalServerErrorResponseSchema,
  validationErrorResponseSchema,
} from "../../../schemas/http.js";

export const ingestBodySchema = z.object({
  tenantId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  crmUserId: z.string().min(1),
  action: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
  timestamp: z.iso.datetime(),
  schemaVersion: z.number().int().positive().optional().default(1),
});

export const acceptedResponseSchema = z.object({
  success: z.literal(true),
});

export type IngestEventBody = z.infer<typeof ingestBodySchema>;

export const ingestEventRouteSchema = {
  tags: ["events"],
  summary: "Ingest CRM event (buffered)",
  description: "Accepts a CRM ledger event for buffered persistence",
  body: ingestBodySchema,
  response: {
    202: acceptedResponseSchema,
    400: validationErrorResponseSchema,
    409: conflictErrorResponseSchema,
    500: internalServerErrorResponseSchema,
  },
} as const;
