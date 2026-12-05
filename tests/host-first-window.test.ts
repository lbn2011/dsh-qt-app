import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('../', import.meta.url)))
const preload = new URL('./fixtures/qt-spawn-preload.mjs', import.meta.url)
const launcher = new URL('../src/host/launcher.ts', import.meta.url)

test('launchQtHost allows the Qt GUI first window while preserving piped stdio', () => {
  // The mock is installed before tsx loads the real launcher. Only the OS spawn
  // boundary is replaced; binary resolution and transport construction execute.
  const env: NodeJS.ProcessEnv = { ...process.env }
  delete env.NODE_TEST_CONTEXT
  delete env.NODE_OPTIONS
  const run = spawnSync(process.execPath, [
    '--import', preload.href,
    '--import', 'tsx',
    '--input-type=module',
    '--eval', `
      import { launchQtHost } from ${JSON.stringify(launcher.href)}
      const host = launchQtHost({
        binaryPath: process.execPath,
        args: ['--qt-launch-regression'],
        cwd: ${JSON.stringify(root)},
        env: { DSH_QT_LAUNCH_TEST: 'gui-first-window' },
      })
      host.transport.stop()
      host.child.stdin.destroy()
      host.child.stdout.destroy()
      host.child.stderr.destroy()
      console.log('launcher-returned')
    `,
  ], { cwd: root, env, encoding: 'utf8', timeout: 15_000 })

  assert.ifError(run.error)
  assert.equal(run.status, 0, run.stderr)
  const [capture, returned] = run.stdout.trim().split(/\r?\n/u)
  assert.equal(returned, 'launcher-returned', run.stdout)
  assert.ok(capture !== undefined)
  assert.deepEqual(JSON.parse(capture), {
    file: process.execPath,
    args: ['--qt-launch-regression'],
    cwd: root,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: false,
    sentinel: 'gui-first-window',
  })
})
