I am looking at the output that was generated using the @mcp-consultant-tools/powerplatform package (the read-only one).
                                                                                                                                
  Tools Used                                  )
                                                                                                                                
  Based on the release notes (v26.0.0-beta.12), there are 4 integration audit tools:
  ┌───────────────────────────────────┬──────────────────────────────────────────────────────────────┐                          
  │               Tool                │                           Purpose                            │
  ├───────────────────────────────────┼──────────────────────────────────────────────────────────────┤
  │ get-service-endpoints             │ Discover webhooks, Azure Service Bus, REST endpoints         │
  ├───────────────────────────────────┼──────────────────────────────────────────────────────────────┤
  │ get-webhook-registrations         │ List SDK message processing steps calling external endpoints │
  ├───────────────────────────────────┼──────────────────────────────────────────────────────────────┤
  │ analyze-flow-complexity           │ Calculate complexity scores and risk levels for flows        │
  ├───────────────────────────────────┼──────────────────────────────────────────────────────────────┤
  │ generate-integration-audit-report │ Comprehensive audit report (Markdown + JSON)                 │
  └───────────────────────────────────┴──────────────────────────────────────────────────────────────┘
  MCP Configuration

  {
    "mcpServers": {
      "powerplatform": {
        "command": "npx",
        "args": ["-y", "--package=@mcp-consultant-tools/powerplatform@beta", "mcp-consultant-tools-powerplatform"],
        "env": {
          "POWERPLATFORM_URL": "https://yourenv.crm.dynamics.com",
          "POWERPLATFORM_CLIENT_ID": "your-client-id",
          "POWERPLATFORM_CLIENT_SECRET": "your-client-secret",
          "POWERPLATFORM_TENANT_ID": "your-tenant-id"
        }
      }
    }
  }

  How to Generate Similar Output

  1. Call get-service-endpoints to get all service endpoints
  2. Call get-webhook-registrations to get webhook configurations
  3. Call analyze-flow-complexity to assess flow risks
  4. Or use generate-integration-audit-report to get everything in one comprehensive report

---

Lets look at this tools first: `get-service-endpoints`

Here is an example output from APO Dev. 

Low hangng fruit: 
-> remove all data except these 5: id, name, url, createdon & modifiedon (the rest is just noise to the reviewer)  

Actual improvement: 
-> Check the URL for to make sure they are pointed at the correct environment. 
- For this we will need to provide both the client letters (e.g. AOP) and the environment (e.g. dev / uat/ prod / etc.) 
- any urls should therefore contain {env}-{cleint}
-> in the example below, the final report can therefore highlight (new section at the top of critical service endpoints to review) the second endpoint from the exmaple below, as it is not pointed at the aop dev environment. 
This will allow us to tuse this tool to verify each environment is configured and deployed correctly and that data is not sent to other environments. 
-> passing these in needs to be optional, if they are not provided then the output is simply the full list of service endpoint, if included, then any service endpoints with diverging urls are flagged for reivew
-> to allow for flexibility and handle urls that are correct but do not follow namaing conventions, the agend should be able to pass in a whitelist of required strings. for example, the agent could apss both 'dev-aop' and aop-dev' - only urls that contain neither of these stringes should be flagged up for review



exmaple output - the middle one does not contain dev-aop - needs ot be flagged 
convention for urls - cleint + environment
keep id name and url - ditch the rest

```
    {
      "id": "34c2ba70-e980-eb11-a812-000d3a4b4e8d",
      "name": "SI.AZURE.Functions.Finance",
      "url": "https://func-dev-aop-smart-finance-uks-01.azurewebsites.net/api/RequestHandlerDDFile",
      "contractType": "Unknown",
      "authType": "WebKey",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 5,
      "isManaged": true,
      "createdOn": "2025-03-28T13:39:15Z",
      "modifiedOn": "2025-11-21T14:19:16Z"
    },
    {
      "id": "bcd0615a-b4ce-eb11-bacc-00224899e05e",
      "name": "SI.AZURE.Functions.GDPR",
      "url": "https://azfun-smartgdpr-client.azurewebsites.net/api/RequestHandler",
      "contractType": "Unknown",
      "authType": "WebKey",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-03-28T14:02:10Z",
      "modifiedOn": "2025-03-28T14:02:10Z"
    },
    {
      "id": "3459eb42-b3c2-ea11-a812-000d3a4ab9f9",
      "name": "SI.AZURE.Functions.Membership",
      "url": "https://func-dev-aop-smart-membership-uks-01.azurewebsites.net/api/RequestHandler",
      "contractType": "Unknown",
      "authType": "WebKey",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 3,
      "isManaged": true,
      "createdOn": "2025-03-28T13:49:19Z",
      "modifiedOn": "2025-10-14T14:17:49Z"
    },
```


---

Next - lets look at this tool: `analyze-flow-complexity` 

Similar to the previous tool - we need to extract any url that is called from within the flow to verify that data is flowing the right way. 
Low hanging fruit: 
- for each flow, include a list of each url that is being called. FYI these are usually captured in env variables, in such a case list both the env varibale name from the powerplaatform solution and the url for that environemnt. 
- We also need to check if each flow has any hard-coded clientids or clientsecrets - obviously do not include the secret itself in the report you output, just a warning message instead.


---

New tool: `verify-env-variables` (or similar name, if you can improve it)

Similar/identical to the fist tool, the agent needs ot be able to optionally pass in the client and environment so that the tools can check all existing env variables. 
Output: 
- list of diverging urls/variables (i.e that do not contain at least one of the strings the agent provided, eg aop-dev, dev-aop)
- Optional flag for the tool to also return all env variables (only inldue their value if it is not a clientid or clientsecret)
- if none are provided, then just output the full list

---

Next, lets look at this tool: `generate-integration-audit-report`

In the current version of the output, I can see tables being truncated like this:  

| SI.CRM.Membership.ChangeFinanceDetailsQueue | EventHub | (internal) | 0 |
| ... | ... | ... | ... |
| *6 more endpoints* | | | |

-> Do not do that - always include all rows. 

Also, as per the tools above, the agent needs to be able to provide cleint and env so that any diverging urls can be highlighted at the top of the report. 


---

Next plan after improving the tools: I want to be able to run each of these in a pipeline against multiple client environemnts and compare the environments. here the output should be both what tools will do already (i.e. check for consistency and correct urls in each environment) as well as comparing each within each environment to make sure they are all different across environemnts

Do not implement anything related to this, just keep this in mind - we already have an 'automation health monitor' pipeline that would pick up the logic from these tools and re-use them, so that we get consistent output from both an agent usign the tool and the pipeline runnign after each deployment - read this: /Users/klemensstelk/Repo/github-klemensms/Automation-Health-Monitor/docs/documentation/architecture-overview.md


---


Question: the output of each of the above tools is potentially quite large - can they be autoamtically provided as a .md file for the agent to store locally and read there? (to avoi blowing the context window straight away?)


ALso read this for background knowledge: `/Users/klemensstelk/Downloads/SI Naming of Azure resources.md`

Append this document with a plan to improve and extend the tool: `/Users/klemensstelk/Repo/github-klemensms/mcp-consultant-tools/docs/plans/2026_02_08-environment-investigation-tools-v2.md`

ask me any questions you have before/during /after writing the plan.  




Appendix - Smartimpact (SI) naming conventions

# Naming of Azure resources
Follow Microsoft guidelines:
https://learn.microsoft.com/en-us/azure/cloud-adoption-framework/ready/azure-best-practices/resource-naming
https://learn.microsoft.com/en-us/azure/cloud-adoption-framework/ready/azure-best-practices/resource-abbreviations

## Patterns
- All resources names must be lowercase.
- For resource types which don't have (ridiculous) length limitations, separate parts with dashes (-).
- Always include an "instance suffix" even it you think there will never be another version or reason to deploy a second or third set of resources.
- Env short codes - dev for Development, uat for UAT, prod for Production, qa for QA, trn for Training
- Env tiny codes - d for Development, u for UAT, p for Production, q for QA, t for Training
- Location abbreviations - uks for UK South, eun for North Europe. Check MS doc for further locations.

## Table of resource types, examples and descriptions

| Resource type           | Pattern                                                                                  | Example                   | Example Description                                                                           |
|-------------------------|------------------------------------------------------------------------------------------|---------------------------|-----------------------------------------------------------------------------------------------|
| Resource group          | rg-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix}   | rg-uat-basw-int-uks-01    | BASW client's UAT environment's 1st Integration workload in UK South                          |
| Log analytics workspace | log-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix}  | log-uat-basw-web-uks-01   | BASW client's UAT Web workload's shared Log Analytics workspace in UK South                   |
| App service plan        | asp-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix}  | asp-uat-tboi-web-uks-01   | TBOI client's UAT Web App (i.e. **smart**portal) App Service Plan in Web workload in UK South |
| App service             | app-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix}  | app-uat-basw-web-uks-01   | BASW client's UAT Web App (i.e. **smart**portal) App Service in Web workload in UK South      |
| Application Insights    | appi-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix} | appi-uat-nhsp-web-uks-01  | NHSP client's UAT Web workload's shared Application Insights instance in UK South             |
| Key Vault               | kv{env tiny code}{client code}{workload}{location abbreviation}{instance suffix}         | kvpbaswwebuks01           | BASW client's Prod environment Web workload's shared Key Vault instance in UK South           |
| Storage Account         | st{env tiny code}{client code}{workload}{location abbreviation}{instance suffix}         | stdbaswfileuploaduks01    | BASW client's Dev environment File Upload workload's Storage Account instance in UK South     |
| Service Bus Namespace   | sb-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix}   | sb-prod-basw-web-uks-01   | BASW client's Prod environment Web workload's Service Bus Namespace instance in UK South      |
| SQL Server              | sql-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix}  | sql-uat-sidemo-das-uks-01 | SmartImpact Demo UAT environment DAS workload's SQL server instance in UK South               |
| Azure Cache for Redis | redis-{env short code}-{client code}-{location abbreviation}-{instance suffix} | redis-dev-cii-uks-01 | CII client's DEV environment Azure Cache for Redis instance in UK South |
| Spoke Virtual Network | vnet-{env group}-{client code}-{workload}-{location abbreviation}-{instance suffix} | vnet-prod-neu-spoke-uks-01 , vnet-nonprod-neu-spoke-uks-01 | NEU virtual network for spokes |
| Hub Virtual Network | vnet-{client code}-{workload}-{location abbreviation}-{instance suffix} | vnet-neu-hub-uks-01 | NEU virtual network hub |
| Network Security Group | nsg-{env short code}-{client code}-{workload}-{location abbreviation}-{instance suffix} | nsg-dev-neu-bastion-uks-01 | NEU client's DEV environment bastion NSG in UK South |
| Azure Firewall | afw-{client code}-hub-{location abbreviation}-{instance suffix} | afw-neu-uks-01 | NEU client's DEV environment Azure Firewall instance in UK South |
| Azure Firewall Policy | afwp-{client code}-hub-{location abbreviation}-{instance suffix} | afwp-neu-uks-01 | NEU client's DEV environment Azure Firewall Policy instance in UK South |
| Bastion | bas-{client code}-{location abbreviation}-{instance suffix} | bas-neu-uks-01 | NEU client's DEV environment Bastion instance in UK South |
| Public IP | pip-{client code}-{workload}-{location abbreviation}-{instance suffix} | pip-neu-bastion-uks-01 | NEU client's DEV environment Public IP for Bastion instance in UK South |
| Virtual Machine | vm-{client code}-{workload}-{location abbreviation}-{instance suffix} | vm-neu-devopsagent-uks-01 | NEU client's DEV environment Virtual Machine for Azure DevOps Agents instance in UK South |
| Route Table | rt-{env group}-{client code}-{location abbreviation}-{instance suffix} | rt-nonprod-neu-uks-01 | NEU client's NonProd Spoke Route Table instance in UK South |

# Tagging of Azure resources
Following Microsoft guidelines:
https://learn.microsoft.com/en-us/azure/cloud-adoption-framework/ready/azure-best-practices/resource-tagging

# Standard resource groups
| Resource group name | Purpose | Example |
|-|-|-|
| rg-{env short code}-{client code}-**log**-{location abbreviation}-{instance suffix} | Shared Log Analytics Workspaces per environment | rg-prod-cqi-log-uks-01 |
| rg-**nonprod**-{client code}-**shared**-{location abbreviation}-{instance suffix} | Shared App Service Plans for non-prod environments e.g. Dev and UAT | rg-nonprod-cqi-shared-uks-01 |
| rg-**prod**-{client code}-**shared**-{location abbreviation}-{instance suffix} | Shared App Service Plans for prod environments e.g. Prod and Training | rg-prod-cqi-shared-uks-01 |
| rg-{env short code}-{client code}-**crm**-{location abbreviation}-{instance suffix} | Function Apps, Storage Accounts, Key Vaults for out-of-CRM processing | rg-prod-basw-crm-uks-01 would be for BASW Prod env |
| rg-{env short code}-{client code}-**web**-{location abbreviation}-{instance suffix} | Umbraco and Kentico app services, other Web Apps, Web related Function Apps, Service Bus namespace, SQL servers and database for Umbraco and Kentico | rg-prod-basw-web-uks-01 would be for BASW Prod env |
| rg-{env short code}-{client code}-**smartdxp**-{location abbreviation}-{instance suffix} | SmartDxp Umbraco app service and dependencies e.g. Service Bus namespace, SQL servers and database | rg-prod-basw-smartdxp-uks-01 would be for BASW Prod env |
| rg-{env short code}-{client code}-**sc**-{location abbreviation}-{instance suffix} | SmartConnectorCloud (SCC) components | rg-dev-basw-sc-uks-01 would be for BASW Dev env |
| rg-{env short code}-{client code}-**smartfileupload**-{location abbreviation}-{instance suffix} | SmartFileUpload components | rg-prod-basw-smartfileupload-uks-01 would be for BASW Prod env |
| rg-{env short code}-{client code}-**spg**-{location abbreviation}-{instance suffix} | SmartPaymentGateway (SPG) components | rg-dev-basw-spg-uks-01 would be for BASW Dev env |
| rg-{env short code}-{client code}-**identity**-{location abbreviation}-{instance suffix} | B2C tenant, Smart Auth components, Storage Account for B2C custom branding | rg-dev-rtpi-identity-uks-01 would be for RTPI Dev env |
| rg-{env short code}-{client code}-**int**-{location abbreviation}-{instance suffix} | Misc integration components | rg-uat-bera-int-uks-01 would be for BERAD UAT env |

Note: prior to this convention there was usage of "**shared**" resource groups. This should be avoided and gradually the shared resource groups should be removed and environment-specific components deployed to environment-specific resource groups.

