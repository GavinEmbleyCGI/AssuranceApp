using Assurance.Core;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Assurance.Dataverse;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddAssuranceDataverse(this IServiceCollection services, IConfiguration configuration)
    {
        services.AddOptions<WorkspaceOptions>()
            .Bind(configuration.GetSection(WorkspaceOptions.SectionName))
            .Validate(options => !string.IsNullOrWhiteSpace(options.WorkspaceRoot), "Assurance:WorkspaceRoot is required.")
            .ValidateOnStart();
        services.AddSingleton<IClientEnvironmentRepository, FileClientEnvironmentRepository>();
        services.AddSingleton<ICredentialStore, WindowsCredentialStore>();
        services.AddSingleton<IPowerPlatformAuthService, PowerPlatformAuthService>();
        services.AddSingleton<IDataverseClientFactory, DataverseClientFactory>();
        services.AddHttpClient("Dataverse").AddStandardResilienceHandler();
        return services;
    }
}
