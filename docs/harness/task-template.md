# Task Template

Use this template for GitHub issues and AI handoffs.

## Goal

Describe the user-visible behavior in one or two sentences.

## Scope

- In scope:
- Out of scope:

## Context Files

- `docs/product-scope.md`
- `docs/structure-protocol.md`
- Module-specific files:

## Expected Inputs

List request body, UI state, fixture, or model prompt inputs.

## Expected Outputs

List response body, UI result, docs, or tests.

## Acceptance Criteria

- Schema-valid output.
- UI/API behavior works on the shipped demo cases.
- Relevant unit, contract, or smoke tests pass.
- `record.md` is updated if behavior changes.

## Verification Commands

```powershell
corepack pnpm lint
corepack pnpm typecheck
corepack pnpm test
corepack pnpm test:contracts
corepack pnpm build
```
