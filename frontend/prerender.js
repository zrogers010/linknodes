#!/usr/bin/env node

/**
 * Prerender static HTML files for all routes with proper meta tags
 * This ensures link unfurlers (Slack, Discord, X, LinkedIn) see correct previews
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_OG_IMAGE, SITE_URL, TWITTER_SITE, ogImageForPath } from './src/seo-config.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * Check if a feed should be included in prerendered pages.
 * Drops feeds with past shutdown dates (shut_down status).
 * Keeps active and deprecating feeds (future/today shutdown dates or no shutdown date).
 * 
 * Malformed dates (non-ISO YYYY-MM-DD format or impossible dates) are treated as immediate shutdown (hidden).
 */
function isFeedVisible(feed) {
  const shutdownDate = feed.shutdown_date;
  if (!shutdownDate) {
    // No shutdown date => visible
    return true;
  }
  
  // Validate strict ISO YYYY-MM-DD format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(shutdownDate)) {
    // Malformed format => treat as immediate shutdown
    return false;
  }
  
  // Validate date is actually possible (not 2026-13-45, 2099-02-30, etc)
  const parts = shutdownDate.split('-');
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  
  // Check via Date.UTC and verify round-trip
  const timestamp = Date.UTC(year, month - 1, day);
  const testDate = new Date(timestamp);
  if (testDate.getUTCFullYear() !== year ||
      testDate.getUTCMonth() !== month - 1 ||
      testDate.getUTCDate() !== day) {
    // Impossible date (e.g. 2026-13-45, 2099-02-30, 9999-99-99) => treat as immediate shutdown
    return false;
  }
  
  // Get UTC today in YYYY-MM-DD format
  const utcToday = new Date().toISOString().split('T')[0];
  
  // Past shutdown date => shut_down => hidden
  if (shutdownDate < utcToday) {
    return false;
  }
  
  // Today or future => deprecating => visible
  return true;
}

// Export for testing
export { isFeedVisible };

// Only run main code if executed directly (not imported)
import { pathToFileURL } from 'url';
const isDirectExecution = import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  // Read mainnet registries from frontend/data/
  const feedsRegistry = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/registry.json'), 'utf8'));
  const ccipRegistry = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/ccip_registry.json'), 'utf8'));

  // Read testnet registries from frontend/data/
  const feedsRegistryTestnet = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/registry_testnet.json'), 'utf8'));
  const ccipRegistryTestnet = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/ccip_registry_testnet.json'), 'utf8'));

// Read the built index.html template
const distPath = path.join(__dirname, 'dist');
const templatePath = path.join(distPath, 'index.html');

if (!fs.existsSync(templatePath)) {
  console.error('Error: dist/index.html not found. Run `npm run build` first.');
  process.exit(1);
}

const template = fs.readFileSync(templatePath, 'utf8');

/**
 * Inject meta tags and prerendered content into HTML template
 */
function injectMetaTags(html, {
  title,
  description,
  canonical,
  ogImage,
  jsonLd = null,
  bodyContent = null
}) {
  const resolvedOg = ogImage || ogImageForPath(new URL(canonical).pathname) || DEFAULT_OG_IMAGE;
  // Replace title
  html = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`);
  
  // Replace meta description
  html = html.replace(
    /<meta name="description" content=".*?" ?\/?>/,
    `<meta name="description" content="${description}" />`
  );
  
  // Replace canonical
  html = html.replace(
    /<link rel="canonical" href=".*?" ?\/?>/,
    `<link rel="canonical" href="${canonical}" />`
  );
  
  // Replace OG tags
  html = html.replace(
    /<meta property="og:title" content=".*?" ?\/?>/,
    `<meta property="og:title" content="${title}" />`
  );
  html = html.replace(
    /<meta property="og:description" content=".*?" ?\/?>/,
    `<meta property="og:description" content="${description}" />`
  );
  html = html.replace(
    /<meta property="og:url" content=".*?" ?\/?>/,
    `<meta property="og:url" content="${canonical}" />`
  );
  html = html.replace(
    /<meta property="og:image" content=".*?" ?\/?>/,
    `<meta property="og:image" content="${resolvedOg}" />`
  );
  
  // Replace Twitter tags
  html = html.replace(
    /<meta name="twitter:card" content=".*?" ?\/?>/,
    `<meta name="twitter:card" content="summary_large_image" />`
  );
  html = html.replace(
    /<meta name="twitter:url" content=".*?" ?\/?>/,
    `<meta name="twitter:url" content="${canonical}" />`
  );
  html = html.replace(
    /<meta name="twitter:title" content=".*?" ?\/?>/,
    `<meta name="twitter:title" content="${title}" />`
  );
  html = html.replace(
    /<meta name="twitter:description" content=".*?" ?\/?>/,
    `<meta name="twitter:description" content="${description}" />`
  );
  html = html.replace(
    /<meta name="twitter:image" content=".*?" ?\/?>/,
    `<meta name="twitter:image" content="${resolvedOg}" />`
  );

  html = html.replace(/\s*<meta name="twitter:site" content=".*?" ?\/?>/, '');
  if (TWITTER_SITE) {
    html = html.replace(
      /<meta name="twitter:card" content="summary_large_image" ?\/?>/,
      `<meta name="twitter:card" content="summary_large_image" />\n    <meta name="twitter:site" content="${TWITTER_SITE}" />`
    );
  }
  
  // Add JSON-LD if provided
  if (jsonLd) {
    const jsonLdTag = `\n    <script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`;
    html = html.replace('</head>', `${jsonLdTag}\n  </head>`);
  }
  
  // Inject prerendered body content if provided
  // Put it directly inside #root so it's visible to crawlers
  // React will replace it on mount via createRoot().render()
  if (bodyContent) {
    html = html.replace(
      /<div id="root"><\/div>/,
      `<div id="root">${bodyContent}</div>`
    );
  }
  
  return html;
}

/**
 * Write HTML file to disk
 */
function writeHtmlFile(relativePath, html) {
  const fullPath = path.join(distPath, relativePath, 'index.html');
  const dir = path.dirname(fullPath);
  
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(fullPath, html);
  
  return fullPath;
}

/**
 * Escape HTML special characters
 */
function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

console.log('Prerendering static HTML files...\n');

let fileCount = 0;

// Calculate stats from registry data
const mainnetNetworks = Object.keys(feedsRegistry.networks);
const testnetNetworks = Object.keys(feedsRegistryTestnet.networks);
const totalMainnetNetworks = mainnetNetworks.length;

// Count visible feeds across both mainnet and testnet
const visibleMainnetFeeds = mainnetNetworks.reduce((total, chainId) => {
  const network = feedsRegistry.networks[chainId];
  return total + Object.values(network.feeds).filter(isFeedVisible).length;
}, 0);

const visibleTestnetFeeds = testnetNetworks.reduce((total, chainId) => {
  const network = feedsRegistryTestnet.networks[chainId];
  return total + Object.values(network.feeds).filter(isFeedVisible).length;
}, 0);

const totalVisibleFeeds = visibleMainnetFeeds + visibleTestnetFeeds;

// Count CCIP networks
const ccipMainnetNetworks = Object.keys(ccipRegistry.networks).length;

console.log(`Stats: ${totalVisibleFeeds} visible feeds, ${totalMainnetNetworks} mainnet networks, ${ccipMainnetNetworks} CCIP networks`);

// 0. Homepage with derived numbers
const homepageBodyContent = `<div style="display:none" data-prerender="true">
  <h1>Chainlink oracle sandbox and integration tools</h1>
  <p>Query ${totalVisibleFeeds.toLocaleString()}+ live Data Feeds across ${totalMainnetNetworks} mainnets, explore CCIP router configuration for ${ccipMainnetNetworks} chains, and copy production-ready integration snippets. No wallet or testnet tokens required.</p>
  <h2>Available Tools</h2>
  <ul>
    <li><strong>Data Feeds</strong> - Query ${totalVisibleFeeds.toLocaleString()}+ live price feeds across ${totalMainnetNetworks} mainnets. Browse crypto, forex, equities, commodities, and economic data.</li>
    <li><strong>CCIP</strong> - Explore CCIP lanes across ${ccipMainnetNetworks} mainnets. View router addresses, chain selectors, and copy Solidity integration snippets.</li>
    <li><strong>Functions</strong> - Execute custom JavaScript on Chainlink DON. Fetch external APIs and connect off-chain data.</li>
    <li><strong>VRF</strong> - Generate cryptographically provable random numbers on-chain.</li>
    <li><strong>Automation</strong> - Trigger smart contract functions automatically based on time or custom conditions.</li>
  </ul>
</div>`;

const homepageHtml = injectMetaTags(template, {
  title: 'LinkNodes.io — The Developer Toolkit for Chainlink',
  description: `Query ${totalVisibleFeeds.toLocaleString()}+ live Chainlink Data Feeds and explore CCIP lane configuration across ${totalMainnetNetworks} mainnets. Free developer toolkit, no wallet required.`,
  canonical: `${SITE_URL}/`,
  jsonLd: {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': 'https://www.linknodes.io/#website',
        url: 'https://www.linknodes.io/',
        name: 'LinkNodes.io',
        description: 'Developer toolkit for Chainlink oracle integration',
        publisher: {
          '@id': 'https://www.linknodes.io/#organization'
        }
      },
      {
        '@type': 'Organization',
        '@id': 'https://www.linknodes.io/#organization',
        name: 'LinkNodes',
        url: 'https://www.linknodes.io/',
        logo: {
          '@type': 'ImageObject',
          url: 'https://www.linknodes.io/og-default.png'
        }
      }
    ]
  },
  bodyContent: homepageBodyContent
});
writeHtmlFile('', homepageHtml);
fileCount++;

// 1. Product pages
const productPages = [
  {
    path: 'products/data-feeds',
    title: 'Data Feeds — Live Chainlink Price Oracles | LinkNodes.io',
    description: 'Query 1,400+ live Chainlink Data Feeds across 13 mainnets. Get real-time prices, contract addresses, and production code snippets. Free developer toolkit.'
  },
  {
    path: 'products/ccip',
    title: 'CCIP — Cross-Chain Interoperability Protocol | LinkNodes.io',
    description: 'Explore Chainlink CCIP configuration across 49 supported lanes. Generate production code for cross-chain transfers with real contract addresses and fee estimators.'
  },
  {
    path: 'products/vrf',
    title: 'VRF — Verifiable Random Function | LinkNodes.io',
    description: 'Integrate Chainlink VRF for provably fair random numbers. Get subscription IDs, key hashes, and production-ready smart contracts for on-chain randomness.'
  },
  {
    path: 'products/functions',
    title: 'Functions — Serverless Web3 Computation | LinkNodes.io',
    description: 'Build hybrid smart contracts with Chainlink Functions. Connect any API to your smart contract with zero infrastructure. Get subscription IDs and code examples.'
  },
  {
    path: 'products/automation',
    title: 'Automation — Decentralized Smart Contract Execution | LinkNodes.io',
    description: 'Automate smart contract functions with Chainlink Automation. Time-based and custom logic triggers for decentralized, reliable on-chain automation.'
  },
  {
    path: 'rwa',
    title: 'RWA and Chainlink 24/7 feeds | LinkNodes.io',
    description: 'Live stock, commodity, and tokenized-asset Chainlink Data Feeds by chain, plus the 17 Arbitrum 24/7 Data Streams. Session badges are calculated by LinkNodes, not an oracle value.'
  },
  {
    path: 'chainlink-247',
    title: 'Chainlink 24/7 explained | LinkNodes.io',
    description: 'What Chainlink 24/7 is, how Data Feeds differ from Data Streams, what is live today (17 Arbitrum streams and tGLD), what is not on-chain yet, and how access works.'
  },
  {
    path: 'agents',
    title: 'Chainlink for Agents | LinkNodes.io',
    description: 'Plain-language setup for Chainlink for Agents: skills install, Base USDC, registration, chain wallet, guardrails, and the x402 402-then-retry flow. Live catalog from agents.chain.link.'
  }
];

for (const page of productPages) {
  const html = injectMetaTags(template, {
    title: page.title,
    description: page.description,
    canonical: `${SITE_URL}/${page.path}`
  });
  writeHtmlFile(page.path, html);
  fileCount++;
}

// 2. CCIP lane pages (mainnet + testnet)
const ccipLanes = [];
for (const [sourceId, sourceNetwork] of Object.entries(ccipRegistry.networks)) {
  const supports = sourceNetwork.supports || [];
  for (const destId of supports) {
    if (ccipRegistry.networks[destId]) {
      ccipLanes.push({ source: sourceId, dest: destId, registry: ccipRegistry });
    }
  }
}

for (const [sourceId, sourceNetwork] of Object.entries(ccipRegistryTestnet.networks)) {
  const supports = sourceNetwork.supports || [];
  for (const destId of supports) {
    if (ccipRegistryTestnet.networks[destId]) {
      ccipLanes.push({ source: sourceId, dest: destId, registry: ccipRegistryTestnet });
    }
  }
}

for (const lane of ccipLanes) {
  const sourceName = lane.registry.networks[lane.source].label;
  const destName = lane.registry.networks[lane.dest].label;
  const sourceRouter = lane.registry.networks[lane.source].router;
  const destRouter = lane.registry.networks[lane.dest].router;
  
  const bodyContent = `<div style="display:none" data-prerender="true">
    <h1>${escapeHtml(sourceName)} → ${escapeHtml(destName)} CCIP Lane</h1>
    <p>Configure Chainlink CCIP transfers from ${escapeHtml(sourceName)} to ${escapeHtml(destName)}. Get router addresses, chain selectors, and production code for cross-chain messaging.</p>
    <dl>
      <dt>Source Router (${escapeHtml(sourceName)})</dt>
      <dd>${escapeHtml(sourceRouter)}</dd>
      <dt>Destination Router (${escapeHtml(destName)})</dt>
      <dd>${escapeHtml(destRouter)}</dd>
    </dl>
  </div>`;
  
  const html = injectMetaTags(template, {
    title: `${sourceName} → ${destName} CCIP Lane | LinkNodes.io`,
    description: `Configure Chainlink CCIP transfers from ${sourceName} to ${destName}. Get router addresses, chain selectors, and production code for cross-chain messaging.`,
    canonical: `${SITE_URL}/products/ccip/${lane.source}/${lane.dest}`,
    bodyContent
  });
  
  writeHtmlFile(`products/ccip/${lane.source}/${lane.dest}`, html);
  fileCount++;
}

// 3. Feed index pages
const feedIndexBodyContent = `<div style="display:none" data-prerender="true">
  <h1>${totalVisibleFeeds.toLocaleString()}+ Chainlink Data Feeds — All Networks</h1>
  <p>Browse all Chainlink Data Feeds across ${totalMainnetNetworks} mainnet networks. Get proxy addresses, latest prices, heartbeats, and production-ready code for any price feed.</p>
</div>`;

const feedIndexHtml = injectMetaTags(template, {
  title: `${totalVisibleFeeds.toLocaleString()}+ Chainlink Data Feeds — All Networks | LinkNodes.io`,
  description: `Browse all Chainlink Data Feeds across ${totalMainnetNetworks} mainnet networks. Get proxy addresses, latest prices, heartbeats, and production-ready code for any price feed.`,
  canonical: `${SITE_URL}/feeds`,
  bodyContent: feedIndexBodyContent
});
writeHtmlFile('feeds', feedIndexHtml);
fileCount++;

// 4. Per-chain feed index pages (mainnet + testnet)
for (const [chainId, network] of Object.entries(feedsRegistry.networks)) {
  const html = injectMetaTags(template, {
    title: `${network.label} Data Feeds — ${network.feed_count} Chainlink Oracles | LinkNodes.io`,
    description: `Browse ${network.feed_count} Chainlink price feeds on ${network.label}. Get proxy addresses, heartbeats, decimals, and copy-ready Solidity/JS code for ${network.label} data feeds.`,
    canonical: `${SITE_URL}/feeds/${chainId}`
  });
  
  writeHtmlFile(`feeds/${chainId}`, html);
  fileCount++;
}

for (const [chainId, network] of Object.entries(feedsRegistryTestnet.networks)) {
  const html = injectMetaTags(template, {
    title: `${network.label} Data Feeds — ${network.feed_count} Chainlink Oracles | LinkNodes.io`,
    description: `Browse ${network.feed_count} Chainlink price feeds on ${network.label}. Get proxy addresses, heartbeats, decimals, and copy-ready Solidity/JS code for ${network.label} data feeds.`,
    canonical: `${SITE_URL}/feeds/${chainId}`
  });
  
  writeHtmlFile(`feeds/${chainId}`, html);
  fileCount++;
}

// 5. Individual feed pages (mainnet + testnet)
for (const [chainId, network] of Object.entries(feedsRegistry.networks)) {
  for (const [feedSlug, feed] of Object.entries(network.feeds)) {
    // Skip shut_down feeds (past shutdown dates)
    if (!isFeedVisible(feed)) {
      continue;
    }
    
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'DataFeed',
      name: feed.name,
      description: `Chainlink ${feed.name} price feed on ${network.label}`,
      provider: {
        '@type': 'Organization',
        name: 'Chainlink',
        url: 'https://chain.link'
      },
      url: `${SITE_URL}/feeds/${chainId}/${feedSlug}`,
      identifier: feed.address
    };
    
    const bodyContent = `<div style="display:none" data-prerender="true">
      <h1>${escapeHtml(feed.name)} on ${escapeHtml(network.label)}</h1>
      <p>Live Chainlink ${escapeHtml(feed.name)} price feed on ${escapeHtml(network.label)}.</p>
      <dl>
        <dt>Proxy Address</dt>
        <dd>${escapeHtml(feed.address)}</dd>
        <dt>Decimals</dt>
        <dd>${feed.decimals}</dd>
        <dt>Heartbeat</dt>
        <dd>${feed.heartbeat} seconds</dd>
        <dt>Deviation Threshold</dt>
        <dd>${feed.deviation_threshold_pct}%</dd>
      </dl>
    </div>`;
    
    const html = injectMetaTags(template, {
      title: `${feed.name} on ${network.label} — Live Chainlink Price Feed | LinkNodes.io`,
      description: `Get ${feed.name} price data from Chainlink on ${network.label}. Proxy: ${feed.address}. Heartbeat: ${feed.heartbeat}s. Decimals: ${feed.decimals}. Free production code snippets.`,
      canonical: `${SITE_URL}/feeds/${chainId}/${feedSlug}`,
      jsonLd,
      bodyContent
    });
    
    writeHtmlFile(`feeds/${chainId}/${feedSlug}`, html);
    fileCount++;
  }
}

for (const [chainId, network] of Object.entries(feedsRegistryTestnet.networks)) {
  for (const [feedSlug, feed] of Object.entries(network.feeds)) {
    // Skip shut_down feeds (past shutdown dates)
    if (!isFeedVisible(feed)) {
      continue;
    }
    
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'DataFeed',
      name: feed.name,
      description: `Chainlink ${feed.name} price feed on ${network.label}`,
      provider: {
        '@type': 'Organization',
        name: 'Chainlink',
        url: 'https://chain.link'
      },
      url: `${SITE_URL}/feeds/${chainId}/${feedSlug}`,
      identifier: feed.address
    };
    
    const bodyContent = `<div style="display:none" data-prerender="true">
      <h1>${escapeHtml(feed.name)} on ${escapeHtml(network.label)}</h1>
      <p>Live Chainlink ${escapeHtml(feed.name)} price feed on ${escapeHtml(network.label)} testnet.</p>
      <dl>
        <dt>Proxy Address</dt>
        <dd>${escapeHtml(feed.address)}</dd>
        <dt>Decimals</dt>
        <dd>${feed.decimals}</dd>
        <dt>Heartbeat</dt>
        <dd>${feed.heartbeat} seconds</dd>
        <dt>Deviation Threshold</dt>
        <dd>${feed.deviation_threshold_pct}%</dd>
      </dl>
    </div>`;
    
    const html = injectMetaTags(template, {
      title: `${feed.name} on ${network.label} — Live Chainlink Price Feed | LinkNodes.io`,
      description: `Get ${feed.name} price data from Chainlink on ${network.label}. Proxy: ${feed.address}. Heartbeat: ${feed.heartbeat}s. Decimals: ${feed.decimals}. Free production code snippets.`,
      canonical: `${SITE_URL}/feeds/${chainId}/${feedSlug}`,
      jsonLd,
      bodyContent
    });
    
    writeHtmlFile(`feeds/${chainId}/${feedSlug}`, html);
    fileCount++;
  }
}

// 6. Operators page
const operatorsHtml = injectMetaTags(template, {
  title: 'Node Operators — Chainlink Oracle Network | LinkNodes.io',
  description: 'Explore Chainlink node operators providing secure, reliable oracle services. View operator profiles, reputation scores, and network contributions.',
  canonical: `${SITE_URL}/operators`
});
writeHtmlFile('operators', operatorsHtml);
fileCount++;

// 7. 404 page
const notFoundHtml = injectMetaTags(template, {
  title: 'Page Not Found (404) | LinkNodes.io',
  description: 'The page you are looking for does not exist.',
  canonical: `${SITE_URL}/404`
});
fs.writeFileSync(path.join(distPath, '404.html'), notFoundHtml);
fileCount++;

  console.log(`✅ Prerendered ${fileCount} HTML files`);
  console.log(`   - ${productPages.length} product pages`);
  console.log(`   - ${ccipLanes.length} CCIP lane pages`);
  console.log(`   - ${Object.keys(feedsRegistry.networks).length + 1} feed index pages`);
  // Count filtered feeds (mainnet + testnet)
  const mainnetFilteredCount = Object.values(feedsRegistry.networks).reduce((sum, n) => 
    sum + Object.values(n.feeds).filter(isFeedVisible).length, 0);
  const testnetFilteredCount = Object.values(feedsRegistryTestnet.networks).reduce((sum, n) => 
    sum + Object.values(n.feeds).filter(isFeedVisible).length, 0);
  console.log(`   - ${mainnetFilteredCount + testnetFilteredCount} individual feed pages`);
  console.log(`   - 1 operators page`);
  console.log(`   - 1 404 page`);
}
