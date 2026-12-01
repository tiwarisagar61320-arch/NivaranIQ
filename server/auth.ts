import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import db from './db.ts';

export type UserRole = 'admin' | 'officer' | 'engineer' | 'citizen';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  department_id: number | null;
  ward_id: number | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

// Ephemeral in-memory fallback secret when JWT_SECRET is unset (never hardcoded literal secret)
const FALLBACK_JWT_SECRET = crypto.randomBytes(32).toString('hex');

function getJwtSecret(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : FALLBACK_JWT_SECRET;
}

export function signAuthToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: String(user.id),
      email: user.email,
      role: user.role,
    },
    getJwtSecret(),
    { expiresIn: '12h', issuer: 'nivaraniq-api' }
  );
}

export function verifyAuthToken(token: string): AuthUser | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), { issuer: 'nivaraniq-api' }) as {
      sub: string;
      email: string;
      role: UserRole;
    };
    const user = db
      .prepare(
        'SELECT id, email, full_name, role, department_id, ward_id, is_active FROM profiles WHERE id = ?'
      )
      .get(Number(decoded.sub)) as (AuthUser & { is_active: number }) | undefined;

    if (!user || !user.is_active) {
      return null;
    }
    return {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      department_id: user.department_id,
      ward_id: user.ward_id,
    };
  } catch {
    return null;
  }
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const user = verifyAuthToken(token);
  if (!user) {
    res.status(401).json({ error: 'Session expired or invalid token. Please sign in again.' });
    return;
  }
  req.user = user;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

export function logAudit(params: {
  actorId: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | number;
  details: string;
  ipAddress?: string;
}) {
  db.prepare(
    `INSERT INTO audit_logs (actor_id, actor_email, actor_role, action, entity_type, entity_id, details, ip_address)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    params.actorId,
    params.actorEmail,
    params.actorRole,
    params.action,
    params.entityType,
    String(params.entityId),
    params.details,
    params.ipAddress ?? null
  );
}
