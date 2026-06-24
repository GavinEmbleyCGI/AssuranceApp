# Test Solution OOTB Solution Column Review

Environment/client: sonicfruits
Solution friendly name: Test Solution
Solution unique name: TestSolution
Generated on: 2026-06-19T13:10:49.055Z

## Summary

| Measure | Count |
| --- | ---: |
| Tables reviewed | 5 |
| Tables with OOTB columns in scope | 2 |
| OOTB columns found | 44 |
| Lookup-like OOTB columns found | 8 |
| Included relationships linked to lookup fields | 8 |
| OOTB columns with selected-solution dependency items | 9 |
| Selected-solution dependency items | 10 |

Field types are plain Markdown for clean copy/paste. Lookup-like field types are flagged with `LOOKUP`; the Word-compatible .doc highlights lookup-like field types in red.
Dependency subgrids list selected-solution components that Dataverse reports as depending on the OOTB column.

## Account (`account`)

- Table type: OOTB Dataverse table
- Table component behavior: Root behavior 2
- OOTB columns in scope: 12

| Column | Display Name | Field Type | Required Level | Inclusion | Dependency Items | Included Relationship(s) |
| --- | --- | --- | --- | --- | ---: | --- |
| `address1_addresstypecode` | Billing Address: Address Type | Choice field (Picklist) | None | explicit column component | 1 | none reported |
| `address1_city` | Billing Address: City | Single line of text field (String) | None | explicit column component | 1 | none reported |
| `address1_composite` | Billing Address | Multiple lines of text field (Memo) | None | explicit column component | 1 | none reported |
| `address1_country` | Billing Address: Country/Region | Single line of text field (String) | None | explicit column component | 1 | none reported |
| `address1_county` | Billing Address: County | Single line of text field (String) | None | explicit column component | 0 | none reported |
| `address1_line1` | Billing Address: Street 1 | Single line of text field (String) | None | explicit column component | 2 | none reported |
| `address1_line2` | Billing Address: Street 2 | Single line of text field (String) | None | explicit column component | 1 | none reported |
| `address1_line3` | Billing Address: Street 3 | Single line of text field (String) | None | explicit column component | 1 | none reported |
| `address1_name` | Billing Address: Name | Single line of text field (String) | None | explicit column component | 1 | none reported |
| `address1_postofficebox` | Billing Address: Post Office Box | Single line of text field (String) | None | explicit column component | 0 | none reported |
| `address1_stateorprovince` | Billing Address: County/State/Province | Single line of text field (String) | None | explicit column component | 1 | none reported |
| `address2_stateorprovince` | Billing Address: County/State/Province | Single line of text field (String) | None | explicit column component | 0 | none reported |

### Dependency Items

| OOTB Column | Dependent Item | Component Type | Developed Evidence | Managed | Dependency Type | Object ID |
| --- | --- | --- | --- | --- | --- | --- |
| `address1_addresstypecode` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_city` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_composite` | Account | System Form | Selected solution component | Managed | Published | `8448b78f-8f42-454e-8e2a-f8196b0419af` |
| `address1_country` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_line1` | Account \| Credit Available | Workflow / Flow | Unmanaged selected solution component | Unmanaged | Published | `cf1cf8d7-e255-f111-a824-6045bd0bf550` |
| `address1_line1` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_line2` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_line3` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_name` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |
| `address1_stateorprovince` | Information | System Form | Selected solution component | Managed | Published | `b053a39a-041a-4356-acef-ddf00182762b` |

## Ribbon Messages (`ge_ribbonmessages`)

- Table type: Custom table
- Table component behavior: Includes subcomponents
- OOTB columns in scope: 32

| Column | Display Name | Field Type | Required Level | Inclusion | Dependency Items | Included Relationship(s) |
| --- | --- | --- | --- | --- | ---: | --- |
| `createdby` | Created By | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | lk_ge_ribbonmessages_createdby (ge_ribbonmessages.createdby -> systemuser.systemuserid; included via table subcomponents) |
| `createdbyname` | createdbyname | Single line of text field (String) | None | included via table subcomponents | 0 | none reported |
| `createdbyyominame` | createdbyyominame | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `createdon` | Created On | Date/time field (DateTime) | None | included via table subcomponents | 0 | none reported |
| `createdonbehalfby` | Created By (Delegate) | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | lk_ge_ribbonmessages_createdonbehalfby (ge_ribbonmessages.createdonbehalfby -> systemuser.systemuserid; included via table subcomponents) |
| `createdonbehalfbyname` | createdonbehalfbyname | Single line of text field (String) | None | included via table subcomponents | 0 | none reported |
| `createdonbehalfbyyominame` | createdonbehalfbyyominame | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `ge_ribbonmessagesid` | Ribbon Messages | Unique identifier field (Uniqueidentifier) | SystemRequired | included via table subcomponents | 0 | none reported |
| `importsequencenumber` | Import Sequence Number | Whole number field (Integer) | None | included via table subcomponents | 0 | none reported |
| `modifiedby` | Modified By | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | lk_ge_ribbonmessages_modifiedby (ge_ribbonmessages.modifiedby -> systemuser.systemuserid; included via table subcomponents) |
| `modifiedbyname` | modifiedbyname | Single line of text field (String) | None | included via table subcomponents | 0 | none reported |
| `modifiedbyyominame` | modifiedbyyominame | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `modifiedon` | Modified On | Date/time field (DateTime) | None | included via table subcomponents | 0 | none reported |
| `modifiedonbehalfby` | Modified By (Delegate) | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | lk_ge_ribbonmessages_modifiedonbehalfby (ge_ribbonmessages.modifiedonbehalfby -> systemuser.systemuserid; included via table subcomponents) |
| `modifiedonbehalfbyname` | modifiedonbehalfbyname | Single line of text field (String) | None | included via table subcomponents | 0 | none reported |
| `modifiedonbehalfbyyominame` | modifiedonbehalfbyyominame | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `overriddencreatedon` | Record Created On | Date/time field (DateTime) | None | included via table subcomponents | 0 | none reported |
| `ownerid` | Owner | **LOOKUP - Owner lookup field (Owner)** | SystemRequired | included via table subcomponents | 0 | owner_ge_ribbonmessages (ge_ribbonmessages.ownerid -> owner.ownerid; included via table subcomponents) |
| `owneridname` | owneridname | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `owneridtype` | owneridtype | Entity name field (EntityName) | SystemRequired | included via table subcomponents | 0 | none reported |
| `owneridyominame` | owneridyominame | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `owningbusinessunit` | Owning Business Unit | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | business_unit_ge_ribbonmessages (ge_ribbonmessages.owningbusinessunit -> businessunit.businessunitid; included via table subcomponents) |
| `owningbusinessunitname` | owningbusinessunitname | Single line of text field (String) | SystemRequired | included via table subcomponents | 0 | none reported |
| `owningteam` | Owning Team | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | team_ge_ribbonmessages (ge_ribbonmessages.owningteam -> team.teamid; included via table subcomponents) |
| `owninguser` | Owning User | **LOOKUP - Lookup field (Lookup)** | None | included via table subcomponents | 0 | user_ge_ribbonmessages (ge_ribbonmessages.owninguser -> systemuser.systemuserid; included via table subcomponents) |
| `statecode` | Status | State field (State) | SystemRequired | included via table subcomponents | 0 | none reported |
| `statecodename` | statecodename | Virtual field (Virtual) | None | included via table subcomponents | 0 | none reported |
| `statuscode` | Status Reason | Status field (Status) | None | included via table subcomponents | 0 | none reported |
| `statuscodename` | statuscodename | Virtual field (Virtual) | None | included via table subcomponents | 0 | none reported |
| `timezoneruleversionnumber` | Time Zone Rule Version Number | Whole number field (Integer) | None | included via table subcomponents | 0 | none reported |
| `utcconversiontimezonecode` | UTC Conversion Time Zone Code | Whole number field (Integer) | None | included via table subcomponents | 0 | none reported |
| `versionnumber` | Version Number | Whole number field (BigInt) | None | included via table subcomponents | 0 | none reported |

### Dependency Items

No selected-solution dependency items were returned for these OOTB columns.

## Source

- Data source: Dataverse Web API and solution component metadata
- OOTB column rule: `IsCustomAttribute === false`
- Lookup-like field rule: `Lookup`, `Customer`, `Owner`, or `PartyList` attribute type
- Dependency item rule: Dataverse dependency records where the OOTB column is the required component and the dependent component is included in the selected solution
- Raw secrets included: No

