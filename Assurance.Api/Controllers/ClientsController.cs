using Assurance.Core;
using Microsoft.AspNetCore.Mvc;

namespace Assurance.Api.Controllers;

[ApiController]
[Route("api/clients")]
public sealed class ClientsController(IClientEnvironmentRepository clients) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken) =>
        Ok(new { clients = await clients.ListAsync(cancellationToken) });
}
