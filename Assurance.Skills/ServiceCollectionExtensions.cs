using Assurance.Core;
using Microsoft.Extensions.DependencyInjection;

namespace Assurance.Skills;

public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddAssuranceSkills(this IServiceCollection services)
    {
        services.AddSingleton<ISkill, DataverseConnectionTestSkill>();
        return services;
    }
}
