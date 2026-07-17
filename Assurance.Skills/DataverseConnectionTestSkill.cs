using System.Text;
using Assurance.Core;
using Assurance.Dataverse;
using Microsoft.Extensions.Options;

namespace Assurance.Skills;

public sealed record DataverseConnectionTestResult(
    string SkillId,
    string SkillName,
    string Client,
    string OutputPath,
    string ReportPath,
    IReadOnlyList<string> Files,
    IReadOnlyList<OutputFile> Outputs,
    IReadOnlyList<DataverseAccount> Accounts,
    string Message);

public sealed class DataverseConnectionTestSkill(
    IDataverseClientFactory clientFactory,
    IOptions<WorkspaceOptions> options) : ISkill
{
    public SkillDefinition Definition { get; } = new(
        "dataverse-connection-test",
        "Test Dataverse Connection",
        "Power Platform",
        "Verify Dataverse credentials by listing the first 20 account records.",
        "Runs a read-only account query against Dataverse and writes a small Markdown evidence report.",
        ["Connection test report", "Top 20 account names and IDs", "Environment and query evidence"],
        false,
        "Test Connection",
        true,
        false,
        new SkillParameters(new SkillParameter(false), new SkillParameter(false)));

    public async Task<object> ExecuteAsync(SkillRunRequest request, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(request.Client)) throw new AssuranceValidationException("Client is required.");
        var client = await clientFactory.CreateAsync(request.Client, request.AuthMethod, cancellationToken);
        var accounts = await client.GetAccountsAsync(cancellationToken);
        var workspaceRoot = Path.GetFullPath(options.Value.WorkspaceRoot);
        var reportDirectory = Path.Combine(workspaceRoot, "client-folder", request.Client.Replace('/', Path.DirectorySeparatorChar), "markdown", "_connection-tests");
        Directory.CreateDirectory(reportDirectory);
        var reportPath = Path.Combine(reportDirectory, "dataverse-connection-test.md");
        await File.WriteAllTextAsync(reportPath, BuildReport(request.Client, accounts), cancellationToken);
        var relativePath = Path.GetRelativePath(workspaceRoot, reportPath).Replace('\\', '/');
        var output = new OutputFile(
            Path.GetFileName(reportPath),
            "Report",
            reportPath,
            relativePath,
            $"/api/outputs/file?path={Uri.EscapeDataString(reportPath)}");
        return new DataverseConnectionTestResult(
            Definition.Id,
            Definition.DisplayName,
            request.Client,
            reportPath,
            reportPath,
            [reportPath],
            [output],
            accounts,
            $"Dataverse connection succeeded; retrieved {accounts.Count} account record(s).");
    }

    private static string BuildReport(string client, IReadOnlyList<DataverseAccount> accounts)
    {
        var report = new StringBuilder()
            .AppendLine("# Dataverse Connection Test")
            .AppendLine()
            .AppendLine($"Environment/client: {client}")
            .AppendLine($"Generated on: {DateTimeOffset.UtcNow:O}")
            .AppendLine("Query: `accounts?$select=name,accountid,accountnumber,_ownerid_value,createdon,modifiedon&$orderby=name asc&$top=20`")
            .AppendLine($"Result: Retrieved {accounts.Count} account record(s).")
            .AppendLine()
            .AppendLine("## Accounts")
            .AppendLine()
            .AppendLine("| Account | Account ID | Account Number | Owner | Created On | Modified On |")
            .AppendLine("| --- | --- | --- | --- | --- | --- |");
        foreach (var account in accounts)
            report.AppendLine($"| {Cell(account.Name)} | `{Cell(account.AccountId)}` | {Cell(account.AccountNumber)} | {Cell(account.Owner)} | {Cell(account.CreatedOn)} | {Cell(account.ModifiedOn)} |");
        if (accounts.Count == 0) report.AppendLine("| No accounts returned |  |  |  |  |  |");
        return report.AppendLine().AppendLine("## Source").AppendLine().AppendLine("- Data source: Dataverse Web API").AppendLine("- Operation: Read-only account query").AppendLine("- Raw secrets included: No").ToString();
    }

    private static string Cell(string value) => value.Replace("|", "\\|").Replace("\r", " ").Replace("\n", " ");
}
