using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

namespace Assurance.Dataverse;

public interface ICredentialStore
{
    string ReadSecret(params string[] targets);
}

public sealed class WindowsCredentialStore : ICredentialStore
{
    public string ReadSecret(params string[] targets)
    {
        foreach (var target in targets.Where(target => !string.IsNullOrWhiteSpace(target)))
        {
            if (!CredRead(target, 1, 0, out var pointer)) continue;
            try
            {
                var credential = Marshal.PtrToStructure<Credential>(pointer);
                if (credential.CredentialBlob == IntPtr.Zero || credential.CredentialBlobSize == 0) continue;
                var value = Marshal.PtrToStringUni(credential.CredentialBlob, (int)credential.CredentialBlobSize / 2);
                if (!string.IsNullOrWhiteSpace(value)) return value;
            }
            finally
            {
                CredFree(pointer);
            }
        }

        throw new Win32Exception("No Dataverse app secret was found in Windows Credential Manager.");
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Credential
    {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool CredRead(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);

    [DllImport("advapi32.dll", SetLastError = true)]
    private static extern void CredFree(IntPtr buffer);
}
