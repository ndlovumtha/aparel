import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction, Express } from 'express';
import {
  dbClearSavedMysqlUrl,
  dbCreateSqliteBackupFile,
  dbExportSqlDump,
  dbFlushMysql,
  dbPullFromMysql,
  dbPushToMysql,
  dbResetDatabaseAfresh,
  dbSaveAndConnectMysqlUrl,
  dbTestMysqlConnection,
} from './database.ts';
import {
  acknowledgeAlarmOnServer,
  appendSyncLogOnServer,
  authenticateUser,
  claimSuperuserAccount,
  createOrderOnServer,
  createProductOnServer,
  createRightsProfile,
  createStaffAccount,
  deleteAlarmOnServer,
  deleteProductOnServer,
  deleteRightsProfile,
  deleteStaffAccount,
  dispatchOrderOnServer,
  exportAuthVaultSnapshot,
  getAccountById,
  getBootstrapStatus,
  getCustomerProfileOnServer,
  getEffectiveServerProducts,
  getOperationsSnapshot,
  getOrderInvoiceOnServer,
  getOrderShippingOnServer,
  getOrderTrackingOnServer,
  getOrdersForUser,
  getPublicStoreOverlay,
  getServerDatabaseStats,
  HttpError,
  listAllRegisteredAccounts,
  listRightsProfiles,
  listStaffAccounts,
  normalizeStaffPermissions,
  registerCustomerAccount,
  restoreAuthVaultSnapshot,
  revokeSessionToken,
  runCommerceAuditOnServer,
  saveCommerceConfigOnServer,
  saveCustomerProfileOnServer,
  savePaynowCredentialsOnServer,
  saveWooCredentialsOnServer,
  sendStockAlarmOnServer,
  updateProductVariantsOnServer,
  updateStaffAccount,
  verifySessionToken,
} from './authStore.ts';
import {
  ALL_STAFF_PERMISSIONS,
  type AccountRole,
  type GarmentSize,
  type OrderStatus,
  type Product,
  type StaffPermission,
  type StockAlarmType,
  type StoreCommerceConfig,
} from '../src/types/store.ts';
import {
  getPaynowConfigStatus,
  handlePaynowResultWebhook,
  initiatePaynowTransaction,
  pollPaynowTransactionStatus,
  verifyFirebaseIdToken,
} from './paynowService.ts';
import {
  ensureWooProductsSyncedForPublicStore,
  getWooCommerceStatus,
  handleWooCommerceWebhook,
  pullOrdersFromWooCommerce,
  pullProductsFromWooCommerce,
  pushProductsToWooCommerce,
  setWooAutoOrderSync,
  syncLocalOrderToWooCommerce,
  testWooCommerceConnection,
} from './wooService.ts';

interface CheckoutCaller {
  callerId: string;
  email: string;
}

interface AuthenticatedRequest extends Request {
  sessionUser?: NonNullable<ReturnType<typeof getAccountById>>;
  checkoutCaller?: CheckoutCaller;
  wooActorLabel?: string;
  rawToken?: string;
  rawBody?: Buffer;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const verified = verifySessionToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const account = getAccountById(verified.sub);
  if (!account) {
    res.status(401).json({ error: 'Account is inactive or no longer exists.' });
    return;
  }
  req.sessionUser = account;
  req.rawToken = token;
  next();
}

async function requireCheckoutCaller(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required to initiate payment.' });
    return;
  }

  const verifiedSession = verifySessionToken(token);
  if (verifiedSession) {
    const account = getAccountById(verifiedSession.sub);
    if (account) {
      req.sessionUser = account;
      req.checkoutCaller = { callerId: account.id, email: account.email };
      req.rawToken = token;
      next();
      return;
    }
  }

  const firebaseUser = await verifyFirebaseIdToken(token);
  if (firebaseUser) {
    req.checkoutCaller = { callerId: firebaseUser.uid, email: firebaseUser.email };
    req.rawToken = token;
    next();
    return;
  }

  res.status(401).json({ error: 'Invalid or expired authentication token.' });
}

async function requireCustomerOrSessionAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }

  const verifiedSession = verifySessionToken(token);
  if (verifiedSession) {
    const account = getAccountById(verifiedSession.sub);
    if (account) {
      req.sessionUser = account;
      req.rawToken = token;
      next();
      return;
    }
  }

  const firebaseUser = await verifyFirebaseIdToken(token);
  if (firebaseUser) {
    const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'blujay1809@gmail.com')
      .trim()
      .toLowerCase();
    const isOwner = firebaseUser.email.toLowerCase() === adminEmail;
    req.sessionUser = {
      id: firebaseUser.uid,
      username: firebaseUser.email.split('@')[0].slice(0, 32) || 'customer',
      email: firebaseUser.email,
      fullName: firebaseUser.email.split('@')[0] || 'Customer',
      role: isOwner ? 'superuser' : 'customer',
      permissions: isOwner ? [...ALL_STAFF_PERMISSIONS] : [],
      active: true,
      createdAt: new Date().toISOString(),
    };
    req.rawToken = token;
    next();
    return;
  }

  res.status(401).json({ error: 'Invalid or expired authentication token.' });
}

function requireRole(allowedRoles: AccountRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.sessionUser || !allowedRoles.includes(req.sessionUser.role)) {
        res.status(403).json({ error: 'Insufficient permissions for this action.' });
        return;
      }
      next();
    });
  };
}

function requirePermission(allowedPermissions: StaffPermission[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      const user = req.sessionUser;
      if (!user) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      if (user.role === 'superuser') {
        next();
        return;
      }
      if (
        user.role === 'staff' &&
        Array.isArray(user.permissions) &&
        allowedPermissions.some((p) => user.permissions.includes(p))
      ) {
        next();
        return;
      }
      res.status(403).json({
        error: 'Your employee rights profile does not grant access to this action.',
      });
    });
  };
}

async function requireWooOperator(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required to manage WooCommerce integration.' });
    return;
  }

  const verifiedSession = verifySessionToken(token);
  if (verifiedSession) {
    const account = getAccountById(verifiedSession.sub);
    if (account) {
      const hasRight =
        account.role === 'superuser' ||
        (account.role === 'staff' &&
          Array.isArray(account.permissions) &&
          account.permissions.includes('manage_integrations'));
      if (!hasRight) {
        res.status(403).json({
          error: 'Your rights profile does not allow managing WooCommerce integrations.',
        });
        return;
      }
      req.sessionUser = account;
      req.wooActorLabel = `@${account.username}`;
      req.rawToken = token;
      next();
      return;
    }
  }

  const firebaseUser = await verifyFirebaseIdToken(token);
  const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'blujay1809@gmail.com')
    .trim()
    .toLowerCase();
  if (firebaseUser && firebaseUser.email.toLowerCase() === adminEmail) {
    req.wooActorLabel = firebaseUser.email;
    req.rawToken = token;
    next();
    return;
  }

  res.status(401).json({ error: 'Valid operations admin authentication required.' });
}

async function requireFirebaseOwner(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Verified Google owner sign-in required.' });
    return;
  }

  const firebaseUser = await verifyFirebaseIdToken(token);
  if (!firebaseUser) {
    res.status(401).json({ error: 'Invalid or expired Google owner authentication token.' });
    return;
  }

  const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'blujay1809@gmail.com')
    .trim()
    .toLowerCase();
  if (firebaseUser.email.toLowerCase() !== adminEmail) {
    res.status(403).json({ error: 'Only the verified store owner account can access the auth backup vault.' });
    return;
  }

  req.wooActorLabel = firebaseUser.email;
  req.rawToken = token;
  next();
}

function extractSafeRequestOrigin(req: Request): string | undefined {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
    .split(',')[0]
    .trim();
  if (
    (forwardedProto === 'https' || forwardedProto === 'http') &&
    /^[a-zA-Z0-9.:-]+$/.test(rawHost)
  ) {
    return `${forwardedProto}://${rawHost}`;
  }
  return undefined;
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error('API Error:', err);
  res.status(500).json({ error: 'Internal server error.' });
}

function isAllowedCorsOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();

    if (
      host === 'offsideapparell.com' ||
      host.endsWith('.offsideapparell.com') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return true;
    }

    const appUrl = (process.env.APP_URL || '').trim();
    if (appUrl && appUrl !== 'MY_APP_URL') {
      try {
        if (new URL(appUrl).origin === parsed.origin) return true;
      } catch {
        // Ignore invalid APP_URL
      }
    }

    const extraOrigins = (process.env.ALLOWED_CORS_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const candidate of extraOrigins) {
      try {
        if (new URL(candidate).origin === parsed.origin) return true;
      } catch {
        // Ignore invalid entry
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function registerApiRoutes(app: Express): void {
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
    if (origin && isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-WC-Webhook-Signature, X-WC-Webhook-Topic, X-WC-Webhook-Source'
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(
    '/api',
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as AuthenticatedRequest).rawBody = buf;
      },
    })
  );
  app.use('/api/payments/paynow/result', express.urlencoded({ extended: false, limit: '64kb' }));
  app.use('/api/integrations/woocommerce/webhook', express.urlencoded({ extended: false, limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    try {
      const dbStats = getServerDatabaseStats();
      res.json({
        status: 'ok',
        primaryDatabase: 'mysql',
        database: dbStats.engine,
        storageStatus: dbStats.status,
        ...(dbStats.mysql
          ? {
              mysql: {
                configured: dbStats.mysql.configured,
                status: dbStats.mysql.status,
                pendingWrites: dbStats.mysql.pendingWrites,
                lastSyncedAt: dbStats.mysql.lastSyncedAt,
              },
            }
          : {}),
      });
    } catch {
      res.status(500).json({ status: 'error', database: 'unavailable' });
    }
  });

  // ================= AUTH & FIRST-RUN SUPERUSER BOOTSTRAP =================

  app.get('/api/auth/bootstrap-status', (_req: Request, res: Response) => {
    try {
      res.json(getBootstrapStatus());
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/bootstrap-superuser', (req: Request, res: Response) => {
    try {
      const { username, password, fullName, email } = req.body ?? {};
      const result = claimSuperuserAccount({
        username: String(username ?? ''),
        password: String(password ?? ''),
        fullName: fullName ? String(fullName) : undefined,
        email: email ? String(email) : undefined,
      });
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    try {
      const { username, email, fullName, password } = req.body ?? {};
      const result = registerCustomerAccount({
        username: String(username ?? ''),
        email: String(email ?? ''),
        fullName: String(fullName ?? ''),
        password: String(password ?? ''),
      });
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const { identifier, password } = req.body ?? {};
      const result = authenticateUser({
        identifier: String(identifier ?? ''),
        password: String(password ?? ''),
      });
      res.json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.sessionUser });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    if (req.rawToken) {
      revokeSessionToken(req.rawToken);
    }
    res.json({ ok: true });
  });

  // ================= OWNER-ONLY AUTH VAULT BACKUP & RESTORE =================

  app.get(
    '/api/admin/auth-vault/export',
    requireFirebaseOwner,
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        res.json(exportAuthVaultSnapshot());
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/admin/auth-vault/restore',
    requireFirebaseOwner,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.setHeader('Cache-Control', 'no-store');
        const result = restoreAuthVaultSnapshot(req.body ?? {});
        res.json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // ================= STAFF ACCOUNTS & RIGHTS PROFILES (SUPERUSER ONLY) =================

  app.get(
    '/api/staff',
    requireRole(['superuser']),
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json({ staff: listStaffAccounts() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/staff',
    requireRole(['superuser']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { username, email, fullName, password, permissions, rightsProfileName } = req.body ?? {};
        const created = createStaffAccount(
          {
            username: String(username ?? ''),
            email: String(email ?? ''),
            fullName: String(fullName ?? ''),
            password: String(password ?? ''),
            permissions: Array.isArray(permissions) ? normalizeStaffPermissions(permissions) : undefined,
            rightsProfileName: typeof rightsProfileName === 'string' ? rightsProfileName : undefined,
          },
          req.sessionUser!.username
        );
        res.status(201).json({ staff: created });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.patch(
    '/api/staff/:id',
    requireRole(['superuser']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const staffId = String(req.params.id || '').trim();
        const { active, password, fullName, permissions, rightsProfileName } = req.body ?? {};
        const updated = updateStaffAccount(
          staffId,
          {
            active: typeof active === 'boolean' ? active : undefined,
            password: typeof password === 'string' ? password : undefined,
            fullName: typeof fullName === 'string' ? fullName : undefined,
            permissions: Array.isArray(permissions) ? normalizeStaffPermissions(permissions) : undefined,
            rightsProfileName: typeof rightsProfileName === 'string' ? rightsProfileName : undefined,
          },
          req.sessionUser!.username
        );
        res.json({ staff: updated });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.delete(
    '/api/staff/:id',
    requireRole(['superuser']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const staffId = String(req.params.id || '').trim();
        deleteStaffAccount(staffId, req.sessionUser!.username);
        res.json({ ok: true });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/staff/profiles',
    requireRole(['superuser']),
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json({ profiles: listRightsProfiles() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/staff/profiles',
    requireRole(['superuser']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { name, description, permissions } = req.body ?? {};
        const profile = createRightsProfile(
          {
            name: String(name ?? ''),
            description: typeof description === 'string' ? description : undefined,
            permissions: Array.isArray(permissions) ? normalizeStaffPermissions(permissions) : [],
          },
          req.sessionUser!.username
        );
        res.status(201).json({ profile });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.delete(
    '/api/staff/profiles/:id',
    requireRole(['superuser']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const profileId = String(req.params.id || '').trim();
        deleteRightsProfile(profileId, req.sessionUser!.username);
        res.json({ ok: true });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // ================= STORE CATALOG & OPERATIONS (SUPERUSER + STAFF) =================

  app.get('/api/store/public', async (_req: Request, res: Response) => {
    try {
      await ensureWooProductsSyncedForPublicStore();
      res.json(getPublicStoreOverlay());
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/products', async (_req: Request, res: Response) => {
    try {
      await ensureWooProductsSyncedForPublicStore();
      const overlay = getPublicStoreOverlay();
      res.json({
        ok: true,
        products: getEffectiveServerProducts(),
        commerceConfig: overlay.commerceConfig,
        wooConfigured: overlay.wooConfigured,
        wooStoreHost: overlay.wooStoreHost,
        wooLastSyncAt: overlay.wooLastSyncAt,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get(
    '/api/store/operations',
    requirePermission(ALL_STAFF_PERMISSIONS),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(getOperationsSnapshot(req.sessionUser!));
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/store/database/stats',
    requireWooOperator,
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(getServerDatabaseStats());
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/store/database/export',
    requireWooOperator,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const format = String(req.query.format || 'db').toLowerCase();
        res.setHeader('Cache-Control', 'no-store');
        if (format === 'sql' || format === 'mysql') {
          const sql = dbExportSqlDump('mysql');
          res.setHeader('Content-Type', 'application/sql; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="offside.sql"');
          res.send(sql);
          return;
        }
        if (format === 'sqlite-sql') {
          const sql = dbExportSqlDump('sqlite');
          res.setHeader('Content-Type', 'application/sql; charset=utf-8');
          res.setHeader('Content-Disposition', 'attachment; filename="offside_sqlite.sql"');
          res.send(sql);
          return;
        }
        const tempFile = dbCreateSqliteBackupFile();
        res.download(tempFile, 'offside.db', (err) => {
          fs.unlink(tempFile, () => {});
          if (err && !res.headersSent) {
            handleError(res, err);
          }
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/database/mysql/sync',
    requireWooOperator,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const action = String(req.body?.action || 'flush').toLowerCase();
        if (action === 'test') {
          const result = await dbTestMysqlConnection();
          res.json({ action: 'test', ...result, stats: getServerDatabaseStats() });
          return;
        }
        if (action === 'pull') {
          const result = await dbPullFromMysql();
          res.json({ action: 'pull', ...result, stats: getServerDatabaseStats() });
          return;
        }
        if (action === 'push') {
          const result = await dbPushToMysql();
          res.json({ action: 'push', ...result, stats: getServerDatabaseStats() });
          return;
        }
        const mysql = await dbFlushMysql();
        res.json({ action: 'flush', mysql, stats: getServerDatabaseStats() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/database/mysql/connection',
    requireWooOperator,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const action = String(req.body?.action || 'save').toLowerCase();
        if (action === 'clear') {
          const result = await dbClearSavedMysqlUrl();
          res.json({ action: 'clear', ...result, stats: getServerDatabaseStats() });
          return;
        }
        let connectionString =
          typeof req.body?.connectionString === 'string' ? req.body.connectionString.trim() : '';

        if (!connectionString) {
          const host = typeof req.body?.host === 'string' ? req.body.host.trim() : '';
          const database = typeof req.body?.database === 'string' ? req.body.database.trim() : '';
          const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
          const password = typeof req.body?.password === 'string' ? req.body.password : '';
          const portRaw = Number(req.body?.port ?? 3306);
          const port =
            Number.isFinite(portRaw) && portRaw >= 1 && portRaw <= 65535 ? Math.floor(portRaw) : 3306;

          if (!host || !database || !username) {
            res.status(400).json({
              error:
                'Database Host, Database Name, and Database Username are required (or paste a full mysql:// connection string).',
            });
            return;
          }
          if (!/^[a-zA-Z0-9.-]+$/.test(host) && !/^\[[a-fA-F0-9:]+\]$/.test(host)) {
            res.status(400).json({
              error: 'Database Host must be a valid hostname, server URL host (without https://), or IP address.',
            });
            return;
          }
          connectionString = `mysql://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}`;
        }

        const result = await dbSaveAndConnectMysqlUrl(connectionString);
        res.json({ action: 'save', ...result, stats: getServerDatabaseStats() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/database/reset',
    requireWooOperator,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        if (String(req.body?.confirm || '').trim() !== 'RESET') {
          res.status(400).json({ error: 'Confirmation token "RESET" is required.' });
          return;
        }
        const preserveAccounts = req.body?.preserveAccounts !== false;
        const { stats, mysqlReset } = await dbResetDatabaseAfresh({ preserveAccounts });
        res.json({
          ok: true,
          mysqlReset,
          message: mysqlReset
            ? 'Database environment reset afresh in both MySQL and local cache.'
            : 'Local database environment reset afresh with clean schema.',
          stats,
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // ================= REGISTERED USERS DIRECTORY (ALL STAFF + SUPERUSER + FIREBASE ADMIN) =================

  app.get(
    '/api/admin/users',
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required.' });
        return;
      }
      const verifiedSession = verifySessionToken(token);
      if (verifiedSession) {
        const account = getAccountById(verifiedSession.sub);
        if (account) {
          const hasOpsAccess =
            account.role === 'superuser' ||
            (account.role === 'staff' &&
              Array.isArray(account.permissions) &&
              account.permissions.some((p) => ALL_STAFF_PERMISSIONS.includes(p)));
          if (!hasOpsAccess) {
            res.status(403).json({ error: 'Only staff and administrators can view signed-up users.' });
            return;
          }
          req.sessionUser = account;
          next();
          return;
        }
      }
      const firebaseUser = await verifyFirebaseIdToken(token);
      const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'blujay1809@gmail.com')
        .trim()
        .toLowerCase();
      if (firebaseUser && firebaseUser.email.toLowerCase() === adminEmail) {
        next();
        return;
      }
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    },
    (_req: AuthenticatedRequest, res: Response) => {
      try {
        res.json({ users: listAllRegisteredAccounts() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // ================= PRODUCT IMAGE UPLOADS (CONFINED TO .data/uploads) =================

  const UPLOADS_ROOT = path.resolve(process.cwd(), '.data', 'uploads');
  const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
  const SAFE_UPLOAD_FILENAME = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|png|webp|gif)$/i;
  const EXT_TO_CONTENT_TYPE: Record<string, string> = {
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
  };

  function detectImageExtension(buf: Buffer): 'jpg' | 'png' | 'webp' | 'gif' | null {
    if (buf.length < 12) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'gif';
    if (
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    ) {
      return 'webp';
    }
    return null;
  }

  app.get('/api/uploads/:filename', (req: Request, res: Response) => {
    const filename = String(req.params.filename || '').trim();
    if (!SAFE_UPLOAD_FILENAME.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const targetPath = path.resolve(UPLOADS_ROOT, filename);
    if (!targetPath.startsWith(UPLOADS_ROOT + path.sep)) {
      res.status(400).json({ error: 'Invalid file path.' });
      return;
    }
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    const ext = path.extname(filename).toLowerCase();
    res.setHeader('Content-Type', EXT_TO_CONTENT_TYPE[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(targetPath).pipe(res);
  });

  app.post(
    '/api/store/products/upload-image',
    express.json({ limit: '6mb' }),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({ error: 'Authentication required to upload product images.' });
        return;
      }
      const verifiedSession = verifySessionToken(token);
      if (verifiedSession) {
        const account = getAccountById(verifiedSession.sub);
        if (account) {
          const allowed =
            account.role === 'superuser' ||
            (account.role === 'staff' &&
              Array.isArray(account.permissions) &&
              account.permissions.includes('manage_catalog_variants'));
          if (!allowed) {
            res.status(403).json({ error: 'Your rights profile does not allow uploading product images.' });
            return;
          }
          req.sessionUser = account;
          next();
          return;
        }
      }
      const firebaseUser = await verifyFirebaseIdToken(token);
      const adminEmail = (process.env.ADMIN_BOOTSTRAP_EMAIL || 'blujay1809@gmail.com')
        .trim()
        .toLowerCase();
      if (firebaseUser && firebaseUser.email.toLowerCase() === adminEmail) {
        next();
        return;
      }
      res.status(401).json({ error: 'Invalid or expired authentication token.' });
    },
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl.trim() : '';
        const match = /^data:image\/(jpeg|jpg|png|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl);
        if (!match) {
          res.status(400).json({ error: 'Please select a valid JPEG, PNG, WebP, or GIF image file.' });
          return;
        }
        const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
        if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
          res.status(400).json({ error: 'Image file must be 4 MB or smaller.' });
          return;
        }
        const detectedExt = detectImageExtension(buffer);
        if (!detectedExt) {
          res.status(400).json({ error: 'Uploaded file does not match a valid image signature.' });
          return;
        }
        if (!fs.existsSync(UPLOADS_ROOT)) {
          fs.mkdirSync(UPLOADS_ROOT, { recursive: true, mode: 0o755 });
        }
        const filename = `${crypto.randomUUID()}.${detectedExt}`;
        const destPath = path.resolve(UPLOADS_ROOT, filename);
        if (!destPath.startsWith(UPLOADS_ROOT + path.sep)) {
          res.status(400).json({ error: 'Invalid destination path.' });
          return;
        }
        fs.writeFileSync(destPath, buffer);
        res.status(201).json({
          url: `/api/uploads/${filename}`,
          bytes: buffer.length,
          format: detectedExt,
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/products',
    requirePermission(['manage_catalog_variants']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const productInput = req.body as Omit<Product, 'id' | 'skuCode' | 'handle'>;
        if (!productInput || !productInput.title) {
          res.status(400).json({ error: 'Product title is required.' });
          return;
        }
        const created = createProductOnServer(productInput, req.sessionUser!);
        res.status(201).json({ product: created, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.patch(
    '/api/store/products/:id',
    requirePermission(['manage_stock_thresholds', 'manage_catalog_variants']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const productId = String(req.params.id || '').trim();
        const { baseProduct, updates } = req.body ?? {};
        const patch = (updates || {}) as {
          category?: Product['category'];
          sizingType?: Product['sizingType'];
          sizes?: GarmentSize[];
          colors?: { name: string; hex: string }[];
          stockBySize?: Partial<Record<GarmentSize, number>>;
          stockFloor?: number;
          stockCeiling?: number;
          price?: number;
          compareAtPrice?: number;
          image?: string;
          detailImage?: string;
        };

        const actor = req.sessionUser!;
        if (actor.role === 'staff') {
          const touchesCatalogVariants =
            patch.category !== undefined ||
            patch.sizingType !== undefined ||
            patch.sizes !== undefined ||
            patch.colors !== undefined ||
            patch.price !== undefined ||
            patch.compareAtPrice !== undefined ||
            patch.image !== undefined ||
            patch.detailImage !== undefined;
          const touchesStockThresholds =
            patch.stockBySize !== undefined ||
            patch.stockFloor !== undefined ||
            patch.stockCeiling !== undefined;

          if (touchesCatalogVariants && !actor.permissions.includes('manage_catalog_variants')) {
            res.status(403).json({
              error: 'Your rights profile does not allow modifying inventory categories, sizing types, sizes, colors, imagery, or pricing.',
            });
            return;
          }
          if (
            touchesStockThresholds &&
            !actor.permissions.includes('manage_stock_thresholds') &&
            !actor.permissions.includes('manage_catalog_variants')
          ) {
            res.status(403).json({
              error: 'Your rights profile does not allow modifying stock counts or thresholds.',
            });
            return;
          }
        }

        updateProductVariantsOnServer(
          productId,
          baseProduct as Product | undefined,
          patch,
          actor
        );
        res.json({ ok: true, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.delete(
    '/api/store/products/:id',
    requirePermission(['manage_catalog_variants']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const productId = String(req.params.id || '').trim();
        deleteProductOnServer(productId, req.sessionUser!);
        res.json({ ok: true, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/alarms',
    requirePermission(['manage_stock_thresholds']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = req.body ?? {};
        const alarm = sendStockAlarmOnServer(
          {
            productId: String(body.productId || ''),
            productTitle: String(body.productTitle || 'Product'),
            alarmType: (body.alarmType as StockAlarmType) || 'BELOW_FLOOR',
            triggerScope: body.triggerScope === 'size' ? 'size' : 'total',
            size: body.size as GarmentSize | undefined,
            currentQuantity: Number(body.currentQuantity ?? 0),
            threshold: Number(body.threshold ?? 0),
            recipientEmail: String(body.recipientEmail || req.sessionUser!.email),
            message: String(body.message || 'Stock threshold alert'),
          },
          req.sessionUser!
        );
        res.status(201).json({ alarm });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.patch(
    '/api/store/alarms/:id/ack',
    requirePermission(['manage_stock_thresholds']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        acknowledgeAlarmOnServer(String(req.params.id || '').trim());
        res.json({ ok: true });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.delete(
    '/api/store/alarms/:id',
    requirePermission(['manage_stock_thresholds']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        deleteAlarmOnServer(String(req.params.id || '').trim());
        res.json({ ok: true });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.put(
    '/api/store/commerce/config',
    requirePermission(['manage_integrations']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const body = (req.body || {}) as Partial<StoreCommerceConfig>;
        const updated = saveCommerceConfigOnServer(body, req.sessionUser!);
        res.json({ ok: true, commerceConfig: updated, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/commerce/audit',
    requirePermission(['manage_integrations']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { currentProducts } = req.body ?? {};
        const result = runCommerceAuditOnServer(
          Array.isArray(currentProducts) ? (currentProducts as Product[]) : [],
          req.sessionUser!
        );
        res.json({
          ok: true,
          ...result,
          overlay: getPublicStoreOverlay(),
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/store/commerce/log',
    requirePermission(['manage_integrations']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { event, details, status } = req.body ?? {};
        appendSyncLogOnServer(
          String(event || 'OPS_EVENT'),
          String(details || ''),
          status === 'warning' || status === 'success' ? status : 'info'
        );
        res.json({ ok: true });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  // ================= WOOCOMMERCE REST API & WEBHOOK INTEGRATION =================

  app.get(
    '/api/integrations/woocommerce/status',
    requireWooOperator,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        res.json(getWooCommerceStatus(extractSafeRequestOrigin(req)));
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/integrations/woocommerce/test',
    requireWooOperator,
    async (_req: AuthenticatedRequest, res: Response) => {
      try {
        const result = await testWooCommerceConnection();
        res.json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.put(
    '/api/integrations/woocommerce/settings',
    requireWooOperator,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { autoSyncOrders } = req.body ?? {};
        const status = setWooAutoOrderSync(
          Boolean(autoSyncOrders),
          req.wooActorLabel || 'Admin',
          extractSafeRequestOrigin(req)
        );
        res.json({ ok: true, status });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.put(
    '/api/integrations/woocommerce/credentials',
    requireWooOperator,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { storeUrl, consumerKey, consumerSecret, webhookSecret } = (req.body ?? {}) as {
          storeUrl?: string;
          consumerKey?: string;
          consumerSecret?: string;
          webhookSecret?: string;
        };
        saveWooCredentialsOnServer(
          {
            storeUrl: typeof storeUrl === 'string' ? storeUrl : undefined,
            consumerKey: typeof consumerKey === 'string' ? consumerKey : undefined,
            consumerSecret: typeof consumerSecret === 'string' ? consumerSecret : undefined,
            webhookSecret: typeof webhookSecret === 'string' ? webhookSecret : undefined,
          },
          req.wooActorLabel || 'Admin'
        );
        res.json({
          ok: true,
          status: getWooCommerceStatus(extractSafeRequestOrigin(req)),
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.put(
    '/api/integrations/paynow/credentials',
    requireWooOperator,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { integrationId, integrationKey } = (req.body ?? {}) as {
          integrationId?: string;
          integrationKey?: string;
        };
        savePaynowCredentialsOnServer(
          {
            integrationId: String(integrationId || ''),
            integrationKey: String(integrationKey || ''),
          },
          req.wooActorLabel || 'Admin'
        );
        res.json({
          ok: true,
          status: getPaynowConfigStatus(),
        });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/integrations/woocommerce/sync/products/pull',
    requireWooOperator,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const summary = await pullProductsFromWooCommerce(
          req.wooActorLabel || 'Admin',
          extractSafeRequestOrigin(req)
        );
        res.json({ ...summary, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/integrations/woocommerce/sync/products/push',
    requireWooOperator,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const { currentProducts } = req.body ?? {};
        const summary = await pushProductsToWooCommerce({
          actorLabel: req.wooActorLabel || 'Admin',
          currentProducts: Array.isArray(currentProducts) ? (currentProducts as Product[]) : undefined,
          originHint: extractSafeRequestOrigin(req),
        });
        res.json({ ...summary, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post(
    '/api/integrations/woocommerce/sync/orders/pull',
    requireWooOperator,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const summary = await pullOrdersFromWooCommerce(
          req.wooActorLabel || 'Admin',
          extractSafeRequestOrigin(req)
        );
        res.json(summary);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post('/api/integrations/woocommerce/webhook', async (req: AuthenticatedRequest, res: Response) => {
    try {
      const signatureHeader = String(req.headers['x-wc-webhook-signature'] || '');
      const topicHeader = String(req.headers['x-wc-webhook-topic'] || '');
      const result = await handleWooCommerceWebhook({
        rawBody: req.rawBody,
        body: req.body,
        signatureHeader,
        topicHeader,
      });
      res.status(200).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // ================= PAYNOW PAYMENT GATEWAY =================

  app.get('/api/payments/paynow/config', (_req: Request, res: Response) => {
    try {
      res.json(getPaynowConfigStatus());
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post(
    '/api/payments/paynow/initiate',
    requireCheckoutCaller,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const caller = req.checkoutCaller!;
        const {
          items,
          shippingMethod,
          discountCode,
          discountPercentage,
          email,
          mode,
          phone,
          currentProducts,
        } = req.body ?? {};

        const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
          .split(',')[0]
          .trim();
        const rawHost = String(req.headers['x-forwarded-host'] || req.get('host') || '')
          .split(',')[0]
          .trim();
        const safeOrigin =
          (forwardedProto === 'https' || forwardedProto === 'http') &&
          /^[a-zA-Z0-9.:-]+$/.test(rawHost)
            ? `${forwardedProto}://${rawHost}`
            : undefined;

        const result = await initiatePaynowTransaction({
          callerId: caller.callerId,
          callerEmail: caller.email,
          items: Array.isArray(items) ? items : [],
          shippingMethod: shippingMethod === 'standard' ? 'standard' : 'express',
          discountCode: typeof discountCode === 'string' ? discountCode : undefined,
          discountPercentage: Number(discountPercentage ?? 0),
          email: typeof email === 'string' ? email : undefined,
          mode: mode === 'ecocash' || mode === 'onemoney' ? mode : 'web',
          phone: typeof phone === 'string' ? phone : undefined,
          currentProducts: Array.isArray(currentProducts) ? currentProducts : undefined,
          originHint: safeOrigin,
        });

        res.status(201).json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/payments/paynow/status/:reference',
    requireCheckoutCaller,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const caller = req.checkoutCaller!;
        const reference = String(req.params.reference || '').trim();
        const status = await pollPaynowTransactionStatus({
          reference,
          callerId: caller.callerId,
        });
        res.json(status);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.post('/api/payments/paynow/result', async (req: Request, res: Response) => {
    try {
      const body =
        req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await handlePaynowResultWebhook(body);
      res.status(200).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  // ================= CUSTOMER ORDERS & DISPATCH =================

  app.post(
    '/api/orders',
    requireCustomerOrSessionAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { items, customer, discountPercentage, currentProducts } = req.body ?? {};
        const order = createOrderOnServer({
          user: req.sessionUser!,
          items: Array.isArray(items) ? items : [],
          customer,
          discountPercentage: Number(discountPercentage ?? 0),
          currentProducts: Array.isArray(currentProducts) ? currentProducts : [],
        });
        void syncLocalOrderToWooCommerce(order.orderNumber);
        res.status(201).json({ order, overlay: getPublicStoreOverlay() });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/customer/profile',
    requireCustomerOrSessionAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const profile = getCustomerProfileOnServer(req.sessionUser!.id);
        res.json({ profile });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.put(
    '/api/customer/profile',
    requireCustomerOrSessionAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const profile = saveCustomerProfileOnServer(req.sessionUser!.id, req.body ?? {});
        res.json({ profile });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/orders/mine',
    requireCustomerOrSessionAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const orders = getOrdersForUser(req.sessionUser!.id);
        res.json({ orders });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/orders/:orderNumber/shipping',
    requireCustomerOrSessionAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const info = getOrderShippingOnServer(
          String(req.params.orderNumber || ''),
          req.sessionUser!
        );
        res.json({ shipping: info });
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get(
    '/api/orders/:orderNumber/invoice',
    requireCustomerOrSessionAuth,
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const result = getOrderInvoiceOnServer(
          String(req.params.orderNumber || ''),
          req.sessionUser!
        );
        res.json(result);
      } catch (err) {
        handleError(res, err);
      }
    }
  );

  app.get('/api/orders/:orderNumber/tracking', (req: Request, res: Response) => {
    try {
      const record = getOrderTrackingOnServer(String(req.params.orderNumber || ''));
      if (!record) {
        res.status(404).json({ error: 'Order tracking record not found.' });
        return;
      }
      res.json({ tracking: record });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch(
    '/api/orders/:orderNumber/dispatch',
    requirePermission(['execute_order_dispatch']),
    (req: AuthenticatedRequest, res: Response) => {
      try {
        const { nextStatus, courier, trackingNumber, dispatchNotes, deductStock, products } =
          req.body ?? {};
        const updatedOrder = dispatchOrderOnServer(
          {
            orderNumber: String(req.params.orderNumber || ''),
            nextStatus: (nextStatus as OrderStatus) || 'Dispatched',
            courier: String(courier || ''),
            trackingNumber: String(trackingNumber || ''),
            dispatchNotes: dispatchNotes ? String(dispatchNotes) : undefined,
            deductStock: Boolean(deductStock),
            products: Array.isArray(products) ? products : undefined,
          },
          req.sessionUser!
        );
        void syncLocalOrderToWooCommerce(updatedOrder.orderNumber);
        res.json({ order: updatedOrder });
      } catch (err) {
        handleError(res, err);
      }
    }
  );
}
