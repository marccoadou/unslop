import {readFileSync, writeFileSync} from 'node:fs';

const manifest = JSON.parse(readFileSync('unslop/manifest.json', 'utf8'));
const asset = file => 'unslop/' + file;
manifest.background.service_worker = asset(manifest.background.service_worker);
manifest.action.default_popup = asset(manifest.action.default_popup);
for (const size in manifest.icons) manifest.icons[size] = asset(manifest.icons[size]);
for (const script of manifest.content_scripts) {
  for (const key of ['js', 'css']) if (script[key]) script[key] = script[key].map(asset);
}
writeFileSync('manifest.json', JSON.stringify(manifest, null, 2) + '\n');
