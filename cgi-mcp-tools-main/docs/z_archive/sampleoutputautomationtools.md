# Sample Output: Integration Audit Tools

**Generated:** 2026-01-28
**Environment:** aopdev.crm11.dynamics.com

This document contains sample outputs from the 4 new integration audit tools for review.

---

## 1. get-service-endpoints

**Purpose:** Discover all service endpoints (webhooks, Azure Service Bus, REST) configured in the environment.

### Output

```
Service Endpoints (16 found):
```

```json
{
  "endpoints": [
    {
      "id": "fadc3b14-a91b-e611-8103-00155dbd6a1d",
      "name": "IoT Message",
      "url": null,
      "contractType": "Webhook",
      "authType": "Anonymous",
      "connectionMode": "Normal",
      "description": "This endpoint is used to send Azure Service Bus messages to register an IoT device or to send commands to an IoT device.",
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-01-18T02:53:21Z",
      "modifiedOn": "2025-01-18T02:53:21Z"
    },
    {
      "id": "d171b739-35b9-ed11-b594-6045bd062527",
      "name": "Managed Data Lake",
      "url": null,
      "contractType": "Unknown",
      "authType": "Anonymous",
      "connectionMode": "Normal",
      "description": "This endpoint is used to send Dataverse events to an event store in Managed Data Lake.",
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-01-18T00:19:13Z",
      "modifiedOn": "2025-05-30T21:31:20Z"
    },
    {
      "id": "d0d966bf-19cb-ea11-a812-000d3a340464",
      "name": "orch-engine-eventrelaysvc-cdsevents",
      "url": null,
      "contractType": "Unknown",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-01-18T05:51:09Z",
      "modifiedOn": "2026-01-05T19:59:31Z"
    },
    {
      "id": "8babab5d-4459-4856-b908-0b2c54bf5e97",
      "name": "orch-engine-nrt-cdsevents",
      "url": null,
      "contractType": "Unknown",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-01-18T05:51:09Z",
      "modifiedOn": "2026-01-05T19:59:31Z"
    },
    {
      "id": "006d5138-fdb6-ea11-a813-000d3a102d7a",
      "name": "orch-engine-workflowsvc-cdsevents",
      "url": null,
      "contractType": "Unknown",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-01-18T05:51:09Z",
      "modifiedOn": "2026-01-05T19:59:30Z"
    },
    {
      "id": "226ce23c-0b40-f011-877a-6045bd0f8167",
      "name": "sb-dev-aop-int-uks-01 (aop-crm-localitycontactassignments)",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": false,
      "createdOn": "2025-06-02T23:42:29Z",
      "modifiedOn": "2025-06-02T23:43:44Z"
    },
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
    {
      "id": "38b8c9c7-a896-ef11-8a69-6045bdf5d5bb",
      "name": "SI.CRM.Membership.ChangeFinanceDetailsQueue",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-03-28T13:49:19Z",
      "modifiedOn": "2025-10-14T14:17:49Z"
    },
    {
      "id": "3a322450-d196-ef11-8a69-6045bdf5d5bb",
      "name": "SI.CRM.Membership.MembershipGeneratePaymentsQueue",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-03-28T13:49:19Z",
      "modifiedOn": "2025-10-14T14:17:49Z"
    },
    {
      "id": "8c11c976-1c92-ef11-8a69-6045bdf5d5bb",
      "name": "SI.CRM.Membership.MembershipInvoiceProcessingQueue",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-03-28T13:49:19Z",
      "modifiedOn": "2025-10-14T14:17:49Z"
    },
    {
      "id": "e655c998-6406-f011-bae3-002248016da4",
      "name": "smartauth-contact-merges",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": "Service Endpoint for SmartAuth related events in CRM",
      "messageStepCount": 0,
      "isManaged": true,
      "createdOn": "2025-08-05T16:24:11Z",
      "modifiedOn": "2025-10-24T11:48:11Z"
    },
    {
      "id": "81c71953-ba67-f011-bec2-000d3a470345",
      "name": "SmartFinanceExport: Export Records Queue",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 1,
      "isManaged": true,
      "createdOn": "2025-11-07T15:19:20Z",
      "modifiedOn": "2025-12-16T10:14:12Z"
    },
    {
      "id": "5cae3c91-ba67-f011-bec2-000d3a470345",
      "name": "SmartFinanceExport: Import Confirm Data Queue",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 1,
      "isManaged": true,
      "createdOn": "2025-11-07T15:19:20Z",
      "modifiedOn": "2025-12-16T10:15:16Z"
    },
    {
      "id": "f15b40a3-ba67-f011-bec2-000d3a470345",
      "name": "SmartFinanceExport: Load Data Queue",
      "url": null,
      "contractType": "EventHub",
      "authType": "HttpHeader",
      "connectionMode": "Normal",
      "description": null,
      "messageStepCount": 1,
      "isManaged": true,
      "createdOn": "2025-11-07T15:19:20Z",
      "modifiedOn": "2025-12-16T10:10:06Z"
    }
  ],
  "summary": {
    "total": 16,
    "byType": {
      "Webhook": 1,
      "Unknown": 7,
      "EventHub": 8
    },
    "byAuthType": {
      "Anonymous": 2,
      "HttpHeader": 11,
      "WebKey": 3
    }
  }
}
```

---

## 2. get-webhook-registrations

**Purpose:** List all webhook-type SDK message processing steps that call external endpoints.

### Output

```
Webhook Registrations (20 found, 20 enabled):
```

```json
{
  "webhooks": [
    {
      "id": "345eb46f-a667-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msgdpr_ConsentIsInitialized",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "f4095090-a767-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_GwennolCheckSpamScore",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "be5bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_GetContentIdeas",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "c65bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_GetKeyPoints",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "cc5bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_GetSeedDataGenerationStatus",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "d25bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_RewriteText",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "d95bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_SetSuggestionsSelected",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "df5bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_StartSeedDataGeneration",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "e55bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_SummarizeText",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "ed5bad0c-a967-f011-bec3-000d3a0b3ed8",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_SurveyFeedback",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "a814c164-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "_Downloademailasattachment",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "c414c164-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Create",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "ca14c164-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Update",
      "filteringAttributes": [
        "linkedby"
      ],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "e214c164-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Create",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "e414c164-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Update",
      "filteringAttributes": [
        "linkedon"
      ],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "66d9ce6a-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Create",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "69d9ce6a-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Update",
      "filteringAttributes": [
        "unlinkedby"
      ],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "82d9ce6a-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Create",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "86d9ce6a-51b0-f011-bbd2-000d3a7efe01",
      "name": "",
      "triggerEntity": "chat",
      "triggerMessage": "Update",
      "filteringAttributes": [
        "unlinkedon"
      ],
      "asyncMode": false,
      "stage": "PreOperation",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    },
    {
      "id": "e9f27cdf-9d67-f011-bec2-000d3a7ffc1b",
      "name": "",
      "triggerEntity": "none",
      "triggerMessage": "msdyncrm_GetDesignerFeatureAvailabilities",
      "filteringAttributes": [],
      "asyncMode": false,
      "stage": "Unknown",
      "serviceEndpointId": "6237eef9-3a11-4c09-b197-96fd9cb134dd",
      "isManaged": false,
      "statusCode": 1,
      "enabled": true
    }
  ],
  "summary": {
    "total": 20,
    "byEntity": {
      "none": 12,
      "chat": 8
    },
    "byMessage": {
      "msgdpr_ConsentIsInitialized": 1,
      "msdyncrm_GwennolCheckSpamScore": 1,
      "msdyncrm_GetContentIdeas": 1,
      "msdyncrm_GetKeyPoints": 1,
      "msdyncrm_GetSeedDataGenerationStatus": 1,
      "msdyncrm_RewriteText": 1,
      "msdyncrm_SetSuggestionsSelected": 1,
      "msdyncrm_StartSeedDataGeneration": 1,
      "msdyncrm_SummarizeText": 1,
      "msdyncrm_SurveyFeedback": 1,
      "_Downloademailasattachment": 1,
      "Create": 4,
      "Update": 4,
      "msdyncrm_GetDesignerFeatureAvailabilities": 1
    },
    "enabledCount": 20,
    "disabledCount": 0
  }
}
```

---

## 3. analyze-flow-complexity

**Purpose:** Calculate complexity scores and risk levels for Power Automate flows.

### Output

```
Flow Complexity Analysis (11 flows):
- Average Score: 23
- By Risk: Low=5, Medium=6, High=0, Critical=0
```

```json
{
  "flows": [
    {
      "id": "d82eb28c-6baa-f011-bbd3-7ced8d99034f",
      "name": "Membership Update Application | Submit Application",
      "complexity": {
        "score": 7,
        "riskLevel": "Low",
        "breakdown": {
          "actionCount": 3,
          "uniqueConnectors": 1,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 1,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 0
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": false,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "f0cbac38-c1f3-f011-8407-7c1e522d8954",
      "name": "Test Table | Clone",
      "complexity": {
        "score": 4,
        "riskLevel": "Low",
        "breakdown": {
          "actionCount": 2,
          "uniqueConnectors": 1,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 0,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 0
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": false,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps"
      ],
      "triggerType": "manual",
      "state": "Activated"
    },
    {
      "id": "b368ea3d-67ae-f011-bbd3-7c1e520388dd",
      "name": "Membership Application | Submit Application",
      "complexity": {
        "score": 7,
        "riskLevel": "Low",
        "breakdown": {
          "actionCount": 3,
          "uniqueConnectors": 1,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 1,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 0
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": false,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "199f1645-9eb5-f011-bbd3-7c1e520388dd",
      "name": "Membership Action | Submit Card Payment From Portal",
      "complexity": {
        "score": 3,
        "riskLevel": "Low",
        "breakdown": {
          "actionCount": 1,
          "uniqueConnectors": 1,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 0,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 0
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": false,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps_1"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "98d23ddc-38b6-f011-bbd3-7ced8d99033e",
      "name": "Invoice | Execute Portal Payment",
      "complexity": {
        "score": 3,
        "riskLevel": "Low",
        "breakdown": {
          "actionCount": 1,
          "uniqueConnectors": 1,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 0,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 0
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": false,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps_1"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "43f076b2-e636-ea11-a813-000d3a3a705d",
      "name": "SmartGroup Created - Microsoft 365 group [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]",
      "complexity": {
        "score": 38,
        "riskLevel": "Medium",
        "breakdown": {
          "actionCount": 22,
          "uniqueConnectors": 3,
          "httpConnectors": 1,
          "premiumConnectors": 0,
          "conditions": 2,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 1
        },
        "flags": {
          "usesHttp": true,
          "usesPremium": false,
          "hasErrorHandling": true,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps_1"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "a097a0bc-5a24-ed11-b83d-000d3ab54a33",
      "name": "SmartGroup Created - Microsoft Team [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]",
      "complexity": {
        "score": 31,
        "riskLevel": "Medium",
        "breakdown": {
          "actionCount": 22,
          "uniqueConnectors": 2,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 2,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 1
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": true,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps",
        "shared_teams"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "600a9897-63f1-f011-8406-7c1e5203f38c",
      "name": "Copy of - SmartGroup Created - Microsoft 365 group [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBE",
      "complexity": {
        "score": 40,
        "riskLevel": "Medium",
        "breakdown": {
          "actionCount": 24,
          "uniqueConnectors": 3,
          "httpConnectors": 1,
          "premiumConnectors": 0,
          "conditions": 2,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 1
        },
        "flags": {
          "usesHttp": true,
          "usesPremium": false,
          "hasErrorHandling": true,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps_1"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Draft"
    },
    {
      "id": "e07b726b-7c37-ea11-a813-000d3a3a705d",
      "name": "SmartMember Created -> Member or Guest [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]",
      "complexity": {
        "score": 49,
        "riskLevel": "Medium",
        "breakdown": {
          "actionCount": 29,
          "uniqueConnectors": 4,
          "httpConnectors": 1,
          "premiumConnectors": 0,
          "conditions": 3,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 1
        },
        "flags": {
          "usesHttp": true,
          "usesPremium": false,
          "hasErrorHandling": true,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps_1"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Activated"
    },
    {
      "id": "e9020c14-7130-ea11-a810-000d3a3a7a43",
      "name": "SmartMember Deactivated -> Remove From Group",
      "complexity": {
        "score": 42,
        "riskLevel": "Medium",
        "breakdown": {
          "actionCount": 24,
          "uniqueConnectors": 3,
          "httpConnectors": 1,
          "premiumConnectors": 0,
          "conditions": 3,
          "loops": 0,
          "parallelBranches": 0,
          "errorScopes": 1
        },
        "flags": {
          "usesHttp": true,
          "usesPremium": false,
          "hasErrorHandling": true,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps"
      ],
      "triggerType": "shared_commondataserviceforapps trigger",
      "state": "Draft"
    },
    {
      "id": "1fdec8e5-1f57-f011-877b-6045bd95a6af",
      "name": "Membership Package | Clone Package",
      "complexity": {
        "score": 34,
        "riskLevel": "Medium",
        "breakdown": {
          "actionCount": 21,
          "uniqueConnectors": 1,
          "httpConnectors": 0,
          "premiumConnectors": 0,
          "conditions": 1,
          "loops": 3,
          "parallelBranches": 0,
          "errorScopes": 0
        },
        "flags": {
          "usesHttp": false,
          "usesPremium": false,
          "hasErrorHandling": false,
          "hasExternalTrigger": true,
          "hasParallelExecution": false
        }
      },
      "connectors": [
        "shared_commondataserviceforapps"
      ],
      "triggerType": "manual",
      "state": "Activated"
    }
  ],
  "summary": {
    "total": 11,
    "byRiskLevel": {
      "Low": 5,
      "Medium": 6,
      "High": 0,
      "Critical": 0
    },
    "averageComplexity": 23,
    "highRiskFlows": []
  }
}
```

---

## 4. generate-integration-audit-report

**Purpose:** Generate a comprehensive top-down integration audit report.

### Markdown Output

```markdown
# Integration Audit Report

**Generated:** 2026-01-28T02:30:10.953Z
**Environment:** https://aopdev.crm11.dynamics.com/

## Executive Summary

| Metric | Count |
|--------|-------|
| Power Automate Flows | 11 |
| Plugin Assemblies | 3 |
| Service Endpoints | 16 |
| Webhook Registrations | 100 |
| **Overall Risk Level** | **High** |

## Risk Assessment

| Factor | Severity | Details |
|--------|----------|---------|
| Service Endpoints | Medium | 16 external service endpoint(s) configured |
| Webhooks | Medium | 100 webhook registration(s) found |
| HTTP Flows | High | 4 flow(s) making HTTP/REST calls to external systems |

### Recommendations

- Review HTTP flows for proper error handling and retry logic

## Outbound Integrations (Data Leaving)

### Service Endpoints

| Name | Type | URL | Steps |
|------|------|-----|-------|
| IoT Message | Webhook | (internal) | 0 |
| Managed Data Lake | Unknown | (internal) | 0 |
| orch-engine-eventrelaysvc-cdsevents | Unknown | (internal) | 0 |
| orch-engine-nrt-cdsevents | Unknown | (internal) | 0 |
| orch-engine-workflowsvc-cdsevents | Unknown | (internal) | 0 |
| sb-dev-aop-int-uks-01 (aop-crm-localitycontactassignments) | EventHub | (internal) | 0 |
| SI.AZURE.Functions.Finance | Unknown | https://func-dev-aop-smart-finance-uks-01.azureweb... | 5 |
| SI.AZURE.Functions.GDPR | Unknown | https://azfun-smartgdpr-client.azurewebsites.net/a... | 0 |
| SI.AZURE.Functions.Membership | Unknown | https://func-dev-aop-smart-membership-uks-01.azure... | 3 |
| SI.CRM.Membership.ChangeFinanceDetailsQueue | EventHub | (internal) | 0 |
| ... | ... | ... | ... |
| *6 more endpoints* | | | |

### Flows with HTTP/External Calls

- **SmartGroup Created - Microsoft 365 group [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]**
  - Connectors: shared_commondataserviceforapps_1
- **Copy of - SmartGroup Created - Microsoft 365 group [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBE**
  - Connectors: shared_commondataserviceforapps_1
- **SmartMember Created -> Member or Guest [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]**
  - Connectors: shared_commondataserviceforapps_1
- **SmartMember Deactivated -> Remove From Group**
  - Connectors: shared_commondataserviceforapps

## Inbound Integrations (Data Coming In)

### Webhook Registrations

| Name | Entity | Message | Status |
|------|--------|---------|--------|
|  | none | msgdpr_ConsentIsInitialized | Enabled |
|  | none | msdyncrm_GwennolCheckSpamScore | Enabled |
|  | none | msdyncrm_GetContentIdeas | Enabled |
|  | none | msdyncrm_GetKeyPoints | Enabled |
|  | none | msdyncrm_GetSeedDataGenerationStatus | Enabled |
|  | none | msdyncrm_RewriteText | Enabled |
|  | none | msdyncrm_SetSuggestionsSelected | Enabled |
|  | none | msdyncrm_StartSeedDataGeneration | Enabled |
|  | none | msdyncrm_SummarizeText | Enabled |
|  | none | msdyncrm_SurveyFeedback | Enabled |
| ... | ... | ... | ... |
| *90 more webhooks* | | | |

### Flows with External Triggers

- **Membership Update Application | Submit Application** (shared_commondataserviceforapps trigger)
- **Test Table | Clone** (manual)
- **Membership Application | Submit Application** (shared_commondataserviceforapps trigger)
- **Membership Action | Submit Card Payment From Portal** (shared_commondataserviceforapps trigger)
- **Invoice | Execute Portal Payment** (shared_commondataserviceforapps trigger)
- **SmartGroup Created - Microsoft 365 group [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]** (shared_commondataserviceforapps trigger)
- **SmartGroup Created - Microsoft Team [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]** (shared_commondataserviceforapps trigger)
- **Copy of - SmartGroup Created - Microsoft 365 group [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBE** (shared_commondataserviceforapps trigger)
- **SmartMember Created -> Member or Guest [IMPORTANT - EMAILS ARE SENT FROM ENTRA TO MEMBERS]** (shared_commondataserviceforapps trigger)
- **SmartMember Deactivated -> Remove From Group** (shared_commondataserviceforapps trigger)
- *...and 1 more flows*

## Flow Complexity Analysis

| Risk Level | Count |
|------------|-------|
| Low (0-20) | 5 |
| Medium (21-50) | 6 |
| High (51-100) | 0 |
| Critical (>100) | 0 |

**Average Complexity Score:** 23

## Plugin Inventory

**Total Assemblies:** 3

### Plugins with External Access

- **SI.AOP.CustomAPIs** (Sandbox)
- **SI.AOP.Plugins** (Sandbox)
- **SmartConnector.Infrastructure.Dataverse.Plugins** (Sandbox)

---

*Generated by MCP Consultant Tools - Integration Audit*
```

### JSON Summary Output

```json
{
  "summary": {
    "generatedAt": "2026-01-28T02:30:10.953Z",
    "environment": "https://aopdev.crm11.dynamics.com/",
    "flowCount": 11,
    "pluginCount": 3,
    "webhookCount": 100,
    "serviceEndpointCount": 16,
    "overallRiskLevel": "High"
  },
  "riskAssessment": {
    "overallRisk": "High",
    "factors": [
      {
        "factor": "Service Endpoints",
        "severity": "Medium",
        "details": "16 external service endpoint(s) configured"
      },
      {
        "factor": "Webhooks",
        "severity": "Medium",
        "details": "100 webhook registration(s) found"
      },
      {
        "factor": "HTTP Flows",
        "severity": "High",
        "details": "4 flow(s) making HTTP/REST calls to external systems"
      }
    ],
    "recommendations": [
      "Review HTTP flows for proper error handling and retry logic"
    ]
  },
  "outbound": {
    "serviceEndpointCount": 16,
    "httpFlowCount": 4,
    "externalPluginCount": 3
  },
  "inbound": {
    "webhookCount": 100,
    "externalTriggerFlowCount": 11
  },
  "complexity": {
    "byRiskLevel": {
      "Low": 5,
      "Medium": 6,
      "High": 0,
      "Critical": 0
    },
    "averageScore": 23
  }
}
```

---

## Complexity Scoring Reference

| Factor | Weight | Description |
|--------|--------|-------------|
| Action count | 1x | Base complexity per action |
| Unique connectors | 2x | Integration surface area |
| HTTP/REST connectors | 5x | External dependency risk |
| Premium connectors | 3x | Licensing/cost concern |
| Conditions/switches | 2x | Logic complexity |
| Loops | 3x | Iteration complexity |
| Parallel branches | 3x | Execution complexity |
| Error handling scopes | 1x | Sophistication indicator |

### Risk Levels

| Level | Score Range |
|-------|-------------|
| Low | 0-20 |
| Medium | 21-50 |
| High | 51-100 |
| Critical | >100 |
