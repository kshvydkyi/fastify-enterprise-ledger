import { z } from "zod";

/** HTTP status code with OpenAPI-friendly bounds (avoids ±MAX_SAFE_INTEGER examples). */
export const httpStatusCodeSchema = z
  .number()
  .int()
  .min(100)
  .max(599);

function createErrorResponseSchema(
  statusCode: number,
  error: string,
  message: string,
) {
  return z.object({
    statusCode: httpStatusCodeSchema.meta({ examples: [statusCode] }),
    error: z.string().meta({ examples: [error] }),
    message: z.string().meta({ examples: [message] }),
  });
}

export const validationErrorResponseSchema = z.object({
  errors: z.array(z.unknown()).meta({
    examples: [
      [
        {
          code: "invalid_type",
          path: ["tenantId"],
          message: "Required",
        },
      ],
    ],
  }),
});

export const errorResponseSchema = createErrorResponseSchema(
  400,
  "Bad Request",
  "Invalid request",
);

export const conflictErrorResponseSchema = createErrorResponseSchema(
  409,
  "Conflict",
  "An identical request is currently being processed. Please retry shortly.",
);

export const internalServerErrorResponseSchema = createErrorResponseSchema(
  500,
  "Error",
  "Internal Server Error",
);
