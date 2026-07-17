using System.Text.Json;
using Assurance.Core;
using Assurance.Dataverse;
using Assurance.Skills;
using Microsoft.Extensions.Options;

namespace Assurance.Tests;

public sealed class ContractTests
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    [Fact]
    public async Task ConnectionTestResultMatchesExistingFrontendContract()
    {
        var root = Path.Combine(Path.GetTempPath(), $"assurance-tests-{Guid.NewGuid():N}");
        try
        {
            var skill = new DataverseConnectionTestSkill(new FakeClientFactory(), Options.Create(new WorkspaceOptions { WorkspaceRoot = root }));
            var result = await skill.ExecuteAsync(new SkillRunRequest("sonicfruits", "dataverse-connection-test"), CancellationToken.None);
            using var document = JsonDocument.Parse(JsonSerializer.Serialize(result, JsonOptions));
            var json = document.RootElement;
            Assert.Equal("dataverse-connection-test", json.GetProperty("skillId").GetString());
            Assert.Equal("Example account", json.GetProperty("accounts")[0].GetProperty("name").GetString());
            Assert.True(json.GetProperty("outputs")[0].TryGetProperty("relativePath", out _));
            Assert.True(json.TryGetProperty("message", out _));
        }
        finally
        {
            if (Directory.Exists(root)) Directory.Delete(root, true);
        }
    }

    [Fact]
    public async Task ClientRepositoryDiscoversRootEnvironmentWithoutReturningSecrets()
    {
        var root = Path.Combine(Path.GetTempPath(), $"assurance-tests-{Guid.NewGuid():N}");
        var clientPath = Path.Combine(root, "client-folder", "example", "CVS INT");
        Directory.CreateDirectory(clientPath);
        await File.WriteAllTextAsync(Path.Combine(clientPath, ".env"), "PP_ENVIRONMENT_URL=https://example.crm.dynamics.com\nPP_TENANT_ID=tenant\nPP_CLIENT_ID=app\nPP_USER_CLIENT_ID=user\n");
        try
        {
            var repository = new FileClientEnvironmentRepository(Options.Create(new WorkspaceOptions { WorkspaceRoot = root }));
            var clients = await repository.ListAsync(CancellationToken.None);
            var environment = Assert.Single(Assert.Single(clients).Environments);
            Assert.Equal("CVS INT", environment.Name);
            Assert.Equal("example/CVS INT", environment.Ref);
            Assert.True(environment.SupportsAppRegistrationAuth);
            Assert.True(environment.SupportsUserAuth);
            var config = await repository.GetAsync("example/CVS INT", CancellationToken.None);
            Assert.Equal("https://example.crm.dynamics.com", config.EnvironmentUrl);
        }
        finally
        {
            Directory.Delete(root, true);
        }
    }

    private sealed class FakeClientFactory : IDataverseClientFactory
    {
        public Task<IDataverseClient> CreateAsync(string clientRef, string authMethod, CancellationToken cancellationToken) =>
            Task.FromResult<IDataverseClient>(new FakeClient());
    }

    private sealed class FakeClient : IDataverseClient
    {
        public Task<IReadOnlyList<DataverseAccount>> GetAccountsAsync(CancellationToken cancellationToken) =>
            Task.FromResult<IReadOnlyList<DataverseAccount>>([
                new DataverseAccount("id-1", "Example account", "A-1", "Owner", "2026-01-01", "2026-01-02")
            ]);
    }
}
