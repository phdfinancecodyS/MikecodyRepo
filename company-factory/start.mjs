// One command to run everything: node start.mjs
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(dirname(fileURLToPath(import.meta.url)))
const shell = process.platform === 'win32' // npm is a .cmd file on Windows

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 12)) {
  console.error(`This needs Node 22.12 or newer. You have ${process.versions.node}. Get the LTS version at https://nodejs.org`)
  process.exit(1)
}

function run(args) {
  const { status } = spawnSync('npm', args, { stdio: 'inherit', shell })
  if (status !== 0) {
    console.error(`\nStopped: "npm ${args.join(' ')}" failed. The error is above.`)
    process.exit(status ?? 1)
  }
}

const installed = 'node_modules/.package-lock.json'
if (!existsSync(installed) || statSync('package-lock.json').mtimeMs > statSync(installed).mtimeMs) {
  console.log('Installing. The first time takes a minute or two.')
  run(['install', '--no-fund', '--no-audit'])
}

if (!existsSync('.env.local')) {
  writeFileSync('.env.local', [
    `ADMIN_PASSWORD=${randomBytes(9).toString('hex')}`,
    `SESSION_SECRET=${randomBytes(32).toString('hex')}`,
    'DATABASE_URL=file:./data/company-factory.db',
    '',
  ].join('\n'), { mode: 0o600 })
}
process.loadEnvFile('.env.local')

run(['run', '--silent', 'db:setup'])

const password = /^ADMIN_PASSWORD=(.*)$/m.exec(readFileSync('.env.local', 'utf8'))?.[1]
console.log(`
  Open:      http://localhost:3100/admin
  Password:  ${password || '(set ADMIN_PASSWORD in .env.local)'}
  Stop:      Ctrl+C
`)

const app = spawn('npm', ['run', '--silent', 'dev'], { stdio: 'inherit', shell })
app.on('exit', (code) => process.exit(code ?? 0))
process.on('SIGINT', () => {}) // Ctrl+C reaches the app too. Exit when it does.
