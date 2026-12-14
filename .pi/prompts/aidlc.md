---
description: AI-DLC — start, resume, or manage an AI-driven development lifecycle
argument-hint: "[description | --status | --doctor | --stage <slug> | --phase <name> | --scope <name>]"
---
You are about to run AI-DLC (AI-Driven Development Life Cycle) on this project.

First read `.aidlc/skills/aidlc/SKILL.md` and treat it as your operating
instructions for the whole invocation: it defines the forwarding loop (ask
`aidlc engine orchestrate next` what to do, do that one thing, report it, repeat
while the directive permits), the question and approval-gate rituals, and how to
talk to the person. It is authoritative; this template only starts it.

Then run `aidlc engine orchestrate next $ARGUMENTS` verbatim — pass the
arguments below through unparsed and unquoted, because the engine resolves
flags, scope, and freeform text itself. When there are no arguments, run bare
`aidlc engine orchestrate next`, which resumes the open workflow or offers a
plan for new work. Run it through the `bash` tool and read the directive from
the tool result; never pipe or redirect the engine's output.

The person's request follows:

${@:-}
