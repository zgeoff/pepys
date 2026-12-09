# Check the deployed door

When your task asks you to check a deploy, run these steps on `prod`, the deployed pepys. You attach
to it with no `up`. It refuses every command that writes, so run no action and no `caught-up` there.

- When a step fails, give its `data` or `error` in your reply. Skip step 5, and still run step 6.
- Run no `publish` after these steps. Keep the deployed store's data out of a public PR.
- The report keeps each feature's latest verdict, so the `prod` verdict of `mcp-queries` replaces
  its `local` one. Before any later `publish` on this branch, drive `mcp-queries` on `local` and run
  `done` again, so the PR gets the `local` verdict.

1. Run `bun verify use --target prod`, then `bun verify use --feature mcp-queries`.
2. Start the run with the secret of the read client `service:wringer-ro`. Read it from the item
   `pepys verify prod mcp client` of pepys's vault in 1Password. Set `PEPYS_PROD_MCP_SECRET` on the
   `attach` command alone, and never print it. `attach` starts the run's supervisor, which keeps the
   secret and signs in for each later `mcp` command.

   ```bash
   PEPYS_PROD_MCP_SECRET="$(op read 'op://pepys/pepys verify prod mcp client/credential')" bun verify attach
   ```

   Expect: `ok: true` and `data.status` `running`.

3. Run `bun verify doctor`. On `prod`, `mcp-door` checks that `/mcp` answers, and `mcp-sign-in`
   checks that the client signs in. The doctor reports each check of the `local` stack as `skipped`
   there. Expect: `data.passed: true`. When `mcp-sign-in` fails, either the secret came from another
   item, or the deployed API's file of service clients lacks the digest of this secret.
4. Read through the door:

   ```bash
   bun verify mcp tools
   bun verify mcp call get_entity --args '{"id":"zgeoff/pepys#229"}'
   ```

   See the core tools and the deployed plug-ins' tools, which include the boxxy plug-in's in place
   of `local`'s logbook plug-in, each with `inReadTools: true`. See `get_entity` find the merged
   pull request #229 by its alias, with no tool error.

5. Run `bun verify done --checked '<what you read, and what you saw>'`. The verdict and its evidence
   stay in `.wringer/`.
6. Run `bun verify detach`, then `bun verify use --target local`. `detach` removes the run's copy of
   the secret, which it kept to scrub the secret from the evidence.
