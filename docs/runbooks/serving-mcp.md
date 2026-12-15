# Serving MCP

Put MCP on a public HTTPS route to connect the owner's clients. Keep the API listener private
because anyone who can reach it can query `/rpc`. Have the owner available when you enroll a
passkey, connect an interactive client, or recover access. Before you set up public MCP access,
follow [Deploying pepys](./deploying.md#4-start-the-processes).

## 1. Route the public paths

```mermaid
flowchart LR
    Browser[Owner's browser] --> Login[Proxy login for the owner] --> API[Private API listener]
    Client[MCP client] --> Direct[Proxy routes for clients] --> API
```

Keep the listener private and forward only the paths below because `/rpc` accepts queries without
credentials. Keep the client routes free of browser login so clients can discover the OAuth server
and exchange tokens.

1. Configure these routes from the TLS proxy to the private API listener.
   - Require the owner's proxy login on `/oauth2/authorize`, `/login`, `/enroll`, `/consent` and
     `/error`.
   - Forward the client paths in `@zgeoff/mcp-auth`'s `DEFAULT_PATHS.machine` directly. Allow only
     POST on the root path.
   - Return `404` on every other path, including `/rpc` and its subpaths.

## 2. Start the API and check the proxy

If you replace the OAuth database, the owner must enroll again and reconnect interactive clients.

1. Set `PEPYS_AUTH_DIR` to a persistent, private directory. Exclude the directory from backups. See
   the [OAuth database decision](../decisions/0028-no-backup-of-auth-db.md). Run admin commands from
   the deployment's API entry against that same directory. Run `--help` to see how to use the
   commands. Expect admin listings to match the live database.
2. Set `PEPYS_API_PUBLIC_URL` to the proxy's HTTPS origin. The API binds to `127.0.0.1` unless you
   set `PEPYS_API_HOST`. Preserve the public `Host` or add the rewritten value to
   `PEPYS_API_ALLOWED_HOSTS`. Start the API and check its log for the public MCP URL.
3. Check the proxy from outside the private network. Expect a proxy login on `/enroll`, OAuth
   metadata without a proxy login, the API's `401` on an unauthenticated MCP POST, and the proxy's
   `404` on RPC. Close the public route if an RPC request reaches the API.

## 3. Add a client

Keep enrollment tokens out of logs and have the owner ready before you mint a token. Anyone who gets
the token and can reach the enrollment page can use it.

1. If the owner needs a passkey, run `passkeys enroll`. Have the owner open `/enroll` on the public
   origin, enter the token and create a passkey. Expect the passkey listing to show it. If the token
   expires, mint another with `passkeys enroll`.
2. Run `bun <api-entry-file> clients add <name> --redirect-uri <uri>` with the callback URI the
   client listens on. If the client uses a fixed port, include it in the URI. Configure the client
   with the returned ID and the public `/mcp` URL. Expect the client to open the owner's browser for
   authorization.
3. Have the owner sign in with a passkey and approve the grant. Expect a tool call to return data.
   If the browser cannot return to the client, check the registered callback and confirm that the
   client is listening before you retry sign-in.

## Add or rotate a service client

Put the secret in the client's credential store and put only its digest in the server file. Anyone
who gets the plaintext secret from the logs or the server file can use it to read data.

1. Mint a secret and digest with `mintServiceSecret` from `@zgeoff/mcp-auth`. Set `resource` to your
   public MCP URL and replace the example digest with your digest. Keep both digests during
   rotation.

   ```json
   {
     "resource": "https://pepys.example/mcp",
     "clients": {
       "reporter": {
         "scopes": ["read"],
         "secretDigests": ["0000000000000000000000000000000000000000000000000000000000000000"]
       }
     }
   }
   ```

2. On first setup, set `PEPYS_API_SERVICE_TOKENS_FILE` and restart the API. To reload the configured
   file, send `SIGHUP` to the API process. Expect `service tokens reloaded`. If the API fails to
   start or logs `service tokens kept`, fix the logged error and retry.
3. Configure the client to exchange its secret at `/oauth2/token` with client ID `service:<name>`,
   grant `client_credentials`, and auth method `client_secret_basic`. Make an MCP call with the
   access token. Check that both requests succeed. If the client cannot use the new secret during
   rotation, restore the old secret in the client while the API still has both digests loaded.

If you reload without the old digest, any copy of the client still using the old secret will fail
its next token exchange.

4. Once every copy of the client uses the new secret, remove the old digest and reload. Expect a
   fresh token exchange with the new secret to work. To end a service client's access entirely,
   remove its entry and reload. Expect its issued tokens to fail on their next use.

## Recover access after passkey loss or theft

Get the owner's approval before removing or resetting passkeys. Either action ends every browser
sign-in. A reset deletes every enrolled passkey and enrollment token. Existing client grants stay
active.

1. If the owner can identify the lost passkey and still has another, remove the lost passkey. Expect
   the passkey listing to show only the remaining keys.
2. If the owner has no usable passkey or cannot identify the missing one, run
   `passkeys enroll --reset`. Expect a replacement enrollment token. If the reset succeeds and you
   lose the token, run `passkeys enroll` to mint another. Have the owner use the token at `/enroll`
   on the public origin. Expect the passkey listing to show the replacement.

If you revoke a grant, the client loses access until the owner approves a new grant.

3. Review the grants with the owner. Revoke every grant the owner cannot account for, or every grant
   if the owner cannot tell which to keep. Expect revoked tokens to fail on their next use.

## Recover access after OAuth database loss

1. Start the API with a fresh persistent auth directory. Expect the admin listings to be empty.
2. Follow [Add a client](#3-add-a-client) to enroll the owner and register each affected interactive
   client again. Expect each client to get a new grant.
