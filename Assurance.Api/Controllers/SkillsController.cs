using Assurance.Core;
using Microsoft.AspNetCore.Mvc;

namespace Assurance.Api.Controllers;

[ApiController]
[Route("api/skills")]
public sealed class SkillsController(IEnumerable<ISkill> skills) : ControllerBase
{
    [HttpGet]
    public IActionResult Get() => Ok(new { skills = skills.Select(skill => skill.Definition) });

    [HttpPost("run")]
    public async Task<IActionResult> Run([FromBody] SkillRunRequest request, CancellationToken cancellationToken)
    {
        var skill = skills.FirstOrDefault(candidate => string.Equals(candidate.Definition.Id, request.SkillId, StringComparison.OrdinalIgnoreCase))
            ?? throw new AssuranceValidationException($"Unsupported skill: {request.SkillId}");
        return Ok(await skill.ExecuteAsync(request, cancellationToken));
    }
}
