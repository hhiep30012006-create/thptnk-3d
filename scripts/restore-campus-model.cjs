const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { brotliCompressSync, constants } = require('node:zlib');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'assets', 'Nguyenkhuyen1989-BongChuyen.glb');
const splitDirectory = path.join(root, 'release-assets');
const expectedBytes = 39_113_524;
const expectedHash = 'ba773794ba4fd62bb2a9d3b9a02603d95ab9febdac48b64202014f44b805cb62';
const hashFile = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// Rebuild the exact GLB during npm ci, before Render starts the server.
if (fs.existsSync(output) && fs.statSync(output).size === expectedBytes && hashFile(output) === expectedHash) {
  console.log('Campus GLB verified.');
} else {
  const temporary = `${output}.${process.pid}.tmp`;
  const hash = createHash('sha256');
  let total = 0;
  try {
    const handle = fs.openSync(temporary, 'wx');
    try {
      for (let index = 0; index < 19; index++) {
        const suffix = String(index).padStart(2, '0');
        const chunk = fs.readFileSync(path.join(splitDirectory, `Nguyenkhuyen1989.part-${suffix}`));
        fs.writeFileSync(handle, chunk);
        hash.update(chunk);
        total += chunk.length;
      }
    } finally {
      fs.closeSync(handle);
    }
    if (total !== expectedBytes || hash.digest('hex') !== expectedHash) {
      throw new Error('The assembled campus GLB does not match the tested release.');
    }
    fs.renameSync(temporary, output);
    console.log(`Campus GLB restored and verified (${total} bytes).`);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

// Compress once during the build. The browser decodes the original, verified GLB.
const packed = brotliCompressSync(fs.readFileSync(output), {
  params: { [constants.BROTLI_PARAM_QUALITY]: 5 }
});
const compressed = path.join(splitDirectory, path.basename(output) + '.br');
fs.writeFileSync(compressed + '.tmp', packed);
fs.renameSync(compressed + '.tmp', compressed);
console.log(`Campus download prepared (${packed.length} bytes with Brotli).`);
