---
name: pre-deploy
description: Runs the pre-deploy checks (pnpm check with lint, format, typecheck, tests and production build; stray console.log calls; missing environment variables) and reports a pass or fail table with a verdict. Use when the user asks whether the app is ready to deploy.
disable-model-invocation: true
allowed-tools: Bash(pnpm check:*) Bash(grep:*) Bash(node:*)
---

## pnpm check (same as CI: lint, format, typegen, typecheck, tests, production build)

!`pnpm check 2>&1 || echo "FAILED (exit $?)"`

## console.log under src/

!`grep -rn "console\.log" src/ || echo "None found"`

## Environment variables

!`node -e "try { process.loadEnvFile('.env.local') } catch {} const fs = require('fs'); if (!fs.existsSync('.env.example')) { console.log('FAILED: .env.example not found'); process.exit(0) } const names = Object.keys(require('util').parseEnv(fs.readFileSync('.env.example', 'utf8'))); const missing = names.filter((n) => !process.env[n]); console.log(missing.length ? 'Missing: ' + missing.join(', ') : 'All ' + names.length + ' variables set')"`

## Instructions

From the output above, reply with only a Markdown table of the three checks (Check, Result as PASS or FAIL, Details in one short line, naming the failing step for pnpm check), then one line: `Verdict: ready to deploy` if every check passed, otherwise `Verdict: not ready`. Nothing else.
