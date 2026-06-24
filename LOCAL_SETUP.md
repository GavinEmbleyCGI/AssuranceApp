# Local Setup Notes

Root folder:

```text
C:\Users\gavin.embley\Documents\Codex\repo\Assurance
```

## What was set up

- Installed dependencies for `cgi-mcp-tools-main`.
- Built the TypeScript workspaces.
- Globally linked the local workspace packages with `npm link --workspaces`.
- Added `C:\Users\gavin.embley\AppData\Roaming\npm` to the user PATH for future terminals.
- Copied the supplied Assurance files into this root:
  - `README.md`
  - `SECRETS.md`
  - `.claude/settings.json`
- Added non-secret client templates:
  - `.env.example`
  - `client-folder/.env.example`

## Verified commands

All 19 MCP Consultant Tools CLI shims are linked:

```powershell
mcp-tools-cli list
mcp-ado-cli --help
mcp-pp-cli --help
```

If the current terminal was open before setup, open a new terminal so the updated PATH is loaded.

## Credential handling

Do not put secrets in `.env`. Per `SECRETS.md`, put only non-secret IDs/URLs in client `.env` files and store secrets in Windows Credential Manager using names like:

```text
Assurance/<client>/<service>
```

For Power Platform / Dataverse, store `PP_TENANT_ID` in the client `.env` alongside `PP_ENVIRONMENT_URL` and `PP_CLIENT_ID`. The client secret stays in Windows Credential Manager.

## Note on the supplied Assurance README

The downloaded folder contained only `README.md`, `SECRETS.md`, and `settings.json`. It did not include the Assurance `install.ps1`, `update-skills.ps1`, or private `@assurance/assurance-*` packages referenced by that README.

The local repo that was present under this root is `cgi-mcp-tools-main`, which exposes `mcp-*` commands such as `mcp-ado-cli`, `mcp-pp-cli`, `mcp-sql-cli`, and `mcp-loganalytics-cli`.
