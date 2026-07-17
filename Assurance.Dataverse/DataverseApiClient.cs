using System.Net.Http.Headers;
using System.Text.Json;
using Assurance.Core;
using Microsoft.Identity.Client;

namespace Assurance.Dataverse;

public sealed record DataverseAccount(
    string AccountId,
    string Name,
    string AccountNumber,
    string Owner,
    string CreatedOn,
    string ModifiedOn);

public interface IDataverseClient
{
    Task<IReadOnlyList<DataverseAccount>> GetAccountsAsync(CancellationToken cancellationToken);
}

public interface IDataverseClientFactory
{
    Task<IDataverseClient> CreateAsync(string clientRef, string authMethod, CancellationToken cancellationToken);
}

public sealed class DataverseClientFactory(
    IClientEnvironmentRepository environments,
    IPowerPlatformAuthService userAuth,
    ICredentialStore credentialStore,
    IHttpClientFactory httpClientFactory) : IDataverseClientFactory
{
    public async Task<IDataverseClient> CreateAsync(string clientRef, string authMethod, CancellationToken cancellationToken)
    {
        var environment = await environments.GetAsync(clientRef, cancellationToken);
        Validate(environment);
        string token;
        if (string.Equals(authMethod, "user", StringComparison.OrdinalIgnoreCase))
        {
            token = await userAuth.GetUserAccessTokenAsync(clientRef, cancellationToken);
        }
        else
        {
            if (string.IsNullOrWhiteSpace(environment.ClientId))
                throw new AssuranceValidationException("App Registration authentication requires PP_CLIENT_ID.");
            var secret = credentialStore.ReadSecret($"Assurance/{clientRef}/dataverseapi", $"Assurance/{clientRef}/pp");
            var application = ConfidentialClientApplicationBuilder
                .Create(environment.ClientId)
                .WithClientSecret(secret)
                .WithAuthority(AzureCloudInstance.AzurePublic, environment.TenantId)
                .Build();
            token = (await application.AcquireTokenForClient([$"{environment.EnvironmentUrl}/.default"]).ExecuteAsync(cancellationToken)).AccessToken;
        }

        return new DataverseApiClient(httpClientFactory.CreateClient("Dataverse"), environment.EnvironmentUrl, token);
    }

    private static void Validate(EnvironmentConfig environment)
    {
        if (string.IsNullOrWhiteSpace(environment.EnvironmentUrl) || string.IsNullOrWhiteSpace(environment.TenantId))
            throw new AssuranceValidationException("Dataverse configuration requires PP_ENVIRONMENT_URL and PP_TENANT_ID.");
    }
}

internal sealed class DataverseApiClient(HttpClient httpClient, string environmentUrl, string accessToken) : IDataverseClient
{
    public async Task<IReadOnlyList<DataverseAccount>> GetAccountsAsync(CancellationToken cancellationToken)
    {
        const string query = "api/data/v9.2/accounts?$select=name,accountid,accountnumber,_ownerid_value,createdon,modifiedon&$orderby=name%20asc&$top=20";
        using var request = new HttpRequestMessage(HttpMethod.Get, $"{environmentUrl}/{query}");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.TryAddWithoutValidation("OData-MaxVersion", "4.0");
        request.Headers.TryAddWithoutValidation("OData-Version", "4.0");
        request.Headers.TryAddWithoutValidation("Prefer", "odata.include-annotations=\"OData.Community.Display.V1.FormattedValue\"");
        using var response = await httpClient.SendAsync(request, cancellationToken);
        var content = await response.Content.ReadAsStringAsync(cancellationToken);
        if (!response.IsSuccessStatusCode)
            throw new HttpRequestException($"Dataverse request failed with HTTP {(int)response.StatusCode}: {content[..Math.Min(content.Length, 1000)]}");

        using var document = JsonDocument.Parse(content);
        return document.RootElement.GetProperty("value").EnumerateArray().Select(MapAccount).ToArray();
    }

    private static DataverseAccount MapAccount(JsonElement account)
    {
        static string Value(JsonElement item, string name) => item.TryGetProperty(name, out var value) ? value.ToString() : "";
        return new DataverseAccount(
            Value(account, "accountid"),
            Value(account, "name") is { Length: > 0 } name ? name : "(no name)",
            Value(account, "accountnumber"),
            Value(account, "_ownerid_value@OData.Community.Display.V1.FormattedValue"),
            Value(account, "createdon"),
            Value(account, "modifiedon"));
    }
}
