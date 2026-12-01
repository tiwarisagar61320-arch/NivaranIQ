import type Database from 'better-sqlite3';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'had',
  'are', 'was', 'were', 'been', 'being', 'will', 'would', 'could', 'should',
  'our', 'your', 'their', 'near', 'since', 'last', 'very', 'only', 'also',
  'into', 'about', 'there', 'here', 'when', 'where', 'what', 'which', 'who',
  'not', 'but', 'all', 'any', 'can', 'day', 'days', 'hours', 'hour', 'still',
  'facing', 'problem', 'issue', 'complaint', 'please', 'kindly', 'urgent',
  'request', 'area', 'road', 'colony', 'nagar', 'ward', 'bhopal', 'sector',
  'block', 'lane', 'street', 'house', 'residents', 'getting', 'coming',
]);

// Lightweight domain stemmer/synonym canonicalizer so differently worded complaints align
const CANONICAL_MAP: Record<string, string> = {
  leaking: 'leak',
  leaks: 'leak',
  leakage: 'leak',
  seepage: 'leak',
  gushing: 'leak',
  oozing: 'leak',
  burst: 'fracture',
  cracked: 'fracture',
  broken: 'fracture',
  feeble: 'weak_flow',
  trickle: 'weak_flow',
  trickles: 'weak_flow',
  weak: 'weak_flow',
  thin: 'weak_flow',
  insufficient: 'weak_flow',
  smell: 'odor',
  smells: 'odor',
  stink: 'odor',
  foul: 'odor',
  sewage: 'sewer_mix',
  sewer: 'sewer_mix',
  muddy: 'turbid',
  dirty: 'turbid',
  cloudy: 'turbid',
  brown: 'turbid',
  yellowish: 'turbid',
  silt: 'turbid',
  tripping: 'trip',
  trips: 'trip',
  stalled: 'trip',
  motor: 'pump',
  booster: 'pump',
  submersible: 'pump',
  dry: 'no_water',
  zero: 'no_water',
  outage: 'no_water',
  skipped: 'no_water',
  erratic: 'irregular',
  unpredictable: 'irregular',
  shifting: 'irregular',
  shortened: 'irregular',
  reopened: 'repeat',
  repeatedly: 'repeat',
  unrepaired: 'repeat',
  pending: 'delayed',
};

interface ComplaintRow {
  id: number;
  complaint_code: string;
  category: string;
  title: string;
  description: string;
  location_detail: string;
  ward_id: number;
  ward_name: string;
  ward_number: number;
  asset_id: number | null;
  asset_code: string | null;
  asset_name: string | null;
  asset_type: string | null;
  status: string;
  priority: string;
  is_repeat: number;
  created_at: string;
}

function tokenize(text: string): string[] {
  const raw = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  const out: string[] = [];
  for (const tok of raw) {
    out.push(tok);
    const canon = CANONICAL_MAP[tok];
    if (canon && canon !== tok) {
      out.push(canon);
    }
  }
  return out;
}

function buildTfIdfVectors(docs: string[][]) {
  const N = docs.length;
  const df = new Map<string, number>();

  for (const tokens of docs) {
    const unique = new Set(tokens);
    for (const term of unique) {
      df.set(term, (df.get(term) ?? 0) + 1);
    }
  }

  const idf = new Map<string, number>();
  for (const [term, count] of df.entries()) {
    idf.set(term, Math.log((1 + N) / (1 + count)) + 1);
  }

  const vectors: Map<string, number>[] = [];
  for (const tokens of docs) {
    const tf = new Map<string, number>();
    for (const term of tokens) {
      tf.set(term, (tf.get(term) ?? 0) + 1);
    }
    const vec = new Map<string, number>();
    let normSq = 0;
    const len = Math.max(1, tokens.length);
    for (const [term, count] of tf.entries()) {
      const weight = (count / len) * (idf.get(term) ?? 1);
      vec.set(term, weight);
      normSq += weight * weight;
    }
    const norm = Math.sqrt(normSq) || 1;
    for (const [term, val] of vec.entries()) {
      vec.set(term, val / norm);
    }
    vectors.push(vec);
  }

  return vectors;
}

function cosineSim(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const [term, val] of small.entries()) {
    const other = large.get(term);
    if (other !== undefined) {
      dot += val * other;
    }
  }
  return dot;
}

function topSharedTerms(
  a: Map<string, number>,
  b: Map<string, number>,
  limit = 4
): string[] {
  const shared: Array<{ term: string; score: number }> = [];
  for (const [term, val] of a.entries()) {
    const other = b.get(term);
    if (other !== undefined) {
      shared.push({ term, score: val * other });
    }
  }
  shared.sort((x, y) => y.score - x.score);
  return shared.slice(0, limit).map((s) => s.term);
}

export function findSimilarComplaints(
  db: Database.Database,
  targetComplaintId: number,
  departmentScopeId: number | null = null,
  limit = 6
) {
  const complaints = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.category, c.title, c.description, c.location_detail,
              c.ward_id, w.name as ward_name, w.ward_number,
              c.asset_id, a.asset_code, a.name as asset_name, a.asset_type,
              c.department_id, c.status, c.priority, c.is_repeat, c.created_at
       FROM complaints c
       JOIN wards w ON w.id = c.ward_id
       LEFT JOIN assets a ON a.id = c.asset_id
       ORDER BY c.created_at DESC`
    )
    .all() as (ComplaintRow & { department_id: number })[];

  const targetIdx = complaints.findIndex((c) => c.id === targetComplaintId);
  if (targetIdx === -1) return [];

  const target = complaints[targetIdx];
  const docs = complaints.map((c) =>
    tokenize(`${c.title} ${c.description} ${c.location_detail} ${c.category}`)
  );
  const vectors = buildTfIdfVectors(docs);
  const targetVec = vectors[targetIdx];

  const scored: Array<{
    id: number;
    complaint_code: string;
    title: string;
    category: string;
    ward_number: number;
    ward_name: string;
    asset_code: string | null;
    status: string;
    created_at: string;
    similarity_score: number;
    matched_terms: string[];
  }> = [];

  for (let i = 0; i < complaints.length; i++) {
    if (i === targetIdx) continue;
    const cand = complaints[i];
    if (departmentScopeId && cand.department_id !== departmentScopeId) continue;

    const lexical = cosineSim(targetVec, vectors[i]);
    const sameCat = cand.category === target.category ? 0.1 : 0;
    const sameWard = cand.ward_id === target.ward_id ? 0.1 : 0;
    const sameAsset = target.asset_id !== null && cand.asset_id === target.asset_id ? 0.14 : 0;

    const composite = Math.min(0.99, lexical + sameCat + sameWard + sameAsset);
    if (lexical >= 0.1 || (sameCat > 0 && sameWard > 0)) {
      scored.push({
        id: cand.id,
        complaint_code: cand.complaint_code,
        title: cand.title,
        category: cand.category,
        ward_number: cand.ward_number,
        ward_name: cand.ward_name,
        asset_code: cand.asset_code,
        status: cand.status,
        created_at: cand.created_at,
        similarity_score: Number(composite.toFixed(2)),
        matched_terms: topSharedTerms(targetVec, vectors[i], 4),
      });
    }
  }

  scored.sort((a, b) => b.similarity_score - a.similarity_score);
  return scored.slice(0, limit);
}

function buildProbableCauseCopy(params: {
  category: string;
  topWardName: string;
  topWardNum: number;
  topAssetCode: string | null;
  topAssetName: string | null;
  topTerms: string[];
  wardSharePct: number;
  assetSharePct: number;
  temporalRatio: number;
}) {
  const {
    category,
    topWardName,
    topWardNum,
    topAssetCode,
    topAssetName,
    topTerms,
    wardSharePct,
    assetSharePct,
    temporalRatio,
  } = params;

  const assetPhrase = topAssetCode
    ? `${topAssetName} (${topAssetCode})`
    : `local distribution line in Ward ${topWardNum} (${topWardName})`;

  let probableCause = '';
  let alternatives: string[] = [];

  if (category === 'No water supply') {
    probableCause = `Probable localized supply interruption or upstream isolation bottleneck affecting ${assetPhrase}, suggested by ${wardSharePct}% ward clustering and recurring terms (${topTerms.slice(0, 3).join(', ')}).`;
    alternatives = [
      'Unannounced rotational valve closure or scheduled maintenance overlap during peak morning hours.',
      'Air-locking in elevated sub-zones following intermittent reservoir release.',
      'Upstream power interruption at feeder pumping station reducing overhead tank fill level.',
    ];
  } else if (category === 'Low water pressure') {
    probableCause = `Probable hydraulic head loss, partial valve throttling, or distribution line siltation near ${assetPhrase} in Ward ${topWardNum} (${topWardName}).`;
    alternatives = [
      'Peak-hour household booster draw creating downstream pressure drop at tail-end lanes.',
      'Undetected sub-surface joint seepage diverting line pressure before consumer connections.',
      'Sub-optimal outlet sluice setting at the serving overhead reservoir.',
    ];
  } else if (category === 'Pipeline leakage') {
    probableCause = `Probable joint fatigue, gasket failure, or localized pipe fracture along ${assetPhrase} in Ward ${topWardNum} (${topWardName}).`;
    alternatives = [
      'Recent road excavation or heavy vehicular vibration disturbing shallow service ferrules.',
      'Nighttime pressure surge stressing aged cast-iron/PVC coupling collars.',
      'Multiple independent consumer service-line leaks rather than a single trunk main breach.',
    ];
  } else if (category === 'Contaminated water') {
    probableCause = `Probable cross-connection ingress or negative-pressure suction near drainage lines around ${assetPhrase} in Ward ${topWardNum} (${topWardName}).`;
    alternatives = [
      'Residual sediment resuspension after line flushing or post-repair depressurization.',
      'Localized chlorine dosing dip at intermediate distribution point rather than source contamination.',
      'Individual household sump backflow affecting adjacent service connections.',
    ];
  } else if (category === 'Pump failure') {
    probableCause = `Probable electromechanical tripping, impeller wear, or voltage instability at ${assetPhrase} serving Ward ${topWardNum} (${topWardName}).`;
    alternatives = [
      'Feeder substation voltage fluctuations triggering thermal overload relays.',
      'Dry-run cutoff caused by low sump intake water level rather than motor fault.',
      'Manual operator shift handover delay leading to missed pump start window.',
    ];
  } else if (category === 'Irregular water supply') {
    probableCause = `Probable valve-timing drift or uneven zone balancing around ${assetPhrase} in Ward ${topWardNum} (${topWardName}).`;
    alternatives = [
      'Manual valve operation variance across consecutive morning/evening shifts.',
      'Upstream emergency shutdowns cascading into tail-end schedule shifts.',
      'Tank refill lag caused by increased summer/peak-week extraction.',
    ];
  } else {
    probableCause = `Probable unresolved structural defect or repeat premature ticket closure around ${assetPhrase} in Ward ${topWardNum} (${topWardName}).`;
    alternatives = [
      'Temporary patch repairs failing within days, prompting repeat citizen submissions.',
      'Cross-department handoff delay between pipeline maintenance and pumping teams.',
      'Duplicate citizen follow-up tickets filed while field work order is queued.',
    ];
  }

  const reasoningSummary =
    `Clustered using TF-IDF cosine similarity (${topTerms.slice(0, 4).join(', ') || category.toLowerCase()}) combined with spatial concentration (${wardSharePct}% in Ward ${topWardNum} ${topWardName})` +
    (assetSharePct >= 30 && topAssetCode ? `, asset co-occurrence (${assetSharePct}% linked to ${topAssetCode})` : '') +
    (temporalRatio >= 1.25 ? `, and a ${temporalRatio.toFixed(1)}x recent 14-day rate increase.` : '.');

  return {
    probableCause,
    alternatives,
    reasoningSummary,
  };
}

export function runClusteringEngine(db: Database.Database): {
  clustersCreated: number;
  membersLinked: number;
} {
  const complaints = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.category, c.title, c.description, c.location_detail,
              c.ward_id, w.name as ward_name, w.ward_number,
              c.asset_id, a.asset_code, a.name as asset_name, a.asset_type,
              c.status, c.priority, c.is_repeat, c.created_at
       FROM complaints c
       JOIN wards w ON w.id = c.ward_id
       LEFT JOIN assets a ON a.id = c.asset_id
       ORDER BY c.created_at DESC`
    )
    .all() as ComplaintRow[];

  if (complaints.length === 0) {
    return { clustersCreated: 0, membersLinked: 0 };
  }

  const existingClusters = db
    .prepare(
      `SELECT signature, verification_status, verified_by, verified_at, ai_brief
       FROM root_cause_clusters`
    )
    .all() as Array<{
    signature: string;
    verification_status: string;
    verified_by: number | null;
    verified_at: string | null;
    ai_brief: string | null;
  }>;
  const preservedMap = new Map(existingClusters.map((c) => [c.signature, c]));

  const tokenizedDocs = complaints.map((c) =>
    tokenize(`${c.title} ${c.description} ${c.location_detail} ${c.category}`)
  );
  const vectors = buildTfIdfVectors(tokenizedDocs);

  const assigned = new Set<number>();
  const rawClusters: Array<{
    indices: number[];
    centroid: Map<string, number>;
    avgSim: number;
  }> = [];

  for (let i = 0; i < complaints.length; i++) {
    if (assigned.has(i)) continue;
    const seed = complaints[i];
    const seedVec = vectors[i];
    const group: number[] = [i];
    const sims: number[] = [];

    for (let j = i + 1; j < complaints.length; j++) {
      if (assigned.has(j)) continue;
      const cand = complaints[j];
      if (cand.category !== seed.category) continue;

      const textSim = cosineSim(seedVec, vectors[j]);
      const sameWard = cand.ward_id === seed.ward_id;
      const sameAsset = seed.asset_id !== null && cand.asset_id === seed.asset_id;

      const effectiveSim =
        textSim + (sameAsset ? 0.16 : 0) + (sameWard ? 0.12 : 0);

      if (textSim >= 0.12 && effectiveSim >= 0.26) {
        group.push(j);
        sims.push(Math.min(0.98, textSim));
      }
    }

    if (group.length >= 5) {
      for (const idx of group) assigned.add(idx);
      const avgSim =
        sims.length > 0 ? sims.reduce((a, b) => a + b, 0) / sims.length : 0.42;
      rawClusters.push({ indices: group, centroid: seedVec, avgSim });
    }
  }

  rawClusters.sort((a, b) => b.indices.length - a.indices.length);
  const selectedClusters = rawClusters.slice(0, 14);

  const nowMs = Date.now();
  const fourteenDaysAgo = new Date(nowMs - 14 * 86400_000).toISOString();
  const fortyFourDaysAgo = new Date(nowMs - 44 * 86400_000).toISOString();

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM root_cause_evidence').run();
    db.prepare('DELETE FROM complaint_cluster_members').run();
    db.prepare('DELETE FROM root_cause_clusters').run();

    const insertCluster = db.prepare(`
      INSERT INTO root_cause_clusters (
        cluster_code, signature, title, category, primary_ward_id, primary_asset_id,
        complaint_count, avg_similarity, confidence_score, confidence_level,
        probable_cause, alternative_explanations, reasoning_summary, evidence_disclaimer,
        verification_status, verified_by, verified_at, ai_brief, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const insertMember = db.prepare(`
      INSERT INTO complaint_cluster_members (cluster_id, complaint_id, similarity_score, matched_terms, is_demo)
      VALUES (?, ?, ?, ?, 1)
    `);

    const insertEvidence = db.prepare(`
      INSERT INTO root_cause_evidence (cluster_id, evidence_type, title, detail, weight, metric_value, is_demo)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);

    let membersLinked = 0;

    selectedClusters.forEach((cluster, idx) => {
      const rows = cluster.indices.map((i) => complaints[i]);
      const category = rows[0].category;

      const wardCounts = new Map<number, { count: number; name: string; num: number }>();
      const assetCounts = new Map<
        number,
        { count: number; code: string; name: string; type: string }
      >();
      const termFreq = new Map<string, number>();

      let recentCount = 0;
      let baselineCount = 0;

      for (let k = 0; k < cluster.indices.length; k++) {
        const rowIdx = cluster.indices[k];
        const r = complaints[rowIdx];

        const wEntry = wardCounts.get(r.ward_id) ?? {
          count: 0,
          name: r.ward_name,
          num: r.ward_number,
        };
        wEntry.count += 1;
        wardCounts.set(r.ward_id, wEntry);

        if (r.asset_id && r.asset_code && r.asset_name && r.asset_type) {
          const aEntry = assetCounts.get(r.asset_id) ?? {
            count: 0,
            code: r.asset_code,
            name: r.asset_name,
            type: r.asset_type,
          };
          aEntry.count += 1;
          assetCounts.set(r.asset_id, aEntry);
        }

        for (const [term, val] of vectors[rowIdx].entries()) {
          termFreq.set(term, (termFreq.get(term) ?? 0) + val);
        }

        if (r.created_at >= fourteenDaysAgo) {
          recentCount += 1;
        } else if (r.created_at >= fortyFourDaysAgo) {
          baselineCount += 1;
        }
      }

      const sortedWards = [...wardCounts.entries()].sort((a, b) => b[1].count - a[1].count);
      const topWardId = sortedWards[0][0];
      const topWard = sortedWards[0][1];
      const wardSharePct = Math.round((topWard.count / rows.length) * 100);

      const sortedAssets = [...assetCounts.entries()].sort((a, b) => b[1].count - a[1].count);
      const topAssetId = sortedAssets.length > 0 ? sortedAssets[0][0] : null;
      const topAsset = sortedAssets.length > 0 ? sortedAssets[0][1] : null;
      const assetSharePct = topAsset ? Math.round((topAsset.count / rows.length) * 100) : 0;

      const topTerms = [...termFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([t]) => t);

      const recentDaily = recentCount / 14;
      const baselineDaily = Math.max(0.05, baselineCount / 30);
      const temporalRatio = Number((recentDaily / baselineDaily).toFixed(2));

      const rawConf =
        0.28 * Math.min(1, cluster.avgSim * 1.8) +
        0.26 * (wardSharePct / 100) +
        0.22 * Math.min(1, rows.length / 22) +
        0.14 * (assetSharePct / 100) +
        0.10 * Math.min(1, temporalRatio / 2.2);
      const confidenceScore = Number(Math.min(0.89, Math.max(0.38, rawConf)).toFixed(2));
      const confidenceLevel: 'low' | 'moderate' | 'high' =
        confidenceScore >= 0.72 ? 'high' : confidenceScore >= 0.54 ? 'moderate' : 'low';

      const signature = `${category.toLowerCase().replace(/\s+/g, '_')}_w${topWard.num}_${topAsset?.code ?? 'area'}`;
      const preserved = preservedMap.get(signature);

      const copy = buildProbableCauseCopy({
        category,
        topWardName: topWard.name,
        topWardNum: topWard.num,
        topAssetCode: topAsset?.code ?? null,
        topAssetName: topAsset?.name ?? null,
        topTerms,
        wardSharePct,
        assetSharePct,
        temporalRatio,
      });

      const clusterCode = `CLU-BPL-${String(idx + 1).padStart(3, '0')}`;
      const title = `${category} Cluster — Ward ${topWard.num} (${topWard.name})`;

      const res = insertCluster.run(
        clusterCode,
        signature,
        title,
        category,
        topWardId,
        topAssetId,
        rows.length,
        Number(cluster.avgSim.toFixed(2)),
        confidenceScore,
        confidenceLevel,
        copy.probableCause,
        JSON.stringify(copy.alternatives),
        copy.reasoningSummary,
        'Epistemic Note: TF-IDF similarity and spatial co-occurrence indicate a probable recurring pattern, not proven physical causation. Field inspection is required before major asset work.',
        preserved?.verification_status ?? 'pending_review',
        preserved?.verified_by ?? null,
        preserved?.verified_at ?? null,
        preserved?.ai_brief ?? null
      );

      const clusterId = Number(res.lastInsertRowid);

      for (const rowIdx of cluster.indices) {
        const comp = complaints[rowIdx];
        const sim = Math.max(0.25, Math.min(0.97, cosineSim(cluster.centroid, vectors[rowIdx]) || cluster.avgSim));
        const matched = topSharedTerms(cluster.centroid, vectors[rowIdx], 4);
        insertMember.run(
          clusterId,
          comp.id,
          Number(sim.toFixed(2)),
          JSON.stringify(matched.length > 0 ? matched : topTerms.slice(0, 3))
        );
        membersLinked += 1;
      }

      insertEvidence.run(
        clusterId,
        'lexical_similarity',
        'TF-IDF Complaint Text Similarity',
        `Grouped ${rows.length} citizen reports sharing recurring terms (${topTerms.slice(0, 5).join(', ')}).`,
        0.34,
        `${Math.round(cluster.avgSim * 100)}% avg cosine`
      );

      insertEvidence.run(
        clusterId,
        'spatial_concentration',
        'Ward Geographic Concentration',
        `${topWard.count} of ${rows.length} clustered reports originate from Ward ${topWard.num} (${topWard.name}).`,
        0.28,
        `${wardSharePct}% in Ward ${topWard.num}`
      );

      if (topAsset) {
        insertEvidence.run(
          clusterId,
          'asset_correlation',
          'Simulated Asset Co-Occurrence',
          `${topAsset.count} complaints reference or map to ${topAsset.name} (${topAsset.code}, Demo Asset).`,
          0.22,
          `${assetSharePct}% linked (${topAsset.code})`
        );
      }

      insertEvidence.run(
        clusterId,
        'temporal_spike',
        '14-Day Temporal Velocity',
        `${recentCount} complaints logged in the past 14 days vs ${baselineCount} in the preceding 30-day window.`,
        0.16,
        `${temporalRatio.toFixed(2)}x rate ratio`
      );
    });

    return { clustersCreated: selectedClusters.length, membersLinked };
  });

  return tx();
}
