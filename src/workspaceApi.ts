export class WorkspaceAuthError extends Error {
  constructor(message = 'Google Workspace authorization expired or missing.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new WorkspaceAuthError('Your Google Workspace session expired. Please sign in again.');
  }

  if (res.status === 204) {
    return {} as T;
  }

  const text = await res.text();
  let parsed: unknown = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { error: { message: text } };
    }
  }

  if (!res.ok) {
    const errObj = parsed as { error?: { message?: string } };
    const msg = errObj?.error?.message || `Google API request failed (${res.status})`;
    throw new Error(msg);
  }

  return parsed as T;
}

// ============================================================================
// Google Meet API v2
// ============================================================================
export type MeetAccessType = 'OPEN' | 'TRUSTED' | 'RESTRICTED';

export interface GoogleMeetSpace {
  name: string;
  meetingUri: string;
  meetingCode?: string;
  config?: {
    accessType?: MeetAccessType;
  };
}

export async function createMeetSpace(
  accessToken: string,
  accessType: MeetAccessType = 'TRUSTED'
): Promise<GoogleMeetSpace> {
  return workspaceFetch<GoogleMeetSpace>('https://meet.googleapis.com/v2/spaces', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      config: { accessType },
    }),
  });
}

export async function updateMeetSpaceAccess(
  accessToken: string,
  spaceName: string,
  accessType: MeetAccessType
): Promise<GoogleMeetSpace> {
  const normalized = spaceName.startsWith('spaces/') ? spaceName : `spaces/${spaceName}`;
  return workspaceFetch<GoogleMeetSpace>(
    `https://meet.googleapis.com/v2/${normalized}?updateMask=config.accessType`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({
        name: normalized,
        config: { accessType },
      }),
    }
  );
}

// ============================================================================
// Google People / Contacts API v1
// ============================================================================
export interface GooglePerson {
  resourceName: string;
  etag?: string;
  names?: Array<{ displayName?: string; givenName?: string; familyName?: string }>;
  emailAddresses?: Array<{ value?: string; type?: string }>;
  phoneNumbers?: Array<{ value?: string; type?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
}

export async function fetchMyGoogleProfile(accessToken: string): Promise<GooglePerson> {
  return workspaceFetch<GooglePerson>(
    'https://people.googleapis.com/v1/people/me?personFields=names,emailAddresses,organizations,phoneNumbers',
    accessToken
  );
}

export async function fetchGoogleContacts(accessToken: string): Promise<GooglePerson[]> {
  const data = await workspaceFetch<{ connections?: GooglePerson[] }>(
    'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations&pageSize=100&sortOrder=FIRST_NAME_ASCENDING',
    accessToken
  );
  return data.connections || [];
}

export async function searchGoogleContacts(
  accessToken: string,
  query: string
): Promise<GooglePerson[]> {
  const data = await workspaceFetch<{ results?: Array<{ person?: GooglePerson }> }>(
    `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(
      query
    )}&readMask=names,emailAddresses,phoneNumbers,organizations&pageSize=30`,
    accessToken
  );
  return (data.results || []).map((r) => r.person).filter((p): p is GooglePerson => Boolean(p));
}

export async function createGoogleContact(
  accessToken: string,
  input: {
    givenName: string;
    familyName?: string;
    email?: string;
    phone?: string;
    organization?: string;
    title?: string;
  }
): Promise<GooglePerson> {
  return workspaceFetch<GooglePerson>(
    'https://people.googleapis.com/v1/people:createContact',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        names: [{ givenName: input.givenName, familyName: input.familyName || '' }],
        ...(input.email ? { emailAddresses: [{ value: input.email, type: 'work' }] } : {}),
        ...(input.phone ? { phoneNumbers: [{ value: input.phone, type: 'mobile' }] } : {}),
        ...(input.organization || input.title
          ? {
              organizations: [
                {
                  name: input.organization || '',
                  title: input.title || '',
                },
              ],
            }
          : {}),
      }),
    }
  );
}

export async function deleteGoogleContact(
  accessToken: string,
  resourceName: string
): Promise<void> {
  await workspaceFetch<Record<string, never>>(
    `https://people.googleapis.com/v1/${resourceName}:deleteContact`,
    accessToken,
    { method: 'DELETE' }
  );
}

// ============================================================================
// Google Classroom API v1
// ============================================================================
export interface ClassroomCourse {
  id: string;
  name: string;
  section?: string;
  descriptionHeading?: string;
  courseState: 'ACTIVE' | 'ARCHIVED' | 'PROVISIONED' | 'DECLINED' | 'SUSPENDED';
  alternateLink?: string;
}

export interface ClassroomCourseWork {
  id: string;
  courseId: string;
  title: string;
  description?: string;
  state?: string;
  alternateLink?: string;
  dueDate?: { year?: number; month?: number; day?: number };
  workType?: string;
}

export interface ClassroomMaterial {
  id: string;
  title: string;
  description?: string;
  alternateLink?: string;
  updateTime?: string;
}

export interface ClassroomAnnouncement {
  id: string;
  text?: string;
  alternateLink?: string;
  updateTime?: string;
  state?: string;
}

export async function fetchClassroomCourses(accessToken: string): Promise<ClassroomCourse[]> {
  const data = await workspaceFetch<{ courses?: ClassroomCourse[] }>(
    'https://classroom.googleapis.com/v1/courses?pageSize=30',
    accessToken
  );
  return data.courses || [];
}

export async function fetchClassroomCourseWork(
  accessToken: string,
  courseId: string
): Promise<ClassroomCourseWork[]> {
  const data = await workspaceFetch<{ courseWork?: ClassroomCourseWork[] }>(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/courseWork?pageSize=30`,
    accessToken
  );
  return data.courseWork || [];
}

export async function fetchClassroomMaterials(
  accessToken: string,
  courseId: string
): Promise<ClassroomMaterial[]> {
  const data = await workspaceFetch<{ courseWorkMaterial?: ClassroomMaterial[] }>(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(
      courseId
    )}/courseWorkMaterials?pageSize=30`,
    accessToken
  );
  return data.courseWorkMaterial || [];
}

export async function fetchClassroomAnnouncements(
  accessToken: string,
  courseId: string
): Promise<ClassroomAnnouncement[]> {
  const data = await workspaceFetch<{ announcements?: ClassroomAnnouncement[] }>(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(
      courseId
    )}/announcements?pageSize=20`,
    accessToken
  );
  return data.announcements || [];
}

export async function postClassroomAnnouncement(
  accessToken: string,
  courseId: string,
  text: string
): Promise<ClassroomAnnouncement> {
  return workspaceFetch<ClassroomAnnouncement>(
    `https://classroom.googleapis.com/v1/courses/${encodeURIComponent(courseId)}/announcements`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ text, state: 'PUBLISHED' }),
    }
  );
}

// ============================================================================
// Google Drive API v3 & Google Picker
// ============================================================================
export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
  size?: string;
}

export const MIME_TYPES = {
  folder: 'application/vnd.google-apps.folder',
  doc: 'application/vnd.google-apps.document',
  slide: 'application/vnd.google-apps.presentation',
  sheet: 'application/vnd.google-apps.spreadsheet',
} as const;

export async function listDriveFiles(
  accessToken: string,
  options: { query?: string; mimeType?: string; pageSize?: number } = {}
): Promise<DriveFile[]> {
  const clauses: string[] = ['trashed = false'];
  if (options.mimeType) {
    clauses.push(`mimeType = '${options.mimeType.replace(/'/g, "\\'")}'`);
  }
  if (options.query && options.query.trim()) {
    clauses.push(`name contains '${options.query.trim().replace(/'/g, "\\'")}'`);
  }
  const params = new URLSearchParams({
    q: clauses.join(' and '),
    pageSize: String(options.pageSize ?? 25),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,webViewLink,size)',
  });
  const data = await workspaceFetch<{ files?: DriveFile[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );
  return data.files || [];
}

export async function createDriveFile(
  accessToken: string,
  name: string,
  mimeType: string
): Promise<DriveFile> {
  return workspaceFetch<DriveFile>(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ name, mimeType }),
    }
  );
}

export async function renameDriveFile(
  accessToken: string,
  fileId: string,
  name: string
): Promise<DriveFile> {
  return workspaceFetch<DriveFile>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=id,name,mimeType,modifiedTime,webViewLink`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    }
  );
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string
): Promise<void> {
  await workspaceFetch<Record<string, never>>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export interface PickedDriveDoc {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
}

declare global {
  interface Window {
    gapi?: {
      load: (apiName: string, callback: () => void) => void;
    };
    google?: {
      picker?: {
        PickerBuilder: new () => {
          addView: (view: unknown) => unknown;
          setOAuthToken: (token: string) => unknown;
          setCallback: (cb: (data: { action?: string; docs?: PickedDriveDoc[] }) => void) => unknown;
          setOrigin: (origin: string) => unknown;
          build: () => { setVisible: (visible: boolean) => void };
        };
        ViewId: {
          DOCS: string;
          DOCUMENTS: string;
          PRESENTATIONS: string;
          SPREADSHEETS: string;
        };
        Action: {
          PICKED: string;
          CANCEL: string;
        };
      };
    };
  }
}

async function ensureGapiPickerLoaded(): Promise<void> {
  if (window.google?.picker) return;

  if (!window.gapi) {
    await new Promise<void>((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(
        'script[src="https://apis.google.com/js/api.js"]'
      );
      if (existing) {
        const timer = window.setInterval(() => {
          if (window.gapi) {
            window.clearInterval(timer);
            resolve();
          }
        }, 100);
        window.setTimeout(() => {
          window.clearInterval(timer);
          if (!window.gapi) {
            reject(new Error('Google Picker script did not finish loading.'));
          }
        }, 8000);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://apis.google.com/js/api.js';
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Failed to load Google Picker script.'));
      document.body.appendChild(script);
    });
  }

  await new Promise<void>((resolve, reject) => {
    if (!window.gapi) {
      reject(new Error('Google API loader unavailable.'));
      return;
    }
    window.gapi.load('picker', () => {
      if (window.google?.picker) {
        resolve();
      } else {
        reject(new Error('Google Picker module failed to initialize.'));
      }
    });
  });
}

export async function openGoogleDrivePicker(
  accessToken: string,
  view: 'DOCS' | 'DOCUMENTS' | 'PRESENTATIONS' | 'SPREADSHEETS' = 'DOCS'
): Promise<PickedDriveDoc | null> {
  await ensureGapiPickerLoaded();
  const pickerNs = window.google?.picker;
  if (!pickerNs) {
    throw new Error('Google Picker is not available.');
  }

  const pickerOrigin =
    window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
      ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
      : window.location.origin;

  return new Promise<PickedDriveDoc | null>((resolve) => {
    const viewId = pickerNs.ViewId[view] || pickerNs.ViewId.DOCS;
    const builder = new pickerNs.PickerBuilder();
    (builder.addView(viewId) as typeof builder);
    (builder.setOAuthToken(accessToken) as typeof builder);
    (builder.setOrigin(pickerOrigin) as typeof builder);
    (builder.setCallback((data) => {
      if (data.action === pickerNs.Action.PICKED && data.docs?.[0]) {
        resolve(data.docs[0]);
      } else if (data.action === pickerNs.Action.CANCEL) {
        resolve(null);
      }
    }) as typeof builder);
    const picker = builder.build();
    picker.setVisible(true);
  });
}

// ============================================================================
// Google Tasks API v1
// ============================================================================
export interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  completed?: string;
  updated?: string;
}

export async function listGoogleTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  const data = await workspaceFetch<{ items?: GoogleTaskList[] }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=30',
    accessToken
  );
  return data.items || [];
}

export async function createGoogleTaskList(
  accessToken: string,
  title: string
): Promise<GoogleTaskList> {
  return workspaceFetch<GoogleTaskList>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );
}

export async function listGoogleTasks(
  accessToken: string,
  taskListId: string
): Promise<GoogleTaskItem[]> {
  const data = await workspaceFetch<{ items?: GoogleTaskItem[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks?showCompleted=true&showHidden=true&maxResults=50`,
    accessToken
  );
  return data.items || [];
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  input: { title: string; notes?: string; dueDate?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, unknown> = { title: input.title };
  if (input.notes) body.notes = input.notes;
  if (input.dueDate) body.due = `${input.dueDate}T00:00:00.000Z`;
  return workspaceFetch<GoogleTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
}

export async function updateGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  patch: { title?: string; status?: 'needsAction' | 'completed'; notes?: string }
): Promise<GoogleTaskItem> {
  return workspaceFetch<GoogleTaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await workspaceFetch<Record<string, never>>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

// ============================================================================
// Google Docs API v1
// ============================================================================
export interface GoogleDocDetail {
  documentId: string;
  title: string;
  plainText: string;
  endIndex: number;
}

export async function createGoogleDoc(
  accessToken: string,
  title: string
): Promise<{ documentId: string; title: string }> {
  return workspaceFetch<{ documentId: string; title: string }>(
    'https://docs.googleapis.com/v1/documents',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );
}

export async function getGoogleDoc(
  accessToken: string,
  documentId: string
): Promise<GoogleDocDetail> {
  const raw = await workspaceFetch<{
    documentId: string;
    title: string;
    body?: {
      content?: Array<{
        endIndex?: number;
        paragraph?: {
          elements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    };
  }>(`https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}`, accessToken);

  const chunks: string[] = [];
  let maxEnd = 1;
  for (const el of raw.body?.content || []) {
    if (typeof el.endIndex === 'number' && el.endIndex > maxEnd) {
      maxEnd = el.endIndex;
    }
    if (el.paragraph?.elements) {
      for (const run of el.paragraph.elements) {
        if (run.textRun?.content) {
          chunks.push(run.textRun.content);
        }
      }
    }
  }

  return {
    documentId: raw.documentId,
    title: raw.title,
    plainText: chunks.join(''),
    endIndex: Math.max(1, maxEnd - 1),
  };
}

export async function appendTextToGoogleDoc(
  accessToken: string,
  documentId: string,
  index: number,
  text: string
): Promise<void> {
  await workspaceFetch<Record<string, unknown>>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(documentId)}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: Math.max(1, index) },
              text: `${text.startsWith('\n') ? '' : '\n'}${text}`,
            },
          },
        ],
      }),
    }
  );
}

// ============================================================================
// Google Slides API v1
// ============================================================================
export interface GoogleSlideSummary {
  objectId: string;
  index: number;
  textLines: string[];
}

export interface GooglePresentationDetail {
  presentationId: string;
  title: string;
  slides: GoogleSlideSummary[];
}

export async function createGooglePresentation(
  accessToken: string,
  title: string
): Promise<{ presentationId: string; title: string }> {
  return workspaceFetch<{ presentationId: string; title: string }>(
    'https://slides.googleapis.com/v1/presentations',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title }),
    }
  );
}

export async function getGooglePresentation(
  accessToken: string,
  presentationId: string
): Promise<GooglePresentationDetail> {
  const raw = await workspaceFetch<{
    presentationId: string;
    title: string;
    slides?: Array<{
      objectId: string;
      pageElements?: Array<{
        shape?: {
          text?: {
            textElements?: Array<{ textRun?: { content?: string } }>;
          };
        };
      }>;
    }>;
  }>(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
    accessToken
  );

  const slides: GoogleSlideSummary[] = (raw.slides || []).map((slide, idx) => {
    const lines: string[] = [];
    for (const el of slide.pageElements || []) {
      const textEls = el.shape?.text?.textElements || [];
      const joined = textEls.map((t) => t.textRun?.content || '').join('').trim();
      if (joined) lines.push(joined);
    }
    return {
      objectId: slide.objectId,
      index: idx + 1,
      textLines: lines,
    };
  });

  return {
    presentationId: raw.presentationId,
    title: raw.title,
    slides,
  };
}

export async function appendSlideToPresentation(
  accessToken: string,
  presentationId: string
): Promise<void> {
  await workspaceFetch<Record<string, unknown>>(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(
      presentationId
    )}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            createSlide: {
              slideLayoutReference: { predefinedLayout: 'TITLE_AND_BODY' },
            },
          },
        ],
      }),
    }
  );
}

// ============================================================================
// Google Sheets API v4
// ============================================================================
export interface GoogleSpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheetTitles: string[];
}

export async function createGoogleSpreadsheet(
  accessToken: string,
  title: string
): Promise<GoogleSpreadsheetMeta> {
  const raw = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({ properties: { title } }),
  });

  return {
    spreadsheetId: raw.spreadsheetId,
    title: raw.properties?.title || title,
    spreadsheetUrl: raw.spreadsheetUrl,
    sheetTitles: (raw.sheets || [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

export async function getGoogleSpreadsheetMeta(
  accessToken: string,
  spreadsheetId: string
): Promise<GoogleSpreadsheetMeta> {
  const raw = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { title?: string } }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties.title`,
    accessToken
  );

  return {
    spreadsheetId: raw.spreadsheetId,
    title: raw.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: raw.spreadsheetUrl,
    sheetTitles: (raw.sheets || [])
      .map((s) => s.properties?.title)
      .filter((t): t is string => Boolean(t)),
  };
}

export async function getGoogleSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const safeSheet = `'${sheetTitle.replace(/'/g, "''")}'!A1:J40`;
  const data = await workspaceFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(safeSheet)}`,
    accessToken
  );
  return data.values || [];
}

export async function appendGoogleSheetRow(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  values: string[]
): Promise<void> {
  const safeRange = `'${sheetTitle.replace(/'/g, "''")}'!A1`;
  await workspaceFetch<Record<string, unknown>>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(safeRange)}:append?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [values],
      }),
    }
  );
}

// ============================================================================
// CareerOS Pinned Workspace Library (Cloud SQL backend via Firebase ID token)
// ============================================================================
export interface PinnedWorkspaceItem {
  id: number;
  externalId: string;
  kind: 'drive' | 'doc' | 'slide' | 'sheet' | 'task';
  title: string;
  mimeType: string;
  webUrl: string;
  notes: string;
  createdAt?: string;
  updatedAt?: string;
}

export async function fetchPinnedWorkspaceItems(
  idToken: string
): Promise<PinnedWorkspaceItem[]> {
  const res = await fetch('/api/sql/workspace-items', {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Failed to load pinned items.');
  }
  return Array.isArray(data) ? (data as PinnedWorkspaceItem[]) : [];
}

export async function savePinnedWorkspaceItem(
  idToken: string,
  item: {
    externalId: string;
    kind: PinnedWorkspaceItem['kind'];
    title: string;
    mimeType?: string;
    webUrl?: string;
    notes?: string;
  }
): Promise<PinnedWorkspaceItem> {
  const res = await fetch('/api/sql/workspace-items', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(item),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Failed to pin item.');
  }
  return data as PinnedWorkspaceItem;
}

export async function deletePinnedWorkspaceItem(
  idToken: string,
  id: number
): Promise<void> {
  const res = await fetch(`/api/sql/workspace-items/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Failed to remove pinned item.');
  }
}

