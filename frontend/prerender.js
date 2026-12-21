#!/usr/bin/env node

/**
 * Prerender static HTML files for all routes with proper meta tags
 * This ensures link unfurlers (Slack, Discord, X, LinkedIn) see correct previews
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_URL, TWITTER_SITE, ogImageForPath } from './src/seo-config.js';
import { catalogMetadata, feedMetadata, securityPages } from './src/security/metadata.js';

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
 * Inject meta tags into HTML template
 */
function injectMetaTags(html, {
  title,
  description,
  canonical,
  ogImage,
  jsonLd = null
}) {
  const resolvedOg = ogImage || ogImageForPath(new URL(canonical).pathname) || DEFAULT_OG_IMAGE;
  title = escapeHtml(title);
  description = escapeHtml(description);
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
    const data = JSON.stringify(jsonLd).replaceAll('<', '\\u003c');
    html = html.replace('</head>', () => `\n    <script id="jsonld-seo" type="application/ld+json">${data}</script>\n  </head>`);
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
    .replace(/\$/g, '&#36;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

console.log('Prerendering static HTML files...\n');

let fileCount = 0;

// 1. Product pages
const productPages = [
  {
    path: 'products/data-feeds',
    title: 'Data Feeds — Live Chainlink Price Oracles | LinkNodes.io',
    description: 'Query Chainlink Data Feeds by network. Inspect round values, contract addresses and example code in the free developer sandbox.'
  },
  {
    path: 'products/ccip',
    title: 'CCIP — Cross-Chain Interoperability Protocol | LinkNodes.io',
    description: 'Explore Chainlink CCIP configuration across 49 supported lanes. Generate example code for cross-chain transfers with contract addresses and fee estimators.'
  },
  {
    path: 'products/vrf',
    title: 'VRF — Verifiable Random Function | LinkNodes.io',
    description: 'Integrate Chainlink VRF for provably fair random numbers. Explore subscription IDs, key hashes and sample smart contracts for on-chain randomness.'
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
  
  const html = injectMetaTags(template, {
    title: `${sourceName} → ${destName} CCIP Lane | LinkNodes.io`,
    description: `Configure Chainlink CCIP transfers from ${sourceName} to ${destName}. Get router addresses, chain selectors, and example code for cross-chain messaging.`,
    canonical: `${SITE_URL}/products/ccip/${lane.source}/${lane.dest}`
  });
  
  writeHtmlFile(`products/ccip/${lane.source}/${lane.dest}`, html);
  fileCount++;
}

// 3–5. Match the client SEO component on every catalog and security route.
function writeCatalogPage(page) {
  const html = injectMetaTags(template, {
    ...page,
    title: `${page.title} | ${SITE_NAME}`,
    canonical: `${SITE_URL}${page.path}`,
  });
  // Nginx looks up the decoded path (some catalog slugs contain spaces or '+').
  writeHtmlFile(page.path.slice(1).split('/').map(decodeURIComponent).join('/'), html);
  fileCount++;
}

for (const page of Object.values(securityPages)) writeCatalogPage(page);
writeCatalogPage(catalogMetadata());
for (const registry of [feedsRegistry, feedsRegistryTestnet]) {
  for (const [chainId, network] of Object.entries(registry.networks)) {
    writeCatalogPage(catalogMetadata(chainId, network.label));
    for (const [slug, feed] of Object.entries(network.feeds)) {
      if (isFeedVisible(feed)) writeCatalogPage(feedMetadata(chainId, slug, network.label, feed));
    }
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
  console.log(`   - ${Object.keys(securityPages).length} security pages`);
  console.log(`   - ${Object.keys(feedsRegistry.networks).length + Object.keys(feedsRegistryTestnet.networks).length + 1} feed index pages`);
  // Count filtered feeds (mainnet + testnet)
  const mainnetFilteredCount = Object.values(feedsRegistry.networks).reduce((sum, n) => 
    sum + Object.values(n.feeds).filter(isFeedVisible).length, 0);
  const testnetFilteredCount = Object.values(feedsRegistryTestnet.networks).reduce((sum, n) => 
    sum + Object.values(n.feeds).filter(isFeedVisible).length, 0);
  console.log(`   - ${mainnetFilteredCount + testnetFilteredCount} individual feed pages`);
  console.log(`   - 1 operators page`);
  console.log(`   - 1 404 page`);
}
