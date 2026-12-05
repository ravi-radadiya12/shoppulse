/** Every limit in one place (plan §9.5 plus REST, report and result-store values). */
export const LIMITS = Object.freeze({
  maxAgentSteps: 6,
  maxOutputTokens: 1024,
  toolTimeoutMs: 8_000,
  requestTimeoutMs: 60_000,
  maxMessageChars: 1000,
  historyMessages: 12,
  maxRowsToModel: 50,
  maxTableArtifactRows: 100,
  maxRangeDays: 366,
  knowledgeTopK: 8,
  knowledgeDefaultTopK: 4,
  /**
   * Cosine similarity floor for search results. Tuned in S13 with voyage-4: the best chunk for the
   * 8 retrieval questions scores 0.53 to 0.73, off-topic questions score about 0.20 to 0.23.
   */
  knowledgeMinScore: 0.35,
  /** Chunker (plan §11.2): token estimate is chars / 4. */
  ragChunkMaxTokens: 350,
  ragChunkOverlapTokens: 50,
  ragChunkMinTokens: 40,
  ragCharsPerToken: 4,
  /** Voyage embedding calls. Documents: up to 1,000 texts per request; 64 keeps requests small. */
  embedBatchSize: 64,
  embedDocTimeoutMs: 30_000,
  embedDocMaxAttempts: 4,
  /** Queries run inside a tool call (toolTimeoutMs = 8s), so they get a short budget. */
  embedQueryTimeoutMs: 3_000,
  embedQueryMaxAttempts: 2,
  embedRetryBaseDelayMs: 500,
  queryCacheMaxEntries: 500,
  /** Voyage voyage-4 price per million tokens (USD), checked 2026-12-03; free allowance applies. */
  voyagePricePerMillionTokensUsd: 0.06,
  chatRequestsPerMinutePerUser: 15,
  concurrentChatsPerUser: 2,
  /** Daily quotas (in-memory, per process, IST day). Cost is the estimate from agent/pricing.ts. */
  chatMessagesPerDayPerUser: 200,
  chatCostUsdPerDayPerUser: 0.5,
  chatCostUsdPerDayGlobal: 5,
  /** A warning is logged once a day when global spend reaches this share of the budget. */
  globalBudgetAlertShare: 0.8,
  /** Repeat offenders: this many blocked messages in an hour starts a cooldown. */
  maxBlockedPerHour: 5,
  blockCooldownMinutes: 15,
  /** UC6 dashboard summary: one short model call, cached per role and range. */
  summaryMaxTokens: 400,
  summaryMaxAttempts: 2,
  summaryTimeoutMs: 30_000,
  summaryCacheTtlMs: 10 * 60 * 1000,
  summaryCacheMaxEntries: 50,
  /** UC7 support reply drafter: the customer message cap (also in shared) and one model call. */
  supportMessageMaxChars: 2000,
  supportMaxTokens: 600,
  supportTopK: 4,
  supportTimeoutMs: 30_000,
  /** UC8 product description drafter: two drafts of at most 80 words from one model call. */
  descriptionDrafts: 2,
  descriptionMaxWords: 80,
  descriptionMaxTokens: 500,
  descriptionTimeoutMs: 30_000,
  maxReportRows: 500,
  /** Chromium render budget for one PDF (plan §12.5) and the soft target the tests check. */
  reportPdfTimeoutMs: 15_000,
  reportPdfTargetMs: 5_000,
  /** The report tool fetches data and renders, so it gets more than the 8s of other tools. */
  reportToolTimeoutMs: 20_000,
  reportCleanupIntervalMs: 60 * 60 * 1000,
  reportTopRows: 10,
  reportLowStockRows: 100,
  reportCoverThresholdDays: 14,
  reportTitleMaxChars: 100,
  restRequestsPerMinutePerIp: 100,
  loginRequestsPerMinutePerIp: 10,
  jwtExpiresInSeconds: 8 * 60 * 60,
  reportExpiryHours: 24,
  resultTtlHours: 2,
  modelPreviewRows: 20,
  compactSummaryRows: 10,
  maxPageSize: 100,
});

export type Limits = typeof LIMITS;
