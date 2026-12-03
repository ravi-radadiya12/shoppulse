/**
 * Pretty-prints the agent steps of one request for the talk:
 *   npm run logs:demo -- <requestId> [logfile]
 * Reads JSON log lines from the file (default: the development log file) or from stdin when the
 * file is `-`. The request id is the `x-request-id` response header of the chat request.
 */
import { createReadStream, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';

interface StepTool {
  name?: string;
  args?: string;
  ok?: boolean;
  ms?: number;
}

export interface LogLine {
  msg?: string;
  requestId?: string;
  req?: { id?: string };
  userId?: string;
  role?: string;
  conversationId?: string;
  step?: number;
  model?: string;
  inputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  outputTokens?: number;
  durationMs?: number;
  stopReason?: string;
  costUsd?: number;
  tools?: StepTool[];
  tool?: string;
  attempt?: number;
  res?: { statusCode?: number };
  responseTime?: number;
}

export function parseLine(raw: string): LogLine | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'object' && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

export function belongsTo(line: LogLine, requestId: string): boolean {
  return line.requestId === requestId || line.req?.id === requestId;
}

const money = (usd: number | undefined) => (usd === undefined ? '-' : `$${usd.toFixed(5)}`);

/** One block of text for a request, or a one-line "not found" message. */
export function formatRequest(lines: LogLine[], requestId: string): string {
  const mine = lines.filter((l) => belongsTo(l, requestId));
  if (mine.length === 0) return `No log lines found for request ${requestId}.`;

  const first = mine.find((l) => l.userId);
  const header = [
    `Request ${requestId}`,
    first ? `  user ${first.userId} (${first.role}) · conversation ${first.conversationId}` : '',
  ].filter(Boolean);

  const body: string[] = [];
  let totalCost = 0;
  let totalIn = 0;
  let totalOut = 0;
  let steps = 0;
  for (const line of mine) {
    if (line.msg === 'agent step') {
      steps++;
      const input =
        (line.inputTokens ?? 0) + (line.cacheReadTokens ?? 0) + (line.cacheWriteTokens ?? 0);
      totalCost += line.costUsd ?? 0;
      totalIn += input;
      totalOut += line.outputTokens ?? 0;
      body.push(
        `Step ${line.step} · ${line.model} · ${line.durationMs} ms · stop=${line.stopReason}`,
        `  tokens in ${input} (cache read ${line.cacheReadTokens ?? 0}, write ${line.cacheWriteTokens ?? 0}) · out ${line.outputTokens ?? 0} · ${money(line.costUsd)}`,
      );
      for (const t of line.tools ?? []) {
        body.push(`  tool ${t.name} (${t.args ?? ''}) → ${t.ok ? 'ok' : 'ERROR'} in ${t.ms} ms`);
      }
    } else if (line.msg === 'tool failed') {
      body.push(`  ! tool ${line.tool} failed`);
    } else if (line.msg === 'model call failed, retrying' || line.msg === 'model call failed') {
      body.push(`  ! ${line.msg} (attempt ${line.attempt ?? '-'})`);
    } else if (line.msg === 'request completed') {
      body.push(`HTTP ${line.res?.statusCode} in ${Math.round(line.responseTime ?? 0)} ms`);
    }
  }
  const totals = `Total: ${steps} step${steps === 1 ? '' : 's'} · ${totalIn} tokens in · ${totalOut} out · ${money(totalCost)}`;
  return [...header, ...body, totals].join('\n');
}

async function readLines(file: string): Promise<LogLine[]> {
  const input = file === '-' ? process.stdin : createReadStream(file);
  const lines: LogLine[] = [];
  for await (const raw of createInterface({ input })) {
    const parsed = parseLine(raw);
    if (parsed) lines.push(parsed);
  }
  return lines;
}

async function main(): Promise<void> {
  const [requestId, fileArg] = process.argv.slice(2);
  if (!requestId) {
    console.error('Usage: npm run logs:demo -- <requestId> [logfile | -]');
    process.exit(1);
  }
  const { logFilePath } = await import('../logger.js');
  const file = fileArg ?? logFilePath();
  if (!file || (file !== '-' && !existsSync(file))) {
    console.error(
      'No log file found. Start `npm run dev` (it writes backend/storage/logs/app.log) or pass a file.',
    );
    process.exit(1);
  }
  console.log(formatRequest(await readLines(file), requestId));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
