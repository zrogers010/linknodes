import { isAlwaysOnHours } from '../marketHours.ts'
import type { FeedMeta, Environment } from '../types'

// Match catalog keys and chain IDs, never display labels. No uptime mappings assumed.
export const networks: Record<string, [number, Environment, 'L2'?]> = {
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

const unit = (s: unknown) => typeof s === 'string' && /^[a-zA-Z0-9_.+-]{1,32}$/.test(s)

export function hasUnits(feed: FeedMeta) {
  return unit(feed.base) && unit(feed.quote)
}

// "Price" alone also covers exchange rates and realized volatility.
export function isCryptoPrice(feed: FeedMeta) {
  return feed.product_type === 'Price' && feed.feed_type === 'Crypto' &&
    feed.attribute_type === 'cex_price' && feed.product_type_code === 'RefPrice' &&
    typeof feed.market_hours === 'string' && isAlwaysOnHours(feed.market_hours) && hasUnits(feed)
}
