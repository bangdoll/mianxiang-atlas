import { cp, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const sdk = 'node_modules/@mediapipe/tasks-vision';
const assets = 'dist/engine';
const pkg = JSON.parse(await readFile(join(sdk, 'package.json'), 'utf8'));
await mkdir(assets, { recursive: true });
await copyFile(join(sdk, pkg.module || 'vision_bundle.mjs'), join(assets, 'vision.mjs'));
await cp(join(sdk, 'wasm'), join(assets, 'wasm'), { recursive: true });
const modelUrl = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const expected = '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff';
async function getModel() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(modelUrl, { signal: AbortSignal.timeout(45000) });
      if (!res.ok) throw new Error('Model download HTTP ' + res.status);
      const bytes = Buffer.from(await res.arrayBuffer());
      if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('Model checksum mismatch');
      return bytes;
    } catch (error) {
      if (attempt === 3) throw error;
    }
  }
}
await writeFile(join(assets, 'face_landmarker.task'), await getModel());
console.log('Installed MediaPipe ' + pkg.version + ' and verified face landmarker v1.');
