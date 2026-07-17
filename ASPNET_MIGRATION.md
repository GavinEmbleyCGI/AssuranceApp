# ASP.NET Core migration

The ASP.NET Core rewrite is being introduced beside the existing Node backend using a strangler migration. The current frontend files remain in `assurance-app/public` and are served unchanged by `Assurance.Api`.

## Solution boundaries

- `Assurance.Api`: controllers, middleware, dependency injection, static frontend hosting.
- `Assurance.Core`: skill contracts, client/environment contracts, authentication contracts, shared exceptions.
- `Assurance.Skills`: one class per ported skill and strongly typed result records.
- `Assurance.Dataverse`: `.env` discovery, Credential Manager access, MSAL.NET authentication, resilient Dataverse HTTP client factory.
- `Assurance.Tests`: JSON contract and repository tests.

## Current migration status

The first vertical slice ports these existing contracts:

- `GET /api/clients`
- `GET /api/skills`
- `POST /api/skills/run` for `dataverse-connection-test`
- `GET /api/powerplatform/auth/status`
- `POST /api/powerplatform/auth/sign-in`
- `POST /api/powerplatform/auth/sign-out`
- `GET /api/outputs/file`

The existing Node server remains authoritative for all other skills until they are ported. No frontend JavaScript has been changed.

## Run beside Node

Node continues on port `4785`. Start the ASP.NET Core slice on port `4786`:

```powershell
.\Start-AssuranceDotNetApi.ps1
```

Then open `http://127.0.0.1:4786`.

## Next ports

1. Add a legacy-backend proxy or port the solution/app inventory endpoints.
2. Port each remaining Node skill into an `ISkill` implementation.
3. Add one JSON contract test per skill before cutting it over.
4. Add WireMock.NET integration coverage for Dataverse responses.
5. Retire `assurance-app/server.js` only after endpoint and output parity is complete.
