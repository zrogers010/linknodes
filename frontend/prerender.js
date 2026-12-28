#!/usr/bin/env node

/**
 * Prerender static HTML files for all routes with proper meta tags
 * This ensures link unfurlers (Slack, Discord, X, LinkedIn) see correct previews
 */

import { createHash } from 'crypto';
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

export function catalogChangeFacts(diff, environment, network, path) {
  const selected = diff?.[environment];
  if (!selected || selected.environment !== environment) return [];
  const added = Array.isArray(selected.added)
    && selected.added.find(row => row?.network === network && row?.path === path);
  if (added) {
    return [
      ['Catalog change', 'Added in the later approved snapshot. A catalog edit is not an on-chain effective time.'],
      ...(added.proxy ? [['Catalog proxy', added.proxy]] : []),
      ...(added.aggregator ? [['Catalog aggregator', added.aggregator]] : []),
      ...(added.svr_proxy ? [['Catalog SVR proxy', added.svr_proxy]] : []),
      ...(added.contract_version != null ? [['Catalog contract version', String(added.contract_version)]] : []),
    ];
  }
  const changed = Array.isArray(selected.changed)
    && selected.changed.find(row => row?.network === network && row?.path === path);
  if (!changed?.fields || typeof changed.fields !== 'object' || Array.isArray(changed.fields)) return [];
  const edits = Object.entries(changed.fields)
    .filter(([, pair]) => Array.isArray(pair) && pair.length === 2)
    .map(([field, pair]) => `${field}: ${String(pair[0])} → ${String(pair[1])}`)
    .join(' · ');
  return [
    ['Catalog change', 'Changed between the last two approved snapshots. A catalog edit is not an on-chain effective time.'],
    ...(changed.proxy ? [['Catalog proxy', changed.proxy]] : []),
    ...(changed.aggregator ? [['Catalog aggregator', changed.aggregator]] : []),
    ...(changed.svr_proxy ? [['Catalog SVR proxy', changed.svr_proxy]] : []),
    ...(changed.contract_version != null ? [['Catalog contract version', String(changed.contract_version)]] : []),
    ...(edits ? [['Catalog field edits', edits]] : []),
  ];
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/\$/g, '&#36;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function catalogChangeMarks(diff, environment, chain, registry) {
  const selected = diff?.[environment];
  const networks = registry?.networks || {};
  const marked = selected && Array.isArray(selected.added) && Array.isArray(selected.changed)
    ? [...selected.added, ...selected.changed].filter(row => {
      if (chain && row.network !== chain) return false;
      const feed = networks[row.network]?.feeds?.[row.path];
      return feed && isFeedVisible(feed);
    })
    : [];
  if (!marked.length) return '';
  return `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 0 16px 32px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h2>Added or changed in the later snapshot</h2>
  <ul>${marked.map(row => {
    const proxy = row.proxy ? `<p>Catalog proxy ${escapeHtml(row.proxy)}</p>` : '';
    const aggregator = row.aggregator ? `<p>Catalog aggregator ${escapeHtml(row.aggregator)}</p>` : '';
    const svrProxy = row.svr_proxy ? `<p>Catalog SVR proxy ${escapeHtml(row.svr_proxy)}</p>` : '';
    const contractVersion = row.contract_version != null ? `<p>Catalog contract version ${escapeHtml(String(row.contract_version))}</p>` : '';
    return `<li>${escapeHtml(`${row.network}/${row.path}`)}${proxy}${aggregator}${svrProxy}${contractVersion}</li>`;
  }).join('')}</ul>
</div>`;
}

// Export for testing
export { isFeedVisible, catalogChangeMarks, escapeHtml };

// Only run main code if executed directly (not imported)
import { pathToFileURL } from 'url';
const isDirectExecution = Boolean(process.argv[1])
  && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  // Read mainnet registries from frontend/data/
  const feedsRegistryBytes = fs.readFileSync(path.join(__dirname, 'data/registry.json'));
  const feedsRegistry = JSON.parse(feedsRegistryBytes.toString('utf8'));
  const feedsRegistryRevision = createHash('sha256').update(feedsRegistryBytes).digest('hex');
  const ccipRegistry = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/ccip_registry.json'), 'utf8'));

  // Read testnet registries from frontend/data/
  const feedsRegistryTestnet = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/registry_testnet.json'), 'utf8'));
  const ccipRegistryTestnet = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/ccip_registry_testnet.json'), 'utf8'));
  const catalogDiff = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/catalog_diff.json'), 'utf8'));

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

function prerenderUtc(seconds) {
  return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 253402300799
    ? new Date(seconds * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')
    : 'Unknown';
}

function catalogChangeRows(rows) {
  if (!Array.isArray(rows) || !rows.length) return '<p>None.</p>';
  return `<ul>${rows.map(row => {
    const label = `${row.network}/${row.path}`;
    const proxy = row.proxy ? `<p>Catalog proxy ${escapeHtml(row.proxy)}</p>` : '';
    const aggregator = row.aggregator ? `<p>Catalog aggregator ${escapeHtml(row.aggregator)}</p>` : '';
    const svrProxy = row.svr_proxy ? `<p>Catalog SVR proxy ${escapeHtml(row.svr_proxy)}</p>` : '';
    const contractVersion = row.contract_version != null ? `<p>Catalog contract version ${escapeHtml(String(row.contract_version))}</p>` : '';
    const edits = row.fields && typeof row.fields === 'object' && !Array.isArray(row.fields)
      ? `<p>${escapeHtml(Object.entries(row.fields)
        .filter(([, pair]) => Array.isArray(pair) && pair.length === 2)
        .map(([field, pair]) => `${field}: ${String(pair[0])} → ${String(pair[1])}`)
        .join(' · '))}</p>`
      : '';
    return `<li>${escapeHtml(label)}${proxy}${aggregator}${svrProxy}${contractVersion}${edits}</li>`;
  }).join('')}</ul>`;
}

function oracleCatalogBody(registry, diff) {
  const entries = Object.values(registry.networks || {}).flatMap(network => Object.values(network.feeds || {}));
  const selected = diff?.mainnet;
  const marked = selected && Array.isArray(selected.added) && Array.isArray(selected.changed)
    ? [...selected.added, ...selected.changed]
    : [];
  const marks = marked.length
    ? `<ul>${marked.map(row => {
      const proxy = row.proxy ? `<p>Catalog proxy ${escapeHtml(row.proxy)}</p>` : '';
      const aggregator = row.aggregator ? `<p>Catalog aggregator ${escapeHtml(row.aggregator)}</p>` : '';
      const svrProxy = row.svr_proxy ? `<p>Catalog SVR proxy ${escapeHtml(row.svr_proxy)}</p>` : '';
      const contractVersion = row.contract_version != null ? `<p>Catalog contract version ${escapeHtml(String(row.contract_version))}</p>` : '';
      return `<li>${escapeHtml(`${row.network}/${row.path}`)}${proxy}${aggregator}${svrProxy}${contractVersion}</li>`;
    }).join('')}</ul>`
    : '<p>None.</p>';
  return `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 32px 16px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h1 style="font-size: 28px; font-weight: 700; margin-bottom: 16px; color: #fff;">Oracle catalog</h1>
  <p style="margin-bottom: 16px;">Filter Chainlink Data Feeds by network, product, lifecycle and known observations. Find the exact feed path and proxy. Added and changed entries from the later snapshot show catalog identity fields.</p>
  <p>${escapeHtml(String(entries.length))} mainnet entries · Generated ${escapeHtml(prerenderUtc(registry.generated_at))}. This list makes no oracle requests.</p>
  <h2>Added or changed in the later snapshot</h2>
  ${marks}
</div>`;
}

function securityHubBody(registry, revision) {
  const networks = Object.keys(registry.networks || {});
  const entries = networks.flatMap(chainId => Object.values(registry.networks[chainId].feeds || {}));
  const visible = entries.filter(isFeedVisible).length;
  return `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 32px 16px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h1 style="font-size: 28px; font-weight: 700; margin-bottom: 16px; color: #fff;">Security</h1>
  <p style="margin-bottom: 16px;">Start with the proxy your contract will use. Check its network, units and update schedule before choosing how to handle late or unexpected answers.</p>
  <p>${escapeHtml(String(visible))} of ${escapeHtml(String(entries.length))} mainnet entries active or deprecating across ${escapeHtml(String(networks.length))} networks.</p>
  <p>Generated ${escapeHtml(prerenderUtc(registry.generated_at))}.</p>
  <p>Catalog revision ${escapeHtml(revision)}</p>
</div>`;
}

function methodologyBody() {
  return `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 32px 16px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h1 style="font-size: 28px; font-weight: 700; margin-bottom: 16px; color: #fff;">Feed health methodology</h1>
  <p style="margin-bottom: 16px;">One point-in-time observation, not a security rating, audit or monitoring service.</p>
  <h2>Catalog identity and lifecycle</h2>
  <p>The Chainlink Reference Data Directory supplies the catalog. Generation time is not retrieval time. Matching requires the same environment, network, chain ID, case-sensitive path, proxy and file revision. A base feed and a Smart Value Recapture (SVR) variant are distinct.</p>
  <p>Shutdown dates before today in UTC are inactive. Today, future dates or a deprecating category mean deprecating. Missing evidence stays unknown. A pricing-risk category says nothing about the latest round.</p>
  <h2>Catalog changes</h2>
  <p>The <a href="/security/changes">catalog changes</a> page compares the last two approved mainnet snapshots. It lists added entries, entries absent from the later snapshot, and changed fields. The comparison uses the published catalog files and makes no live reads.</p>
  <p>Each listed entry includes the catalog proxy, aggregator, SVR proxy when present, and contract version from the relevant snapshot. Added and changed rows use the later snapshot. Absent rows use the earlier snapshot.</p>
  <p>A difference is a catalog edit between snapshots, not an on-chain effective time. Absence is not proof of shutdown. The <a href="/feeds">feed catalog</a> and <a href="/security/oracles">oracle catalog</a> mark added and changed entries from the later snapshot and show those catalog identity fields. A matching feed page shows the same catalog edit and those catalog identity fields when the later snapshot still lists that path.</p>
  <h2>Round evidence · version 1</h2>
  <p>Where enabled, the service checks the provider chain and reads the latest round at a specific block number. The reference is that block’s timestamp, not your device clock. A block number does not guarantee finality. Cached reads may be reused for five seconds without advancing observation time.</p>
  <p>For confirmed always-on positive prices, compare the block time minus updatedAt against the catalog heartbeat plus the service’s configured tolerance. Equality is within expectation. The report shows the tolerance and the policy’s separate maximum observation age. A reference that is too old leaves freshness unknown.</p>
  <p>The answer must be positive with matching units and decimals. Raw integers and scaled answers are shown as exact text. We do not infer trading calendars, evaluate historical freshness or check sequencer recovery.</p>
  <h2>Interpreting results</h2>
  <p>Observed means a condition was measured; attention means it differed from the stated expectation. Unknown means evidence was insufficient. Unavailable means a read failed. Not applicable and not evaluated identify skipped checks. Not observed means no round evidence is available here.</p>
  <p>Verify assumptions independently. A heartbeat is not a delivery guarantee or a recommended limit for your application.</p>
  <h2>Checking discrepancies</h2>
  <p>Compare the network, feed path and proxy in the <a href="/security/oracles">oracle catalog</a> with the Chainlink directory and block explorer. If they differ, record the catalog revision and UTC time. Never share private code, keys or RPC URLs.</p>
</div>`;
}

function catalogChangesBody(diff, environment = 'mainnet') {
  const selected = diff?.[environment];
  if (!selected || selected.environment !== environment || !selected.before || !selected.after) {
    return prerenderBody({
      heading: 'Catalog changes',
      intro: escapeHtml('Review added, absent and changed Chainlink catalog entries between the last two approved snapshots, including catalog identity fields. No live reads.'),
    });
  }
  return `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 32px 16px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h1 style="font-size: 28px; font-weight: 700; margin-bottom: 16px; color: #fff;">Catalog changes</h1>
  <p style="margin-bottom: 16px;">Differences between the last two approved ${escapeHtml(environment)} snapshots. No live reads.</p>
  <p>${escapeHtml(String(selected.before.entries))} → ${escapeHtml(String(selected.after.entries))} entries · Generated ${escapeHtml(prerenderUtc(selected.before.generated_at))} → ${escapeHtml(prerenderUtc(selected.after.generated_at))}</p>
  <p>Snapshots ${escapeHtml(selected.before.revision)} → ${escapeHtml(selected.after.revision)}</p>
  <p>${escapeHtml(selected.note || '')}</p>
  <h2>Added · ${Array.isArray(selected.added) ? selected.added.length : 0}</h2>
  ${catalogChangeRows(selected.added)}
  <h2>Absent from the later snapshot · ${Array.isArray(selected.absent) ? selected.absent.length : 0}</h2>
  ${catalogChangeRows(selected.absent)}
  <h2>Changed fields · ${Array.isArray(selected.changed) ? selected.changed.length : 0}</h2>
  ${catalogChangeRows(selected.changed)}
</div>`;
}

/**
 * Visible prerender shell (not display:none) so crawlers get real body text
 * without Google treating it as cloaked hidden content.
 */
function prerenderBody({ heading, intro, facts = [] }) {
  const factRows = facts.map(([label, value]) => `
      <dt style="font-weight: 600; margin-top: 12px; color: #fff;">${escapeHtml(label)}</dt>
      <dd style="margin: 4px 0; font-family: monospace; font-size: 14px; word-break: break-all;">${escapeHtml(String(value))}</dd>`).join('');
  return `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 32px 16px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h1 style="font-size: 28px; font-weight: 700; margin-bottom: 16px; color: #fff;">${escapeHtml(heading)}</h1>
  <p style="margin-bottom: 16px;">${intro}</p>${facts.length ? `
  <dl style="margin: 16px 0;">${factRows}
  </dl>` : ''}
</div>`;
}

console.log('Prerendering static HTML files...\n');

let fileCount = 0;

// Calculate stats from registry data (mainnet-only counts for homepage copy)
const mainnetNetworks = Object.keys(feedsRegistry.networks);
const testnetNetworks = Object.keys(feedsRegistryTestnet.networks);
const totalMainnetNetworks = mainnetNetworks.length;

const mainnetEntries = mainnetNetworks.flatMap(chainId => Object.values(feedsRegistry.networks[chainId].feeds));
const visibleMainnetFeeds = mainnetEntries.filter(isFeedVisible).length;
const mainnetCoverage = `${visibleMainnetFeeds.toLocaleString('en-US')} of ${mainnetEntries.length.toLocaleString('en-US')} catalog entries across ${totalMainnetNetworks} mainnets are active or deprecating`;

const visibleTestnetFeeds = testnetNetworks.reduce((total, chainId) => {
  const network = feedsRegistryTestnet.networks[chainId];
  return total + Object.values(network.feeds).filter(isFeedVisible).length;
}, 0);

const totalVisibleFeeds = visibleMainnetFeeds + visibleTestnetFeeds;
const ccipMainnetNetworks = Object.keys(ccipRegistry.networks).length;

console.log(`Stats: ${visibleMainnetFeeds} mainnet feeds (${totalVisibleFeeds} total visible), ${totalMainnetNetworks} mainnet networks, ${ccipMainnetNetworks} CCIP networks`);

// 0. Homepage with derived mainnet-only numbers
const homepageBodyContent = `<div data-prerender="true" style="max-width: 896px; margin: 0 auto; padding: 32px 16px; font-family: system-ui, sans-serif; line-height: 1.5; color: #cbd5e1;">
  <h1 style="font-size: 28px; font-weight: 700; margin-bottom: 16px; color: #fff;">Chainlink oracle sandbox and integration tools</h1>
  <p style="margin-bottom: 16px;">Query Chainlink Data Feeds, explore CCIP router configuration, and copy integration examples. No wallet or testnet tokens required.</p>
  <h2 style="font-size: 20px; font-weight: 600; margin: 24px 0 12px; color: #fff;">Available Tools</h2>
  <ul style="margin: 0; padding-left: 24px;">
    <li style="margin-bottom: 8px;"><strong>Data Feeds</strong> - ${mainnetCoverage}. Browse crypto, forex, equities, commodities, and economic data.</li>
    <li style="margin-bottom: 8px;"><strong>CCIP</strong> - Explore CCIP lanes across ${ccipMainnetNetworks} mainnets. View router addresses, chain selectors, and copy Solidity integration snippets.</li>
    <li style="margin-bottom: 8px;"><strong>Functions</strong> (preview) - Learn how to run custom JavaScript and fetch external data.</li>
    <li style="margin-bottom: 8px;"><strong>VRF</strong> (preview) - Learn how to generate verifiable random numbers on-chain.</li>
    <li style="margin-bottom: 8px;"><strong>Automation</strong> (preview) - Explore time-based and custom triggers for smart contracts.</li>
  </ul>
</div>`;

const homepageHtml = injectMetaTags(template, {
  title: 'LinkNodes.io — The Developer Toolkit for Chainlink',
  description: `Browse Chainlink Data Feeds across ${totalMainnetNetworks} mainnets, query rounds and explore CCIP lane configuration. Free developer toolkit, no wallet required.`,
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
    title: 'Data Feeds — Chainlink Oracle Sandbox | LinkNodes.io',
    description: 'Query Chainlink Data Feeds by network. Inspect round values, contract addresses and example code in the free developer sandbox.'
  },
  {
    path: 'products/ccip',
    title: 'CCIP — Cross-Chain Interoperability Protocol | LinkNodes.io',
    description: 'Explore Chainlink CCIP lanes, router addresses and chain selectors. View example code for cross-chain transfers.'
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
    description: 'Browse stock, commodity, and tokenized-asset Chainlink Data Feeds by chain, plus the Arbitrum 24/7 Data Streams catalog. Session badges are calculated by LinkNodes, not an oracle value.'
  },
  {
    path: 'chainlink-247',
    title: 'Chainlink 24/7 explained | LinkNodes.io',
    description: 'What Chainlink 24/7 is, how Data Feeds differ from Data Streams, which assets are available on-chain, and how access works.'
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

  const html = injectMetaTags(template, {
    title: `${sourceName} → ${destName} CCIP Lane | LinkNodes.io`,
    description: `Configure Chainlink CCIP transfers from ${sourceName} to ${destName}. Get router addresses, chain selectors, and example code for cross-chain messaging.`,
    canonical: `${SITE_URL}/products/ccip/${lane.source}/${lane.dest}`,
    bodyContent: prerenderBody({
      heading: `${sourceName} → ${destName} CCIP Lane`,
      intro: `Configure Chainlink CCIP transfers from ${escapeHtml(sourceName)} to ${escapeHtml(destName)}. Get router addresses, chain selectors, and example code for cross-chain messaging.`,
      facts: [
        [`Source Router (${sourceName})`, sourceRouter],
        [`Destination Router (${destName})`, destRouter],
      ],
    })
  });
  
  writeHtmlFile(`products/ccip/${lane.source}/${lane.dest}`, html);
  fileCount++;
}

// 3–5. Match the client SEO component on every catalog and security route,
// with visible #root body content for crawlers.
function writeCatalogPage(page, bodyContent) {
  // Keep the worksheet in its own document, without the main site's analytics.
  const entry = page === securityPages.review
    ? fs.readFileSync(path.join(distPath, 'security/review/index.html'), 'utf8').replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'" />`,
      )
    : template;
  const html = injectMetaTags(entry, {
    ...page,
    title: `${page.title} | ${SITE_NAME}`,
    canonical: `${SITE_URL}${page.path}`,
    bodyContent,
  });
  // Nginx looks up the decoded path (some catalog slugs contain spaces or '+').
  writeHtmlFile(page.path.slice(1).split('/').map(decodeURIComponent).join('/'), html);
  fileCount++;
}

for (const page of Object.values(securityPages)) {
  writeCatalogPage(
    page,
    page === securityPages.review
      ? `<div data-prerender="true" class="mx-auto max-w-6xl p-8"><h1 class="text-2xl font-bold">${escapeHtml(page.title)}</h1><p>${escapeHtml(page.description)}</p></div>`
      : page === securityPages.changes
        ? catalogChangesBody(catalogDiff)
        : page === securityPages.methodology
          ? methodologyBody()
          : page === securityPages.hub
            ? securityHubBody(feedsRegistry, feedsRegistryRevision)
            : page === securityPages.oracles
              ? oracleCatalogBody(feedsRegistry, catalogDiff)
              : prerenderBody({
                heading: page.title,
                intro: escapeHtml(page.description),
              }),
  );
}

const mainnetCatalogMarks = catalogChangeMarks(catalogDiff, 'mainnet', undefined, feedsRegistry);
const mainnetCatalogMarkNote = mainnetCatalogMarks
  ? ' Later-snapshot adds and edits are marked with identity fields.'
  : '';
writeCatalogPage(
  catalogMetadata(undefined, undefined, { markChanges: Boolean(mainnetCatalogMarks) }),
  `${prerenderBody({
    heading: 'Chainlink Data Feeds — All Networks',
    intro: `${mainnetCoverage}. These counts describe catalog coverage, not live observations. Browse proxy addresses, update settings and integration examples.${mainnetCatalogMarkNote}`,
  })}${mainnetCatalogMarks}`,
);

for (const registry of [feedsRegistry, feedsRegistryTestnet]) {
  for (const [chainId, network] of Object.entries(registry.networks)) {
    const entries = Object.entries(network.feeds);
    const visible = entries.filter(([, feed]) => isFeedVisible(feed));
    const networkCatalogMarks = catalogChangeMarks(catalogDiff, registry.environment, chainId, registry);
    const networkCatalogMarkNote = networkCatalogMarks
      ? ' Later-snapshot adds and edits are marked with identity fields.'
      : '';
    writeCatalogPage(
      catalogMetadata(chainId, network.label, { markChanges: Boolean(networkCatalogMarks) }),
      `${prerenderBody({
        heading: `${network.label} Data Feeds`,
        intro: escapeHtml(`Showing ${visible.length} of ${entries.length} catalog entries on ${network.label}. Browse active and deprecating Chainlink Data Feeds, proxy addresses, update settings and integration examples.${networkCatalogMarkNote}`),
      })}${networkCatalogMarks}`,
    );
    for (const [slug, feed] of visible) {
      writeCatalogPage(
        feedMetadata(chainId, slug, network.label, feed),
        prerenderBody({
          heading: `${feed.name} on ${network.label}`,
          intro: escapeHtml(`Chainlink Data Feed catalog entry for ${feed.name} on ${network.label}. These settings are not a live observation.`),
          facts: [
            ['Product Type', feed.product_type || 'Unknown'],
            ['Proxy Address', feed.address],
            ['Aggregator', feed.aggregator || 'Unknown'],
            ['Decimals', feed.decimals ?? 'Unknown'],
            ['Heartbeat', feed.heartbeat > 0 ? `${feed.heartbeat} seconds` : 'Unknown'],
            ['Deviation Threshold', feed.deviation_threshold_pct == null ? 'Unknown' : `${feed.deviation_threshold_pct}%`],
            ['Contract Version', feed.contract_version ?? 'Unknown'],
            ...(feed.svr_proxy ? [['SVR Proxy', feed.svr_proxy]] : []),
            ...catalogChangeFacts(catalogDiff, registry.environment, chainId, slug),
          ],
        }),
      );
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
  console.log(`   - 1 homepage`);
  console.log(`   - ${productPages.length} product pages`);
  console.log(`   - ${ccipLanes.length} CCIP lane pages`);
  console.log(`   - ${Object.keys(securityPages).length} security pages`);
  console.log(`   - ${Object.keys(feedsRegistry.networks).length + Object.keys(feedsRegistryTestnet.networks).length + 1} feed index pages`);
  console.log(`   - ${totalVisibleFeeds} individual feed pages`);
  console.log(`   - 1 operators page`);
  console.log(`   - 1 404 page`);
}
