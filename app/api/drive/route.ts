import { NextRequest, NextResponse } from 'next/server';

const DRIVE_FILES_URL = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_URL = 'https://www.googleapis.com/upload/drive/v3/files';
const FILE_ID_PATTERN = /^[a-zA-Z0-9_\-]+$/;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

function extractBearerToken(req: NextRequest): string | null {
  const header = req.headers.get('authorization');
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.length > 10 ? token : null;
}

function escapeDriveQueryValue(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'").trim().slice(0, 120);
}

function isValidFileId(id: string | null): id is string {
  return Boolean(id && id.length <= 128 && FILE_ID_PATTERN.test(id));
}

async function handleDriveError(res: Response) {
  const status = res.status;
  let message = `Google Drive request failed (${status}).`;
  try {
    const json = (await res.json()) as { error?: { message?: string } };
    if (json?.error?.message) message = json.error.message;
  } catch {
    // Keep generic message when body isn't JSON
  }
  return NextResponse.json({ error: message, status }, { status });
}

export async function GET(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'Missing Google Drive access token. Please sign in again.' },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const fileId = searchParams.get('fileId');

  // Download file text content
  if (fileId !== null) {
    if (!isValidFileId(fileId)) {
      return NextResponse.json({ error: 'Invalid Google Drive fileId.' }, { status: 400 });
    }
    const dlRes = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    if (!dlRes.ok) return handleDriveError(dlRes);
    const content = await dlRes.text();
    if (content.length > MAX_UPLOAD_BYTES) {
      return NextResponse.json({ error: 'File exceeds the 2 MB text limit.' }, { status: 413 });
    }
    return NextResponse.json({ fileId, content });
  }

  // List/search files
  const search = searchParams.get('q') ?? '';
  const folderId = searchParams.get('folderId');
  const clauses: string[] = ['trashed = false'];

  if (folderId) {
    if (!isValidFileId(folderId)) {
      return NextResponse.json({ error: 'Invalid folderId.' }, { status: 400 });
    }
    clauses.push(`'${folderId}' in parents`);
  }

  if (search.trim()) {
    const escaped = escapeDriveQueryValue(search);
    clauses.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: '30',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,parents,webViewLink)',
  });

  const listRes = await fetch(`${DRIVE_FILES_URL}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!listRes.ok) return handleDriveError(listRes);

  const data = (await listRes.json()) as { files?: unknown[] };
  return NextResponse.json({ files: data.files ?? [] });
}

export async function POST(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'Missing Google Drive access token. Please sign in again.' },
      { status: 401 }
    );
  }

  let body: {
    action?: 'create-folder' | 'upload-file';
    name?: string;
    content?: string;
    mimeType?: string;
    parentId?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const name = (body.name ?? '').trim().slice(0, 160);
  if (!name) {
    return NextResponse.json({ error: 'File or folder name is required.' }, { status: 400 });
  }

  if (body.parentId && !isValidFileId(body.parentId)) {
    return NextResponse.json({ error: 'Invalid parent folder ID.' }, { status: 400 });
  }

  if (body.action === 'create-folder') {
    const meta: Record<string, unknown> = {
      name,
      mimeType: 'application/vnd.google-apps.folder',
    };
    if (body.parentId) meta.parents = [body.parentId];

    const createRes = await fetch(`${DRIVE_FILES_URL}?fields=id,name,mimeType,modifiedTime,webViewLink`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(meta),
    });
    if (!createRes.ok) return handleDriveError(createRes);
    return NextResponse.json({ file: await createRes.json() }, { status: 201 });
  }

  const content = typeof body.content === 'string' ? body.content : '';
  if (Buffer.byteLength(content, 'utf8') > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'Upload exceeds the 2 MB text limit.' }, { status: 413 });
  }

  const mimeType = (body.mimeType ?? 'text/plain').trim().slice(0, 100);
  const metadata: Record<string, unknown> = { name, mimeType };
  if (body.parentId) metadata.parents = [body.parentId];

  const boundary = `mcstudio_${Date.now().toString(36)}`;
  const multipart = [
    `--${boundary}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadata),
    `--${boundary}`,
    `Content-Type: ${mimeType}; charset=UTF-8`,
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');

  const uploadRes = await fetch(
    `${DRIVE_UPLOAD_URL}?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipart,
    }
  );
  if (!uploadRes.ok) return handleDriveError(uploadRes);
  return NextResponse.json({ file: await uploadRes.json() }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'Missing Google Drive access token. Please sign in again.' },
      { status: 401 }
    );
  }

  let body: { fileId?: string; content?: string; mimeType?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  if (!isValidFileId(body.fileId ?? null)) {
    return NextResponse.json({ error: 'Invalid Google Drive fileId.' }, { status: 400 });
  }

  const content = typeof body.content === 'string' ? body.content : '';
  if (Buffer.byteLength(content, 'utf8') > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'Update exceeds the 2 MB text limit.' }, { status: 413 });
  }

  const mimeType = (body.mimeType ?? 'text/plain').trim().slice(0, 100);
  const patchRes = await fetch(
    `${DRIVE_UPLOAD_URL}/${encodeURIComponent(body.fileId!)}?uploadType=media&fields=id,name,mimeType,modifiedTime,size,webViewLink`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': mimeType,
      },
      body: content,
    }
  );
  if (!patchRes.ok) return handleDriveError(patchRes);
  return NextResponse.json({ file: await patchRes.json() });
}

export async function DELETE(req: NextRequest) {
  const token = extractBearerToken(req);
  if (!token) {
    return NextResponse.json(
      { error: 'Missing Google Drive access token. Please sign in again.' },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const fileId = searchParams.get('fileId');
  if (!isValidFileId(fileId)) {
    return NextResponse.json({ error: 'Invalid Google Drive fileId.' }, { status: 400 });
  }

  const delRes = await fetch(`${DRIVE_FILES_URL}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!delRes.ok) return handleDriveError(delRes);
  return NextResponse.json({ deleted: true, fileId });
}
