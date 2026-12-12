// Run with node tests/readiness.cjs build/ip. All data is disposable.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const binary = path.resolve(process.argv[2] || 'build/ip');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'image-readiness-'));
const { publicKey } = crypto.generateKeyPairSync('ed25519');
const pubkey = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const hash = crypto.createHash('sha256').update(image).digest('hex');
function run(cmd, args, success = true) {
  const result = spawnSync(cmd, args, { cwd: dir, timeout: 8000, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status === 0, success, result.stdout + result.stderr);
}
async function test() {
  const args = ['serve', '--root=data', '--port=0'];
  run(binary, args, false);
  args.push('--keys=operators');
  for (const list of ['', '# ignored\n', 'invalid']) {
    fs.writeFileSync(path.join(dir, 'operators'), list);
    run(binary, args, false);
  }
  fs.writeFileSync(path.join(dir, 'operators'), pubkey);
  const server = spawn(binary, args, { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    const port = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('startup timeout')), 8000);
      const output = chunk => {
        const ready = /ready (\d+)/.exec(chunk.toString());
        if (ready) { clearTimeout(timeout); resolve(ready[1]); }
      };
      server.stdout.on('data', output);
      server.stderr.on('data', output);
      server.once('exit', () => { clearTimeout(timeout); reject(Error('unexpected exit')); });
    });
    const base = 'http://127.0.0.1:' + port;
    const request = async (url, options = {}) => fetch(base + url, { signal: AbortSignal.timeout(8000), ...options });
    assert.equal((await request('/health')).status, 200);
    const commit = (payload, pair) => {
      const v = 'ip/record/v1';
      const sig = crypto.sign(null, Buffer.from(v + '\n' + JSON.stringify(payload)), pair.privateKey).toString('hex');
      return request('/upload/commit', {method: 'POST', body: JSON.stringify({payload, sig, v})});
    };
    // Two signed submissions race for one handle. Exactly one can own it.
    const applicants = [1, 2].map(() => crypto.generateKeyPairSync('ed25519'));
    const registrations = applicants.map(pair => {
      const who = pair.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
      const payload = {bio: '', handle: 'gallery', kind: 'Register', pubkey: who, ts: 100};
      return commit(payload, pair);
    });
    const replies = await Promise.all(registrations);
    assert.equal(replies.filter(r => r.ok).length, 1, JSON.stringify(await Promise.all(replies.map(r => r.text()))));
    assert.equal((await (await request('/catalogue.json')).json()).records, 1);
    const probation = applicants[replies.findIndex(r => r.ok)];
    const account = probation.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
    // An eXIf chunk inserted after IHDR changes the signed input digest.
    const chunk = Buffer.from('00000004655849664d4d002a19b1588a', 'hex');
    const tagged = Buffer.concat([image.subarray(0, 33), chunk, image.subarray(33)]);
    const taggedHash = crypto.createHash('sha256').update(tagged).digest('hex');
    const begin = await request('/upload/begin', {
      method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({ pubkey: account, hashes: [hash, taggedHash] })
    });
    assert.equal(begin.status, 200);
    const { session, tier } = await begin.json();
    assert.equal(tier, 'probation');
    const signature = crypto.sign(null, Buffer.from('fpr-signkey/v1\nip/upload/v1\n' + session), probation.privateKey).toString('hex');
    const upload = sign => request('/upload/' + session + '/' + hash, {
      method: 'PUT', headers: {'x-upload-signature': sign}, body: image
    });
    assert.equal((await upload('')).status, 403);
    assert.equal((await request('/o/' + hash)).status, 404);
    const normalize = (body, sign) => request('/upload/' + session + '/' + taggedHash, {
      method: 'PUT', headers: {'x-upload-signature': sign, 'x-image-normalize': 'exif-v1'}, body
    });
    assert.equal((await normalize(tagged, '')).status, 403);
    assert.equal((await normalize(image, signature)).status, 403);
    assert.equal((await request('/o/' + hash)).status, 404);
    for (let i = 0; i < 2; i++) {
      const cleaned = await normalize(tagged, signature);
      assert.equal(cleaned.status, 200);
      const result = await cleaned.json();
      assert.equal(result.hash, hash);
      assert.equal(result.bytes, image.length);
    }
    assert.equal((await request('/o/' + taggedHash)).status, 404);
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await upload(signature);
      assert.equal(response.status, 200, await response.text());
    }
    assert.deepEqual(Buffer.from(await (await request('/o/' + hash)).arrayBuffer()), image);
    assert.equal(fs.readFileSync(path.join(dir, 'data', 'pending-' + account), 'utf8'), hash);
    const variant = {bytes: image.length, hash, height: 1, mime: 'image/png', width: 1};
    const publish = {
      description: '', ext: 'png', full: variant, has_alpha: true, height: 1,
      id: 'sample', kind: 'Publish', mime: 'image/png', preview: null, pubkey: account,
      rev: 1, tags: [], thumb: variant, title: 'Sample', ts: 101, visibility: 'unlisted', width: 1
    };
    const published = await commit(publish, probation);
    assert.equal(published.status, 200, await published.text());
    const catalogue = await (await request('/catalogue.json')).json();
    assert.equal(catalogue.records, 2);
    assert.deepEqual(catalogue.images, []);
  } finally {
    if (server.exitCode === null && !server.signalCode) {
      server.kill();
      await once(server, 'exit');
    }
  }
  run(binary, ['backup', '--root=data', '--keys=operators', '--out=backup.tar.gz']);
  fs.mkdirSync(path.join(dir, 'restored'));
  run('/usr/bin/tar', ['-xzf', 'backup.tar.gz', '-C', 'restored']);
  run(binary, ['verify', '--root=restored', '--keys=operators']);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'restored/objects', hash.slice(0, 2), hash)), image);
  fs.unlinkSync(path.join(dir, 'restored/objects', hash.slice(0, 2), hash));
  run(binary, ['verify', '--root=restored', '--keys=operators'], false);
  console.log('Startup, concurrent registration, signed probation upload, EXIF removal, retry, retrieval and backup restore passed');
}
test().finally(() => fs.rmSync(dir, {recursive: true, force: true}));
