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
