const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Buffer } = require('node:buffer');
const ts = require('typescript');

// Reuse the app's strict archive reader rather than maintaining a second
// validation implementation for the static publication workflow.
require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};
const { readCatalogArchive } = require('../src/export/importCatalog.ts');

async function main() {
  const source = process.argv[2];
  if (!source) throw new Error('Usage: npm run publish:catalog -- <catalog.zip>');
  const { catalog, photos } = readCatalogArchive(fs.readFileSync(source));
  for (const product of catalog.products) {
    if (product.priceCents <= 0 || product.fillings.some((filling) => filling.priceCents <= 0)) {
      throw new Error(`Provide valid prices before publication: ${product.name}`);
    }
  }
  const publicationId = randomUUID();
  const directory = path.resolve(path.dirname(require.resolve('../package.json')), 'public/published');
  const version = path.join(directory, publicationId);
  fs.mkdirSync(version, { recursive: true });
  for (const [relativePath, photo] of photos) {
    const destination = path.join(version, relativePath);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, Buffer.from(await photo.arrayBuffer()));
  }
  const pending = path.join(directory, `${publicationId}.json.tmp`);
  fs.writeFileSync(pending, JSON.stringify({
    ...catalog, publicationId, publishedAt: new Date().toISOString(),
  }, null, 2) + '\n');
  // The manifest is the last file replaced, so readers never see a new version
  // before its referenced photos exist.
  fs.renameSync(pending, path.join(directory, 'catalog.json'));
  console.log(`Published ${catalog.products.length} products and ${photos.size} photos to public/published.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
