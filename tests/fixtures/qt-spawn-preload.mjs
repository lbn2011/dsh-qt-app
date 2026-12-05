// Runs before tsx and launcher imports, in an isolated Node subprocess.
import childProcess, { ChildProcess } from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { PassThrough } from 'node:stream'

childProcess.spawn = (file, args, options) => {
  process.stdout.write(JSON.stringify({
    file,
    args,
    cwd: options.cwd,
    stdio: options.stdio,
    windowsHide: options.windowsHide,
    sentinel: options.env.DSH_QT_LAUNCH_TEST,
  }) + '\n')
  const child = new ChildProcess()
  child.stdin = new PassThrough()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  return child
}

// Update the ESM named export used by the real launcher, without a product seam.
syncBuiltinESMExports()
