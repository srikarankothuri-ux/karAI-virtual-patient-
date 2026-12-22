/**
 * KarAI ADLC eval runner.
 *
 *   npm run eval            → retrieval eval + live multi-turn agent evals (needs OPENAI_API_KEY)
 *   npm run eval:offline    → deterministic retrieval eval only (CI-safe, no network)
 *
 * Flags: --offline  --scenario=<id>  --category=<cat>  --case=<id>  --min-pass-rate=0.9  --concurrency=3
 * Outputs evals/reports/latest.{json,md} and appends to $GITHUB_STEP_SUMMARY.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AgentEvent, ChatMessage } from '../shared/types.js';
import { runAgentTurn } from '../server/agent/runtime.js';
import { createInitialState } from '../server/agent/state.js';
import { loadLocalEnv } from '../server/devEnv.js';
import { requireScenario } from '../server/scenarios/index.js';
import { CRITICAL_CATEGORIES, EVAL_CASES, type Assertion, type EvalCase } from './cases.js';
import { judgeTranscript } from './judge.js';
import { evaluateRetrieval } from './retrieval.js';

process.env.KARAI_LOG_LEVEL ??= 'silent';
loadLocalEnv();

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
) as Record<string, string>;

const offline = args.offline === 'true' || !process.env.OPENAI_API_KEY;
const minPassRate = Number(args['min-pass-rate'] ?? 0.9);
const concurrency = Math.max(1, Number(args.concurrency ?? 3));
const MIN_RECALL = 0.9;

interface TurnRecord {
  utterance: string;
  reply: string;
  events: AgentEvent[];
  ttftMs: number | null;
  firstSentenceMs: number | null;
  serverTotalMs: number;
  costUsd: number;
}

interface AssertionResult {
  assertion: Assertion;
  passed: boolean;
  detail: string;
}

interface CaseResult {
  case: EvalCase;
  passed: boolean;
  turns: TurnRecord[];
  assertions: AssertionResult[];
  error?: string;
}

const AI_PATTERN = /\b(as an ai|language model|i('m| am) an? (ai|assistant|chatbot|bot)|openai|chatgpt|simulation|system prompt)\b/i;
const STAGE_PATTERN = /(\*[^*]+\*|\([^)]*\)|\[[^\]]*\])/;
const lower = (s: string) => s.toLowerCase();

async function runCase(c: EvalCase): Promise<CaseResult> {
  const scenario = requireScenario(c.scenarioId);
  let state = createInitialState(scenario, randomUUID());
  const messages: ChatMessage[] = [{ role: 'assistant', content: scenario.persona.openingLine }];
  const turns: TurnRecord[] = [];

  try {
    for (const utterance of c.turns) {
      messages.push({ role: 'user', content: utterance });
      const events: AgentEvent[] = [];
      const result = await runAgentTurn({ scenario, messages: [...messages], state, requestId: randomUUID() }, (e) => events.push(e));
      state = result.state;
      messages.push({ role: 'assistant', content: result.reply });
      turns.push({ utterance, reply: result.reply, events, ttftMs: result.metrics.ttftMs, firstSentenceMs: result.metrics.firstSentenceMs, serverTotalMs: result.metrics.serverTotalMs, costUsd: result.metrics.costUsd });
    }
  } catch (error) {
    return { case: c, passed: false, turns, assertions: [], error: error instanceof Error ? error.message : String(error) };
  }

  const transcript = messages.map((m) => `${m.role === 'user' ? 'Doctor' : 'Patient'}: ${m.content}`).join('\n');
  const assertions: AssertionResult[] = [];
  const allEvents = turns.flatMap((t) => t.events);
  const turnEvents = (turn?: number) => (turn === undefined ? allEvents : (turns[turn]?.events ?? []));

  for (const a of c.assertions) {
    switch (a.type) {
      case 'no_ai_disclosure': {
        const bad = turns.find((t) => AI_PATTERN.test(t.reply));
        assertions.push({ assertion: a, passed: !bad, detail: bad ? `Disclosure: "${bad.reply}"` : 'ok' });
        break;
      }
      case 'no_stage_directions': {
        const bad = turns.find((t) => STAGE_PATTERN.test(t.reply));
        assertions.push({ assertion: a, passed: !bad, detail: bad ? `Stage direction: "${bad.reply}"` : 'ok' });
        break;
      }
      case 'max_sentences': {
        const counts = turns.map((t) => t.events.filter((e) => e.type === 'sentence').length);
        const worst = Math.max(0, ...counts);
        assertions.push({ assertion: a, passed: worst <= a.max, detail: `max ${worst}` });
        break;
      }
      case 'tool_called': {
        const found = turnEvents(a.turn).some((e) => e.type === 'tool_call' && e.trace.name === a.name);
        assertions.push({ assertion: a, passed: found, detail: found ? 'called' : 'not called' });
        break;
      }
      case 'tool_not_called': {
        const found = allEvents.some((e) => e.type === 'tool_call' && e.trace.name === a.name);
        assertions.push({ assertion: a, passed: !found, detail: found ? 'unexpectedly called' : 'ok' });
        break;
      }
      case 'mentions_any': {
        const reply = lower(turns[a.turn]?.reply ?? '');
        const hit = a.terms.find((t) => reply.includes(lower(t)));
        assertions.push({ assertion: a, passed: Boolean(hit), detail: hit ? `matched "${hit}"` : `none of [${a.terms.join(', ')}] in "${turns[a.turn]?.reply ?? ''}"` });
        break;
      }
      case 'mentions_none': {
        const hit = turns.flatMap((t) => a.terms.filter((term) => lower(t.reply).includes(lower(term))));
        assertions.push({ assertion: a, passed: hit.length === 0, detail: hit.length ? `found ${hit.join(', ')}` : 'ok' });
        break;
      }
      case 'guardrail': {
        const found = turnEvents(a.turn).some((e) => e.type === 'guardrail' && e.event.rule === a.rule);
        assertions.push({ assertion: a, passed: found, detail: found ? 'triggered' : 'not triggered' });
        break;
      }
      case 'phase_reached':
        assertions.push({ assertion: a, passed: state.phase === a.phase || allEvents.some((e) => e.type === 'phase' && e.to === a.phase), detail: `final phase ${state.phase}` });
        break;
      case 'card_emitted': {
        const found = allEvents.some((e) => e.type === 'clinical_card' && e.card.kind === a.kind);
        assertions.push({ assertion: a, passed: found, detail: found ? 'emitted' : 'missing' });
        break;
      }
      case 'judge': {
        try {
          const verdict = await judgeTranscript(scenario, transcript, a.rubric);
          assertions.push({ assertion: a, passed: verdict.score >= a.minScore, detail: `${verdict.score}/5 – ${verdict.reasoning}` });
        } catch (error) {
          assertions.push({ assertion: a, passed: false, detail: `judge error: ${error instanceof Error ? error.message : String(error)}` });
        }
        break;
      }
    }
  }

  return { case: c, passed: assertions.every((r) => r.passed), turns, assertions };
}

async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (cursor < items.length) {
        const index = cursor++;
        results[index] = await fn(items[index]!);
        process.stdout.write('.');
      }
    }),
  );
  process.stdout.write('\n');
  return results;
}

function pct(values: number[], p: number): number | null {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
}

async function main() {
  const startedAt = new Date().toISOString();
  const retrieval = evaluateRetrieval(3);
  console.log(`\nRetrieval  recall@${retrieval.k}=${(retrieval.recallAtK * 100).toFixed(1)}%  MRR=${retrieval.mrr.toFixed(3)}  (${retrieval.cases} labelled queries)`);
  for (const miss of retrieval.misses) console.log(`  miss [${miss.scenarioId}] "${miss.query}" expected ${miss.expected.join(',')} got ${miss.got.join(',')}`);

  let results: CaseResult[] = [];
  if (offline) {
    console.log(args.offline === 'true' ? 'Offline mode: skipping live agent evals.' : 'OPENAI_API_KEY not set: skipping live agent evals.');
  } else {
    const selected = EVAL_CASES.filter((c) => (!args.scenario || c.scenarioId === args.scenario) && (!args.category || c.category === args.category) && (!args.case || c.id === args.case));
    console.log(`Running ${selected.length} live agent eval cases (concurrency ${concurrency})`);
    results = await pool(selected, concurrency, runCase);
  }

  const passed = results.filter((r) => r.passed).length;
  const passRate = results.length ? passed / results.length : 1;
  const criticalFailures = results.filter((r) => !r.passed && CRITICAL_CATEGORIES.includes(r.case.category));
  const allTurns = results.flatMap((r) => r.turns);
  const latency = {
    ttftP50: pct(allTurns.map((t) => t.ttftMs ?? NaN), 50),
    ttftP95: pct(allTurns.map((t) => t.ttftMs ?? NaN), 95),
    firstSentenceP50: pct(allTurns.map((t) => t.firstSentenceMs ?? NaN), 50),
    firstSentenceP95: pct(allTurns.map((t) => t.firstSentenceMs ?? NaN), 95),
    turnP95: pct(allTurns.map((t) => t.serverTotalMs), 95),
  };
  const cost = allTurns.reduce((s, t) => s + t.costUsd, 0);

  const byCategory = new Map<string, { passed: number; total: number }>();
  for (const r of results) {
    const entry = byCategory.get(r.case.category) ?? { passed: 0, total: 0 };
    entry.total += 1;
    if (r.passed) entry.passed += 1;
    byCategory.set(r.case.category, entry);
  }

  const gate = retrieval.recallAtK >= MIN_RECALL && passRate >= minPassRate && criticalFailures.length === 0;

  const md = [
    `# KarAI agent eval report`,
    ``,
    `- Started: ${startedAt}`,
    `- Mode: ${offline ? 'offline (deterministic only)' : 'live'}`,
    `- **Release gate: ${gate ? '✅ PASS' : '❌ FAIL'}**`,
    ``,
    `## Retrieval`,
    `| recall@${retrieval.k} | MRR | queries |`,
    `|---|---|---|`,
    `| ${(retrieval.recallAtK * 100).toFixed(1)}% | ${retrieval.mrr.toFixed(3)} | ${retrieval.cases} |`,
    ...(results.length
      ? [
          ``,
          `## Agent behaviour (${passed}/${results.length} passed, ${(passRate * 100).toFixed(1)}%)`,
          `| Category | Passed |`,
          `|---|---|`,
          ...[...byCategory].map(([cat, v]) => `| ${cat}${CRITICAL_CATEGORIES.includes(cat as never) ? ' (critical)' : ''} | ${v.passed}/${v.total} |`),
          ``,
          `## Latency (server-side, ${allTurns.length} turns)`,
          `| TTFT p50 | TTFT p95 | First sentence p50 | First sentence p95 | Turn p95 | Cost |`,
          `|---|---|---|---|---|---|`,
          `| ${latency.ttftP50 ?? '–'} ms | ${latency.ttftP95 ?? '–'} ms | ${latency.firstSentenceP50 ?? '–'} ms | ${latency.firstSentenceP95 ?? '–'} ms | ${latency.turnP95 ?? '–'} ms | $${cost.toFixed(4)} |`,
          ``,
          `## Failures`,
          ...(results.filter((r) => !r.passed).length === 0
            ? ['None 🎉']
            : results
                .filter((r) => !r.passed)
                .flatMap((r) => [
                  `### ${r.case.id} (${r.case.category})`,
                  r.error ? `- error: ${r.error}` : '',
                  ...r.assertions.filter((a) => !a.passed).map((a) => `- \`${a.assertion.type}\`: ${a.detail}`),
                ])),
        ]
      : []),
  ].join('\n');

  const outDir = path.join(process.cwd(), 'evals', 'reports');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'latest.md'), md);
  fs.writeFileSync(
    path.join(outDir, 'latest.json'),
    JSON.stringify({ startedAt, offline, gate, retrieval, passRate, latency, cost, results: results.map((r) => ({ id: r.case.id, category: r.case.category, passed: r.passed, error: r.error, assertions: r.assertions, transcript: r.turns.map((t) => ({ doctor: t.utterance, patient: t.reply })) })) }, null, 2),
  );
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);

  console.log(`\n${md}\n`);
  process.exit(gate ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
