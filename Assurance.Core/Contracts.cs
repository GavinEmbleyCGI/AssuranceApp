using System.Text.Json;
using System.Text.Json.Serialization;

namespace Assurance.Core;

public sealed class SkillRunRequest
{
    public SkillRunRequest() { }

    public SkillRunRequest(string client, string skillId, string authMethod = "appreg")
    {
        Client = client;
        SkillId = skillId;
        AuthMethod = authMethod;
    }

    public string Client { get; init; } = "";
    public string SkillId { get; init; } = "";
    public string AuthMethod { get; init; } = "appreg";

    [JsonExtensionData]
    public Dictionary<string, JsonElement> AdditionalValues { get; init; } = [];
}

public sealed record SkillParameter(bool Enabled, string? Label = null, bool? Multiple = null);

public sealed record SkillParameters(
    SkillParameter Solution,
    SkillParameter ReportingWindow);

public sealed record SkillDefinition(
    string Id,
    string DisplayName,
    string Type,
    string Summary,
    string Description,
    IReadOnlyList<string> Outputs,
    bool SupportsLocalSolution,
    string RunLabel,
    bool RequiresPowerPlatform,
    bool RequiresSolution,
    SkillParameters Parameters,
    bool Available = true,
    string AvailabilityLabel = "Ready",
    string AvailabilityMessage = "");

public interface ISkill
{
    SkillDefinition Definition { get; }
    Task<object> ExecuteAsync(SkillRunRequest request, CancellationToken cancellationToken);
}

public sealed record OutputFile(
    string Name,
    string Type,
    string Path,
    string RelativePath,
    string Url,
    bool Copyable = true);

public sealed record ClientEnvironment(
    string Name,
    string Ref,
    bool HasPowerPlatform,
    bool SupportsAppRegistrationAuth,
    bool SupportsUserAuth,
    bool HasGitHub,
    string EnvironmentUrl,
    string TenantId,
    string ClientId,
    string UserClientId,
    string GitHubHost,
    string GitHubOwner,
    string GitHubRepo);

public sealed record AssuranceClient(
    string Name,
    IReadOnlyList<ClientEnvironment> Environments,
    bool HasPowerPlatform,
    bool HasGitHub);

public sealed record EnvironmentConfig(
    string Ref,
    string EnvironmentPath,
    string EnvironmentUrl,
    string TenantId,
    string ClientId,
    string UserClientId,
    IReadOnlyDictionary<string, string> Values);

public interface IClientEnvironmentRepository
{
    Task<IReadOnlyList<AssuranceClient>> ListAsync(CancellationToken cancellationToken);
    Task<EnvironmentConfig> GetAsync(string clientRef, CancellationToken cancellationToken);
}

public sealed record DeviceCodeState(
    string Status,
    string UserCode = "",
    string VerificationUri = "",
    string Message = "",
    DateTimeOffset? ExpiresAt = null,
    AuthAccount? Account = null,
    string Error = "");

public sealed record AuthAccount(string Name, string Username);
public sealed record AuthStatus(string Method, bool Authenticated, AuthAccount? Account, DeviceCodeState? Pending);

public interface IPowerPlatformAuthService
{
    Task<DeviceCodeState> StartSignInAsync(string clientRef, CancellationToken cancellationToken);
    Task<AuthStatus> GetStatusAsync(string clientRef, CancellationToken cancellationToken);
    Task<AuthStatus> SignOutAsync(string clientRef, CancellationToken cancellationToken);
    Task<string> GetUserAccessTokenAsync(string clientRef, CancellationToken cancellationToken);
}

public sealed class AssuranceValidationException(string message) : Exception(message);
public sealed class AssuranceNotFoundException(string message) : Exception(message);
public sealed class AssuranceAuthenticationException(string message) : Exception(message);
