// Makes the store packages: dist/<name>-chrome-<version>.zip (Chrome, Edge, Opera,
// Brave) and dist/<name>-firefox-<version>.zip, plus dist/firefox/ to load by hand.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'extension');
const dist = path.join(root, 'dist');
const manifest = JSON.parse(fs.readFileSync(path.join(src, 'manifest.json'), 'utf8'));

const { minimum_chrome_version, ...shared } = manifest;
const firefox = {
  ...shared,
  background: { scripts: ['background.js'], type: 'module' },
  browser_specific_settings: {
    gecko: {
      id: '{6f0b7a52-3c1e-4d0f-9a57-2b8e6c41d9a3}', // never change this once published
      strict_min_version: '140.0',
      data_collection_permissions: { required: ['none'] },
    },
  },
};

const files = fs.readdirSync(src, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => path.relative(src, path.join(f.parentPath, f.name)).replaceAll('\\', '/'))
  .sort();

function zip(entries) {
  const parts = [];
  const index = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const body = zlib.deflateRawSync(data, { level: 9 });
    const nameBytes = Buffer.from(name);
    const info = Buffer.alloc(26); // fields shared by the local and central headers
    info.writeUInt16LE(20, 0);
    info.writeUInt16LE(8, 4); // deflate
    info.writeUInt16LE(0x21, 8); // fixed date, so equal input gives an equal zip
    info.writeUInt32LE(zlib.crc32(data), 10);
    info.writeUInt32LE(body.length, 14);
    info.writeUInt32LE(data.length, 18);
    info.writeUInt16LE(nameBytes.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), info, nameBytes, body]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    index.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), info, tail, nameBytes);
    parts.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

fs.rmSync(dist, { recursive: true, force: true });
for (const [browser, m] of [['chrome', manifest], ['firefox', firefox]]) {
  const entries = files.map((f) => [f, f === 'manifest.json' ? Buffer.from(`${JSON.stringify(m, null, 2)}\n`) : fs.readFileSync(path.join(src, f))]);
  if (browser === 'firefox') {
    for (const [f, data] of entries) {
      const to = path.join(dist, 'firefox', f);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, data);
    }
  }
  const out = path.join(dist, `${m.short_name.toLowerCase().replace(/\W+/g, '-')}-${browser}-${m.version}.zip`);
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(out, zip(entries));
  console.log(path.relative(root, out), `${Math.round(fs.statSync(out).size / 1024)} KB`);
}
