import { isAlwaysOnHours, isSessionBasedHours } from './marketHours.ts'
import type { Registry, SandboxState } from './types'

export type Lang = 'solidity' | 'javascript' | 'python' | 'curl'

// Match catalog keys and chain IDs, never display labels. No uptime mappings assumed.
const networks: Record<string, [number, 'mainnet' | 'testnet', 'L2'?]> = {
  ethereum: [1, 'mainnet'],
  arbitrum: [42161, 'mainnet', 'L2'],
  base: [8453, 'mainnet', 'L2'],
  optimism: [10, 'mainnet', 'L2'],
  polygon: [137, 'mainnet'],
  avalanche: [43114, 'mainnet'],
  bnb: [56, 'mainnet'],
  gnosis: [100, 'mainnet'],
  scroll: [534352, 'mainnet', 'L2'],
  linea: [59144, 'mainnet', 'L2'],
  celo: [42220, 'mainnet', 'L2'],
  sonic: [146, 'mainnet'],
  zksync: [324, 'mainnet', 'L2'],
  sepolia: [11155111, 'testnet'],
  'arbitrum-sepolia': [421614, 'testnet', 'L2'],
  'base-sepolia': [84532, 'testnet', 'L2'],
  'optimism-sepolia': [11155420, 'testnet', 'L2'],
  'polygon-amoy': [80002, 'testnet'],
  'avalanche-fuji': [43113, 'testnet'],
  'bnb-testnet': [97, 'testnet'],
}

type Example = {
  chainId: number
  address: string
  decimals: number | null
  positivePrice: boolean
}

function solidity({ chainId, address, decimals, positivePrice }: Example): string {
  return `pragma solidity ^0.8.20;

import {AggregatorV3Interface} from
    "@chainlink/contracts/src/v0.8/shared/interfaces/AggregatorV3Interface.sol";

contract FeedReader {
    // Keep raw and decimals together; updatedAt is Unix seconds.
    function read(${positivePrice ? 'uint256 maxAgeSeconds' : ''}) external view returns (int256 raw, uint8 decimals, uint256 updatedAt) {
        require(block.chainid == ${chainId}, "Wrong chain");
        address proxy = address(bytes20(hex"${address.slice(2)}"));
        AggregatorV3Interface feed = AggregatorV3Interface(proxy);
        (, raw,, updatedAt,) = feed.latestRoundData();
        require(updatedAt > 0 && updatedAt <= block.timestamp, "Invalid update");
        decimals = feed.decimals();${decimals === null ? '' : `
        require(decimals == ${decimals}, "Unexpected decimals");`}${positivePrice ? `
        require(raw > 0, "Expected positive price");
        require(maxAgeSeconds > 0 && block.timestamp - updatedAt <= maxAgeSeconds, "Stale price");` : ''}
    }
}`
}

function javascript({ chainId, address, decimals, positivePrice }: Example): string {
  return `// Node .mjs, ethers v6. Supply a trusted RPC_URL.
import { ethers } from "ethers";

if (!process.env.RPC_URL) throw Error("Set RPC_URL");
const provider = new ethers.JsonRpcProvider(process.env.RPC_URL);
if ((await provider.getNetwork()).chainId !== ${chainId}n) throw Error("Wrong chain");
const feed = new ethers.Contract("${address}", [
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function decimals() view returns (uint8)",
], provider);
const block = await provider.getBlock("latest");
if (!block) throw Error("Missing block");
const at = { blockTag: block.number };
const [, raw, , updatedAt] = await feed.latestRoundData(at);
if (updatedAt === 0n || updatedAt > BigInt(block.timestamp)) throw Error("Invalid update");
const d = Number(await feed.decimals(at)); // uint8 only${decimals === null ? '' : `
if (d !== ${decimals}) throw Error("Unexpected decimals");`}${positivePrice ? `
if (raw <= 0n) throw Error("Expected positive price");
const maxAge = BigInt(process.env.MAX_AGE_SECONDS ?? "0");
if (maxAge <= 0n || BigInt(block.timestamp) - updatedAt > maxAge) throw Error("Stale price");` : ''}

const digits = (raw < 0n ? -raw : raw).toString().padStart(d + 1, "0");
const text = (raw < 0n ? "-" : "") + (d ? digits.slice(0, -d) + "." + digits.slice(-d) : digits);
console.log({ raw: raw.toString(), decimals: d, text, updatedUnixSeconds: updatedAt.toString() });`
}

function python({ chainId, address, decimals, positivePrice }: Example): string {
  return `# web3.py. Supply a trusted RPC_URL.
import os
from web3 import Web3

w3 = Web3(Web3.HTTPProvider(os.environ["RPC_URL"]))
if w3.eth.chain_id != ${chainId}:
    raise ValueError("Wrong chain")
feed = w3.eth.contract(address=Web3.to_checksum_address("${address}"), abi=[
    {"name": "latestRoundData", "inputs": [], "stateMutability": "view", "type": "function",
     "outputs": [{"type": "uint80"}, {"type": "int256"}, {"type": "uint256"},
                 {"type": "uint256"}, {"type": "uint80"}]},
    {"name": "decimals", "inputs": [], "stateMutability": "view", "type": "function",
     "outputs": [{"type": "uint8"}]},
])
block = w3.eth.get_block("latest")
_, raw, _, updated, _ = feed.functions.latestRoundData().call(block_identifier=block.number)
if not 0 < updated <= block.timestamp:
    raise ValueError("Invalid update")
d = feed.functions.decimals().call(block_identifier=block.number)${decimals === null ? '' : `
if d != ${decimals}:
    raise ValueError("Unexpected decimals")`}${positivePrice ? `
if raw <= 0:
    raise ValueError("Expected positive price")
max_age = int(os.environ["MAX_AGE_SECONDS"])
if max_age <= 0 or block.timestamp - updated > max_age:
    raise ValueError("Stale price")` : ''}

digits = str(abs(raw)).zfill(d + 1)
text = ("-" if raw < 0 else "") + (digits[:-d] + "." + digits[-d:] if d else digits)
print("raw:", str(raw), "decimals:", d, "text:", text, "updated Unix seconds:", updated)`
}

function curl({ chainId, address, decimals }: Example): string {
  return `# Raw batch only. Match responses by id; reject RPC errors.
# 1: verify chain ID 0x${chainId.toString(16)}. 2: decimals() uint8${decimals === null ? '' : ` (expect ${decimals})`}.
# 3: latestRoundData() words: roundId, signed int256 raw (two's complement),
# startedAt, updatedAt (Unix seconds), answeredInRound.
# No automatic checks. "latest" can change; pin a block for consistent reads.
curl -q -fsS --globoff --proto '=https' --url "\${RPC_URL:?Set trusted RPC_URL}" \\
  -H 'Content-Type: application/json' --data '[
    {"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]},
    {"jsonrpc":"2.0","id":2,"method":"eth_call",
     "params":[{"to":"${address}","data":"0x313ce567"},"latest"]},
    {"jsonrpc":"2.0","id":3,"method":"eth_call",
     "params":[{"to":"${address}","data":"0xfeaf968c"},"latest"]}
  ]'`
}

export function buildSnippet(registry: Registry, state: SandboxState, lang: Lang): string {
  const prefix = lang === 'python' || lang === 'curl' ? '# ' : '// '
  const profile = Object.hasOwn(networks, state.network) && networks[state.network]
  const net = registry.networks?.[state.network]
  if (!profile || !net || net.chain_id !== profile[0] ||
      !('environment' in registry) || registry.environment !== profile[1]) {
    return prefix + 'Unsupported network or inconsistent chain ID/environment. Verify the registry.'
  }
  const [chainId, environment, layer] = profile
  const feed = net.feeds?.[state.feed]
  // Only restricted ASCII identifiers enter comments. Never embed labels, names or RPC URLs.
  if (!feed || feed.path !== state.feed || !/^[a-zA-Z0-9_.+[\] -]{1,128}$/.test(state.feed) ||
      typeof feed.address !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(feed.address) ||
      /^0x0{40}$/.test(feed.address)) {
    return prefix + 'Missing or inconsistent feed path or proxy. Verify the catalog selection.'
  }
  if (feed.status !== 'active' || feed.shutdown_date != null || feed.category === 'deprecating') {
    return prefix + 'Example withheld: verify feed lifecycle and migration guidance first.'
  }
  const hours = typeof feed.market_hours === 'string' ? feed.market_hours : null
  const unit = (s: unknown) => typeof s === 'string' && /^[a-zA-Z0-9_.+-]{1,32}$/.test(s)
  const pair = unit(feed.base) && unit(feed.quote)
  const decimals = feed.decimals
  if (decimals != null && (!Number.isInteger(decimals) || decimals < 0 || decimals > 255)) {
    return prefix + 'Invalid catalog decimals. Verify the feed scale first.'
  }
  // "Price" alone also covers exchange rates and realized volatility in the directory.
  const positivePrice = feed.product_type === 'Price' && feed.feed_type === 'Crypto' &&
    feed.attribute_type === 'cex_price' && feed.product_type_code === 'RefPrice' &&
    isAlwaysOnHours(hours) && pair
  const heartbeat = feed.heartbeat
  const interval = heartbeat && Number.isSafeInteger(heartbeat) && heartbeat > 0 ? `${heartbeat}s` : 'unknown'
  const generated = Number.isSafeInteger(registry.generated_at) && registry.generated_at > 0 && registry.generated_at <= 253402300799
    ? new Date(registry.generated_at * 1000).toISOString() : 'unknown'
  const notes = [
    `Educational read only: ${environment} ${state.network} (${chainId}) / ${state.feed}`,
    `LinkNodes catalog / Chainlink Reference Data Directory. Generated: ${generated}.`,
    'Verify the proxy, lifecycle and AggregatorV3 interface independently.',
    positivePrice ? `Assumes a positive crypto price in ${feed.quote} per ${feed.base}.`
      : 'Signed observation only. Product rules and economic units not evaluated.',
    'Exact value: move the decimal point in raw left by decimals() places.',
    `Catalog heartbeat: ${interval}. Not an application limit.`,
  ]
  if (positivePrice && lang !== 'curl') {
    const parameter = lang === 'solidity' ? 'maxAgeSeconds' : 'MAX_AGE_SECONDS'
    notes.push(`Set ${parameter} from trusted application policy. Define your own price bounds and fallback.`)
  } else notes.push('No freshness limit enforced.')
  if (pair && !positivePrice) notes.push(`Catalog labels only: base ${feed.base}, quote ${feed.quote}.`)
  if (decimals == null) notes.push('Catalog decimals unknown; verify on-chain scale before use.')
  if (isSessionBasedHours(hours)) notes.push('Session calendar unsupported. Do not infer market status from timestamps.')
  else if (!isAlwaysOnHours(hours)) notes.push('Market schedule unknown; verify update conditions.')
  if (layer === 'L2') notes.push(
    'L2 sequencer uptime and recovery grace not checked. Do not use for valuation without a network-specific guard.',
    'Verify the uptime feed and recovery policy: https://docs.chain.link/data-feeds/l2-sequencer-feeds',
  )
  const example = { chainId, address: feed.address.toLowerCase(), decimals: decimals ?? null, positivePrice }
  const license = lang === 'solidity' ? '// SPDX-License-Identifier: MIT\n' : ''
  return license + notes.map(note => prefix + note).join('\n') + '\n\n' +
    ({ solidity, javascript, python, curl })[lang](example)
}
