# BRUH AI Dev Team

This repository uses two independent model reviews for pull requests:

- **OpenAI**: broad code review and regression analysis.
- **Grok (xAI)**: independent second opinion, edge cases, and security audit.

The workflow is deliberately **manual** at first. It reads a pull request diff and posts both reviews as a PR comment. It does not execute pull-request code, edit files, push commits, or merge anything.

## One-time setup

In GitHub, open **Settings → Secrets and variables → Actions**.

Add these repository secrets:

- `OPENAI_API_KEY` — API key from the OpenAI API platform.
- `XAI_API_KEY` — API key from the xAI API console.

Optional repository variables:

- `OPENAI_MODEL` — defaults to `gpt-6.2-sol`.
- `XAI_MODEL` — defaults to `grok-4.7`.

Never put API keys in source files, commits, chat messages, or the browser frontend. API usage is billed separately by each provider; a ChatGPT subscription does not include OpenAI API credits.

## Run a review

1. Merge the setup PR into `main`.
2. Open **Actions → BRUH AI Dev Team Review**.
3. Select **Run workflow**.
4. Enter the pull request number and start the workflow.
5. Read the two independent reviews in the PR conversation.

## Safety model

- The workflow is manually triggered and checks out the trusted `main` branch.
- The model receives the PR diff as untrusted input.
- The workflow only reads repository/PR data and posts a review comment.
- It does not apply model-generated patches or merge PRs.
- Verify every finding and every suggested change before merging.

## Next stages

1. Add automated browser/gameplay tests.
2. Let the agents prepare proposed patches on isolated branches.
3. Require both review results and passing tests before human approval.
4. Consider automatic review triggers only after the permission model is hardened.
