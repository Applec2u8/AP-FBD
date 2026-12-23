import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { Storage } from 'npm:megajs@1.3.10';

export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, range',
  'Access-Control-Expose-Headers': 'content-length, content-range, accept-ranges',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
};

// Warm isolate cache to avoid re-logging into MEGA on every image/video request
let cachedMega: {
  storage: any;
  rootFolderName: string;
  rootNodeId: string;
  readyAt: number;
} | null = null;

const MEGA_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export function assertSafeSegment(value: string, label: string): string {
  const clean = String(value || '').trim();
  if (!clean || !/^[a-zA-Z0-9_-]{4,128}$/.test(clean)) {
    throw new Error(`Invalid ${label} format`);
  }
  return clean;
}

export function verifyUserOwnershipPath(storagePath: string, userId: string): boolean {
  const rootName = (Deno.env.get('MEGA_ROOT_FOLDER') || 'AP-FBD').trim() || 'AP-FBD';
  const expectedPrefix = `${rootName}/users/${userId}/`;
  return typeof storagePath === 'string' && storagePath.startsWith(expectedPrefix);
}

export async function authenticateRequest(req: Request) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const authHeader = req.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('UNAUTHORIZED: Missing Bearer token');
  }

  const supabaseUserClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error,
  } = await supabaseUserClient.auth.getUser();

  if (error || !user) {
    throw new Error(`UNAUTHORIZED: ${error?.message || 'Invalid session'}`);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
  return { user, supabaseAdmin, supabaseUrl };
}

/**
 * Connects to MEGA using Supabase Edge Function Secrets ONLY:
 * - MEGA_EMAIL
 * - MEGA_PASSWORD
 * - MEGA_ROOT_FOLDER (optional, defaults to 'AP-FBD')
 * - MEGA_ROOT_NODE_ID (optional, pre-existing MEGA folder handle)
 */
export async function connectMega(forceRefresh = false) {
  if (
    !forceRefresh &&
    cachedMega &&
    Date.now() - cachedMega.readyAt < MEGA_CACHE_TTL_MS &&
    cachedMega.storage?.files
  ) {
    return {
      storage: cachedMega.storage,
      rootFolderName: cachedMega.rootFolderName,
      rootNodeId: cachedMega.rootNodeId,
    };
  }

  const email = Deno.env.get('MEGA_EMAIL')?.trim();
  const password = Deno.env.get('MEGA_PASSWORD');
  const rootFolderName = (Deno.env.get('MEGA_ROOT_FOLDER') || 'AP-FBD').trim() || 'AP-FBD';
  const rootNodeId = Deno.env.get('MEGA_ROOT_NODE_ID')?.trim() || '';

  if (!email || !password) {
    throw new Error(
      'MEGA_CREDENTIALS_MISSING: Set MEGA_EMAIL and MEGA_PASSWORD in Supabase Edge Function Secrets'
    );
  }

  const storage = new Storage({ email, password, autologin: true });
  await storage.ready;

  cachedMega = {
    storage,
    rootFolderName,
    rootNodeId,
    readyAt: Date.now(),
  };

  return { storage, rootFolderName, rootNodeId };
}

async function findOrCreateSubfolder(parent: any, name: string): Promise<any> {
  const existing = (parent.children || []).find(
    (child: any) => child.directory && child.name === name
  );
  if (existing) return existing;
  return await parent.mkdir(name);
}

export async function ensurePerUserTemplateFolder(
  storage: any,
  rootFolderName: string,
  rootNodeId: string,
  userId: string,
  templateId: string
) {
  const safeUserId = assertSafeSegment(userId, 'user_id');
  const safeTemplateId = assertSafeSegment(templateId, 'template_id');

  let apFbdRoot = null;
  if (rootNodeId) {
    apFbdRoot = storage.files[rootNodeId] || null;
  }
  if (!apFbdRoot) {
    apFbdRoot = await findOrCreateSubfolder(storage.root, rootFolderName);
  }

  const usersDir = await findOrCreateSubfolder(apFbdRoot, 'users');
  const userDir = await findOrCreateSubfolder(usersDir, safeUserId);
  const templatesDir = await findOrCreateSubfolder(userDir, 'templates');
  const templateDir = await findOrCreateSubfolder(templatesDir, safeTemplateId);

  const userFolderPath = `${rootFolderName}/users/${safeUserId}`;
  const templateFolderPath = `${userFolderPath}/templates/${safeTemplateId}`;

  return {
    rootFolderName,
    userFolderPath,
    userFolderHandle: String(userDir.nodeId || ''),
    templateFolderPath,
    templateDir,
  };
}
