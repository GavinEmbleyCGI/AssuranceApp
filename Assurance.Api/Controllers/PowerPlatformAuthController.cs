using Assurance.Core;
using Microsoft.AspNetCore.Mvc;

namespace Assurance.Api.Controllers;

public sealed record ClientReferenceRequest(string Client);

[ApiController]
[Route("api/powerplatform/auth")]
public sealed class PowerPlatformAuthController(IPowerPlatformAuthService authentication) : ControllerBase
{
    [HttpGet("status")]
    public async Task<IActionResult> Status([FromQuery] string client, CancellationToken cancellationToken) =>
        Ok(await authentication.GetStatusAsync(client, cancellationToken));

    [HttpPost("sign-in")]
    public async Task<IActionResult> SignIn([FromBody] ClientReferenceRequest request, CancellationToken cancellationToken) =>
        Ok(await authentication.StartSignInAsync(request.Client, cancellationToken));

    [HttpPost("sign-out")]
    public async Task<IActionResult> SignOut([FromBody] ClientReferenceRequest request, CancellationToken cancellationToken) =>
        Ok(await authentication.SignOutAsync(request.Client, cancellationToken));
}
