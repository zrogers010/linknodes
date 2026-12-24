# Observation rules and evidence contract

The identity resolver and offline evaluator implement exact registry matching, timestamp, freshness and value checks. These v1 rules describe **one observation**, not the security of a feed, protocol or consumer. Session calendars, sequencer reads, comparisons and monitoring are not covered. No source analysis or vulnerability verdicts.

## Result contract

For each evaluation retain `schema_version`, `rule_id`, `rule_version`, `policy_id` and version, applicability, outcome, stable reason, explanation, next step, evidence references and limitations. Record requested and actual identities, the [snapshot and clock fields](DATA_PROVENANCE.md), units and collection errors once per report. Every derived claim must point to its inputs and threshold. Keep metadata, lifecycle, pricing risk, transport health and observed freshness separate.

- `observed`: a stated condition was measured, such as age within expectation. Never display as “safe”.
- `attention`: a measured fact differs from a declared expectation. Show both values; this is not a severity or exploitability rating.
- `unknown`: evidence is ambiguous, missing, incompatible or insufficient. Say what is needed.
- `unavailable`: the attempted read failed, timed out or was limited. Offer bounded retry, not a feed failure verdict.
- `not_applicable`: the rule is known not to apply, for example a price rule on an uptime flag.
- `not_evaluated`: unrequested, unsupported or deferred. Distinguish `not_observed` from a failed attempt.

List all applicable, completed, skipped and indeterminate checks with reasons. A partial result stays partial even if some checks returned `observed`. A dated snapshot match supports only a registry fact; an RPC response supports only that observation. A clock estimate or inferred session must be labeled as an estimate; never promote it to direct evidence. No composite score. Change thresholds or semantics only with a version change, reference review, fixture diff and migration note.

## Rule definitions

### ORACLE_METADATA_MATCH v1 — registry first

Given an explicit environment, chain ID, network, feed path, proxy and snapshot, require one exact, visible record. Verify chain mapping, record path and address, not the pair label. A match yields `exact_registry_match` with category, optional `base_path`, lifecycle and snapshot. A deprecating record retains its warning. A past shutdown returns `inactive`, not an alternate. Invalid dates, missing context, differing snapshots, ambiguous aliases and identity conflicts have distinct reasons. Do not issue a read for an unresolved target.

Runtime chain and interface confirmation are separate coverage items, **not evaluated** by the registry-only stage. A future mismatch must stop interpretation. Test identical symbols across chains, opposite environments, duplicate records, base/SVR siblings, mismatched proxy, missing interface evidence and UTC date boundaries. Reference: [proxy API](https://docs.chain.link/data-feeds/api-reference).

### ORACLE_TIMESTAMP v1 — usable reference

For a confirmed round preserve `startedAt` and `updatedAt`. Require a usable positive update timestamp in seconds. Prefer the block time of the same pinned read. Otherwise disclose a trusted service UTC reference as an estimate if policy permits; a later unrelated block is not the read block. A missing, zero, future or ambiguous timestamp yields `unknown` with reason, not zero age. Store `observedAt` and `evaluatedAt` separately. Do not apply the deprecated `answeredInRound` as a universal gate.

Test valid, absent, zero, future, wrong units, clock disagreement, cached data and historical rounds. An old historical round is not a current outage. Reference: [round fields](https://docs.chain.link/data-feeds/api-reference).

### ORACLE_FRESHNESS v1 — explicit expectation

For an applicable latest read with known schedule and valid time reference, compute `age_s = reference_s - updated_at_s`. For the proposed heartbeat policy, `limit_s = heartbeat_s + tolerance_s` with a documented positive heartbeat and approved nonnegative tolerance. Within means `age_s <= limit_s`; older means `age_s > limit_s`. Show age, both operands, source, policy version and time basis. A separate application maximum needs its own label. Neither heartbeat nor deviation threshold promises delivery or represents a recommended application limit.

No policy, no reliable schedule, stale observation beyond the permitted cache window or missing heartbeat means `unknown`, not a substituted default. A reliably closed session can suppress the continuous-market comparison with `not_applicable: market_closed`; show the last update. Do not use an unrelated market's session label. Unsupported session products remain unevaluated until a calendar is approved.

Synthetic boundary fixture: heartbeat 3,600 s, tolerance 900 s, age 4,500 s is within; 4,501 s is older. This illustrates current display arithmetic, **not** an approved global policy. Test weekend, holiday, DST, reopening, always-on, missing heartbeat and RPC timeout separately. Reference: [update triggers](https://docs.chain.link/data-feeds/overview).

### ORACLE_VALUE_SANITY v1 — product semantics

Require confirmed feed purpose, units, signed raw integer and validated decimals. Compare exact values using integer or decimal arithmetic; preserve the original string. If registry and read decimals disagree, report the conflict before normalizing. Positive-only expectations require an explicit positive-price profile. Rates, flags and other signed or zero-valid products must not inherit it. No universal bounds, no inference from a display symbol.

Test 0/8/18 decimals, zero-valid and signed examples, values beyond JS safe integer precision, missing decimals and mismatched units. `raw_integer="123456789"` with 8 decimals renders `1.23456789`. References: [API](https://docs.chain.link/data-feeds/api-reference), [feed selection](https://docs.chain.link/data-feeds/selecting-data-feeds).

### ORACLE_SEQUENCER v1 — conditional guidance, deferred

Only for a reviewed network with a current official uptime feed mapping, separate uptime read, valid time basis and explicit recovery policy. `0` means up and `1` down; up alone does not establish recovery. Use the status transition time and disclose grace policy. Missing mapping, unexpected flags or uninitialized transition time (including Arbitrum zero) cannot support a recovered state. Never infer an address from an L2 label. No extra read in the first slice.

Test non-applicable L1, missing mapping, down, uninitialized, grace boundary and elapsed grace. Reference: [sequencer guidance](https://docs.chain.link/data-feeds/l2-sequencer-feeds).

### ORACLE_CONFIG v1 — lifecycle now, live change detection deferred

Expose sourced lifecycle and pricing-risk category as independent facts. Offline catalog diffs compare two approved snapshots by exact network and path, including proxy, aggregator, SVR proxy, units, schedule, lifecycle, product labels and base/quote. A catalog edit is not an on-chain effective time. Live aggregator reads remain deferred. Without two comparable snapshots, a live change assertion is `not_evaluated`. Distinguish observation time from effective time and a proxy change from a confirmed implementation change. Test unchanged metadata, missing revision, replacement and shutdown. Reference: [feed selection](https://docs.chain.link/data-feeds/selecting-data-feeds).

### ORACLE_COMPARE v1 — deferred

Require confirmed instrument, type, denomination, precision, session and aligned observation window. Otherwise decline comparison with the specific mismatch reason. Same slug is insufficient. A measured difference is not proof of manipulation. Test incompatible quote currency, scale, source, age and session before any inclusion. No new fan-out. Reference: [feed selection](https://docs.chain.link/data-feeds/selecting-data-feeds).

## Review evidence

Freeze synthetic inputs, expected outcome/reason, applicable policy and UTC clock alongside each rule. Test both boundaries and missing evidence. Track expected versus actual classifications, false positives, false negatives, unknowns and skips per profile; report the fixture denominator, not a generalized accuracy claim. No such coverage metrics exist yet. Publish only tested rules and cite the [dated reference register](DATA_PROVENANCE.md).
