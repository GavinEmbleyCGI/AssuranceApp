using Assurance.Dataverse;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;

namespace Assurance.Api.Controllers;

[ApiController]
[Route("api/outputs")]
public sealed class OutputsController(IOptions<WorkspaceOptions> options) : ControllerBase
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase) { ".md", ".svg", ".json", ".csv", ".html", ".doc" };

    [HttpGet("file")]
    public IActionResult Get([FromQuery] string path)
    {
        var workspaceRoot = Path.GetFullPath(options.Value.WorkspaceRoot) + Path.DirectorySeparatorChar;
        var resolved = Path.GetFullPath(path);
        if (!resolved.StartsWith(workspaceRoot, StringComparison.OrdinalIgnoreCase) || !AllowedExtensions.Contains(Path.GetExtension(resolved)) || !System.IO.File.Exists(resolved))
            return NotFound(new { error = "Output file not found." });
        return PhysicalFile(resolved, ContentType(resolved), Path.GetFileName(resolved), enableRangeProcessing: false);
    }

    private static string ContentType(string path) => Path.GetExtension(path).ToLowerInvariant() switch
    {
        ".md" => "text/markdown; charset=utf-8",
        ".svg" => "image/svg+xml",
        ".json" => "application/json; charset=utf-8",
        ".csv" => "text/csv; charset=utf-8",
        ".html" => "text/html; charset=utf-8",
        ".doc" => "application/msword",
        _ => "application/octet-stream",
    };
}
