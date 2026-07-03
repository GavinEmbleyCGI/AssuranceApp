targetScope = 'resourceGroup'

@description('Short workload name used in resource names.')
param workloadName string = 'assurance'

@description('Environment name such as dev, test, uat, or prod.')
@allowed([
  'dev'
  'test'
  'uat'
  'prod'
])
param environmentName string

@description('Azure region for all resources.')
param location string = resourceGroup().location

@description('Tags applied to all resources.')
param tags object = {}

@description('Linux App Service Plan SKU.')
param appServicePlanSku object = {
  name: 'B1'
  tier: 'Basic'
  capacity: 1
}

@description('Node runtime for the Linux App Service.')
param nodeLinuxFxVersion string = 'NODE|20-lts'

@description('Microsoft Entra tenant ID used for App Service Authentication.')
param entraTenantId string

@description('Client ID of the Entra app registration used by App Service Authentication.')
param entraClientId string

@description('Allowed audiences for App Service Authentication token validation.')
param entraAllowedAudiences array = [
  'api://${entraClientId}'
]

@description('Optional Entra group object IDs allowed by App Service Authentication before app-side authorization. Leave empty to rely on Enterprise App assignment and app roles.')
param entraAllowedGroupObjectIds array = []

@description('Application setting values that are not secrets. Do not put secret values here.')
param additionalAppSettings object = {}

@description('Whether public network access should be enabled for the web app.')
@allowed([
  'Enabled'
  'Disabled'
])
param webPublicNetworkAccess string = 'Enabled'

@description('Whether public network access should be enabled for Key Vault.')
@allowed([
  'Enabled'
  'Disabled'
])
param keyVaultPublicNetworkAccess string = 'Enabled'

@description('Whether public network access should be enabled for the storage account.')
@allowed([
  'Enabled'
  'Disabled'
])
param storagePublicNetworkAccess string = 'Enabled'

var nameBase = toLower('${workloadName}-${environmentName}')
var compactNameBase = toLower(replace('${workloadName}${environmentName}', '-', ''))
var appServicePlanName = 'asp-${nameBase}'
var webAppName = 'app-${nameBase}-${uniqueString(resourceGroup().id)}'
var identityName = 'id-${nameBase}'
var keyVaultName = take('kv-${compactNameBase}-${uniqueString(resourceGroup().id)}', 24)
var storageAccountName = take(toLower('st${compactNameBase}${uniqueString(resourceGroup().id)}'), 24)
var logAnalyticsName = 'log-${nameBase}'
var appInsightsName = 'appi-${nameBase}'

var reportContainerName = 'reports'
var uploadContainerName = 'uploads'
var tempCodeReviewContainerName = 'temp-code-review'

var baseAppSettings = {
  NODE_ENV: environmentName == 'prod' ? 'production' : environmentName
  PORT: '8080'
  WEBSITE_NODE_DEFAULT_VERSION: '~20'
  SCM_DO_BUILD_DURING_DEPLOYMENT: 'true'
  ASSURANCE_HOSTING_MODE: 'azure'
  REPORT_STORAGE_ACCOUNT: storage.name
  REPORT_CONTAINER: reportContainerName
  UPLOAD_CONTAINER: uploadContainerName
  TEMP_CODE_REVIEW_CONTAINER: tempCodeReviewContainerName
  KEY_VAULT_URI: keyVault.properties.vaultUri
  APPLICATIONINSIGHTS_CONNECTION_STRING: appInsights.properties.ConnectionString
  APPINSIGHTS_INSTRUMENTATIONKEY: appInsights.properties.InstrumentationKey
}

var appSettings = union(baseAppSettings, additionalAppSettings)

resource managedIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: identityName
  location: location
  tags: tags
}

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: logAnalyticsName
  location: location
  tags: tags
  properties: {
    sku: {
      name: 'PerGB2018'
    }
    retentionInDays: 90
  }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: appInsightsName
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
  }
}

resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: storageAccountName
  location: location
  tags: tags
  sku: {
    name: 'Standard_LRS'
  }
  kind: 'StorageV2'
  properties: {
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    minimumTlsVersion: 'TLS1_2'
    publicNetworkAccess: storagePublicNetworkAccess
    supportsHttpsTrafficOnly: true
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    deleteRetentionPolicy: {
      enabled: true
      days: 30
    }
    containerDeleteRetentionPolicy: {
      enabled: true
      days: 30
    }
  }
}

resource reportsContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: reportContainerName
  properties: {
    publicAccess: 'None'
  }
}

resource uploadsContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: uploadContainerName
  properties: {
    publicAccess: 'None'
  }
}

resource tempCodeReviewContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: tempCodeReviewContainerName
  properties: {
    publicAccess: 'None'
  }
}

resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: keyVaultName
  location: location
  tags: tags
  properties: {
    tenantId: entraTenantId
    sku: {
      family: 'A'
      name: 'standard'
    }
    enablePurgeProtection: true
    enableRbacAuthorization: true
    publicNetworkAccess: keyVaultPublicNetworkAccess
    softDeleteRetentionInDays: 90
  }
}

resource appServicePlan 'Microsoft.Web/serverfarms@2022-09-01' = {
  name: appServicePlanName
  location: location
  tags: tags
  kind: 'linux'
  sku: appServicePlanSku
  properties: {
    reserved: true
  }
}

resource webApp 'Microsoft.Web/sites@2022-09-01' = {
  name: webAppName
  location: location
  tags: tags
  kind: 'app,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${managedIdentity.id}': {}
    }
  }
  properties: {
    serverFarmId: appServicePlan.id
    httpsOnly: true
    publicNetworkAccess: webPublicNetworkAccess
    keyVaultReferenceIdentity: managedIdentity.id
    siteConfig: {
      alwaysOn: true
      ftpsState: 'Disabled'
      http20Enabled: true
      linuxFxVersion: nodeLinuxFxVersion
      minTlsVersion: '1.2'
      use32BitWorkerProcess: false
    }
  }
}

resource webAppSettings 'Microsoft.Web/sites/config@2022-09-01' = {
  parent: webApp
  name: 'appsettings'
  properties: appSettings
}

resource webAuth 'Microsoft.Web/sites/config@2022-09-01' = {
  parent: webApp
  name: 'authsettingsV2'
  properties: {
    platform: {
      enabled: true
      runtimeVersion: '~1'
    }
    globalValidation: {
      requireAuthentication: true
      unauthenticatedClientAction: 'RedirectToLoginPage'
      redirectToProvider: 'azureactivedirectory'
    }
    httpSettings: {
      requireHttps: true
      routes: {
        apiPrefix: '/.auth'
      }
    }
    identityProviders: {
      azureActiveDirectory: {
        enabled: true
        isAutoProvisioned: false
        registration: {
          clientId: entraClientId
          openIdIssuer: '${environment().authentication.loginEndpoint}${entraTenantId}/v2.0'
        }
        validation: {
          allowedAudiences: entraAllowedAudiences
          jwtClaimChecks: {
            allowedGroups: entraAllowedGroupObjectIds
          }
        }
      }
    }
    login: {
      tokenStore: {
        enabled: true
      }
    }
  }
}

resource keyVaultSecretsUserAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, managedIdentity.id, 'Key Vault Secrets User')
  scope: keyVault
  properties: {
    principalId: managedIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6')
  }
}

resource storageBlobContributorAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(storage.id, managedIdentity.id, 'Storage Blob Data Contributor')
  scope: storage
  properties: {
    principalId: managedIdentity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', 'ba92f5b4-2d11-453d-a403-e96b0029cfe')
  }
}

resource webDiagnostics 'Microsoft.Insights/diagnosticSettings@2021-05-01-preview' = {
  name: 'send-to-log-analytics'
  scope: webApp
  properties: {
    workspaceId: logAnalytics.id
    logs: [
      {
        category: 'AppServiceHTTPLogs'
        enabled: true
      }
      {
        category: 'AppServiceConsoleLogs'
        enabled: true
      }
      {
        category: 'AppServiceAppLogs'
        enabled: true
      }
      {
        category: 'AppServiceAuditLogs'
        enabled: true
      }
      {
        category: 'AppServicePlatformLogs'
        enabled: true
      }
    ]
    metrics: [
      {
        category: 'AllMetrics'
        enabled: true
      }
    ]
  }
}

output webAppName string = webApp.name
output webAppUrl string = 'https://${webApp.properties.defaultHostName}'
output managedIdentityClientId string = managedIdentity.properties.clientId
output managedIdentityPrincipalId string = managedIdentity.properties.principalId
output keyVaultName string = keyVault.name
output keyVaultUri string = keyVault.properties.vaultUri
output storageAccountName string = storage.name
output reportsContainer string = reportsContainer.name
output uploadsContainer string = uploadsContainer.name
output tempCodeReviewContainer string = tempCodeReviewContainer.name
output appInsightsName string = appInsights.name
