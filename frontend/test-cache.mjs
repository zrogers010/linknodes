import assert from 'node:assert/strict'

const origin = process.argv[2]
async function check(path, policy, headers = {}, status = 200) {
  const response = await fetch(new URL(path, origin), { method: path === '/' ? 'GET' : 'HEAD', headers, redirect: 'error' })
  assert.equal(response.status, status, path)
  assert.equal(response.headers.get('cache-control'), policy, path)
  assert.equal(response.headers.get('x-frame-options'), 'DENY', path)
  return response
}

const home = await check('/', 'no-cache')
const script = (await home.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
assert.ok(script)
await check(script, 'public, max-age=31536000, immutable')
await check('/data/registry.json', 'public, max-age=300')
for (const path of ['/security/oracles', '/security/review', '/feeds/ethereum/eth-usd', '/index.html']) {
  const page = await check(path, 'no-cache')
  const etag = page.headers.get('etag')
  assert.ok(etag)
  await check(path, 'no-cache', { 'If-None-Match': etag }, 304)
}
