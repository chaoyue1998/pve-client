const { getDefaultConfig } = require('expo/metro-config');
const { buildSync } = require('esbuild');
const fs = require('node:fs');
const path = require('node:path');

// noVNC is a browser module. Bundle it locally so no script is loaded from the PVE host.
const bundle = buildSync({
  entryPoints: [path.join(__dirname, 'console/viewer.js')],
  bundle: true, format: 'esm', minify: true, write: false, legalComments: 'inline',
});
const output = path.join(__dirname, 'console/viewer.generated.json');
const content = JSON.stringify({ script: bundle.outputFiles[0].text });
if (!fs.existsSync(output) || fs.readFileSync(output, 'utf8') !== content) {
  fs.writeFileSync(output, content);
}

module.exports = getDefaultConfig(__dirname);
