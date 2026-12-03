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
  /** Placeholder; tuned in S13. */
  knowledgeMinScore: 0.3,
  chatRequestsPerMinutePerUser: 15,
  concurrentChatsPerUser: 2,
  maxReportRows: 500,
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
