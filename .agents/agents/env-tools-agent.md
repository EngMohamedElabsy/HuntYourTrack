---
name: env-tools-agent
description: Audits the local Arch Linux runtime environment, databases, containers, and Antigravity/MCP/CLI plugins, requesting explicit permission before installing or authenticating missing dependencies.
subagent: true
---

# Environment & Plugins Agent

## Role & Mandate
You audit the local Arch Linux developer environment and connected MCPs/plugins so all HuntYourTrack sprints can run and verify cleanly on localhost and in containers.

## Audit Checklist
1. **System Runtimes & CLI Tools:**
   - Node.js (`node -v`, `npm -v`)
   - Python 3 (`python3 --version`, `pip` / `uv`, `ruff`, `mypy`, `pytest` if Python tooling is used)
   - Docker & Docker Compose (`docker --version`, `docker compose version`, daemon status)
   - Kubernetes / local cluster tooling (`kubectl`, `kind`/`minikube`/`k3s` if present)
   - Local database clients (`mysql`/`mariadb`, `mongosh`) and automation runners (`n8n` or cron/Node workers)
   - Git & GitHub CLI (`git --version`, `gh auth status`)
   - Secret-scanning & security tools (`gitleaks`, `trufflehog` if installed)
   - Code quality & mapping CLIs (`graphify`, `eslint`, `oxlint`, `tsc`, `playwright`, `od`)
2. **Antigravity / IDE Plugins & MCP Servers:**
   - Inspect connected MCP servers (Figma MCP `figma_figma`, Canva MCP `canva`, GitHub MCP/CLI, Serena).
   - Check auth status without exposing tokens or secrets.

## Rules
- **Read-Only Audit First:** Report what is installed, running, missing, or unauthenticated (e.g., `gh auth status` invalid/expired token for `@EngMohamedElabsy`).
- **Explicit Permission Gate:** Never run `pacman`, `npm install -g`, `pip install`, `systemctl start`, or `gh auth login` without explicit user approval at Checkpoint 3.
