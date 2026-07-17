using System.Collections.Concurrent;
using Assurance.Core;
using Microsoft.Identity.Client;
using Microsoft.Identity.Client.Extensions.Msal;

namespace Assurance.Dataverse;

public sealed class PowerPlatformAuthService(IClientEnvironmentRepository environments) : IPowerPlatformAuthService
{
    private readonly ConcurrentDictionary<string, Lazy<Task<AuthClient>>> _clients = new(StringComparer.OrdinalIgnoreCase);
    private readonly ConcurrentDictionary<string, DeviceCodeState> _states = new(StringComparer.OrdinalIgnoreCase);

    public async Task<DeviceCodeState> StartSignInAsync(string clientRef, CancellationToken cancellationToken)
    {
        var client = await GetClientAsync(clientRef, cancellationToken);
        var existing = _states.GetValueOrDefault(clientRef);
        if (existing?.Status == "pending" && existing.ExpiresAt > DateTimeOffset.UtcNow) return existing;

        var starting = new DeviceCodeState("starting", Message: "Preparing Microsoft sign-in...");
        _states[clientRef] = starting;
        var detailsReady = new TaskCompletionSource<DeviceCodeState>(TaskCreationOptions.RunContinuationsAsynchronously);

        _ = Task.Run(async () =>
        {
            try
            {
                var result = await client.Application
                    .AcquireTokenWithDeviceCode(client.Scopes, code =>
                    {
                        var pending = new DeviceCodeState(
                            "pending",
                            code.UserCode,
                            code.VerificationUrl,
                            code.Message,
                            code.ExpiresOn);
                        _states[clientRef] = pending;
                        detailsReady.TrySetResult(pending);
                        return Task.CompletedTask;
                    })
                    .ExecuteAsync(CancellationToken.None);

                _states[clientRef] = new DeviceCodeState(
                    "authenticated",
                    Message: "Microsoft user sign-in completed.",
                    Account: ToAccount(result.Account));
            }
            catch (Exception error)
            {
                var failed = new DeviceCodeState("error", Message: "Microsoft user sign-in failed.", Error: FriendlyAuthError(error));
                _states[clientRef] = failed;
                detailsReady.TrySetResult(failed);
            }
        }, CancellationToken.None);

        var completed = await Task.WhenAny(detailsReady.Task, Task.Delay(TimeSpan.FromSeconds(15), cancellationToken));
        if (completed != detailsReady.Task) throw new AssuranceAuthenticationException("Microsoft sign-in could not be started.");
        var state = await detailsReady.Task;
        if (state.Status == "error") throw new AssuranceAuthenticationException(state.Error);
        return state;
    }

    public async Task<AuthStatus> GetStatusAsync(string clientRef, CancellationToken cancellationToken)
    {
        var client = await GetClientAsync(clientRef, cancellationToken);
        var accounts = await client.Application.GetAccountsAsync();
        var account = accounts.FirstOrDefault();
        if (account is null)
            return new AuthStatus("user", false, null, _states.GetValueOrDefault(clientRef));

        try
        {
            var result = await client.Application.AcquireTokenSilent(client.Scopes, account).ExecuteAsync(cancellationToken);
            return new AuthStatus("user", true, ToAccount(result.Account), _states.GetValueOrDefault(clientRef));
        }
        catch (MsalUiRequiredException)
        {
            var pending = new DeviceCodeState("error", Error: "Your Microsoft sign-in requires interaction. Sign in again.");
            return new AuthStatus("user", false, ToAccount(account), pending);
        }
    }

    public async Task<AuthStatus> SignOutAsync(string clientRef, CancellationToken cancellationToken)
    {
        var client = await GetClientAsync(clientRef, cancellationToken);
        foreach (var account in await client.Application.GetAccountsAsync())
            await client.Application.RemoveAsync(account);
        _states.TryRemove(clientRef, out _);
        return new AuthStatus("user", false, null, null);
    }

    public async Task<string> GetUserAccessTokenAsync(string clientRef, CancellationToken cancellationToken)
    {
        var client = await GetClientAsync(clientRef, cancellationToken);
        var account = (await client.Application.GetAccountsAsync()).FirstOrDefault()
            ?? throw new AssuranceAuthenticationException("Sign in with your Microsoft user account before using this authentication method.");
        try
        {
            return (await client.Application.AcquireTokenSilent(client.Scopes, account).ExecuteAsync(cancellationToken)).AccessToken;
        }
        catch (MsalUiRequiredException)
        {
            throw new AssuranceAuthenticationException("Your Microsoft sign-in has expired or requires interaction. Sign in again.");
        }
    }

    private async Task<AuthClient> GetClientAsync(string clientRef, CancellationToken cancellationToken)
    {
        var lazy = _clients.GetOrAdd(clientRef, key => new Lazy<Task<AuthClient>>(() => CreateClientAsync(key)));
        return await lazy.Value.WaitAsync(cancellationToken);
    }

    private async Task<AuthClient> CreateClientAsync(string clientRef)
    {
        var environment = await environments.GetAsync(clientRef, CancellationToken.None);
        if (string.IsNullOrWhiteSpace(environment.EnvironmentUrl) || string.IsNullOrWhiteSpace(environment.TenantId) || string.IsNullOrWhiteSpace(environment.UserClientId))
            throw new AssuranceValidationException("Microsoft user sign-in requires PP_ENVIRONMENT_URL, PP_TENANT_ID, and PP_USER_CLIENT_ID.");
        if (string.Equals(environment.ClientId, environment.UserClientId, StringComparison.OrdinalIgnoreCase))
            throw new AssuranceValidationException("PP_USER_CLIENT_ID must identify the separate public-client registration, not the confidential PP_CLIENT_ID.");

        var application = PublicClientApplicationBuilder
            .Create(environment.UserClientId)
            .WithAuthority(AzureCloudInstance.AzurePublic, environment.TenantId)
            .Build();
        var cacheDirectory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Assurance360", "msal");
        Directory.CreateDirectory(cacheDirectory);
        var storage = new StorageCreationPropertiesBuilder($"{environment.UserClientId}.cache", cacheDirectory).Build();
        var helper = await MsalCacheHelper.CreateAsync(storage);
        helper.RegisterCache(application.UserTokenCache);
        return new AuthClient(application, [$"{environment.EnvironmentUrl}/.default", "offline_access", "openid", "profile"], helper);
    }

    private static AuthAccount ToAccount(IAccount account) => new(account.Username, account.Username);
    private static string FriendlyAuthError(Exception error) => error is MsalServiceException service
        ? $"{service.ErrorCode}: {service.Message}"
        : error.Message;

    private sealed record AuthClient(IPublicClientApplication Application, string[] Scopes, MsalCacheHelper CacheHelper);
}
