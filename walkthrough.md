# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-Department Asset Modification | `server/routes.ts` | 415 | `PATCH /api/assets/:id` permitted officers or engineers from any department to modify asset statuses belonging to another department, and lacked rate limiting. | Medium | Fixed | Added `writeLimiter` and enforced departmental scope verification (`req.user.department_id === asset.department_id`) for non-admin roles, returning `403` on cross-department writes. |
| Overly Broad CORS Origin Rule | `server.ts` | 44 | CORS origin validation previously accepted any domain ending in `.run.app`, allowing untrusted third-party apps on the same hosting suffix to make cross-origin API requests. | Medium | Fixed | Removed the `.endsWith('.run.app')` wildcard rule and restricted allowed origins to an explicit allowlist plus exact same-host origin matching (`https://${host}` / `http://${host}`), returning sanitized `403` JSON errors. |
| Missing Supabase RLS Policies | `supabase/migrations/001_initial_schema.sql` | 205 | Row Level Security was enabled on `profiles`, `complaint_events`, and `action_updates` without explicit `CREATE POLICY` statements, which would block legitimate role queries in Supabase PostgreSQL. | Medium | Fixed | Added least-privilege RLS policies for `profiles` (own/admin/officer read, own non-role update), `complaint_events` (owner/staff read), and `action_updates` (assigned engineer/staff read and insert blocked while `pending_approval` or `rejected`). |
| Unvalidated Route Path IDs | `server/routes.ts` | 16 | Dynamic `:id` path parameters across complaint, cluster, asset, action, and user endpoints were coerced via `Number(req.params.id)` without positive-integer validation. | Low | Fixed | Added `parsePositiveId()` across all `/:id` endpoints to reject non-numeric, negative, or zero IDs with HTTP `400` before database queries run. |
| Missing Assignee Role & Foreign Key Validation | `server/routes.ts` | 886, 1282, 1384 | `PATCH /api/complaints/:id`, `POST /api/actions`, and `POST /api/actions/:id/approve` did not verify referenced foreign keys or enforce that assigned engineers held an active `engineer` role, risking `500` FK errors or invalid task assignment. | Medium | Fixed | Added pre-write checks verifying referenced wards, departments, assets, clusters, and active role eligibility (`engineer` for action assignment; `officer`/`admin` for complaint assignment), returning `400` on invalid references. |
| Unhandled Cross-Department UI Error | `src/pages/AssetsPage.tsx` | 56 | `handleStatusChange` awaited `apiRequest` without error handling, causing `403` departmental authorization errors to fail silently without user feedback. | Low | Fixed | Wrapped asset status mutations in `try/catch` and surfaced explicit server error and confirmation banners in the UI. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Authentication & Password Hashing | `server/auth.ts`, `server/routes.ts` | Passwords are hashed with `bcryptjs` (`salt=10`); JWT tokens carry `12h` expiration, issuer checks (`nivaraniq-api`), and server-side verification against active DB profiles. |
| Public Registration Privilege Boundary | `server/routes.ts` | `POST /api/auth/register` validates inputs with Zod and strictly hardcodes `role = 'citizen'`, ignoring any client-supplied role fields. |
| Citizen & Engineer Isolation | `server/routes.ts` | `GET /api/complaints`, `GET /api/complaints/:id`, and `GET /api/actions` enforce `citizen_id = user.id` for citizens and `assigned_engineer_id = user.id` / `department_id` scoping for engineers on the server. |
| Parameterized SQL Queries | `server/routes.ts`, `server/aiEngine.ts` | All SQLite queries use bound `?` parameters (`better-sqlite3`), preventing SQL injection across search filters and writes. |
| Rate Limiting | `server/routes.ts` | Dedicated `express-rate-limit` policies protect `/auth/login`, `/auth/register`, write routes, and AI analysis routes against brute-force and abuse. |
| Secret Management & Client Storage | `server/auth.ts`, `server/geminiService.ts`, `src/lib/api.ts` | `GEMINI_API_KEY` and `JWT_SECRET` stay strictly server-side; client JWT tokens are held only in memory (never `localStorage`) and never exposed in browser bundle env vars. |
| Dependency & XSS Audit | `package.json`, `src/` | `bun audit` passed across 365 packages with 0 vulnerabilities; static scan confirmed zero `dangerouslySetInnerHTML`, `innerHTML`, `document.write`, or `eval` sinks. |

---

## PoC Verification

### Cross-Department Asset Status Update by Engineer

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Departmental Scope Check on Asset Update |
| Impact | Medium |
| Affected File | `server/routes.ts:415` |
| Test Scenario | `PATCH /api/assets/:id` called with a JWT for `engineer@nivaraniq.demo` (Distribution Network Dept) targeting a Water Quality or Pumping department asset. |

#### How It Was Fixed
Added a server-side department ownership check comparing `req.user.department_id` against `asset.department_id` for non-admin users, plus `writeLimiter` middleware and positive-integer ID validation.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `PATCH /api/assets/10` enters `requireAuth` and `requireRole('admin', 'officer', 'engineer')` at `server/routes.ts:392` | Authenticated Engineer token accepted for route role check |
| 2 | `parsePositiveId(req.params.id)` validates ID `10`, and DB lookup retrieves `asset.department_id` at `server/routes.ts:407` | Target asset fetched (`department_id !== req.user.department_id`) |
| 3 | Departmental guard at `server/routes.ts:416-425` sees `req.user.role !== 'admin'` and mismatched `department_id` | Request rejected with HTTP `403` before `UPDATE assets` runs (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Engineers and officers cannot alter infrastructure asset statuses outside their assigned municipal department.

---

### Invalid Engineer Role Assignment During Corrective Action Approval

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Assignee Role Validation |
| Impact | Medium |
| Affected File | `server/routes.ts:1384` |
| Test Scenario | `POST /api/actions/:id/approve` submitted by an Officer with `decision: "approved"` and `assigned_engineer_id` pointing to a `citizen` account ID instead of an active `engineer`. |

#### How It Was Fixed
Added a pre-update database query requiring the target assignee profile to exist with `role = 'engineer'` and `is_active = 1` before updating `corrective_actions`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Payload passes Zod schema validation (`assigned_engineer_id` positive integer) at `server/routes.ts:1369` | Input reaches approval handler |
| 2 | Guard query at `server/routes.ts:1385-1387` checks `SELECT id FROM profiles WHERE id = ? AND role = 'engineer' AND is_active = 1` | Query returns `undefined` for citizen/inactive user |
| 3 | Early return at `server/routes.ts:1388-1391` sends HTTP `400` without modifying `corrective_actions` or `action_updates` | Non-engineer cannot be assigned field tasks (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Only active accounts with the `engineer` role can be assigned to approved corrective actions.

---

### Untrusted Cross-Origin API Request on `.run.app` Suffix

#### Summary
| Field | Value |
|---|---|
| Issue Type | Overly Broad CORS Origin Check |
| Impact | Medium |
| Affected File | `server.ts:44` |
| Test Scenario | Browser `Origin: https://untrusted-app.run.app` sends a cross-origin request to `/api/complaints` hosted on `localhost:3000`. |

#### How It Was Fixed
Replaced the blanket `.endsWith('.run.app')` match with exact `allowedOrigins` set membership (`APP_URL`, `CORS_ALLOWED_ORIGINS`, localhost) and exact `req.get('host')` matching, paired with a global error handler returning `403` JSON.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with `Origin: https://untrusted-app.run.app` reaches CORS middleware at `server.ts:37` | Origin normalized and checked against `allowedOrigins` and host |
| 2 | Condition at `server.ts:44-48` evaluates `false` for `https://untrusted-app.run.app` | `callback(new Error('Origin not permitted by CORS policy'))` triggered at `server.ts:51` |
| 3 | Global error handler at `server.ts:92-95` catches the CORS error | Returns HTTP `403` JSON with no `Access-Control-Allow-Origin` header (**Handled Safely**) |

#### Conclusion
**Fix Verified** - Cross-origin requests from arbitrary third-party subdomains are blocked cleanly without leaking stack traces.
