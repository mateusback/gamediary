// Cria o latest.json que o app consulta para achar versões novas.
//   node testes/latest.mjs <pasta do instalador>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const pasta = process.argv[2]
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../src-tauri/tauri.conf.json'), 'utf8'))
const exe = `Gamediary_${version}_x64-setup.exe`
writeFileSync(
  join(pasta, 'latest.json'),
  JSON.stringify({
    version,
    pub_date: new Date().toISOString(),
    platforms: {
      'windows-x86_64': {
        signature: readFileSync(join(pasta, `${exe}.sig`), 'utf8'),
        url: `https://github.com/mateusback/gamediary/releases/download/v${version}/${exe}`,
      },
    },
  }, null, 2),
)
console.log(join(pasta, 'latest.json'))
