/**
 * aidlc.ts - the pi hook adapter for AI-DLC.
 *
 * AI-DLC ships as one harness-neutral engine (`aidlc engine ...`) plus a thin
 * per-host shim that translates the host's lifecycle events into the
 * Claude-Code-shaped hook payloads the core hooks parse. This file is that shim
 * for pi. It is the pi analogue of `.opencode/plugin/aidlc-opencode-adapter.ts`.
 *
 *   pi moment                        -> core hook (Claude event it mirrors)
 *   ---------------------------------------------------------------------------
 *   session_start                    -> session-start        (SessionStart)
 *   input (a human turn)             -> record-human-turn    (UserPromptSubmit)
 *   tool_call                        -> state-transition-guard, plan-approval-guard,
 *                                       review-freeze, reviewer-scope (PreToolUse, exit 2 = block)
 *   tool_call on subagent            -> deliver-stage-rules  (PreToolUse, rewrites the brief)
 *   tool_result write|edit           -> write-audit-log + run-sensors (PostToolUse)
 *   tool_result bash                 -> rebuild-stage-graph  (PostToolUse Bash)
 *   tool_result subagent             -> log-subagent         (SubagentStop)
 *   agent_before_settle              -> continue-workflow    (Stop: {"decision":"block"})
 *   session_before_compact           -> validate-state       (PreCompact)
 *   session_shutdown                 -> session-end          (SessionEnd)
 *
 * Every hook runs `aidlc engine hook <name> --project-dir <cwd>` with the
 * Claude-shaped JSON on stdin, exactly as the opencode adapter does. Hooks fail
 * open: a missing binary, a timeout, or a crash never blocks the person's work.
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

/** The engine directory AI-DLC was configured into for this project. */
const HARNESS_DIR = ".aidlc";
/**
 * The harness the engine knows the tree as. `aidlc engine hook <name>` resolves
 * its hook table by harness name, and the binary only accepts the harness names
 * it ships; pi is projected onto the opencode surface, which is the closest
 * match (plugin-style hook seam, no option cap, no directive byte cap).
 * See docs/aidlc-pi-harness.md for why this is a data value and not a lie.
 */
const HARNESS_NAME = "opencode";

/** pi tool name -> Claude tool name, the vocabulary the core hooks match on. */
const TOOL_NAMES: Record<string, string> = {
  bash: "Bash",
  shell: "Bash",
  read: "Read",
  write: "Write",
  edit: "Edit",
  patch: "Edit",
  apply_patch: "Edit",
  grep: "Grep",
  find: "Glob",
  ls: "Glob",
  subagent: "Task",
  task: "Task",
};

const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit"]);
const DISPATCH_TOOLS = new Set(["Task", "Agent", "SpawnAgent", "Subagent"]);

type HookResult = { stdout: string; stderr: string; code: number };

function configured(dir: string): boolean {
  return existsSync(join(dir, HARNESS_DIR, "tools", "data", "harness.json"));
}

function runHook(
  name: string,
  input: Record<string, unknown>,
  cwd: string,
  timeoutMs = 30_000,
): Promise<HookResult> {
  return new Promise((resolve) => {
    let settled = false;
    const done = (result: HookResult) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    let child;
    try {
      child = spawn("aidlc", ["engine", "hook", name, "--project-dir", cwd], {
        cwd,
        stdio: ["pipe", "pipe", "pipe"],
        env: {
          ...process.env,
          AIDLC_PROJECT_DIR: cwd,
          CLAUDE_PROJECT_DIR: cwd,
          AIDLC_HARNESS_DIR: HARNESS_DIR,
          AIDLC_HARNESS_NAME: HARNESS_NAME,
        },
      });
    } catch {
      done({ stdout: "", stderr: "", code: 0 });
      return;
    }
    const timer = setTimeout(() => {
      try {
        child?.kill("SIGKILL");
      } catch {
        /* ignore */
      }
      done({ stdout: "", stderr: "", code: 0 }); // fail open
    }, timeoutMs);
    let out = "";
    let err = "";
    child.stdout.on("data", (d: Buffer) => {
      out += d.toString();
    });
    child.stderr.on("data", (d: Buffer) => {
      err += d.toString();
    });
    child.on("error", () => {
      clearTimeout(timer);
      done({ stdout: "", stderr: "", code: 0 }); // fail open
    });
    child.on("close", (code: number | null) => {
      clearTimeout(timer);
      done({ stdout: out, stderr: err, code: code ?? 0 });
    });
    child.stdin.on("error", () => {
      /* a hook that exits before reading breaks the pipe; "close" still answers */
    });
    child.stdin.write(JSON.stringify(input));
    child.stdin.end();
  });
}

/** Claude-shaped tool_input from pi's tool input. */
function toolInput(toolName: string, input: Record<string, unknown>): Record<string, unknown> {
  const mapped = TOOL_NAMES[toolName] ?? toolName;
  switch (mapped) {
    case "Write":
      return { file_path: input.path, content: input.content };
    case "Edit":
      return {
        file_path: input.path,
        old_string: input.old_string ?? input.oldText,
        new_string: input.new_string ?? input.newText,
      };
    case "Read":
      return { file_path: input.path };
    case "Bash":
      return { command: input.command, description: input.description };
    case "Task":
      // pi's subagent tool is { agent, task }; the core hooks read `agent` for
      // the persona and `task` for the brief.
      return { ...input, subagent_type: input.agent, prompt: input.task };
    default:
      return input;
  }
}

function sessionId(ctx: { sessionManager?: { getSessionId?: () => string } }): string {
  try {
    return ctx.sessionManager?.getSessionId?.() ?? `pi-${process.pid}`;
  } catch {
    return `pi-${process.pid}`;
  }
}

export default function aidlcExtension(pi: ExtensionAPI) {
  let continuations = 0;
  let lastHumanAt = 0;

  // --- session lifecycle ---------------------------------------------------
  pi.on("session_start", async (event, ctx) => {
    // Never write to process.env here: pi's bash tool inherits this process's
    // environment, so a mutated AIDLC_PROJECT_DIR would silently retarget every
    // `aidlc` command the agent runs in the session.
    const cwd = ctx.cwd;
    if (!configured(cwd)) return;
    await runHook(
      "session-start",
      {
        session_id: sessionId(ctx),
        cwd,
        hook_event_name: "SessionStart",
        source: event.reason === "startup" ? "startup" : "resume",
      },
      cwd,
    );
  });

  pi.on("session_shutdown", async (_event, ctx) => {
    if (!configured(ctx.cwd)) return;
    await runHook(
      "session-end",
      { session_id: sessionId(ctx), cwd: ctx.cwd, hook_event_name: "SessionEnd", reason: "other" },
      ctx.cwd,
      5_000,
    );
  });

  pi.on("session_before_compact", async (_event, ctx) => {
    if (!configured(ctx.cwd)) return;
    await runHook(
      "validate-state",
      { session_id: sessionId(ctx), cwd: ctx.cwd, hook_event_name: "PreCompact", trigger: "auto" },
      ctx.cwd,
      10_000,
    );
  });

  // --- the human turn ------------------------------------------------------
  // The human-turn hook is what mints presence: AI-DLC's presence guard refuses
  // to run when no hook has seen the person's message. A message pi itself
  // injects (`source === "extension"`) is not a human turn and mints nothing.
  pi.on("input", async (event, ctx) => {
    if (event.source === "extension") return { action: "continue" as const };
    // A real human turn resets the continue-loop budget.
    lastHumanAt = Date.now();
    continuations = 0;
    if (!configured(ctx.cwd)) return { action: "continue" as const };
    await runHook(
      "record-human-turn",
      {
        session_id: sessionId(ctx),
        cwd: ctx.cwd,
        hook_event_name: "UserPromptSubmit",
        prompt: event.text,
      },
      ctx.cwd,
      15_000,
    );
    return { action: "continue" as const };
  });

  // --- tool guards (PreToolUse) -------------------------------------------
  pi.on("tool_call", async (event, ctx) => {
    const cwd = ctx.cwd;
    if (!configured(cwd)) return undefined;
    const mapped = TOOL_NAMES[event.toolName] ?? event.toolName;
    const input = event.input as Record<string, unknown>;

    // deliver-stage-rules rewrites a subagent's brief so the delegated persona
    // gets the stage rules inline. It answers {"hookSpecificOutput":{...,"updatedInput":{...}}}.
    if (DISPATCH_TOOLS.has(mapped)) {
      const dispatched = await runHook(
        "deliver-stage-rules",
        {
          session_id: sessionId(ctx),
          cwd,
          hook_event_name: "PreToolUse",
          tool_name: mapped,
          tool_input: toolInput(event.toolName, input),
        },
        cwd,
        60_000,
      );
      const rewritten = updatedPrompt(dispatched.stdout);
      if (rewritten !== null) input.task = rewritten;
    }

    const payload = {
      session_id: sessionId(ctx),
      cwd,
      hook_event_name: "PreToolUse",
      tool_name: mapped,
      tool_input: toolInput(event.toolName, input),
    };

    for (const guard of [
      "state-transition-guard",
      "plan-approval-guard",
      "review-freeze",
      "reviewer-scope",
    ]) {
      const result = await runHook(guard, payload, cwd, 20_000);
      // The guards answer exit 2 + a reason on stderr: the call must be refused.
      if (result.code === 2) {
        const reason = result.stderr.trim() || result.stdout.trim() || "Refused by AI-DLC.";
        return { block: true, reason };
      }
    }
    return undefined;
  });

  // --- post-tool bookkeeping ----------------------------------------------
  pi.on("tool_result", async (event, ctx) => {
    const cwd = ctx.cwd;
    if (!configured(cwd)) return undefined;
    const mapped = TOOL_NAMES[event.toolName] ?? event.toolName;
    const base = {
      session_id: sessionId(ctx),
      cwd,
      tool_name: mapped,
      tool_input: toolInput(event.toolName, event.input as Record<string, unknown>),
    };

    if (DISPATCH_TOOLS.has(mapped)) {
      await runHook(
        "log-subagent",
        {
          ...base,
          hook_event_name: "SubagentStop",
          agent_type: (event.input as Record<string, unknown>).agent,
          tool_response: { content: event.content },
        },
        cwd,
        15_000,
      );
      return undefined;
    }

    if (WRITE_TOOLS.has(mapped)) {
      const response = { tool_response: { ...(base.tool_input ?? {}), is_error: event.isError } };
      await runHook(
        "write-audit-log",
        { ...base, ...response, hook_event_name: "PostToolUse" },
        cwd,
        15_000,
      );
      await runHook(
        "run-sensors",
        { ...base, ...response, hook_event_name: "PostToolUse" },
        cwd,
        60_000,
      );
      return undefined;
    }

    if (mapped === "Bash") {
      await runHook("rebuild-stage-graph", { ...base, hook_event_name: "PostToolUse" }, cwd, 30_000);
    }
    return undefined;
  });

  // --- the continue loop (Stop) -------------------------------------------
  // agent_before_settle is pi's last actionable boundary and can request exactly
  // one continuation, which is the Stop hook's control channel: the engine
  // answers {"decision":"block","reason":...} to re-engage the loop. Its own
  // no-progress ceiling bounds the loop; this shim only relays.
  pi.on("agent_before_settle", async (event, ctx) => {
    const cwd = ctx.cwd;
    if (!configured(cwd)) return undefined;
    if ((event as { aborted?: boolean }).aborted) return undefined;
    // Hard stop after a long unattended chain so a wedged state cannot spin.
    if (continuations > 24) return undefined;
    const result = await runHook(
      "continue-workflow",
      {
        session_id: sessionId(ctx),
        cwd,
        hook_event_name: "Stop",
        stop_hook_active: continuations > 0 && lastHumanAt === 0,
      },
      cwd,
      60_000,
    );
    const reason = blockReason(result.stdout);
    if (reason === null) return undefined;
    continuations += 1;
    return {
      entries: [
        ...event.entries,
        {
          type: "custom_message" as const,
          customType: "aidlc-continue",
          content: reason,
          display: false,
        },
      ],
      continue: true,
    };
  });
}

/** Read a Stop hook's {"decision":"block","reason":...} answer. */
function blockReason(stdout: string): string | null {
  const text = stdout.trim();
  if (text === "") return null;
  try {
    const parsed = JSON.parse(text) as { decision?: unknown; reason?: unknown };
    if (parsed.decision !== "block") return null;
    return typeof parsed.reason === "string" && parsed.reason !== ""
      ? parsed.reason
      : "AI-DLC asked to continue.";
  } catch {
    return null;
  }
}

/** Read deliver-stage-rules' rewritten brief out of its updatedInput. */
function updatedPrompt(stdout: string): string | null {
  const text = stdout.trim();
  if (text === "") return null;
  try {
    const parsed = JSON.parse(text) as {
      hookSpecificOutput?: { updatedInput?: Record<string, unknown> };
      updatedInput?: Record<string, unknown>;
    };
    const input = parsed.hookSpecificOutput?.updatedInput ?? parsed.updatedInput;
    if (!input) return null;
    for (const field of ["prompt", "task", "message", "description"]) {
      const value = input[field];
      if (typeof value === "string" && value !== "") return value;
    }
    return null;
  } catch {
    return null;
  }
}
