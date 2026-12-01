import bcrypt from 'bcryptjs';
import db from './db.ts';
import { runClusteringEngine } from './aiEngine.ts';

// Deterministic PRNG so demo data is reproducible across resets
function createRng(seed = 20261130) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export const DEMO_PASSWORD = process.env.DEMO_ACCOUNT_PASSWORD || 'Demo@NivaranIQ2026';

export function seedIfEmpty() {
  const existingCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM complaints').get() as { cnt: number }
  ).cnt;
  if (existingCount > 0) {
    return;
  }

  const rng = createRng(462001); // Bhopal PIN prefix
  const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
  const passwordHash = bcrypt.hashSync(DEMO_PASSWORD, 10);

  const tx = db.transaction(() => {
    // 1. Departments
    const deptData = [
      {
        code: 'DEPT-DIST',
        name: 'Distribution Network & Pipelines',
        head_name: 'R. K. Sharma (Demo)',
        sla_hours: 36,
        description: 'Manages trunk mains, feeder lines, valves, and street distribution piping across Bhopal wards.',
      },
      {
        code: 'DEPT-PUMP',
        name: 'Pumping Stations & Electromechanical',
        head_name: 'S. Verma (Demo)',
        sla_hours: 24,
        description: 'Operates booster pumping stations, submersible motors, VFDs, and electrical switchgear.',
      },
      {
        code: 'DEPT-QUAL',
        name: 'Water Quality & Treatment',
        head_name: 'Dr. A. Qureshi (Demo)',
        sla_hours: 18,
        description: 'Monitors turbidity, residual chlorine, bacteriological safety, and cross-connection remediation.',
      },
      {
        code: 'DEPT-TANK',
        name: 'Overhead Tanks & Reservoir Ops',
        head_name: 'M. Tiwari (Demo)',
        sla_hours: 48,
        description: 'Schedules overhead tank filling cycles, outlet sluice release timings, and storage maintenance.',
      },
    ];
    const insertDept = db.prepare(
      'INSERT INTO departments (code, name, head_name, sla_hours, description, is_demo) VALUES (?, ?, ?, ?, ?, 1)'
    );
    const deptIds: Record<string, number> = {};
    for (const d of deptData) {
      const r = insertDept.run(d.code, d.name, d.head_name, d.sla_hours, d.description);
      deptIds[d.code] = Number(r.lastInsertRowid);
    }

    // 2. Bhopal Wards (Simulated Demo Attributes)
    const wardData = [
      { num: 12, name: 'Arera Colony', zone: 'Zone 3 · South Bhopal', pop: 31200, hrs: 3.0 },
      { num: 18, name: 'Shahpura', zone: 'Zone 3 · South Bhopal', pop: 28400, hrs: 2.5 },
      { num: 24, name: 'Kolar Road', zone: 'Zone 4 · Kolar', pop: 44800, hrs: 1.8 },
      { num: 31, name: 'TT Nagar', zone: 'Zone 2 · Central', pop: 26500, hrs: 3.0 },
      { num: 37, name: 'Jahangirabad', zone: 'Zone 1 · Old City', pop: 34900, hrs: 2.0 },
      { num: 42, name: 'BHEL Govindpura', zone: 'Zone 5 · East', pop: 36100, hrs: 2.5 },
      { num: 48, name: 'Ashoka Garden', zone: 'Zone 5 · East', pop: 38700, hrs: 1.5 },
      { num: 53, name: 'Karond', zone: 'Zone 6 · North', pop: 41200, hrs: 1.7 },
      { num: 59, name: 'MP Nagar', zone: 'Zone 2 · Central', pop: 22900, hrs: 3.2 },
      { num: 64, name: 'Habibganj', zone: 'Zone 3 · South Bhopal', pop: 27300, hrs: 2.8 },
    ];
    const insertWard = db.prepare(
      'INSERT INTO wards (ward_number, name, zone, population_est, water_supply_hours, is_demo) VALUES (?, ?, ?, ?, ?, 1)'
    );
    const wardMap: Record<number, { id: number; name: string; num: number }> = {};
    for (const w of wardData) {
      const r = insertWard.run(w.num, w.name, w.zone, w.pop, w.hrs);
      wardMap[w.num] = { id: Number(r.lastInsertRowid), name: w.name, num: w.num };
    }

    // 3. Profiles (Demo Users across all 4 roles)
    const insertProfile = db.prepare(
      `INSERT INTO profiles (email, full_name, password_hash, role, department_id, ward_id, phone, avatar_url, is_active, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`
    );

    const adminId = Number(
      insertProfile.run(
        'admin@nivaraniq.demo',
        'Ananya Deshmukh (Demo Admin)',
        passwordHash,
        'admin',
        null,
        null,
        '+91-98260-00101',
        '/src/assets/images/avatar_officer_1796102410409.jpg'
      ).lastInsertRowid
    );

    const officerDistId = Number(
      insertProfile.run(
        'officer@nivaraniq.demo',
        'Vikramaditya Joshi (Demo Officer)',
        passwordHash,
        'officer',
        deptIds['DEPT-DIST'],
        wardMap[24].id,
        '+91-98260-00102',
        '/src/assets/images/avatar_officer_1796102410409.jpg'
      ).lastInsertRowid
    );

    const officerQualId = Number(
      insertProfile.run(
        'officer.quality@nivaraniq.demo',
        'Meenakshi Saxena (Demo Officer)',
        passwordHash,
        'officer',
        deptIds['DEPT-QUAL'],
        wardMap[37].id,
        '+91-98260-00103',
        '/src/assets/images/avatar_officer_1796102410409.jpg'
      ).lastInsertRowid
    );

    const engineer1Id = Number(
      insertProfile.run(
        'engineer@nivaraniq.demo',
        'Rajesh Kulkarni (Demo Engineer)',
        passwordHash,
        'engineer',
        deptIds['DEPT-DIST'],
        wardMap[24].id,
        '+91-98260-00104',
        '/src/assets/images/avatar_engineer_1796102411621.jpg'
      ).lastInsertRowid
    );

    const engineer2Id = Number(
      insertProfile.run(
        'engineer.pump@nivaraniq.demo',
        'Farhan Siddiqui (Demo Engineer)',
        passwordHash,
        'engineer',
        deptIds['DEPT-PUMP'],
        wardMap[48].id,
        '+91-98260-00105',
        '/src/assets/images/avatar_engineer_1796102411621.jpg'
      ).lastInsertRowid
    );

    const citizenMainId = Number(
      insertProfile.run(
        'citizen@nivaraniq.demo',
        'Priya Patidar (Demo Citizen)',
        passwordHash,
        'citizen',
        null,
        wardMap[24].id,
        '+91-98260-00106',
        null
      ).lastInsertRowid
    );

    const citizen2Id = Number(
      insertProfile.run(
        'citizen.east@nivaraniq.demo',
        'Harshvardhan Dubey (Demo Citizen)',
        passwordHash,
        'citizen',
        null,
        wardMap[48].id,
        '+91-98260-00107',
        null
      ).lastInsertRowid
    );

    // 4. Simulated Infrastructure Assets (24 Demo Assets)
    const assetSpecs = [
      { code: 'DEMO-PIPE-001', name: 'Arera E-4 Feeder Main (Demo)', type: 'pipeline', ward: 12, dept: 'DEPT-DIST', status: 'operational', yr: 2016, cap: '300mm DI', loc: 'E-4 Arera Market Crossing' },
      { code: 'DEMO-PIPE-002', name: 'Shahpura Sector-B Distribution Line (Demo)', type: 'pipeline', ward: 18, dept: 'DEPT-DIST', status: 'degraded', yr: 2011, cap: '200mm CI', loc: 'Shahpura Sector B Lane 4' },
      { code: 'DEMO-PIPE-003', name: 'Kolar Main Trunk Valve-7 (Demo)', type: 'pipeline', ward: 24, dept: 'DEPT-DIST', status: 'operational', yr: 2014, cap: '250mm DI', loc: 'Kolar Road Sarvadharam Bridge' },
      { code: 'DEMO-PIPE-004', name: 'Kolar Nayapura Sub-Main (Demo)', type: 'pipeline', ward: 24, dept: 'DEPT-DIST', status: 'degraded', yr: 2010, cap: '150mm PVC', loc: 'Nayapura Colony Phase 2' },
      { code: 'DEMO-PIPE-005', name: 'Jahangirabad Old Trunk Line (Demo)', type: 'pipeline', ward: 37, dept: 'DEPT-DIST', status: 'critical', yr: 2004, cap: '200mm CI', loc: 'Chiklod Road Junction' },
      { code: 'DEMO-PIPE-006', name: 'BHEL Piplani Lateral Line (Demo)', type: 'pipeline', ward: 42, dept: 'DEPT-DIST', status: 'degraded', yr: 2009, cap: '180mm DI', loc: 'Piplani Sector C' },
      { code: 'DEMO-PIPE-007', name: 'Karond Bypass Distribution Line (Demo)', type: 'pipeline', ward: 53, dept: 'DEPT-DIST', status: 'critical', yr: 2008, cap: '200mm HDPE', loc: 'Karond Mandi Chauraha' },
      { code: 'DEMO-PIPE-008', name: 'MP Nagar Zone-2 Feeder (Demo)', type: 'pipeline', ward: 59, dept: 'DEPT-QUAL', status: 'operational', yr: 2017, cap: '250mm DI', loc: 'MP Nagar Zone II Behind Sargam' },
      { code: 'DEMO-PIPE-009', name: 'Habibganj Naka Service Line (Demo)', type: 'pipeline', ward: 64, dept: 'DEPT-DIST', status: 'operational', yr: 2018, cap: '160mm HDPE', loc: 'Habibganj Underpass East' },
      { code: 'DEMO-PIPE-010', name: 'TT Nagar New Market Main (Demo)', type: 'pipeline', ward: 31, dept: 'DEPT-DIST', status: 'operational', yr: 2015, cap: '220mm DI', loc: 'TT Nagar Top-of-Slope Line' },

      { code: 'DEMO-PUMP-001', name: 'Arera Booster Station Pump-1 (Demo)', type: 'pump', ward: 12, dept: 'DEPT-PUMP', status: 'operational', yr: 2019, cap: '75 HP Centrifugal', loc: 'Arera E-2 Sump House' },
      { code: 'DEMO-PUMP-002', name: 'Kolar Hill Booster Pump-2 (Demo)', type: 'pump', ward: 24, dept: 'DEPT-PUMP', status: 'degraded', yr: 2015, cap: '90 HP VFD', loc: 'Kolar Sector-C Pumping House' },
      { code: 'DEMO-PUMP-003', name: 'Ashoka Garden Booster Pump-A (Demo)', type: 'pump', ward: 48, dept: 'DEPT-PUMP', status: 'critical', yr: 2012, cap: '110 HP Split-Case', loc: 'Ashoka Garden 80ft Road Station' },
      { code: 'DEMO-PUMP-004', name: 'Karond Intake Booster-3 (Demo)', type: 'pump', ward: 53, dept: 'DEPT-PUMP', status: 'degraded', yr: 2014, cap: '65 HP Submersible', loc: 'Karond Sump Yard' },
      { code: 'DEMO-PUMP-005', name: 'Shahpura High-Zone Pump (Demo)', type: 'pump', ward: 18, dept: 'DEPT-PUMP', status: 'operational', yr: 2020, cap: '60 HP Centrifugal', loc: 'Shahpura Lakefront Intake' },
      { code: 'DEMO-PUMP-006', name: 'BHEL Govindpura Auxiliary Pump (Demo)', type: 'pump', ward: 42, dept: 'DEPT-PUMP', status: 'maintenance', yr: 2013, cap: '85 HP Centrifugal', loc: 'Govindpura Industrial Gate 2' },
      { code: 'DEMO-PUMP-007', name: 'Jahangirabad Lift Pump-1 (Demo)', type: 'pump', ward: 37, dept: 'DEPT-PUMP', status: 'degraded', yr: 2011, cap: '55 HP Booster', loc: 'Jahangirabad Barkhedi Sump' },

      { code: 'DEMO-TANK-001', name: 'Arera E-5 Overhead Tank (Demo)', type: 'tank', ward: 12, dept: 'DEPT-TANK', status: 'operational', yr: 2016, cap: '1.2 ML OHT', loc: 'Arera E-5 Park Ground' },
      { code: 'DEMO-TANK-002', name: 'Shahpura Sector-A OHT (Demo)', type: 'tank', ward: 18, dept: 'DEPT-TANK', status: 'degraded', yr: 2012, cap: '1.5 ML OHT', loc: 'Shahpura A-Sector Hillock' },
      { code: 'DEMO-TANK-003', name: 'Kolar Bairagarh Chichli OHT (Demo)', type: 'tank', ward: 24, dept: 'DEPT-TANK', status: 'degraded', yr: 2017, cap: '2.0 ML OHT', loc: 'Kolar Chichli Water Works' },
      { code: 'DEMO-TANK-004', name: 'TT Nagar Platinum OHT (Demo)', type: 'tank', ward: 31, dept: 'DEPT-TANK', status: 'operational', yr: 2018, cap: '1.8 ML OHT', loc: 'TT Nagar Dashhara Maidan' },
      { code: 'DEMO-TANK-005', name: 'Ashoka Garden Reservoir-2 (Demo)', type: 'tank', ward: 48, dept: 'DEPT-TANK', status: 'degraded', yr: 2013, cap: '1.6 ML GLR', loc: 'Ashoka Garden Subhash Nagar Border' },
      { code: 'DEMO-TANK-006', name: 'Karond North Zone OHT (Demo)', type: 'tank', ward: 53, dept: 'DEPT-TANK', status: 'degraded', yr: 2014, cap: '1.4 ML OHT', loc: 'Karond Housing Board Campus' },
      { code: 'DEMO-TANK-007', name: 'Habibganj Central OHT (Demo)', type: 'tank', ward: 64, dept: 'DEPT-TANK', status: 'operational', yr: 2019, cap: '1.5 ML OHT', loc: 'Habibganj Railway Colony East' },
    ];

    const insertAsset = db.prepare(
      `INSERT INTO assets (asset_code, name, asset_type, ward_id, department_id, status, installed_year, capacity_label, location_label, last_inspected_at, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
    );
    const assetIds: Record<string, { id: number; wardId: number; deptId: number; loc: string }> = {};
    const now = Date.now();

    for (const a of assetSpecs) {
      const daysAgo = 5 + Math.floor(rng() * 50);
      const inspectedAt = new Date(now - daysAgo * 86400_000).toISOString();
      const res = insertAsset.run(
        a.code,
        a.name,
        a.type,
        wardMap[a.ward].id,
        deptIds[a.dept],
        a.status,
        a.yr,
        a.cap,
        a.loc,
        inspectedAt
      );
      assetIds[a.code] = {
        id: Number(res.lastInsertRowid),
        wardId: wardMap[a.ward].id,
        deptId: deptIds[a.dept],
        loc: a.loc,
      };
    }

    // 5. Realistic Varied Phrasing Templates per Pattern so TF-IDF similarity works genuinely
    const patternTemplates: Array<{
      category: string;
      deptCode: string;
      defaultPriority: 'low' | 'medium' | 'high' | 'critical';
      hotspots: Array<{ wardNum: number; assetCode: string; weight: number; window: 'recent' | 'pre_action' | 'spread' }>;
      variants: Array<{ title: string; desc: string }>;
    }> = [
      {
        category: 'Low water pressure',
        deptCode: 'DEPT-DIST',
        defaultPriority: 'high',
        hotspots: [
          { wardNum: 24, assetCode: 'DEMO-PIPE-003', weight: 28, window: 'pre_action' }, // Resolved intervention hotspot!
          { wardNum: 24, assetCode: 'DEMO-PIPE-004', weight: 24, window: 'recent' },
          { wardNum: 42, assetCode: 'DEMO-PIPE-006', weight: 18, window: 'spread' },
          { wardNum: 31, assetCode: 'DEMO-TANK-004', weight: 16, window: 'pre_action' },
        ],
        variants: [
          {
            title: 'Very weak tap pressure during morning release',
            desc: 'Water barely trickles out of ground-floor taps between 6:30 AM and 8:00 AM. Overhead tank cannot fill without an electric motor due to feeble line pressure.',
          },
          {
            title: 'Extremely low flow rate in distribution line',
            desc: 'Pressure in the street supply line has dropped sharply this week. Even ground level connections take over an hour to fill two buckets.',
          },
          {
            title: 'Tail-end houses receiving thin trickle only',
            desc: 'Upper lanes get water, but households at the tail end experience almost zero pressure during scheduled supply hours.',
          },
          {
            title: 'Feeble water discharge from municipal line',
            desc: 'Municipal tap pressure is insufficient to push water beyond ground floor; pressure gauge at valve chamber seems choked or throttled.',
          },
          {
            title: 'Insufficient pressure after morning valve opening',
            desc: 'Supply starts on time but flow remains very weak throughout the slot, leaving domestic storage drums half empty.',
          },
        ],
      },
      {
        category: 'No water supply',
        deptCode: 'DEPT-TANK',
        defaultPriority: 'critical',
        hotspots: [
          { wardNum: 18, assetCode: 'DEMO-TANK-002', weight: 26, window: 'recent' },
          { wardNum: 48, assetCode: 'DEMO-TANK-005', weight: 22, window: 'recent' },
          { wardNum: 53, assetCode: 'DEMO-TANK-006', weight: 20, window: 'spread' },
          { wardNum: 24, assetCode: 'DEMO-TANK-003', weight: 16, window: 'spread' },
        ],
        variants: [
          {
            title: 'Complete dry tap condition for 48 hours',
            desc: 'Not a single drop of municipal water reached our lane for two consecutive days. Morning and evening supply cycles were completely dry.',
          },
          {
            title: 'Zero water release in morning slot',
            desc: 'Valves did not release any water in our sector today. Entire block is forced to order private tankers for drinking and household use.',
          },
          {
            title: 'Total water outage across residential street',
            desc: 'Taps have remained dry since Tuesday evening without any prior shutdown notice from the ward office.',
          },
          {
            title: 'No municipal supply reaching elevated lane',
            desc: 'Nearby main road received partial water but our sub-lane had zero supply all week. Residents suspect closed isolation valve.',
          },
          {
            title: 'Water supply skipped continuously for three days',
            desc: 'Scheduled municipal supply failed to arrive for three straight days in this pocket, causing acute household shortage.',
          },
        ],
      },
      {
        category: 'Pipeline leakage',
        deptCode: 'DEPT-DIST',
        defaultPriority: 'high',
        hotspots: [
          { wardNum: 37, assetCode: 'DEMO-PIPE-005', weight: 28, window: 'recent' },
          { wardNum: 18, assetCode: 'DEMO-PIPE-002', weight: 20, window: 'spread' },
          { wardNum: 53, assetCode: 'DEMO-PIPE-007', weight: 18, window: 'recent' },
          { wardNum: 12, assetCode: 'DEMO-PIPE-001', weight: 10, window: 'spread' },
        ],
        variants: [
          {
            title: 'Continuous underground pipe burst near road culvert',
            desc: 'Clean drinking water is gushing out from a cracked underground joint beside the culvert every morning during supply hours, flooding the street.',
          },
          {
            title: 'Heavy seepage from corroded feeder joint',
            desc: 'A rusted pipeline coupling near the corner transformer has been leaking heavily for 5 days, wasting thousands of liters and eroding road asphalt.',
          },
          {
            title: 'Broken valve chamber leaking water onto footpath',
            desc: 'Water overflows continuously from the sunken sluice valve pit whenever supply pressure builds up.',
          },
          {
            title: 'Main distribution line crack flooding lane',
            desc: 'Visible water fountain erupts from the main line trench near the electric pole each morning, causing pressure drop downstream.',
          },
          {
            title: 'Persistent pipe joint leak wasting potable supply',
            desc: 'Leakage from the old cast-iron pipe collar has created permanent waterlogging outside residences and lowered street pressure.',
          },
        ],
      },
      {
        category: 'Contaminated water',
        deptCode: 'DEPT-QUAL',
        defaultPriority: 'critical',
        hotspots: [
          { wardNum: 37, assetCode: 'DEMO-PIPE-005', weight: 26, window: 'recent' },
          { wardNum: 59, assetCode: 'DEMO-PIPE-008', weight: 18, window: 'pre_action' }, // Resolved chlorination/seal!
          { wardNum: 48, assetCode: 'DEMO-TANK-005', weight: 14, window: 'spread' },
        ],
        variants: [
          {
            title: 'Foul sewage odor and muddy brown tap water',
            desc: 'First 20 minutes of morning supply brings dark muddy water with a strong sewer smell. Unfit for drinking or cooking.',
          },
          {
            title: 'Turbid yellowish water with suspended grit',
            desc: 'Tap water looks cloudy yellow and leaves black silt at the bottom of buckets. Suspect drain seepage into cracked supply pipe.',
          },
          {
            title: 'Bad smell and foaming contamination in supply',
            desc: 'Households across the lane noticed detergent-like odor and greenish tint in municipal tap water since yesterday.',
          },
          {
            title: 'Dirty contaminated water after pipeline depressurization',
            desc: 'Whenever pressure stops and restarts, dirty grey water mixed with debris flows into domestic sumps.',
          },
          {
            title: 'Suspicious cross-contamination near open nullah',
            desc: 'Supply pipe passes directly beside an open storm drain and tap water has developed foul taste and high turbidity.',
          },
        ],
      },
      {
        category: 'Pump failure',
        deptCode: 'DEPT-PUMP',
        defaultPriority: 'critical',
        hotspots: [
          { wardNum: 48, assetCode: 'DEMO-PUMP-003', weight: 32, window: 'recent' },
          { wardNum: 53, assetCode: 'DEMO-PUMP-004', weight: 20, window: 'recent' },
          { wardNum: 24, assetCode: 'DEMO-PUMP-002', weight: 16, window: 'spread' },
          { wardNum: 42, assetCode: 'DEMO-PUMP-006', weight: 12, window: 'spread' },
        ],
        variants: [
          {
            title: 'Booster station motor tripping every 15 minutes',
            desc: 'Local pumping station motor repeatedly trips off shortly after startup, cutting off pressure to the entire feeder zone.',
          },
          {
            title: 'Loud bearing noise and pump shutdown at sump house',
            desc: 'Booster pump unit stalled with loud grinding noise and burnt electrical smell; zone supply halted mid-cycle.',
          },
          {
            title: 'VFD panel fault preventing morning pump operation',
            desc: 'Pumping house operator informed residents that the booster drive panel is down since 5 AM, leaving tanks unfilled.',
          },
          {
            title: 'Submersible pump failure causing sump overflow and no supply',
            desc: 'Primary lift pump failed to start this morning; sump chamber is full while downstream houses remain completely dry.',
          },
        ],
      },
      {
        category: 'Irregular water supply',
        deptCode: 'DEPT-TANK',
        defaultPriority: 'medium',
        hotspots: [
          { wardNum: 42, assetCode: 'DEMO-PIPE-006', weight: 20, window: 'spread' },
          { wardNum: 24, assetCode: 'DEMO-TANK-003', weight: 20, window: 'spread' },
          { wardNum: 64, assetCode: 'DEMO-TANK-007', weight: 14, window: 'spread' },
          { wardNum: 12, assetCode: 'DEMO-TANK-001', weight: 12, window: 'spread' },
        ],
        variants: [
          {
            title: 'Unpredictable supply timings shifting by 3 hours daily',
            desc: 'Water release timing shifts erratically between 5:30 AM and 10:00 AM without schedule notice, making working households miss supply.',
          },
          {
            title: 'Shortened 20-minute supply duration instead of 90 minutes',
            desc: 'Municipal supply is shut off abruptly after barely 20 minutes, well before overhead domestic tanks can refill.',
          },
          {
            title: 'Alternate-day schedule skipped randomly in Sector C',
            desc: 'Supply is supposed to arrive every alternate morning at 7 AM, but twice this week release happened at midnight for 25 minutes.',
          },
          {
            title: 'Erratic valve opening duration across adjacent blocks',
            desc: 'Block A receives full 75-minute supply while Block D gets barely 15 minutes of erratic pressure.',
          },
        ],
      },
      {
        category: 'Delayed maintenance',
        deptCode: 'DEPT-DIST',
        defaultPriority: 'high',
        hotspots: [
          { wardNum: 53, assetCode: 'DEMO-PIPE-007', weight: 24, window: 'recent' },
          { wardNum: 48, assetCode: 'DEMO-PUMP-003', weight: 18, window: 'recent' },
          { wardNum: 37, assetCode: 'DEMO-PIPE-005', weight: 16, window: 'spread' },
        ],
        variants: [
          {
            title: 'Previous ticket closed without physical repair on site',
            desc: 'Our earlier leakage complaint was marked resolved in the system, yet no repair crew visited and water is still leaking heavily.',
          },
          {
            title: 'Open trench left unrepaired for two weeks after valve check',
            desc: 'Maintenance team dug up the feeder junction 14 days ago and left the leaking collar exposed without completing replacement.',
          },
          {
            title: 'Third repeat complaint for same unresolved pressure fault',
            desc: 'We have logged this exact low-pressure fault three times this month; temporary adjustments fail within 48 hours.',
          },
          {
            title: 'Pending pump gasket repair delaying normal supply',
            desc: 'Field inspection happened 10 days back confirming worn seal, but spare parts and repair execution remain pending.',
          },
        ],
      },
    ];

    const citizenNames = [
      'Aarav Shukla (Demo)',
      'Neha Tiwari (Demo)',
      'Sandeep Patidar (Demo)',
      'Ritu Malhotra (Demo)',
      'Karanvir Singh (Demo)',
      'Pooja Chaturvedi (Demo)',
      'Imran Khan (Demo)',
      'Shruti Saxena (Demo)',
      'Gaurav Mishra (Demo)',
      'Kavita Raghuwanshi (Demo)',
    ];

    const streets = [
      'Sector B Lane 4',
      'Near Hanuman Mandir Chowk',
      'Main Market Road',
      'Phase 2 Block C',
      'Behind Community Hall',
      '80 Feet Road Pocket',
      'Near Overhead Tank Gate',
      'Naya Bazar Crossing',
      'Housing Board Colony Row 6',
      'Sub-Station Approach Lane',
    ];

    const insertComplaint = db.prepare(`
      INSERT INTO complaints (
        complaint_code, citizen_id, citizen_name, department_id, ward_id, asset_id,
        category, title, description, location_detail, priority, status,
        assigned_officer_id, is_repeat, is_demo, created_at, updated_at, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
    `);

    const insertEvent = db.prepare(`
      INSERT INTO complaint_events (complaint_id, actor_id, actor_name, event_type, old_status, new_status, note, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const createdComplaints: Array<{
      id: number;
      code: string;
      wardId: number;
      assetId: number | null;
      deptId: number;
      category: string;
      createdAt: string;
      status: string;
    }> = [];

    // Generate exactly 500 synthetic complaints
    const TOTAL_COMPLAINTS = 500;
    const allWardNums = Object.keys(wardMap).map(Number);

    for (let i = 1; i <= TOTAL_COMPLAINTS; i++) {
      const pattern = patternTemplates[(i * 7 + Math.floor(rng() * 3)) % patternTemplates.length];
      const variant = pick(pattern.variants);

      // Weighted hotspot selection (78% cluster-aligned, 22% broad city spread)
      let wardNum: number;
      let assetCode: string | null = null;
      let windowType: 'recent' | 'pre_action' | 'spread' = 'spread';

      if (rng() < 0.78) {
        const totalW = pattern.hotspots.reduce((s, h) => s + h.weight, 0);
        let r = rng() * totalW;
        let chosen = pattern.hotspots[0];
        for (const h of pattern.hotspots) {
          r -= h.weight;
          if (r <= 0) {
            chosen = h;
            break;
          }
        }
        wardNum = chosen.wardNum;
        assetCode = chosen.assetCode;
        windowType = chosen.window;
      } else {
        wardNum = pick(allWardNums);
        const wardAssets = assetSpecs.filter((a) => a.ward === wardNum);
        assetCode = wardAssets.length > 0 && rng() < 0.6 ? pick(wardAssets).code : null;
      }

      // Timestamp shaping for realistic before/after curves and recent trends
      let daysAgo: number;
      if (windowType === 'pre_action') {
        // 85% before the ~22-day-ago corrective action, 15% after -> authentic reduction!
        daysAgo = rng() < 0.85 ? 23 + rng() * 62 : rng() * 19;
      } else if (windowType === 'recent') {
        // Elevated in the last 18 days
        daysAgo = rng() < 0.62 ? rng() * 18 : 19 + rng() * 65;
      } else {
        daysAgo = rng() * 88;
      }

      const createdAtDate = new Date(now - daysAgo * 86400_000 - Math.floor(rng() * 43200_000));
      const createdAt = createdAtDate.toISOString();

      // Status distribution based on age and whether it's in an unresolved recent hotspot
      let status: 'open' | 'in_review' | 'assigned' | 'in_progress' | 'resolved' | 'closed';
      if (daysAgo > 24 && windowType === 'pre_action') {
        status = rng() < 0.82 ? 'resolved' : 'closed';
      } else if (daysAgo < 6) {
        status = pick(['open', 'open', 'in_review', 'assigned', 'in_progress']);
      } else if (daysAgo < 20) {
        status = pick(['open', 'in_review', 'assigned', 'in_progress', 'resolved']);
      } else {
        status = pick(['resolved', 'resolved', 'closed', 'in_progress', 'open']);
      }

      const resolvedAt =
        status === 'resolved' || status === 'closed'
          ? new Date(createdAtDate.getTime() + (1 + rng() * 4) * 86400_000).toISOString()
          : null;
      const updatedAt = resolvedAt ?? new Date(createdAtDate.getTime() + rng() * 86400_000).toISOString();

      const priorityOptions: Array<'low' | 'medium' | 'high' | 'critical'> =
        pattern.defaultPriority === 'critical'
          ? ['high', 'critical', 'critical', 'medium']
          : pattern.defaultPriority === 'high'
          ? ['medium', 'high', 'high', 'critical']
          : ['low', 'medium', 'medium', 'high'];
      const priority = pick(priorityOptions);

      const isRepeat =
        pattern.category === 'Delayed maintenance' || windowType === 'recent'
          ? rng() < 0.55 ? 1 : 0
          : rng() < 0.22 ? 1 : 0;

      // Ensure citizen@nivaraniq.demo owns 16 complaints for realistic personal Citizen Portal history
      const isMainCitizen = i <= 16;
      const citizenId = isMainCitizen ? citizenMainId : citizen2Id;
      const citizenName = isMainCitizen
        ? 'Priya Patidar (Demo Citizen)'
        : pick(citizenNames);

      const wardObj = wardMap[wardNum];
      const deptId = deptIds[pattern.deptCode];
      const assetObj = assetCode ? assetIds[assetCode] : null;
      const assignedOfficerId =
        pattern.deptCode === 'DEPT-QUAL' ? officerQualId : officerDistId;

      const complaintCode = `BPL-WTR-${String(20260000 + i)}`;
      const locationDetail = `${pick(streets)}, Ward ${wardNum} ${wardObj.name}, Bhopal`;

      const res = insertComplaint.run(
        complaintCode,
        citizenId,
        citizenName,
        deptId,
        wardObj.id,
        assetObj ? assetObj.id : null,
        pattern.category,
        variant.title,
        `${variant.desc} [Synthetic Demo Record]`,
        locationDetail,
        priority,
        status,
        status === 'open' ? null : assignedOfficerId,
        isRepeat,
        createdAt,
        updatedAt,
        resolvedAt
      );

      const complaintId = Number(res.lastInsertRowid);
      createdComplaints.push({
        id: complaintId,
        code: complaintCode,
        wardId: wardObj.id,
        assetId: assetObj ? assetObj.id : null,
        deptId,
        category: pattern.category,
        createdAt,
        status,
      });

      // Timeline events for first 120 + citizen's own complaints to keep DB crisp and fast
      if (i <= 120) {
        insertEvent.run(
          complaintId,
          citizenId,
          citizenName,
          'submitted',
          null,
          'open',
          'Citizen submitted grievance through NivaranIQ portal (Synthetic Demo).',
          createdAt
        );
        if (status !== 'open') {
          insertEvent.run(
            complaintId,
            assignedOfficerId,
            pattern.deptCode === 'DEPT-QUAL' ? 'Meenakshi Saxena (Demo Officer)' : 'Vikramaditya Joshi (Demo Officer)',
            'status_change',
            'open',
            status,
            `Triaged and updated status to ${status.replace('_', ' ')}.`,
            updatedAt
          );
        }
      }
    }

    // 6. Run actual TF-IDF + Cosine Similarity clustering on the 500 complaints
    runClusteringEngine(db);

    // Link clusters to realistic Preventive Corrective Actions
    const clusters = db
      .prepare('SELECT id, cluster_code, category, primary_ward_id, primary_asset_id FROM root_cause_clusters')
      .all() as Array<{
      id: number;
      cluster_code: string;
      category: string;
      primary_ward_id: number;
      primary_asset_id: number | null;
    }>;

    const findCluster = (wardNum: number, cat?: string) => {
      const wId = wardMap[wardNum].id;
      return clusters.find((c) => c.primary_ward_id === wId && (!cat || c.category === cat)) ?? clusters[0];
    };

    const insertAction = db.prepare(`
      INSERT INTO corrective_actions (
        action_code, cluster_id, complaint_id, asset_id, ward_id, department_id,
        title, description, action_type, priority, status,
        assigned_engineer_id, created_by, approved_by, approved_at, due_date,
        pre_action_weekly_rate, post_action_weekly_rate, is_demo, created_at, updated_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    const insertActionUpdate = db.prepare(`
      INSERT INTO action_updates (action_id, actor_id, actor_name, status, progress_pct, update_note, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `);

    const actionsSeed = [
      {
        code: 'ACT-BPL-001',
        cluster: findCluster(24, 'Low water pressure'),
        assetCode: 'DEMO-PIPE-003',
        wardNum: 24,
        dept: 'DEPT-DIST',
        title: 'Replace throttled 250mm sluice valve & flush Kolar Main Feeder (Demo)',
        desc: 'Desilt valve chamber and install calibrated pressure-sustaining flange at Sarvadharam Bridge junction to restore downstream head.',
        type: 'replacement',
        priority: 'high',
        status: 'completed',
        engId: engineer1Id,
        approvedBy: officerDistId,
        daysAgoCreated: 29,
        daysAgoApproved: 28,
        dueDaysOffset: -21,
        preRate: 8.4,
        postRate: 1.3,
        note: 'Valve collar replaced and feeder line flushed; downstream pressure stabilized at 1.8 bar (Illustrative Demo Result).',
        pct: 100,
      },
      {
        code: 'ACT-BPL-002',
        cluster: findCluster(31, 'Low water pressure'),
        assetCode: 'DEMO-TANK-004',
        wardNum: 31,
        dept: 'DEPT-TANK',
        title: 'Calibrate TT Nagar Platinum OHT outlet sluice schedule (Demo)',
        desc: 'Synchronize morning outlet valve lift timing and bleed air release valves on top-of-slope header.',
        type: 'pressure_tuning',
        priority: 'medium',
        status: 'completed',
        engId: engineer1Id,
        approvedBy: officerDistId,
        daysAgoCreated: 33,
        daysAgoApproved: 31,
        dueDaysOffset: -24,
        preRate: 5.6,
        postRate: 0.9,
        note: 'Air-release valves serviced and morning release window extended by 20 mins (Illustrative Demo Result).',
        pct: 100,
      },
      {
        code: 'ACT-BPL-003',
        cluster: findCluster(59, 'Contaminated water'),
        assetCode: 'DEMO-PIPE-008',
        wardNum: 59,
        dept: 'DEPT-QUAL',
        title: 'Seal drain crossing & shock-chlorinate MP Nagar Zone-2 Feeder (Demo)',
        desc: 'Replace rubber gaskets near storm-drain intersection and run 48-hour residual chlorine verification checks.',
        type: 'chlorination',
        priority: 'critical',
        status: 'completed',
        engId: engineer1Id,
        approvedBy: officerQualId,
        daysAgoCreated: 25,
        daysAgoApproved: 24,
        dueDaysOffset: -18,
        preRate: 4.8,
        postRate: 0.5,
        note: 'Joint encased in concrete sleeve; residual chlorine 0.4 mg/L confirmed across 6 tap samples (Illustrative Demo Result).',
        pct: 100,
      },
      {
        code: 'ACT-BPL-004',
        cluster: findCluster(48, 'Pump failure'),
        assetCode: 'DEMO-PUMP-003',
        wardNum: 48,
        dept: 'DEPT-PUMP',
        title: 'Overhaul Ashoka Garden Booster Pump-A bearings & VFD relay (Demo)',
        desc: 'Inspect thermal trip relay, replace worn shaft bearings, and verify 3-phase input voltage stability.',
        type: 'repair',
        priority: 'critical',
        status: 'in_progress',
        engId: engineer2Id,
        approvedBy: officerDistId,
        daysAgoCreated: 6,
        daysAgoApproved: 5,
        dueDaysOffset: 2,
        preRate: 9.2,
        postRate: null,
        note: 'Dismantled pump housing; replacement bearing assembly mounted, thermal relay testing underway.',
        pct: 65,
      },
      {
        code: 'ACT-BPL-005',
        cluster: findCluster(37, 'Pipeline leakage'),
        assetCode: 'DEMO-PIPE-005',
        wardNum: 37,
        dept: 'DEPT-DIST',
        title: 'Excavate & replace cracked 200mm CI segment at Chiklod Crossing (Demo)',
        desc: 'Isolate aged cast-iron trunk segment near Jahangirabad culvert, replace 12m section with DI pipe, and pressure-test.',
        type: 'replacement',
        priority: 'critical',
        status: 'assigned',
        engId: engineer1Id,
        approvedBy: officerDistId,
        daysAgoCreated: 3,
        daysAgoApproved: 2,
        dueDaysOffset: 4,
        preRate: 7.5,
        postRate: null,
        note: 'Traffic clearance requested and DI pipe sleeves staged at ward depot.',
        pct: 25,
      },
      {
        code: 'ACT-BPL-006',
        cluster: findCluster(18, 'No water supply'),
        assetCode: 'DEMO-TANK-002',
        wardNum: 18,
        dept: 'DEPT-TANK',
        title: 'Audit Shahpura Sector-B isolation valves & air-lock points (Demo)',
        desc: 'Field acoustic inspection along Sector B Lane 4 to locate partially shut isolation gate causing dry-tap pockets.',
        type: 'inspection',
        priority: 'high',
        status: 'pending_approval',
        engId: null,
        approvedBy: null,
        daysAgoCreated: 1,
        daysAgoApproved: null,
        dueDaysOffset: 5,
        preRate: 6.4,
        postRate: null,
        note: 'Proposed from AI Root-Cause cluster; awaiting authorized officer approval and engineer assignment.',
        pct: 0,
      },
      {
        code: 'ACT-BPL-007',
        cluster: findCluster(53, 'Delayed maintenance'),
        assetCode: 'DEMO-PIPE-007',
        wardNum: 53,
        dept: 'DEPT-DIST',
        title: 'Close open Karond Bypass trench & replace ferrule collars (Demo)',
        desc: 'Permanent joint clamp installation and mandatory post-repair pressure sign-off before ticket closure.',
        type: 'repair',
        priority: 'high',
        status: 'pending_approval',
        engId: null,
        approvedBy: null,
        daysAgoCreated: 1,
        daysAgoApproved: null,
        dueDaysOffset: 3,
        preRate: 6.1,
        postRate: null,
        note: 'Queued for officer approval to prevent repeat premature ticket closures.',
        pct: 0,
      },
      {
        code: 'ACT-BPL-008',
        cluster: findCluster(24, 'Low water pressure'),
        assetCode: 'DEMO-PIPE-004',
        wardNum: 24,
        dept: 'DEPT-DIST',
        title: 'Pressure-log Kolar Nayapura Phase 2 tail-end hydrants (Demo)',
        desc: 'Install temporary 48-hour pressure loggers to verify if Nayapura low pressure is valve throttling vs peak draw.',
        type: 'inspection',
        priority: 'medium',
        status: 'approved',
        engId: engineer1Id,
        approvedBy: officerDistId,
        daysAgoCreated: 2,
        daysAgoApproved: 1,
        dueDaysOffset: 6,
        preRate: 5.9,
        postRate: null,
        note: 'Approved by officer; engineer scheduled for morning cycle pressure logging.',
        pct: 15,
      },
    ];

    for (const act of actionsSeed) {
      const createdAt = new Date(now - act.daysAgoCreated * 86400_000).toISOString();
      const approvedAt = act.daysAgoApproved
        ? new Date(now - act.daysAgoApproved * 86400_000).toISOString()
        : null;
      const dueDate = new Date(now + act.dueDaysOffset * 86400_000).toISOString().slice(0, 10);

      const res = insertAction.run(
        act.code,
        act.cluster ? act.cluster.id : null,
        assetIds[act.assetCode].id,
        wardMap[act.wardNum].id,
        deptIds[act.dept],
        act.title,
        act.desc,
        act.type,
        act.priority,
        act.status,
        act.engId,
        officerDistId,
        act.approvedBy,
        approvedAt,
        dueDate,
        act.preRate,
        act.postRate,
        createdAt,
        createdAt
      );

      const actId = Number(res.lastInsertRowid);
      const actorId = act.engId ?? officerDistId;
      const actorName =
        act.engId === engineer2Id
          ? 'Farhan Siddiqui (Demo Engineer)'
          : act.engId === engineer1Id
          ? 'Rajesh Kulkarni (Demo Engineer)'
          : 'Vikramaditya Joshi (Demo Officer)';

      insertActionUpdate.run(
        actId,
        actorId,
        actorName,
        act.status,
        act.pct,
        act.note,
        createdAt
      );
    }

    // Mark top 2 high-confidence clusters as verified by officer to demonstrate workflow
    if (clusters.length >= 2) {
      db.prepare(
        `UPDATE root_cause_clusters
         SET verification_status = 'verified', verified_by = ?, verified_at = ?
         WHERE id IN (?, ?)`
      ).run(officerDistId, new Date(now - 2 * 86400_000).toISOString(), clusters[0].id, clusters[1].id);
    }

    // 7. Initial Audit Logs
    const insertAudit = db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, entity_type, entity_id, details, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, '127.0.0.1', ?)`
    );
    insertAudit.run(
      adminId,
      'admin@nivaraniq.demo',
      'admin',
      'SYSTEM_DEMO_SEED',
      'database',
      'nivaraniq',
      'Initialized 500 synthetic Bhopal water-supply complaints, 24 demo assets, and TF-IDF root-cause clusters.',
      new Date(now - 3 * 86400_000).toISOString()
    );
    insertAudit.run(
      officerDistId,
      'officer@nivaraniq.demo',
      'officer',
      'VERIFY_ROOT_CAUSE',
      'root_cause_cluster',
      clusters[0]?.cluster_code ?? 'CLU-BPL-001',
      'Verified probable root-cause pattern after reviewing TF-IDF lexical and ward spatial evidence.',
      new Date(now - 2 * 86400_000).toISOString()
    );
    insertAudit.run(
      officerDistId,
      'officer@nivaraniq.demo',
      'officer',
      'APPROVE_CORRECTIVE_ACTION',
      'corrective_action',
      'ACT-BPL-004',
      'Approved booster pump overhaul task and assigned to Field Engineer Farhan Siddiqui.',
      new Date(now - 1 * 86400_000).toISOString()
    );
  });

  tx();
  console.log('[NivaranIQ] Seeded 500 synthetic Bhopal water-supply demo complaints & AI clusters.');
}
