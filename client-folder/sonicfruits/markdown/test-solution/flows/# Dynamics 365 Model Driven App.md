# Dynamics 365 Model Driven App

An overview of the model driven app that will cater for managing all Tenant application registrations and the secret expiries.

Dynamics will hold metadata for all app registrations and secret expiries.

---

## Application Registration

### Purpose

Stores one row per application registration from the JSON root array.

### Suggested Table Name

- Display name: `Application Registration`
- Schema name: `new_applicationregistration`

### Custom Columns (from JSON)

| JSON Property | Display Name | Schema Name | Type | Required | Notes |
|---|---|---|---|---|---|
| `displayName` | Display Name | `new_displayname` | Single Line of Text | Yes | Application friendly name |
| `application_id` | Application ID | `new_applicationid` | Single Line of Text | Yes | Entra app/client ID; enforce uniqueness |
| `source` | Source | `new_source` | Choice (or Text) | Yes | Example: `Entra` |
| `service` | Service | `new_service` | Single Line of Text | Yes | Service/domain the app registration belongs to |
| `project` | Project | `new_project` | Single Line of Text | No | Project the app registration belongs to |
| `description` | Description | `new_description` | Multiple Lines of Text | No | Free text description |
| `environment` | Environment Name | `new_environmentname` | Single Line of Text | Yes | Example: `Test`, `UAT` |
| `environmentUri` | Environment URI | `new_environmenturi` | Single Line of Text | No | URI of the environment |

### Standard Dynamics Columns

| Display Name | Logical Name | Type | Notes |
|---|---|---|---|
| Name (Primary Name) | `new_name` | Single Line of Text | Set to `displayName` |
| Owner | `ownerid` | Lookup (User/Team) | Default Dataverse ownership |
| Status | `statuscode` | Status Reason | Active/Inactive reason |
| State | `statecode` | Status | Active/Inactive |
| Created On | `createdon` | Date and Time | System managed |
| Created By | `createdby` | Lookup (User) | System managed |
| Modified On | `modifiedon` | Date and Time | System managed |
| Modified By | `modifiedby` | Lookup (User) | System managed |
| Record ID | `new_applicationregistrationid` | Unique Identifier | Primary key |

### Relationships

- `Application Registration (1) -> (N) Client Secret`
- `Client Secret (N) -> (1) Rotation Action` (optional)
- `Rotation Action (1) -> (N) Key Vault Reference`

### Example Rows from JSON

| Name | Application ID | Source | Environment | Description |
|---|---|---|---|---|
| Test | C3F7C1EF-3DF2-A068-33BC-6D512D6B5108 | Entra | Test | |
| Test Another App Reg | 0331F9EA-4A0A-4EE9-17CD-84A7369656D1 | Entra | UAT | Connecting FROM one service TO another |
| Yet another App | 14710CA3-D5CC-2493-0B0E-9AE2634AB3ED | Entra | STG | Represents the Test function app and is used to call Dynamics CRM |
| Stu App Reg | 7015DED8-3D89-671C-58B3-43A7DCA17DF1 | Entra | UAT | Connecting FROM one service TO another |

---

## Client Secrets

### Purpose

Stores one row per credential object in each application registration.

### Suggested Table Name

- Display name: `Client Secret`
- Schema name: `new_clientsecret`

### Custom Columns (from JSON)

| JSON Property | Display Name | Schema Name | Type | Required | Notes |
|---|---|---|---|---|---|
| `type` | Credential Type | `new_credentialtype` | Choice (or Text) | Yes | Example: `secret` |
| `credDisplayName` | Credential Display Name | `new_creddisplayname` | Single Line of Text | No | Display name from source |
| `preferred_credDisplayName` | Preferred Credential Display Name | `new_preferredcreddisplayname` | Single Line of Text | No | Preferred display name |
| `credDescription` | Credential Description | `new_creddescription` | Multiple Lines of Text | No | Credential description |
| `keyId` | Key ID | `new_keyid` | Single Line of Text | Yes | Credential key identifier; enforce uniqueness |
| `actionType` | Action Type | `new_actiontype` | Choice (or Text) | No | Action hint/operation |
| `expiresOn` | Expires On | `new_expireson` | Date and Time | No | Secret expiration date/time |
| `expiryStatus` | Expiry Status | `new_expirystatus` | Choice | No | Values: `OK`, `NearingExpiry`, `Expired` |
| `daysUntilExpiry` | Days Until Expiry | `new_daysuntilexpiry` | Whole Number (Calculated / fx?) | No | Calculated: `DateDiff(Today, Expires On, Day)`; negative when already expired |
| rotation action reference | Rotation Action | `new_rotationactionid` | Lookup (fk) | No | Links to the reusable Rotation Action defining vault updates and manual steps for this secret |
| parent app reference | Application Registration | `new_applicationregistrationid` | Lookup (fk) | Yes | Lookup to parent `Application Registration` |

### Standard Dynamics Columns

| Display Name | Logical Name | Type | Notes |
|---|---|---|---|
| Name (Primary Name) | `new_name` | Single Line of Text | Suggested format: `<AppName>-<KeyId>` |
| Owner | `ownerid` | Lookup (User/Team) | Default Dataverse ownership |
| Status | `statuscode` | Status Reason | Active/Inactive reason |
| State | `statecode` | Status | Active/Inactive |
| Created On | `createdon` | Date and Time | System managed |
| Created By | `createdby` | Lookup (User) | System managed |
| Modified On | `modifiedon` | Date and Time | System managed |
| Modified By | `modifiedby` | Lookup (User) | System managed |
| Record ID | `new_clientsecretid` | Unique Identifier | Primary key |

### Example Rows from JSON

| App Name | Credential Type | Credential Display Name | Key ID | Rotation Action |
|---|---|---|---|---|
| Test | secret | Secret Rotation | 4757F5A9-F468-70D6-AE63-B74DF413DE24 | |
| Test | secret | Secret 2025 | 06222C0F-50AF-D325-04A4-5FB9358DBA08 | |
| Test Another App Reg | secret | | 09D0576F-825F-A9E0-D6AE-ABB61BD0F918 | Platform Dev Action |
| Yet another App | secret | manualrotation | 8C82BE22-CFA3-4099-B527-B6DF21197EA0 | Platform STG Action |
| Stu App Reg | secret | | 4FADC84A-9D8A-D841-A0AC-CE510BA748BA | Platform Dev Multi-Vault Action |

---

## Key Vault Reference

### Purpose

Stores one row per vault target for a Rotation Action, enabling multiple key vault targets to be updated as part of a single rotation action. By belonging to a Rotation Action rather than directly to a Client Secret, these references are automatically inherited by any new secret that points to the same Rotation Action.

### Suggested Table Name

- Display name: `Key Vault Reference`
- Schema name: `new_keyvaultreference`

### Custom Columns (from JSON)

| JSON Property | Display Name | Schema Name | Type | Required | Notes |
|---|---|---|---|---|---|
| `key_vaults[].vault_name` | Key Vault Name | `new_vaultname` | Single Line of Text | Yes | Vault resource name |
| `key_vaults[].entry_name` | Key Vault Entry Name | `new_entryname` | Single Line of Text | Yes | Secret name in vault |
| parent rotation action reference | Rotation Action | `new_rotationactionid` | Lookup (fk) | Yes | Lookup to parent `Rotation Action` |
| parent client secret reference | Client Secret | `new_clientsecretid` | Lookup (fk) | Yes | Lookup to parent `Client Secret` |

### Standard Dynamics Columns

| Display Name | Logical Name | Type | Notes |
|---|---|---|---|
| Name (Primary Name) | `new_name` | Single Line of Text | Suggested format: `<VaultName>-<EntryName>` |
| Owner | `ownerid` | Lookup (User/Team) | Default Dataverse ownership |
| Status | `statuscode` | Status Reason | Active/Inactive reason |
| State | `statecode` | Status | Active/Inactive |
| Created On | `createdon` | Date and Time | System managed |
| Created By | `createdby` | Lookup (User) | System managed |
| Modified On | `modifiedon` | Date and Time | System managed |
| Modified By | `modifiedby` | Lookup (User) | System managed |
| Record ID | `new_keyvaultreferenceid` | Unique Identifier | Primary key |

### Example Rows from JSON (grouped by Rotation Action)

| Rotation Action | Key Vault Name | Key Vault Entry Name |
|---|---|---|
| Platform Dev Action | kv-platform-dev-uks-001 | TestClientSecret |
| Platform STG Action | kv-platform-stg-uks-001 | tstClientSecret |
| Platform Dev Multi-Vault Action | kv-platform-dev-uks-001 | TestClientSecret |
| Platform Dev Multi-Vault Action | kv-app-dev-uks-001 | AppClientSecret |

---

## Rotation Action

### Purpose

A reusable unit that groups manual steps and key vault update targets together. Multiple Client Secret records (across rotations) can reference the same Rotation Action. When a secret is rotated — meaning a new secret is created in Entra with a new `keyId` — a new `Client Secret` row is created and points to the same `Rotation Action` as the old one. Vault targets and manual steps carry forward automatically with no duplication.

### Suggested Table Name

- Display name: `Rotation Action`
- Schema name: `new_rotationaction`

### Custom Columns

| Display Name | Schema Name | Type | Required | Notes |
|---|---|---|---|---|
| Name | `new_name` | Single Line of Text | Yes | Descriptive label, e.g. `Platform Dev Action` |
| Manual Steps | `new_manualsteps` | Multiple Lines of Text | No | Operator instructions to follow when this secret is rotated |

### Standard Dynamics Columns

| Display Name | Logical Name | Type | Notes |
|---|---|---|---|
| Owner | `ownerid` | Lookup (User/Team) | Default Dataverse ownership |
| Status | `statuscode` | Status Reason | Active/Inactive reason |
| State | `statecode` | Status | Active/Inactive |
| Created On | `createdon` | Date and Time | System managed |
| Modified On | `modifiedon` | Date and Time | System managed |
| Record ID | `new_rotationactionid` | Unique Identifier | Primary key |

### Relationships

- `Rotation Action (1) -> (N) Key Vault Reference`
- `Rotation Action (1) -> (N) Client Secret` (reverse — all secrets using this action)

### Example Rows

| Name | Manual Steps |
|---|---|
| Platform Dev Action | Also update the payment keyvault secret 'Test-Client-Secret' kv-payee-{env}-uks-001 |
| Platform STG Action | Restart the function app if the new secret is not being picked up. func-app-{env}-uks-001. Also update keyvault kv-{env}-uks-001 secret DynamicsClientSecret. |
| Platform Dev Multi-Vault Action | Also update the payment keyvault secret 'Test-Client-Secret' kv-payee-{env}-uks-001 |

---

## Import Notes

- Treat each root object as one `Application Registration` row.
- Treat each nested `credentials[]` object as one `Client Secret` row tied to the parent app.
- Where a credential has `key_vaults` or `manual_steps`, create one `Rotation Action` row and link `Key Vault Reference` rows to it; set the `Rotation Action` lookup on the `Client Secret`.
- Treat each `key_vaults[]` entry as one `Key Vault Reference` row tied to the parent `Rotation Action`.
- When `key_vaults` is null and `manual_steps` is null, no `Rotation Action` is needed; leave the lookup blank on `Client Secret`.
- When a secret is rotated (new secret created in Entra with a new `keyId`), create a new `Client Secret` row and point its `Rotation Action` lookup to the same `Rotation Action` as the previous secret — vault targets and manual steps are inherited automatically.
- Populate `new_expirystatus` from the secret's expiration date and a configured warning window: use `OK` when the expiry is outside the window, `NearingExpiry` when it falls within the window, and `Expired` when the expiry date has passed.
- `Days Until Expiry` is a calculated field: `DateDiff(Today, Expires On, Day)`. It will be negative once the secret has expired.