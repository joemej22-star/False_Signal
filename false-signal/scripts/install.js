import { spawnSync } from 'node:child_process'

// npm also invokes "install" automatically during npm ci/npm install.
// Only bootstrap dependencies when the user explicitly runs npm run install.
if (['run', 'run-script'].includes(process.env.npm_command)) {
  const npmCli = process.env.npm_execpath
  if (!npmCli) throw new Error('Run this script with npm run install.')
  const result = spawnSync(process.execPath, [npmCli, 'ci', ...process.argv.slice(2)], {
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
}
