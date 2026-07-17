using Assurance.Core;
using Microsoft.Extensions.Options;

namespace Assurance.Dataverse;

public sealed class FileClientEnvironmentRepository(IOptions<WorkspaceOptions> options) : IClientEnvironmentRepository
{
    private readonly string _workspaceRoot = Path.GetFullPath(options.Value.WorkspaceRoot);

    public async Task<IReadOnlyList<AssuranceClient>> ListAsync(CancellationToken cancellationToken)
    {
        var clientRoot = Path.Combine(_workspaceRoot, "client-folder");
        if (!Directory.Exists(clientRoot)) return [];

        var clients = new List<AssuranceClient>();
        foreach (var clientPath in Directory.EnumerateDirectories(clientRoot).Order(StringComparer.OrdinalIgnoreCase))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var environments = new List<ClientEnvironment>();
            var clientName = Path.GetFileName(clientPath);
            await AddEnvironmentAsync(environments, clientName, clientName, clientPath, cancellationToken);

            foreach (var environmentPath in Directory.EnumerateDirectories(clientPath).Order(StringComparer.OrdinalIgnoreCase))
            {
                var environmentName = Path.GetFileName(environmentPath);
                if (!IsSafeSegment(environmentName)) continue;
                await AddEnvironmentAsync(environments, environmentName, $"{clientName}/{environmentName}", environmentPath, cancellationToken);
            }

            if (environments.Count == 0) continue;
            clients.Add(new AssuranceClient(
                clientName,
                environments.OrderBy(item => item.Name, StringComparer.OrdinalIgnoreCase).ToArray(),
                environments.Any(item => item.HasPowerPlatform),
                environments.Any(item => item.HasGitHub)));
        }

        return clients;
    }

    public async Task<EnvironmentConfig> GetAsync(string clientRef, CancellationToken cancellationToken)
    {
        if (!IsSafeClientRef(clientRef)) throw new AssuranceValidationException("Invalid client environment reference.");
        var environmentPath = Path.GetFullPath(Path.Combine(_workspaceRoot, "client-folder", clientRef.Replace('/', Path.DirectorySeparatorChar)));
        var expectedRoot = Path.GetFullPath(Path.Combine(_workspaceRoot, "client-folder")) + Path.DirectorySeparatorChar;
        if (!environmentPath.StartsWith(expectedRoot, StringComparison.OrdinalIgnoreCase))
            throw new AssuranceValidationException("Invalid client environment reference.");

        var envPath = Path.Combine(environmentPath, ".env");
        if (!File.Exists(envPath)) throw new AssuranceNotFoundException($"Environment '{clientRef}' was not found.");
        var values = await ReadEnvAsync(envPath, cancellationToken);
        return new EnvironmentConfig(
            clientRef,
            environmentPath,
            Value(values, "PP_ENVIRONMENT_URL").TrimEnd('/'),
            Value(values, "PP_TENANT_ID"),
            Value(values, "PP_CLIENT_ID"),
            Value(values, "PP_USER_CLIENT_ID"),
            values);
    }

    private static async Task AddEnvironmentAsync(
        ICollection<ClientEnvironment> environments,
        string name,
        string reference,
        string environmentPath,
        CancellationToken cancellationToken)
    {
        var envPath = Path.Combine(environmentPath, ".env");
        if (!File.Exists(envPath)) return;
        var values = await ReadEnvAsync(envPath, cancellationToken);
        var url = Value(values, "PP_ENVIRONMENT_URL");
        var tenant = Value(values, "PP_TENANT_ID");
        var clientId = Value(values, "PP_CLIENT_ID");
        var userClientId = Value(values, "PP_USER_CLIENT_ID");
        var githubHost = Value(values, "GITHUB_HOST");
        var githubOwner = Value(values, "GITHUB_OWNER");
        environments.Add(new ClientEnvironment(
            name,
            reference,
            Has(url) && Has(tenant) && (Has(clientId) || Has(userClientId)),
            Has(url) && Has(tenant) && Has(clientId),
            Has(url) && Has(tenant) && Has(userClientId),
            Has(githubHost) && Has(githubOwner),
            url,
            tenant,
            clientId,
            userClientId,
            githubHost,
            githubOwner,
            Value(values, "GITHUB_REPO")));
    }

    private static async Task<IReadOnlyDictionary<string, string>> ReadEnvAsync(string path, CancellationToken cancellationToken)
    {
        var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var rawLine in await File.ReadAllLinesAsync(path, cancellationToken))
        {
            var line = rawLine.Trim();
            if (line.Length == 0 || line.StartsWith('#')) continue;
            var separator = line.IndexOf('=');
            if (separator < 1) continue;
            values[line[..separator].Trim()] = line[(separator + 1)..].Trim().Trim('"');
        }
        return values;
    }

    private static bool Has(string value) => !string.IsNullOrWhiteSpace(value);
    private static string Value(IReadOnlyDictionary<string, string> values, string key) => values.GetValueOrDefault(key) ?? "";
    private static bool IsSafeSegment(string value)
    {
        if (value.Length == 0 || value[0] == ' ' || value[^1] == ' ') return false;
        var previousWasSpace = false;
        foreach (var character in value)
        {
            if (character == ' ')
            {
                if (previousWasSpace) return false;
                previousWasSpace = true;
                continue;
            }
            if (!char.IsLetterOrDigit(character) && character is not '_' and not '-') return false;
            previousWasSpace = false;
        }
        return true;
    }
    private static bool IsSafeClientRef(string value)
    {
        var segments = value.Split('/', StringSplitOptions.RemoveEmptyEntries);
        return segments.Length is 1 or 2 && segments.All(IsSafeSegment);
    }
}
