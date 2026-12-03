
# S16 – Security and observability pass

**Depends on:** S15 · **Needs from you:** none

## Read first

plan §14 (all), §15.3 · requirements FR-50–FR-55, FR-61, §5 (Security)

## Tasks

1. **Automate plan §14.3 as tests:**
   - an INSERT through a tool context's db fails
   - an analyst cannot get customer name, email or phone through REST, chat tools, or the order_list report
   - captured logs and trace events contain none of the configured secret values (API keys, JWT secret, demo passwords) and no issued JWTs
2. **Review the code against the §14.1 risk matrix**, row by row. Fix any gaps. Write `docs/security-review.md` listing, for each risk, the mitigation (with file paths) and the proving test.
3. **Frontend checks:**
   - no `dangerouslySetInnerHTML` anywhere
   - markdown has no raw HTML
   - `npm run build` in frontend, then grep `dist/` for `sk-ant` and for the Voyage key prefix: nothing found
4. **Logs:**
   - every agent step log has the §15.3 fields
   - add `npm run logs:demo -- <requestId>`, which pretty-prints one request's steps for the talk
5. Run `npm run evals` once to confirm nothing regressed.

## Commit

`chore(S16): security review, tests and observability`
