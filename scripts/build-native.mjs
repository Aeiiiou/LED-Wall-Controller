// Builds the C# helper into out/native. Needs the .NET 10 SDK.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const installed = join(process.env.ProgramFiles ?? 'C:\\Program Files', 'dotnet', 'dotnet.exe')
// A terminal opened before the SDK was installed doesn't have it on its PATH yet.
const dotnet = existsSync(installed) ? installed : 'dotnet'

const { status, error } = spawnSync(
  dotnet,
  ['publish', 'native/WallControl.Helper', '-c', 'Release', '-o', 'out/native', '--nologo', '-v', 'quiet'],
  { stdio: 'inherit', env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_NOLOGO: '1' } }
)
if (error) console.error('Could not run dotnet. Install the .NET 10 SDK: winget install Microsoft.DotNet.SDK.10')
process.exit(status ?? 1)
