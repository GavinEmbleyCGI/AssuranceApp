---
name: crm-best-practices
description: Standards and conventions for Microsoft Dynamics 365/CRM customization, including table creation, column naming, option sets, and Power Platform development. Use when working with Dynamics CRM, Dataverse, Power Platform, Power Automate flows, Azure integrations with CRM, creating or modifying CRM entities/tables, writing plugins, or any CRM customization work.
---

version: "1.0"
author: Klemens Stelk

# CRM Best Practices

Follow these standards when working with Dynamics 365/CRM, Dataverse, or Power Platform.

## Publisher

**Always use the `assurance_` prefix** (SmartImpactCustomer publisher).

## Table Naming (MUST)

- **Never** use 'Organisational' ownership - always use 'User or Team'
- Use **all lowercase** for schema names
- Reference data tables: use `assurance_ref_` prefix (e.g., `assurance_ref_typeofestablishment`)
- BAU tables: use `assurance_` prefix (e.g., `assurance_application`)

| Type    | Display Name            | Schema Name                   |
|---------|-------------------------|-------------------------------|
| RefData | Type Of Establishment   | assurance_ref_typeofestablishment   |
| BAU     | Application             | assurance_application               |

## Column Naming (SHOULD)

- **Lookups**: `assurance_{target_table_name}id` (e.g., `assurance_contactid` for Contact lookup)
- **All others**: schema name matches field name, all lowercase (e.g., Display: "Start Date" → Schema: `assurance_startdate`)
- Avoid booleans unless absolutely necessary
- DateTime: use 'Time Zone Independent' unless multi-timezone CRM

## Option Sets / Status Columns (SHOULD)

- Do **NOT** use OOTB state/status reason unless deactivation or status transitions are part of business process
- **Default to global option sets** for simplicity and reusability
- Use RefData tables only when:
  - Status logic must be data-driven or extensible
  - Additional metadata, transitions, or role-based rules are required
  - Many options exist or different teams use different status sets

## Required Columns for New Tables

All tables (except RefData) must have:
- `assurance_updatedbyprocess` (Single line text, 4000 chars) - "This field is updated each time an automated process updates this record."

RefData tables additionally need:
- `assurance_startdate` (Date only, TZ independent) - "The date this reference data record started being used."
- `assurance_enddate` (Date only, TZ independent) - "The date this reference data record stopped being used."
- `assurance_description` (Multi-line plain text, 20,000 chars)
- `assurance_code` (Single line text) - "Code to identify the record instead of GUID"

Data migration columns (when applicable):
- `assurance_externalkey` - "Unique identifier from original source system"
- `assurance_externalsystem` - "Original source system"

## New Table Checklist

1. **Creation**: Set schema name with correct prefix, uncheck unused table features, rename primary column schema to `assurance_name`
2. **Columns**: Add client columns per wireframes, add generic columns (updatedbyprocess), add RefData columns if applicable
3. **Customization**: Copy/rename ASSURANCE-Product forms, enable Power App Grid Control for colored option-set statuses, customize Active records view
4. **Grid Colors**: Orange `ffd175`, Green `8ed483`, Red `ff8c8c`, Grey `d1d1d1`
5. **Views**: Name column first, then relevant columns, created on/by, modified on/by, status
6. **Timeline**: Reduce activity types to <10 for performance
7. **Icon**: Add 16px SVG as web resource
8. **Security**: Add table to MDA, update sitemap, add/update security role

## Validation

Use the `validate-dataverse-best-practices` tool with `publisherPrefix: "assurance_"` to check entity compliance.
