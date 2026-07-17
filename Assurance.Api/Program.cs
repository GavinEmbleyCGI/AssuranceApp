using System.Text.Json;
using System.Text.Json.Serialization;
using Assurance.Api.Middleware;
using Assurance.Dataverse;
using Assurance.Skills;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);
builder.Services
    .AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        options.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
    });
builder.Services.AddAssuranceDataverse(builder.Configuration);
builder.Services.AddAssuranceSkills();

var app = builder.Build();
app.UseMiddleware<CorrelationIdMiddleware>();
app.UseMiddleware<ApiExceptionMiddleware>();

var workspaceRoot = Path.GetFullPath(app.Configuration[$"{WorkspaceOptions.SectionName}:WorkspaceRoot"] ?? "..");
var frontendRoot = Path.Combine(workspaceRoot, "assurance-app", "public");
if (Directory.Exists(frontendRoot))
{
    var frontendFiles = new PhysicalFileProvider(frontendRoot);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = frontendFiles });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = frontendFiles });
}

app.MapControllers();
app.MapFallback(async context =>
{
    var indexPath = Path.Combine(frontendRoot, "index.html");
    if (!File.Exists(indexPath))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }
    context.Response.ContentType = "text/html; charset=utf-8";
    await context.Response.SendFileAsync(indexPath);
});
app.Run();

public partial class Program;
