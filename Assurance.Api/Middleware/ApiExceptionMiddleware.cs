using Assurance.Core;

namespace Assurance.Api.Middleware;

public sealed class ApiExceptionMiddleware(RequestDelegate next, ILogger<ApiExceptionMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (OperationCanceledException) when (context.RequestAborted.IsCancellationRequested)
        {
            logger.LogInformation("Request {CorrelationId} was cancelled.", context.TraceIdentifier);
        }
        catch (Exception error)
        {
            var status = error switch
            {
                AssuranceValidationException => StatusCodes.Status400BadRequest,
                AssuranceAuthenticationException => StatusCodes.Status401Unauthorized,
                AssuranceNotFoundException => StatusCodes.Status404NotFound,
                _ => StatusCodes.Status500InternalServerError,
            };
            logger.LogError(error, "Request {CorrelationId} failed with status {StatusCode}.", context.TraceIdentifier, status);
            context.Response.StatusCode = status;
            context.Response.ContentType = "application/json; charset=utf-8";
            await context.Response.WriteAsJsonAsync(new
            {
                error = error.Message,
                correlationId = context.TraceIdentifier,
            });
        }
    }
}
