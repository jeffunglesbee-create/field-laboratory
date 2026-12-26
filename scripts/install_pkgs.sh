#!/bin/bash
# Project setup for cloud sessions, run by the SessionStart hook in
# .claude/settings.json.
#
# Three steps, in dependency order: the .NET SDK, then the Fable tool pinned by
# the committed manifest, then npm packages.
#
# The SDK step is a FALLBACK — see docs/SETUP-SCRIPT.md for the proper
# environment setup-script field. install_dotnet.sh no-ops in ~6ms when the SDK
# is already present.

if [ "$CLAUDE_CODE_REMOTE" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-.}"

bash "$(dirname "${BASH_SOURCE[0]}")/install_dotnet.sh" || true

# Fable tool — only restore if not already present
if ! dotnet tool list 2>/dev/null | grep -q "fable"; then
  dotnet tool restore || true
fi

# npm — skip if nothing changed since last successful install
hashes=node_modules/.session-start.sha256
if ! sha256sum --check --status "$hashes" 2>/dev/null; then
  rm -f "$hashes"
  npm install || true
  sha256sum scripts/install_pkgs.sh package.json package-lock.json > "$hashes" || rm -f "$hashes"
fi

# Enable the fast pre-commit gate (.githooks/pre-commit)
git config core.hooksPath .githooks || true

exit 0
