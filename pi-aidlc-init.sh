#!/usr/bin/env bash
# pi-aidlc-init — put AI-DLC on pi into a project folder.
#
#   tools/pi-aidlc-init.sh <project-folder>
#   tools/pi-aidlc-init.sh <project-folder> --from /path/to/repo-with-.pi
#
# What it does, in order:
#   1. git init (if needed) and `aidlc config --harness opencode --yes`, which
#      materialises the engine tree in .aidlc/ and the record tree in aidlc/.
#      AI-DLC has no `--harness pi`: the opencode projection is the closest
#      shipped surface, and the pi shim in .pi/ stands on it.
#   2. copies pi's four host surfaces from this repo's .pi/: settings.json,
#      prompts/aidlc.md, extensions/aidlc.ts.
#   3. regenerates .pi/agents/*.md from the project's own .aidlc/agents/*.md,
#      so the personas always match the engine release that was just installed.
#   4. appends pi's section to AGENTS.md OUTSIDE AI-DLC's managed block, so
#      `aidlc config` can refresh the block without a conflict.
#
# Idempotent: run it again to refresh after `aidlc update`.
set -euo pipefail

die() { printf 'pi-aidlc-init: %s\n' "$*" >&2; exit 1; }
note() { printf '  %s\n' "$*"; }

TARGET=""
FROM=""
while [ $# -gt 0 ]; do
  case "$1" in
    -h|--help) sed -n '2,22p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    --from) FROM="${2:?--from needs a folder}"; shift 2 ;;
    -*) die "unknown option $1" ;;
    *) TARGET="$1"; shift ;;
  esac
done

[ -n "$TARGET" ] || die "usage: $(basename "$0") <project-folder> [--from <repo-with-.pi>]"
command -v aidlc >/dev/null 2>&1 || die "aidlc is not on PATH. Install it from https://github.com/awslabs/aidlc-workflows/releases and re-run."
command -v python3 >/dev/null 2>&1 || die "python3 is needed to convert the AI-DLC personas into pi subagents."

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
[ -n "$FROM" ] || FROM=$(cd "$HERE/.." && pwd)
TEMPLATE="$FROM/.pi"
[ -f "$TEMPLATE/extensions/aidlc.ts" ] || die "no pi template at $TEMPLATE (expected .pi/extensions/aidlc.ts). Use --from <repo-with-.pi>."
[ -f "$TEMPLATE/prompts/aidlc.md" ] || die "no pi template at $TEMPLATE (expected .pi/prompts/aidlc.md)."

mkdir -p "$TARGET"
TARGET=$(cd "$TARGET" && pwd)
printf 'AI-DLC on pi → %s\n' "$TARGET"

# 1. engine tree ------------------------------------------------------------
if [ ! -d "$TARGET/.git" ]; then
  git -C "$TARGET" init -q
  note "git repository created"
fi

# AIDLC_PROJECT_DIR in the environment outranks cwd, so a shell that already has
# it (one started from inside a project) would configure THAT folder instead.
unset_aidlc_env() { env -u AIDLC_PROJECT_DIR -u CLAUDE_PROJECT_DIR "$@"; }

if [ -f "$TARGET/.aidlc/tools/data/harness.json" ]; then
  note "engine tree already present (.aidlc/) — left as it is"
else
  ( cd "$TARGET" && unset_aidlc_env aidlc config --harness opencode --yes >/dev/null )
  [ -f "$TARGET/.aidlc/tools/data/harness.json" ] \
    || die "aidlc config did not write an engine tree into $TARGET (check AIDLC_PROJECT_DIR in this shell)"
  note "engine tree installed (.aidlc/, aidlc/, AGENTS.md, .gitignore)"
fi

# 2. pi surfaces ------------------------------------------------------------
mkdir -p "$TARGET/.pi/prompts" "$TARGET/.pi/extensions" "$TARGET/.pi/agents"
cp "$TEMPLATE/settings.json" "$TARGET/.pi/settings.json"
cp "$TEMPLATE/prompts/aidlc.md" "$TARGET/.pi/prompts/aidlc.md"
cp "$TEMPLATE/extensions/aidlc.ts" "$TARGET/.pi/extensions/aidlc.ts"
note "installed .pi/settings.json, .pi/prompts/aidlc.md, .pi/extensions/aidlc.ts"

# 3. personas ---------------------------------------------------------------
python3 - "$TARGET" <<'PY'
import pathlib, re, sys

target = pathlib.Path(sys.argv[1])
src = target / ".aidlc" / "agents"
dst = target / ".pi" / "agents"
TOOLS = "read, write, edit, bash, grep, find, ls"

def description(fm: str) -> str:
    m = re.search(r"^description:\s*(>?)\s*\n?((?:  .*\n)+|.*\n)", fm, re.M)
    if not m:
        return ""
    return " ".join(line.strip() for line in m.group(2).splitlines()).strip()

converted = 0
for f in sorted(src.glob("*.md")):
    match = re.match(r"^---\n(.*?)\n---\n(.*)$", f.read_text(), re.S)
    if not match:
        continue
    fm, body = match.group(1), match.group(2)
    name = re.search(r"^name:\s*(\S+)\s*$", fm, re.M)
    if not name:
        continue
    desc = description(fm) or name.group(1)
    (dst / f.name).write_text(
        "---\n"
        f"name: {name.group(1)}\n"
        f"description: >\n  {desc}\n"
        f"tools: {TOOLS}\n"
        "thinking: medium\n"
        "system-prompt: append\n"
        "auto-exit: true\n"
        "---\n"
        f"{body}"
    )
    converted += 1
print(f"  generated {converted} pi subagents from .aidlc/agents/")
PY

# 4. AGENTS.md --------------------------------------------------------------
AGENTS="$TARGET/AGENTS.md"
if [ ! -f "$AGENTS" ]; then
  printf '# AGENTS.md\n\n' > "$AGENTS"
fi
if grep -q '^## pi host surfaces' "$AGENTS"; then
  note "AGENTS.md already carries the pi section"
else
  cat >> "$AGENTS" <<'MD'

## pi host surfaces (not part of AI-DLC's managed block)

This project runs AI-DLC under **pi**. The engine tree is the opencode projection
in `.aidlc/`; pi's own surfaces sit beside it and are listed here rather than
inside the block above, so `aidlc config` can refresh the block without
conflicting with them:

- `/aidlc` — `.pi/prompts/aidlc.md` (loads `.aidlc/skills/aidlc/SKILL.md`, then
  runs the first `aidlc engine orchestrate next`)
- skills — `.pi/settings.json` adds `../.aidlc/skills` as a skill root
- hooks — `.pi/extensions/aidlc.ts` maps pi's lifecycle onto `aidlc engine hook`
- subagents — `.pi/agents/*.md` (the AI-DLC personas)
MD
  note "AGENTS.md: pi section appended outside the managed block"
fi

# 5. next steps -------------------------------------------------------------
printf '\nDone. Start:\n  cd %s\n  pi                      # trust the folder when it asks\n  /aidlc "what you want built"\n\n' "$TARGET"
cat <<'EOF'
Check the wiring any time:
  aidlc engine orchestrate next --status    # must NOT say "extension not loaded"
  aidlc doctor

Notes:
  - Start pi IN the project folder; the hook adapter resolves the project from cwd.
  - If pi was already open on this folder, restart it: resources load at startup.
  - `/aidlc` is a project resource, so pi must be started with --approve
    (or you must accept the folder-trust prompt) for it to appear.
  - Commit .aidlc/ .pi/ aidlc/ AGENTS.md .gitignore .gitattributes so teammates
    get the same setup. .opencode/ and opencode.json are engine scaffolding, not
    pi's; leave them committed too, or the doctor's harness check reports them
    missing.
EOF
