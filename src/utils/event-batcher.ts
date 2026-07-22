import type { Prisma, PrismaClient } from "@prisma/client";
import type { FastifyBaseLogger } from "fastify";

export type LedgerEventInsert = Prisma.EventCreateManyInput;

export interface EventBatcherOptions {
  prisma: PrismaClient;
  maxBatchSize: number;
  timeoutMs: number;
  logger: FastifyBaseLogger;
}

/**
 * In-memory buffer + debounced / size-triggered flush to `event.createMany`.
 * Flushes are serialized on an internal promise chain to avoid overlapping writes.
 */
export class EventBatcher {
  private buffer: LedgerEventInsert[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private flushChain: Promise<void> = Promise.resolve();

  constructor(private readonly opts: EventBatcherOptions) {}

  push(event: LedgerEventInsert): void {
    this.buffer.push(event);
    if (this.buffer.length >= this.opts.maxBatchSize) {
      this.clearTimer();
      this.enqueueFlush();
      return;
    }
    this.resetDebounceTimer();
  }

  /**
   * Waits for queued flushes, clears debounce timer, and persists any remaining rows.
   * Intended for graceful shutdown.
   */
  async flush(): Promise<void> {
    this.clearTimer();
    await this.flushChain;
    await this.flushInternal();
  }

  /** Alias for {@link flush} — drains the in-memory queue on shutdown. */
  async shutdown(): Promise<void> {
    await this.flush();
  }

  private clearTimer(): void {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
  }

  private resetDebounceTimer(): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.enqueueFlush();
    }, this.opts.timeoutMs);
  }

  private enqueueFlush(): void {
    this.flushChain = this.flushChain
      .catch((err: unknown) => {
        this.opts.logger.error({ err }, "event batch flush chain error");
      })
      .then(() => this.flushInternal());
  }

  private async flushInternal(): Promise<void> {
    this.clearTimer();
    if (this.buffer.length === 0) {
      return;
    }
    const batch = this.buffer;
    this.buffer = [];
    try {
      await this.opts.prisma.event.createMany({
        data: batch,
        skipDuplicates: true,
      });
    } catch (err: unknown) {
      this.opts.logger.error({ err, batchSize: batch.length }, "event batch flush failed");
      throw err;
    }
  }
}
