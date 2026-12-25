import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gone, list } from '../scripts/retired.mjs';

const now = list('dist');

test('a build lists its pages and calendar files, and nothing else', () => {
  assert.ok(now.includes('index.html') && now.includes('places/tarifa.html') && now.includes('calendar/tarifa.ics'));
  assert.ok(now.length > 120);
  assert.ok(now.every(f => /\.(html|ics)$/.test(f)));
});

test('only pages and calendar files we once made and no longer have are taken away', () => {
  const before = [...now, 'places/atlantis.html', 'calendar/book-by.ics', 'old-page.html'];

  assert.deepEqual(gone(before, now), ['places/atlantis.html', 'calendar/book-by.ics', 'old-page.html']);
  assert.deepEqual(gone([], now), []);
});

test('a strange or tampered list can never reach anything else', () => {
  const odd = ['assets/main-old.js', 'og.png', '../x.html', 'places/../index.html', '2026/', '2026/index.html', 'index.html', '404.html', 'robots.txt', 'places/', '', '*', null, 7, 'other/site.html'];

  assert.deepEqual(gone(odd, now.filter(f => f !== '404.html')), []);
});

test('an incomplete build deletes nothing', () => {
  assert.throws(() => gone(['places/tarifa.html'], ['index.html']), /incomplete/);
  assert.throws(() => gone({}, now), /missing/);
});

test('no release script syncs, and the only delete is one named key', () => {
  for (const file of ['deploy.sh', 'deploy-archive.sh']) {
    const code = readFileSync(`scripts/${file}`, 'utf8').replace(/^\s*#.*$/gm, '');

    assert.doesNotMatch(code, /s3 sync|--delete|s3 rb|rm [^"]*--recursive|delete-object/);
    assert.ok((code.match(/aws s3 rm/g) ?? []).length === (file === 'deploy.sh' ? 1 : 0));
    execFileSync('bash', ['-n', `scripts/${file}`]);
  }
});

test('a dry run changes nothing: every aws call only reads or says --dryrun, new files first and the front page last', () => {
  // Stand-ins for aws and npm, so nothing leaves this machine and nothing is built again.
  const bin = mkdtempSync(join(tmpdir(), 'release-'));
  const log = join(bin, 'log');
  const script = (name, body) => { writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  script('aws', `echo "$*" >> ${log}
case "$*" in
  *head-object*) exit 0 ;;
  "s3 cp s3://"*) echo '["index.html","places/atlantis.html","og.png"]' > "$4" ;;
esac`);
  script('npm', 'exit 0');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, FACE: 'a', DIST_ID: 'E123' };
  delete env.SITE_BASE;

  const run = spawnSync('bash', ['scripts/deploy.sh', '--dryrun'], { env, encoding: 'utf8' });

  assert.equal(run.status, 0, run.stderr);
  const calls = readFileSync(log, 'utf8').trim().split('\n');
  for (const call of calls) assert.match(call, /--dryrun|head-object|^s3 cp s3:\/\//, call);
  const at = what => calls.findIndex(c => c.includes(what));
  assert.ok(at('dist/assets/') < at('dist/calendar/') && at('dist/calendar/') < at('dist/index.html'));
  assert.ok(at('dist/index.html') < at('s3 rm s3://eclipse-hammantlabs-site/places/atlantis.html'));
  assert.equal(calls.filter(c => c.startsWith('s3 rm')).length, 1);
  assert.match(run.stdout, /put-object: dist\/2026\/index\.html to s3:\/\/eclipse-hammantlabs-site\/2026\/ /);
});

test('a bucket that can’t be read stops the release before anything goes up', () => {
  const bin = mkdtempSync(join(tmpdir(), 'release-'));
  const log = join(bin, 'log');
  writeFileSync(join(bin, 'aws'), `#!/bin/bash\necho "$*" >> ${log}\necho "An error occurred (403): Forbidden" >&2\nexit 254\n`);
  writeFileSync(join(bin, 'npm'), '#!/bin/bash\nexit 0\n');
  for (const name of ['aws', 'npm']) chmodSync(join(bin, name), 0o755);

  const run = spawnSync('bash', ['scripts/deploy.sh'], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, FACE: 'a' }, encoding: 'utf8' });

  assert.notEqual(run.status, 0);
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, 1);
});
