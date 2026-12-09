// Use the installed BCDice rules to recognize commands without booting Opal in the browser.
const fs = require('node:fs');
const path = require('node:path');
const Loader = require('bcdice/lib/loader/loader').default;

class BuildLoader extends Loader {
  async dynamicImport(name) { require('bcdice/lib/bcdice/game_system/' + name); }
  async dynamicImportI18n(name, locale) { return require('bcdice/lib/bcdice/i18n/' + name + '.' + locale + '.json'); }
}

async function main() {
  const loader = new BuildLoader();
  const patterns = [];
  const systems = {};
  for (const { id } of loader.listAvailableGameSystems()) {
    const rule = await loader.dynamicLoad(id);
    const encoded = JSON.stringify([rule.COMMAND_PATTERN.source, rule.COMMAND_PATTERN.flags]);
    let index = patterns.indexOf(encoded);
    if (index === -1) index = patterns.push(encoded) - 1;
    systems[id] = index;
  }
  const target = path.resolve(__dirname, '../src/app/class/bcdice/command-patterns.json');
  const source = JSON.stringify({ patterns: patterns.map(value => JSON.parse(value)), systems }) + '\n';
  if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== source) fs.writeFileSync(target, source);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
