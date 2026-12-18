import React, { useEffect, useMemo, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Archive,
  BookOpen,
  Check,
  ClipboardList,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  HardDrive,
  Info,
  ListTodo,
  LogOut,
  Mail,
  Megaphone,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Send,
  StickyNote,
  Trash2,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  clearCachedAccessToken,
  db,
  ensureUserAccountDoc,
  getAccessToken,
  googleSignIn,
  googleSignOut,
  handleFirestoreError,
  initAuth,
  OperationType,
  sanitizeDocumentId,
  sanitizeText,
} from '../firebase';
import type { ResourceType } from '../types';
import {
  type ClassroomAnnouncement,
  type ClassroomCourse,
  type ClassroomCourseWork,
  type ClassroomMaterial,
  createGoogleContact,
  createMeetSpace,
  deleteGoogleContact,
  fetchClassroomAnnouncements,
  fetchClassroomCourses,
  fetchClassroomCourseWork,
  fetchClassroomMaterials,
  fetchGoogleContacts,
  fetchMyGoogleProfile,
  type GooglePerson,
  type MeetAccessType,
  postClassroomAnnouncement,
  searchGoogleContacts,
  updateMeetSpaceAccess,
  WorkspaceAuthError,
} from '../workspaceApi';
import { ConfirmActionModal, type ConfirmActionState } from './ConfirmActionModal';
import { GoogleSignInButton } from './GoogleSignInButton';
import { type CommsTab, WorkspaceCommsView } from './WorkspaceCommsView';
import { type DocsSuiteTab, WorkspaceDocsSuiteView } from './WorkspaceDocsSuiteView';

type WorkspaceTab =
  | 'gmail'
  | 'chat'
  | 'forms'
  | 'meet'
  | 'contacts'
  | 'classroom'
  | 'drive'
  | 'tasks'
  | 'docs'
  | 'slides'
  | 'sheets'
  | 'notes';
type WorkspaceGroupId = 'comms' | 'people' | 'files' | 'notes';

const WORKSPACE_GROUPS: Array<{
  id: WorkspaceGroupId;
  label: string;
  tabs: WorkspaceTab[];
}> = [
  { id: 'comms', label: 'Comms', tabs: ['gmail', 'chat', 'forms'] },
  { id: 'people', label: 'Meetings & People', tabs: ['meet', 'contacts', 'classroom'] },
  { id: 'files', label: 'Files & Docs', tabs: ['drive', 'docs', 'slides', 'sheets', 'tasks'] },
  { id: 'notes', label: 'Notes', tabs: ['notes'] },
];

function getGroupForTab(t: WorkspaceTab): WorkspaceGroupId {
  return WORKSPACE_GROUPS.find((g) => g.tabs.includes(t))?.id ?? 'comms';
}

type NoteCategory = 'Career' | 'Interview' | 'Learning' | 'Meeting' | 'General';
type ContactRelationship = 'Mentor' | 'Recruiter' | 'Peer' | 'Instructor' | 'Other';

interface CareerNoteDoc {
  id: string;
  ownerId: string;
  title: string;
  content: string;
  category: NoteCategory;
  pinned: boolean;
  tags?: string[];
}

interface MeetSessionDoc {
  id: string;
  ownerId: string;
  title: string;
  spaceName: string;
  meetingUri: string;
  meetingCode: string;
  accessType: MeetAccessType;
  status: 'active' | 'archived';
}

interface MentorContactDoc {
  id: string;
  ownerId: string;
  resourceName: string;
  displayName: string;
  email?: string;
  phone?: string;
  organization?: string;
  relationship: ContactRelationship;
  notes?: string;
}

interface SyncedCourseDoc {
  id: string;
  ownerId: string;
  courseId: string;
  name: string;
  section?: string;
  courseState: ClassroomCourse['courseState'];
  alternateLink?: string;
  importedCount?: number;
}

interface WorkspaceViewProps {
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string) => void;
}

const NOTE_CATEGORIES: NoteCategory[] = ['Career', 'Interview', 'Learning', 'Meeting', 'General'];
const RELATIONSHIPS: ContactRelationship[] = ['Mentor', 'Recruiter', 'Peer', 'Instructor', 'Other'];
const MEET_ACCESS_LABELS: Record<MeetAccessType, string> = {
  OPEN: 'Open (Anyone with link)',
  TRUSTED: 'Trusted (Organization & invited)',
  RESTRICTED: 'Restricted (Knock to join)',
};

export function WorkspaceView({ onQuickAdd, onNotify }: WorkspaceViewProps) {
  const [tab, setTab] = useState<WorkspaceTab>('gmail');
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [statusError, setStatusError] = useState<string>('');
  const [confirmAction, setConfirmAction] = useState<ConfirmActionState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Firestore real-time collections
  const [notes, setNotes] = useState<CareerNoteDoc[]>([]);
  const [meetings, setMeetings] = useState<MeetSessionDoc[]>([]);
  const [savedContacts, setSavedContacts] = useState<MentorContactDoc[]>([]);
  const [syncedCourses, setSyncedCourses] = useState<SyncedCourseDoc[]>([]);

  // Google Meet state
  const [meetTitle, setMeetTitle] = useState('');
  const [meetAccess, setMeetAccess] = useState<MeetAccessType>('TRUSTED');
  const [meetBusy, setMeetBusy] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Google Contacts / People state
  const [myGoogleProfile, setMyGoogleProfile] = useState<GooglePerson | null>(null);
  const [googleContacts, setGoogleContacts] = useState<GooglePerson[]>([]);
  const [contactsLoading, setContactsLoading] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [newContactFirst, setNewContactFirst] = useState('');
  const [newContactLast, setNewContactLast] = useState('');
  const [newContactEmail, setNewContactEmail] = useState('');
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactOrg, setNewContactOrg] = useState('');
  const [editingMentorId, setEditingMentorId] = useState<string | null>(null);
  const [mentorRelationship, setMentorRelationship] = useState<ContactRelationship>('Mentor');
  const [mentorNotes, setMentorNotes] = useState('');

  // Google Classroom state
  const [courses, setCourses] = useState<ClassroomCourse[]>([]);
  const [coursesLoading, setCoursesLoading] = useState(false);
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [courseWork, setCourseWork] = useState<ClassroomCourseWork[]>([]);
  const [materials, setMaterials] = useState<ClassroomMaterial[]>([]);
  const [announcements, setAnnouncements] = useState<ClassroomAnnouncement[]>([]);
  const [courseDetailLoading, setCourseDetailLoading] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState('');

  // Cloud Notes state
  const [noteTitle, setNoteTitle] = useState('');
  const [noteCategory, setNoteCategory] = useState<NoteCategory>('Career');
  const [noteContent, setNoteContent] = useState('');
  const [noteTagsInput, setNoteTagsInput] = useState('');
  const [notePinned, setNotePinned] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteBusy, setNoteBusy] = useState(false);

  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setFirebaseUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
        setStatusError('');
      },
      (user) => {
        setFirebaseUser(user);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  // Attach Firestore listeners only when authenticated
  useEffect(() => {
    if (!firebaseUser) {
      setNotes([]);
      setMeetings([]);
      setSavedContacts([]);
      setSyncedCourses([]);
      return;
    }

    const uid = firebaseUser.uid;
    void ensureUserAccountDoc(firebaseUser).catch(() => {
      // Handled inside ensureUserAccountDoc
    });

    const notesPath = `users/${uid}/notes`;
    const unsubNotes = onSnapshot(
      query(collection(db, notesPath), orderBy('updatedAt', 'desc')),
      (snap) => {
        setNotes(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CareerNoteDoc, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, notesPath);
      }
    );

    const meetingsPath = `users/${uid}/meetings`;
    const unsubMeetings = onSnapshot(
      query(collection(db, meetingsPath), orderBy('createdAt', 'desc')),
      (snap) => {
        setMeetings(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MeetSessionDoc, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, meetingsPath);
      }
    );

    const contactsPath = `users/${uid}/savedContacts`;
    const unsubContacts = onSnapshot(
      query(collection(db, contactsPath), orderBy('updatedAt', 'desc')),
      (snap) => {
        setSavedContacts(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<MentorContactDoc, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, contactsPath);
      }
    );

    const classroomPath = `users/${uid}/classroomSync`;
    const unsubClassroom = onSnapshot(
      query(collection(db, classroomPath), orderBy('updatedAt', 'desc')),
      (snap) => {
        setSyncedCourses(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<SyncedCourseDoc, 'id'>),
          }))
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, classroomPath);
      }
    );

    return () => {
      unsubNotes();
      unsubMeetings();
      unsubContacts();
      unsubClassroom();
    };
  }, [firebaseUser]);

  // Auto-load Google Contacts & Classroom courses when an in-memory access token becomes available
  useEffect(() => {
    if (!accessToken) return;
    void loadContactsData(accessToken);
    void loadClassroomCourses(accessToken);
  }, [accessToken]);

  async function requireToken(): Promise<string | null> {
    const token = (await getAccessToken()) || accessToken;
    if (!token) {
      setNeedsAuth(true);
      setStatusError('Sign in with Google to authorize Google Meet, Contacts, and Classroom.');
      return null;
    }
    return token;
  }

  function handleWorkspaceApiError(err: unknown) {
    if (err instanceof WorkspaceAuthError) {
      clearCachedAccessToken();
      setAccessToken(null);
      setNeedsAuth(true);
      setStatusError(err.message);
      return;
    }
    setStatusError(err instanceof Error ? err.message : 'Google Workspace request failed.');
  }

  async function handleGoogleLogin() {
    setIsLoggingIn(true);
    setStatusError('');
    try {
      const res = await googleSignIn();
      if (res) {
        setFirebaseUser(res.user);
        setAccessToken(res.accessToken);
        setNeedsAuth(false);
        onNotify('Google Workspace connected.');
      }
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Could not complete Google Sign-In.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  }

  async function handleGoogleDisconnect() {
    await googleSignOut();
    setFirebaseUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setMyGoogleProfile(null);
    setGoogleContacts([]);
    setCourses([]);
    setCourseWork([]);
    setMaterials([]);
    setAnnouncements([]);
    onNotify('Signed out of Google Workspace.');
  }

  // --------------------------------------------------------------------------
  // Google Meet handlers
  // --------------------------------------------------------------------------
  async function handleCreateMeetSpace(e: React.FormEvent) {
    e.preventDefault();
    const token = await requireToken();
    if (!token || !firebaseUser) return;

    setMeetBusy(true);
    setStatusError('');
    try {
      await ensureUserAccountDoc(firebaseUser);
      const space = await createMeetSpace(token, meetAccess);
      const code =
        space.meetingCode ||
        space.meetingUri.split('/').pop() ||
        space.name.replace('spaces/', '');
      const colPath = `users/${firebaseUser.uid}/meetings`;
      try {
        await addDoc(collection(db, colPath), {
          ownerId: firebaseUser.uid,
          title: sanitizeText(
            meetTitle,
            BLUEPRINT_LIMITS.meetTitleMax,
            `CareerOS Session (${code})`
          ),
          spaceName: sanitizeText(space.name, BLUEPRINT_LIMITS.meetSpaceNameMax, `spaces/${code}`),
          meetingUri: sanitizeText(space.meetingUri, BLUEPRINT_LIMITS.meetUriMax),
          meetingCode: sanitizeText(code, BLUEPRINT_LIMITS.meetCodeMax),
          accessType: space.config?.accessType || meetAccess,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, colPath);
      }
      setMeetTitle('');
      onNotify('Google Meet room created and saved.');
    } catch (err) {
      handleWorkspaceApiError(err);
    } finally {
      setMeetBusy(false);
    }
  }

  function requestChangeMeetAccess(session: MeetSessionDoc, nextAccess: MeetAccessType) {
    if (session.accessType === nextAccess || session.status === 'archived') return;
    setConfirmAction({
      title: 'Update Google Meet access setting?',
      description: `This updates the live Google Meet space "${session.title}" from ${session.accessType} to ${nextAccess}.`,
      items: [`${session.title} (${session.meetingCode})`],
      confirmLabel: 'Update Access',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token || !firebaseUser) return;
        setConfirmBusy(true);
        try {
          await updateMeetSpaceAccess(token, session.spaceName, nextAccess);
          const docPath = `users/${firebaseUser.uid}/meetings/${session.id}`;
          try {
            await updateDoc(doc(db, docPath), {
              accessType: nextAccess,
              updatedAt: serverTimestamp(),
            });
          } catch (fsErr) {
            handleFirestoreError(fsErr, OperationType.UPDATE, docPath);
          }
          onNotify(`Meet access changed to ${nextAccess}.`);
          setConfirmAction(null);
        } catch (err) {
          handleWorkspaceApiError(err);
          setConfirmAction(null);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestArchiveMeet(session: MeetSessionDoc) {
    setConfirmAction({
      title: 'Archive Meet session?',
      description:
        'Archiving marks this Meet session record as read-only in your cloud history.',
      items: [session.title],
      confirmLabel: 'Archive Session',
      onConfirm: async () => {
        if (!firebaseUser) return;
        setConfirmBusy(true);
        const docPath = `users/${firebaseUser.uid}/meetings/${session.id}`;
        try {
          await updateDoc(doc(db, docPath), {
            status: 'archived',
            updatedAt: serverTimestamp(),
          });
          onNotify('Meeting session archived.');
          setConfirmAction(null);
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, docPath);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestDeleteMeet(session: MeetSessionDoc) {
    setConfirmAction({
      title: 'Remove saved Meet session?',
      description: 'This removes the saved Meet record from your CareerOS Firestore history.',
      items: [session.title],
      confirmLabel: 'Remove Record',
      destructive: true,
      onConfirm: async () => {
        if (!firebaseUser) return;
        setConfirmBusy(true);
        const docPath = `users/${firebaseUser.uid}/meetings/${session.id}`;
        try {
          await deleteDoc(doc(db, docPath));
          onNotify('Meeting session removed.');
          setConfirmAction(null);
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, docPath);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Contacts (People API) handlers
  // --------------------------------------------------------------------------
  async function loadContactsData(tokenOverride?: string) {
    const token = tokenOverride || (await requireToken());
    if (!token) return;
    setContactsLoading(true);
    setStatusError('');
    try {
      const [me, connections] = await Promise.all([
        fetchMyGoogleProfile(token),
        fetchGoogleContacts(token),
      ]);
      setMyGoogleProfile(me);
      setGoogleContacts(connections);
    } catch (err) {
      handleWorkspaceApiError(err);
    } finally {
      setContactsLoading(false);
    }
  }

  async function handleSearchContacts(e: React.FormEvent) {
    e.preventDefault();
    const token = await requireToken();
    if (!token) return;
    setContactsLoading(true);
    setStatusError('');
    try {
      if (!contactSearch.trim()) {
        const connections = await fetchGoogleContacts(token);
        setGoogleContacts(connections);
      } else {
        const results = await searchGoogleContacts(token, contactSearch.trim());
        setGoogleContacts(results);
      }
    } catch (err) {
      handleWorkspaceApiError(err);
    } finally {
      setContactsLoading(false);
    }
  }

  function requestCreateGoogleContact(e: React.FormEvent) {
    e.preventDefault();
    if (!newContactFirst.trim()) return;
    const fullName = `${newContactFirst.trim()} ${newContactLast.trim()}`.trim();
    setConfirmAction({
      title: 'Add contact to Google Contacts?',
      description:
        'This will create a new contact entry directly in your Google Contacts account.',
      items: [
        fullName,
        ...(newContactEmail.trim() ? [`Email: ${newContactEmail.trim()}`] : []),
        ...(newContactOrg.trim() ? [`Organization: ${newContactOrg.trim()}`] : []),
      ],
      confirmLabel: 'Create in Google Contacts',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        setConfirmBusy(true);
        try {
          await createGoogleContact(token, {
            givenName: newContactFirst.trim(),
            familyName: newContactLast.trim(),
            email: newContactEmail.trim(),
            phone: newContactPhone.trim(),
            organization: newContactOrg.trim(),
          });
          setNewContactFirst('');
          setNewContactLast('');
          setNewContactEmail('');
          setNewContactPhone('');
          setNewContactOrg('');
          setConfirmAction(null);
          onNotify(`Created ${fullName} in Google Contacts.`);
          await loadContactsData(token);
        } catch (err) {
          handleWorkspaceApiError(err);
          setConfirmAction(null);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestDeleteGoogleContact(person: GooglePerson) {
    const name = person.names?.[0]?.displayName || person.emailAddresses?.[0]?.value || 'Contact';
    setConfirmAction({
      title: 'Permanently delete Google Contact?',
      description:
        'This permanently deletes this contact from your Google Contacts account and cannot be undone.',
      items: [`${name} (${person.resourceName})`],
      confirmLabel: 'Delete Contact',
      destructive: true,
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        setConfirmBusy(true);
        try {
          await deleteGoogleContact(token, person.resourceName);
          setGoogleContacts((prev) =>
            prev.filter((c) => c.resourceName !== person.resourceName)
          );
          setConfirmAction(null);
          onNotify(`Deleted ${name} from Google Contacts.`);
        } catch (err) {
          handleWorkspaceApiError(err);
          setConfirmAction(null);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  async function handleSaveContactToFirestore(person: GooglePerson) {
    if (!firebaseUser) return;
    await ensureUserAccountDoc(firebaseUser);
    const contactId = sanitizeDocumentId(person.resourceName.replace('people/', 'person_'));
    const displayName = sanitizeText(
      person.names?.[0]?.displayName || person.emailAddresses?.[0]?.value,
      BLUEPRINT_LIMITS.contactDisplayNameMax,
      'Saved Contact'
    );
    const email = person.emailAddresses?.[0]?.value
      ? sanitizeText(person.emailAddresses[0].value, BLUEPRINT_LIMITS.emailMax)
      : '';
    const phone = person.phoneNumbers?.[0]?.value
      ? sanitizeText(person.phoneNumbers[0].value, BLUEPRINT_LIMITS.contactPhoneMax)
      : '';
    const org = person.organizations?.[0]?.name
      ? sanitizeText(person.organizations[0].name, BLUEPRINT_LIMITS.contactOrgMax)
      : '';

    const docPath = `users/${firebaseUser.uid}/savedContacts/${contactId}`;
    const existing = savedContacts.find((c) => c.id === contactId);
    try {
      const payload: Record<string, unknown> = {
        ownerId: firebaseUser.uid,
        resourceName: sanitizeText(
          person.resourceName,
          BLUEPRINT_LIMITS.contactResourceNameMax
        ),
        displayName,
        relationship: existing?.relationship || 'Mentor',
        updatedAt: serverTimestamp(),
      };
      if (email) payload.email = email;
      if (phone) payload.phone = phone;
      if (org) payload.organization = org;
      if (existing?.notes) payload.notes = existing.notes;
      if (!existing) {
        payload.createdAt = serverTimestamp();
      }
      await setDoc(doc(db, docPath), payload, { merge: true });
      onNotify(`${displayName} saved to your CareerOS network.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, docPath);
    }
  }

  function requestUpdateMentorContact(mentor: MentorContactDoc) {
    setConfirmAction({
      title: 'Update saved career contact?',
      description: `Update relationship and notes for ${mentor.displayName} in your CareerOS network.`,
      items: [`${mentor.displayName} → ${mentorRelationship}`],
      confirmLabel: 'Save Changes',
      onConfirm: async () => {
        if (!firebaseUser) return;
        setConfirmBusy(true);
        const docPath = `users/${firebaseUser.uid}/savedContacts/${mentor.id}`;
        try {
          await updateDoc(doc(db, docPath), {
            relationship: mentorRelationship,
            notes: sanitizeText(mentorNotes, BLUEPRINT_LIMITS.contactNotesMax),
            updatedAt: serverTimestamp(),
          });
          setEditingMentorId(null);
          setConfirmAction(null);
          onNotify('Saved contact updated.');
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, docPath);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestDeleteSavedMentor(mentor: MentorContactDoc) {
    setConfirmAction({
      title: 'Remove contact from CareerOS network?',
      description:
        'This only removes the saved entry from CareerOS cloud storage (your Google Contacts remain untouched).',
      items: [mentor.displayName],
      confirmLabel: 'Remove',
      destructive: true,
      onConfirm: async () => {
        if (!firebaseUser) return;
        setConfirmBusy(true);
        const docPath = `users/${firebaseUser.uid}/savedContacts/${mentor.id}`;
        try {
          await deleteDoc(doc(db, docPath));
          setConfirmAction(null);
          onNotify('Removed from saved career network.');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, docPath);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Classroom handlers
  // --------------------------------------------------------------------------
  async function loadClassroomCourses(tokenOverride?: string) {
    const token = tokenOverride || (await requireToken());
    if (!token) return;
    setCoursesLoading(true);
    setStatusError('');
    try {
      const list = await fetchClassroomCourses(token);
      setCourses(list);
      if (list.length > 0 && !selectedCourseId) {
        void handleSelectCourse(list[0], token);
      }
    } catch (err) {
      handleWorkspaceApiError(err);
    } finally {
      setCoursesLoading(false);
    }
  }

  async function handleSelectCourse(course: ClassroomCourse, tokenOverride?: string) {
    setSelectedCourseId(course.id);
    const token = tokenOverride || (await requireToken());
    if (!token) return;
    setCourseDetailLoading(true);
    try {
      const [cw, mat, ann] = await Promise.all([
        fetchClassroomCourseWork(token, course.id).catch(() => [] as ClassroomCourseWork[]),
        fetchClassroomMaterials(token, course.id).catch(() => [] as ClassroomMaterial[]),
        fetchClassroomAnnouncements(token, course.id).catch(() => [] as ClassroomAnnouncement[]),
      ]);
      setCourseWork(cw);
      setMaterials(mat);
      setAnnouncements(ann);

      if (firebaseUser) {
        await ensureUserAccountDoc(firebaseUser);
        const cleanCourseId = sanitizeDocumentId(course.id);
        const docPath = `users/${firebaseUser.uid}/classroomSync/${cleanCourseId}`;
        const existing = syncedCourses.find((c) => c.courseId === cleanCourseId);
        try {
          const payload: Record<string, unknown> = {
            ownerId: firebaseUser.uid,
            courseId: cleanCourseId,
            name: sanitizeText(course.name, BLUEPRINT_LIMITS.courseNameMax, 'Classroom Course'),
            courseState: course.courseState,
            importedCount: existing?.importedCount ?? 0,
            updatedAt: serverTimestamp(),
          };
          if (course.section) {
            payload.section = sanitizeText(course.section, BLUEPRINT_LIMITS.courseSectionMax);
          }
          if (course.alternateLink) {
            payload.alternateLink = sanitizeText(
              course.alternateLink,
              BLUEPRINT_LIMITS.courseLinkMax
            );
          }
          if (!existing) {
            payload.createdAt = serverTimestamp();
          }
          await setDoc(doc(db, docPath), payload, { merge: true });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.WRITE, docPath);
        }
      }
    } catch (err) {
      handleWorkspaceApiError(err);
    } finally {
      setCourseDetailLoading(false);
    }
  }

  async function handleImportAssignmentToRoadmap(work: ClassroomCourseWork) {
    const due = work.dueDate?.year
      ? `${work.dueDate.year}-${String(work.dueDate.month || 1).padStart(2, '0')}-${String(
          work.dueDate.day || 1
        ).padStart(2, '0')}`
      : '';
    await onQuickAdd('tasks', {
      title: work.title,
      category: 'Learning',
      due_date: due,
      status: 'Pending',
    });

    if (firebaseUser) {
      const cleanCourseId = sanitizeDocumentId(work.courseId);
      const docPath = `users/${firebaseUser.uid}/classroomSync/${cleanCourseId}`;
      const existing = syncedCourses.find((c) => c.courseId === cleanCourseId);
      if (existing) {
        try {
          await updateDoc(doc(db, docPath), {
            importedCount: increment(1),
            updatedAt: serverTimestamp(),
          });
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, docPath);
        }
      }
    }
  }

  function requestPostAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const text = announcementDraft.trim();
    const course = courses.find((c) => c.id === selectedCourseId);
    if (!text || !course) return;

    setConfirmAction({
      title: 'Publish Google Classroom announcement?',
      description: `This will post an announcement to "${course.name}" visible to course participants.`,
      items: [text.length > 120 ? `${text.slice(0, 120)}…` : text],
      confirmLabel: 'Publish Announcement',
      onConfirm: async () => {
        const token = await requireToken();
        if (!token) return;
        setConfirmBusy(true);
        try {
          const created = await postClassroomAnnouncement(token, course.id, text);
          setAnnouncements((prev) => [created, ...prev]);
          setAnnouncementDraft('');
          setConfirmAction(null);
          onNotify('Announcement posted to Google Classroom.');
        } catch (err) {
          handleWorkspaceApiError(err);
          setConfirmAction(null);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Cloud Notes (Firestore) handlers
  // --------------------------------------------------------------------------
  async function handleSaveNote(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser || !noteTitle.trim()) return;
    setNoteBusy(true);
    try {
      await ensureUserAccountDoc(firebaseUser);
      const parsedTags = noteTagsInput
        .split(',')
        .map((t) => sanitizeText(t, BLUEPRINT_LIMITS.noteTagMaxLength))
        .filter(Boolean)
        .slice(0, BLUEPRINT_LIMITS.noteTagsMaxCount);

      const cleanTitle = sanitizeText(noteTitle, BLUEPRINT_LIMITS.noteTitleMax, 'Untitled Note');
      const cleanContent = sanitizeText(noteContent, BLUEPRINT_LIMITS.noteContentMax);

      if (editingNoteId) {
        const docPath = `users/${firebaseUser.uid}/notes/${editingNoteId}`;
        try {
          await updateDoc(doc(db, docPath), {
            title: cleanTitle,
            content: cleanContent,
            category: noteCategory,
            pinned: notePinned,
            tags: parsedTags,
            updatedAt: serverTimestamp(),
          });
          onNotify('Cloud note updated.');
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.UPDATE, docPath);
        }
      } else {
        const colPath = `users/${firebaseUser.uid}/notes`;
        try {
          await addDoc(collection(db, colPath), {
            ownerId: firebaseUser.uid,
            title: cleanTitle,
            content: cleanContent,
            category: noteCategory,
            pinned: notePinned,
            tags: parsedTags,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          onNotify('Saved to Firestore Cloud Notes.');
        } catch (fsErr) {
          handleFirestoreError(fsErr, OperationType.CREATE, colPath);
        }
      }

      setNoteTitle('');
      setNoteContent('');
      setNoteCategory('Career');
      setNoteTagsInput('');
      setNotePinned(false);
      setEditingNoteId(null);
    } finally {
      setNoteBusy(false);
    }
  }

  async function handleToggleNotePin(note: CareerNoteDoc) {
    if (!firebaseUser) return;
    const docPath = `users/${firebaseUser.uid}/notes/${note.id}`;
    try {
      await updateDoc(doc(db, docPath), {
        pinned: !note.pinned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, docPath);
    }
  }

  function requestDeleteNote(note: CareerNoteDoc) {
    setConfirmAction({
      title: 'Delete cloud note?',
      description: 'This permanently deletes the note from your Firebase Firestore workspace.',
      items: [note.title],
      confirmLabel: 'Delete Note',
      destructive: true,
      onConfirm: async () => {
        if (!firebaseUser) return;
        setConfirmBusy(true);
        const docPath = `users/${firebaseUser.uid}/notes/${note.id}`;
        try {
          await deleteDoc(doc(db, docPath));
          if (editingNoteId === note.id) {
            setEditingNoteId(null);
            setNoteTitle('');
            setNoteContent('');
            setNoteTagsInput('');
          }
          setConfirmAction(null);
          onNotify('Note deleted.');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, docPath);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  const sortedNotes = useMemo(() => {
    return [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [notes]);

  const selectedCourse = courses.find((c) => c.id === selectedCourseId) || null;

  const activeGroup = useMemo(
    () => WORKSPACE_GROUPS.find((g) => g.id === getGroupForTab(tab)) ?? WORKSPACE_GROUPS[0],
    [tab]
  );

  const tabMeta: Record<
    WorkspaceTab,
    { label: string; icon: React.ComponentType<{ size?: number }>; count?: number }
  > = {
    gmail: { label: 'Gmail', icon: Mail },
    chat: { label: 'Chat', icon: MessageSquare },
    forms: { label: 'Forms', icon: ClipboardList },
    meet: { label: 'Meet', icon: Video, count: meetings.length },
    contacts: { label: 'Contacts', icon: Users, count: savedContacts.length },
    classroom: { label: 'Classroom', icon: GraduationCap, count: courses.length },
    drive: { label: 'Drive', icon: HardDrive },
    docs: { label: 'Docs', icon: FileText },
    slides: { label: 'Slides', icon: Presentation },
    sheets: { label: 'Sheets', icon: FileSpreadsheet },
    tasks: { label: 'Tasks', icon: ListTodo },
    notes: { label: 'Keep / Notes', icon: StickyNote, count: notes.length },
  };

  return (
    <div className="space-y-5">
      {/* Compact Connection Status Bar */}
      <section className="rounded-lg border border-outline bg-surface px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-block h-2 w-2 rounded-full shrink-0 ${
              !needsAuth && firebaseUser
                ? 'bg-status-ok'
                : firebaseUser
                ? 'bg-status-warn'
                : 'bg-ink-muted'
            }`}
          />
          <span className="font-semibold text-ink">
            {!needsAuth && firebaseUser
              ? firebaseUser.email || firebaseUser.displayName
              : firebaseUser
              ? 'Google authorization needed'
              : 'Not connected to Google'}
          </span>
          <span className="text-ink-muted hidden md:inline">
            {!needsAuth && firebaseUser
              ? '· Workspace & cloud sync active'
              : '· Connect to unlock Gmail, Chat, Forms, Meet, Drive & Docs'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {needsAuth || !firebaseUser ? (
            <GoogleSignInButton
              onClick={handleGoogleLogin}
              disabled={isLoggingIn}
              label={
                isLoggingIn
                  ? 'Connecting...'
                  : firebaseUser
                  ? 'Reconnect Google'
                  : 'Sign in with Google'
              }
            />
          ) : (
            <button
              type="button"
              onClick={handleGoogleDisconnect}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-outline bg-transparent text-ink-secondary hover:text-ink hover:bg-surface-low transition-colors cursor-pointer"
            >
              <LogOut size={13} />
              Sign out
            </button>
          )}
        </div>
      </section>

      {statusError && (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger-bg px-4 py-2.5 text-xs font-medium text-status-danger flex items-center justify-between gap-3"
        >
          <span>{statusError}</span>
          <button
            type="button"
            onClick={() => setStatusError('')}
            className="underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Minimal Two-Tier Grouped Navigation */}
      <nav aria-label="Google Workspace services" className="space-y-2.5">
        <div className="flex items-center gap-1 border-b border-outline overflow-x-auto">
          {WORKSPACE_GROUPS.map((group) => {
            const isGroupActive = group.id === activeGroup.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => {
                  if (!isGroupActive) setTab(group.tabs[0]);
                }}
                className={`px-3.5 py-2 text-xs font-semibold border-b-2 -mb-px transition-colors whitespace-nowrap cursor-pointer ${
                  isGroupActive
                    ? 'border-ocean text-ink'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {group.label}
              </button>
            );
          })}
        </div>

        {activeGroup.tabs.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {activeGroup.tabs.map((tabId) => {
              const { label, icon: Icon, count } = tabMeta[tabId];
              const active = tab === tabId;
              return (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setTab(tabId)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-surface-muted text-ink font-semibold'
                      : 'text-ink-secondary hover:bg-surface-low hover:text-ink'
                  }`}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                  {typeof count === 'number' && count > 0 && (
                    <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </nav>

      {/* ================================================================== */}
      {/* TAB 1: GOOGLE MEET                                                 */}
      {/* ================================================================== */}
      {tab === 'meet' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateMeetSpace}
            className="lg:col-span-5 rounded-lg border border-outline bg-surface p-5 space-y-4 h-fit"
          >
            <div>
              <h3 className="font-display text-base font-bold text-ink">
                Create Google Meet Space
              </h3>
              <p className="text-xs text-ink-secondary mt-0.5">
                Spin up an instant room for mock interviews, mentor check-ins, or study sessions.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-secondary">
                Session label
              </label>
              <input
                type="text"
                value={meetTitle}
                onChange={(e) => setMeetTitle(e.target.value)}
                maxLength={BLUEPRINT_LIMITS.meetTitleMax}
                placeholder="e.g., System Design Mock Interview"
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:border-ocean"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-secondary">
                Room access policy
              </label>
              <select
                value={meetAccess}
                onChange={(e) => setMeetAccess(e.target.value as MeetAccessType)}
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:border-ocean"
              >
                {(['OPEN', 'TRUSTED', 'RESTRICTED'] as MeetAccessType[]).map((mode) => (
                  <option key={mode} value={mode}>
                    {MEET_ACCESS_LABELS[mode]}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={meetBusy || needsAuth || !firebaseUser}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors cursor-pointer disabled:opacity-50"
            >
              <Video size={15} />
              {meetBusy ? 'Creating Meet Space...' : 'Create Meet Room'}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-lg border border-outline bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-ink">
                  Saved Meet Spaces
                </h3>
                <p className="text-xs text-ink-secondary">
                  Persisted in Firebase Firestore (`users/{'{uid}'}/meetings`).
                </p>
              </div>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {meetings.length} total
              </span>
            </div>

            {!firebaseUser ? (
              <div className="rounded-md border border-dashed border-outline p-6 text-center space-y-3">
                <p className="text-sm text-ink-secondary">
                  Sign in with Google to create and view your Google Meet spaces.
                </p>
                <GoogleSignInButton onClick={handleGoogleLogin} disabled={isLoggingIn} />
              </div>
            ) : meetings.length === 0 ? (
              <div className="rounded-md border border-dashed border-outline p-6 text-center text-sm text-ink-secondary">
                No Google Meet rooms saved yet. Create one on the left to generate a live Meet link.
              </div>
            ) : (
              <div className="divide-y divide-divider">
                {meetings.map((session) => {
                  const archived = session.status === 'archived';
                  return (
                    <div
                      key={session.id}
                      className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-ink truncate">
                            {session.title}
                          </p>
                          {archived && (
                            <span className="text-[11px] font-mono text-ink-muted">
                              (Archived)
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs text-ink-muted truncate">
                          {session.meetingUri}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <select
                          aria-label={`Access setting for ${session.title}`}
                          disabled={archived || needsAuth}
                          value={session.accessType}
                          onChange={(e) =>
                            requestChangeMeetAccess(session, e.target.value as MeetAccessType)
                          }
                          className="px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink disabled:opacity-50"
                        >
                          <option value="OPEN">OPEN</option>
                          <option value="TRUSTED">TRUSTED</option>
                          <option value="RESTRICTED">RESTRICTED</option>
                        </select>

                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(session.meetingUri);
                            setCopiedId(session.id);
                            window.setTimeout(() => setCopiedId(null), 2000);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                        >
                          {copiedId === session.id ? <Check size={13} /> : <Copy size={13} />}
                          {copiedId === session.id ? 'Copied' : 'Copy'}
                        </button>

                        <a
                          href={session.meetingUri}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast"
                        >
                          Join
                          <ExternalLink size={12} />
                        </a>

                        {!archived && (
                          <button
                            type="button"
                            onClick={() => requestArchiveMeet(session)}
                            title="Archive session"
                            className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Archive size={14} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => requestDeleteMeet(session)}
                          title="Delete saved session"
                          className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-status-danger cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 2: CONTACTS (PEOPLE API) & SAVED CAREER NETWORK                */}
      {/* ================================================================== */}
      {tab === 'contacts' && (
        <div className="space-y-6">
          {myGoogleProfile && (
            <div className="rounded-lg border border-outline bg-surface-low px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-semibold text-ink">
                  Google Profile:{' '}
                  {myGoogleProfile.names?.[0]?.displayName || firebaseUser?.displayName}
                </span>
                {myGoogleProfile.emailAddresses?.[0]?.value && (
                  <span className="text-ink-secondary">
                    {myGoogleProfile.emailAddresses[0].value}
                  </span>
                )}
                {myGoogleProfile.organizations?.[0]?.name && (
                  <span className="text-ink-muted">
                    {myGoogleProfile.organizations[0].name}
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={contactsLoading || needsAuth}
                onClick={() => void loadContactsData()}
                className="inline-flex items-center gap-1.5 font-semibold text-electric-text hover:underline cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={contactsLoading ? 'animate-spin' : ''} />
                Sync Google Contacts
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Create Contact + Career Network */}
            <div className="lg:col-span-5 space-y-6">
              <form
                onSubmit={requestCreateGoogleContact}
                className="rounded-lg border border-outline bg-surface p-5 space-y-3.5"
              >
                <div className="flex items-center gap-2">
                  <UserPlus size={16} className="text-electric-text" />
                  <h3 className="font-display text-base font-bold text-ink">
                    Add to Google Contacts
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={newContactFirst}
                    onChange={(e) => setNewContactFirst(e.target.value)}
                    placeholder="First name *"
                    className="px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                  />
                  <input
                    type="text"
                    value={newContactLast}
                    onChange={(e) => setNewContactLast(e.target.value)}
                    placeholder="Last name"
                    className="px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                  />
                </div>
                <input
                  type="email"
                  value={newContactEmail}
                  onChange={(e) => setNewContactEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="tel"
                    value={newContactPhone}
                    onChange={(e) => setNewContactPhone(e.target.value)}
                    placeholder="Phone number"
                    className="px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                  />
                  <input
                    type="text"
                    value={newContactOrg}
                    onChange={(e) => setNewContactOrg(e.target.value)}
                    placeholder="Company / School"
                    className="px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                  />
                </div>
                <button
                  type="submit"
                  disabled={needsAuth || !newContactFirst.trim()}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} />
                  Create Contact
                </button>
              </form>

              <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
                <div>
                  <h3 className="font-display text-base font-bold text-ink">
                    Saved CareerOS Mentors & Peers
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Stored privately in Firestore with relationship notes.
                  </p>
                </div>

                {!firebaseUser ? (
                  <p className="text-xs text-ink-muted">Sign in to view saved mentors.</p>
                ) : savedContacts.length === 0 ? (
                  <p className="text-xs text-ink-secondary border border-dashed border-outline rounded-md p-4 text-center">
                    Save any contact from your Google Contacts list to track mentor notes here.
                  </p>
                ) : (
                  <div className="divide-y divide-divider">
                    {savedContacts.map((mentor) => {
                      const isEditing = editingMentorId === mentor.id;
                      return (
                        <div key={mentor.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink truncate">
                                {mentor.displayName}{' '}
                                <span className="font-mono text-[11px] font-normal text-electric-text">
                                  · {mentor.relationship}
                                </span>
                              </p>
                              <p className="text-xs text-ink-muted truncate">
                                {[mentor.organization, mentor.email, mentor.phone]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingMentorId(null);
                                  } else {
                                    setEditingMentorId(mentor.id);
                                    setMentorRelationship(mentor.relationship);
                                    setMentorNotes(mentor.notes || '');
                                  }
                                }}
                                className="p-1.5 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                                title="Edit notes"
                              >
                                <Pencil size={13} />
                              </button>
                              <button
                                type="button"
                                onClick={() => requestDeleteSavedMentor(mentor)}
                                className="p-1.5 rounded-md text-ink-muted hover:text-status-danger cursor-pointer"
                                title="Remove saved contact"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>

                          {mentor.notes && !isEditing && (
                            <p className="text-xs text-ink-secondary leading-relaxed">
                              {mentor.notes}
                            </p>
                          )}

                          {isEditing && (
                            <div className="space-y-2 pt-1">
                              <select
                                value={mentorRelationship}
                                onChange={(e) =>
                                  setMentorRelationship(e.target.value as ContactRelationship)
                                }
                                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
                              >
                                {RELATIONSHIPS.map((rel) => (
                                  <option key={rel} value={rel}>
                                    {rel}
                                  </option>
                                ))}
                              </select>
                              <textarea
                                rows={2}
                                value={mentorNotes}
                                maxLength={BLUEPRINT_LIMITS.contactNotesMax}
                                onChange={(e) => setMentorNotes(e.target.value)}
                                placeholder="Outreach or follow-up notes..."
                                className="w-full px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingMentorId(null)}
                                  className="px-2.5 py-1 text-xs rounded-md border border-outline text-ink-secondary cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => requestUpdateMentorContact(mentor)}
                                  className="px-3 py-1 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer"
                                >
                                  Update
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Live Google Contacts Directory */}
            <div className="lg:col-span-7 rounded-lg border border-outline bg-surface p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-ink">
                    Google Contacts Directory
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Search your Google Contacts via People API and pin mentors to CareerOS.
                  </p>
                </div>

                <form onSubmit={handleSearchContacts} className="flex items-center gap-2">
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                    />
                    <input
                      type="text"
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      placeholder="Search contacts..."
                      className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={needsAuth || contactsLoading}
                    className="px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink hover:bg-surface-muted cursor-pointer disabled:opacity-50"
                  >
                    Search
                  </button>
                </form>
              </div>

              {needsAuth ? (
                <div className="rounded-md border border-dashed border-outline p-6 text-center space-y-3">
                  <p className="text-sm text-ink-secondary">
                    Authorize Google Contacts to search, create, or sync contacts.
                  </p>
                  <GoogleSignInButton onClick={handleGoogleLogin} disabled={isLoggingIn} />
                </div>
              ) : contactsLoading ? (
                <div className="space-y-2.5">
                  {[0, 1, 2].map((idx) => (
                    <div
                      key={idx}
                      className="h-14 rounded-md bg-surface-muted animate-pulse"
                    />
                  ))}
                </div>
              ) : googleContacts.length === 0 ? (
                <div className="rounded-md border border-dashed border-outline p-6 text-center text-sm text-ink-secondary">
                  No contacts matched your search. Try refreshing or adding a new contact.
                </div>
              ) : (
                <div className="divide-y divide-divider max-h-[540px] overflow-y-auto pr-1">
                  {googleContacts.map((person) => {
                    const name =
                      person.names?.[0]?.displayName ||
                      person.emailAddresses?.[0]?.value ||
                      'Unnamed Contact';
                    const email = person.emailAddresses?.[0]?.value;
                    const phone = person.phoneNumbers?.[0]?.value;
                    const org = person.organizations?.[0]?.name;
                    const contactId = sanitizeDocumentId(
                      person.resourceName.replace('people/', 'person_')
                    );
                    const alreadySaved = savedContacts.some((c) => c.id === contactId);

                    return (
                      <div
                        key={person.resourceName}
                        className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink truncate">{name}</p>
                          <p className="text-xs text-ink-muted truncate">
                            {[org, email, phone].filter(Boolean).join(' · ') ||
                              person.resourceName}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleSaveContactToFirestore(person)}
                            className="px-2.5 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            {alreadySaved ? 'Synced' : 'Save Mentor'}
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteGoogleContact(person)}
                            title="Delete from Google Contacts"
                            className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-status-danger cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 3: GOOGLE CLASSROOM                                            */}
      {/* ================================================================== */}
      {tab === 'classroom' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 rounded-lg border border-outline bg-surface p-5 space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-bold text-ink">
                  Your Courses
                </h3>
                <p className="text-xs text-ink-secondary">
                  Select a course to inspect coursework and announcements.
                </p>
              </div>
              <button
                type="button"
                disabled={needsAuth || coursesLoading}
                onClick={() => void loadClassroomCourses()}
                className="p-1.5 rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                title="Refresh courses"
              >
                <RefreshCw size={14} className={coursesLoading ? 'animate-spin' : ''} />
              </button>
            </div>

            {needsAuth ? (
              <div className="rounded-md border border-dashed border-outline p-5 text-center space-y-3">
                <p className="text-xs text-ink-secondary">
                  Authorize Google Classroom to view your courses and coursework.
                </p>
                <GoogleSignInButton onClick={handleGoogleLogin} disabled={isLoggingIn} />
              </div>
            ) : coursesLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((idx) => (
                  <div key={idx} className="h-14 rounded-md bg-surface-muted animate-pulse" />
                ))}
              </div>
            ) : courses.length === 0 ? (
              <div className="rounded-md border border-dashed border-outline p-5 text-center text-xs text-ink-secondary">
                No Google Classroom courses found for this account.
              </div>
            ) : (
              <div className="space-y-2">
                {courses.map((course) => {
                  const active = course.id === selectedCourseId;
                  const synced = syncedCourses.find(
                    (s) => s.courseId === sanitizeDocumentId(course.id)
                  );
                  return (
                    <button
                      key={course.id}
                      type="button"
                      onClick={() => void handleSelectCourse(course)}
                      className={`w-full text-left p-3 rounded-md border transition-colors cursor-pointer ${
                        active
                          ? 'border-ocean bg-electric-soft/50'
                          : 'border-outline bg-canvas hover:bg-surface-low'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-ink truncate">
                          {course.name}
                        </p>
                        <span className="font-mono text-[10px] text-ink-muted shrink-0">
                          {course.courseState}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 mt-1 text-xs text-ink-secondary">
                        <span className="truncate">{course.section || 'General'}</span>
                        {synced && (synced.importedCount ?? 0) > 0 && (
                          <span className="font-mono text-[11px] text-electric-text tabular-nums shrink-0">
                            {synced.importedCount} imported
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-8 space-y-6">
            {!selectedCourse ? (
              <div className="rounded-lg border border-dashed border-outline bg-surface p-8 text-center text-sm text-ink-secondary">
                Select a Google Classroom course on the left to inspect assignments, reference materials, and stream announcements.
              </div>
            ) : (
              <>
                <div className="rounded-lg border border-outline bg-surface p-5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-lg font-bold text-ink">
                      {selectedCourse.name}
                    </h3>
                    <p className="text-xs text-ink-secondary">
                      {selectedCourse.section || 'Google Classroom'} · {selectedCourse.courseState}
                    </p>
                  </div>
                  {selectedCourse.alternateLink && (
                    <a
                      href={selectedCourse.alternateLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink hover:bg-surface-muted"
                    >
                      Open in Classroom
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>

                {courseDetailLoading ? (
                  <div className="h-44 rounded-lg bg-surface-muted animate-pulse" />
                ) : (
                  <div className="grid grid-cols-1 gap-6">
                    {/* Assignments (CourseWork) */}
                    <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <BookOpen size={16} className="text-electric-text" />
                          <h4 className="font-display text-base font-bold text-ink">
                            CourseWork & Assignments
                          </h4>
                        </div>
                        <span className="font-mono text-xs text-ink-muted tabular-nums">
                          {courseWork.length}
                        </span>
                      </div>

                      {courseWork.length === 0 ? (
                        <p className="text-xs text-ink-secondary">
                          No assignments returned for this course.
                        </p>
                      ) : (
                        <div className="divide-y divide-divider">
                          {courseWork.map((work) => {
                            const dueText = work.dueDate?.year
                              ? `Due ${work.dueDate.year}-${String(work.dueDate.month || 1).padStart(
                                  2,
                                  '0'
                                )}-${String(work.dueDate.day || 1).padStart(2, '0')}`
                              : 'No due date';
                            return (
                              <div
                                key={work.id}
                                className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              >
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-ink truncate">
                                    {work.title}
                                  </p>
                                  <p className="text-xs text-ink-muted truncate tabular-nums">
                                    {dueText} · {work.workType || 'ASSIGNMENT'}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => void handleImportAssignmentToRoadmap(work)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
                                  >
                                    <Plus size={13} />
                                    Import to Roadmap
                                  </button>
                                  {work.alternateLink && (
                                    <a
                                      href={work.alternateLink}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1.5 rounded-md border border-outline text-ink-secondary hover:text-ink"
                                      title="Open assignment"
                                    >
                                      <ExternalLink size={13} />
                                    </a>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* CourseWorkMaterials & Announcements */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
                        <div className="flex items-center gap-2">
                          <FileText size={16} className="text-electric-text" />
                          <h4 className="font-display text-base font-bold text-ink">
                            Reference Materials
                          </h4>
                        </div>
                        {materials.length === 0 ? (
                          <p className="text-xs text-ink-secondary">
                            No reference materials in this course.
                          </p>
                        ) : (
                          <div className="divide-y divide-divider">
                            {materials.map((mat) => (
                              <div
                                key={mat.id}
                                className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                              >
                                <p className="text-xs font-medium text-ink truncate">
                                  {mat.title}
                                </p>
                                {mat.alternateLink && (
                                  <a
                                    href={mat.alternateLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-electric-text hover:underline shrink-0"
                                  >
                                    <ExternalLink size={13} />
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
                        <div className="flex items-center gap-2">
                          <Megaphone size={16} className="text-electric-text" />
                          <h4 className="font-display text-base font-bold text-ink">
                            Stream Announcements
                          </h4>
                        </div>

                        <form onSubmit={requestPostAnnouncement} className="space-y-2">
                          <textarea
                            rows={2}
                            value={announcementDraft}
                            onChange={(e) => setAnnouncementDraft(e.target.value)}
                            placeholder="Share an announcement with this class..."
                            className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
                          />
                          <button
                            type="submit"
                            disabled={!announcementDraft.trim() || needsAuth}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
                          >
                            <Send size={12} />
                            Post Announcement
                          </button>
                        </form>

                        {announcements.length === 0 ? (
                          <p className="text-xs text-ink-secondary">No announcements yet.</p>
                        ) : (
                          <div className="divide-y divide-divider max-h-48 overflow-y-auto">
                            {announcements.map((ann) => (
                              <div key={ann.id} className="py-2.5 first:pt-0 last:pb-0">
                                <p className="text-xs text-ink leading-relaxed">
                                  {ann.text || 'Announcement'}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 4: FIRESTORE CLOUD NOTES (GOOGLE KEEP NOTICE)                  */}
      {/* ================================================================== */}
      {tab === 'notes' && (
        <div className="space-y-6">
          <div className="rounded-lg border border-outline bg-surface-low px-4 py-3 flex items-start gap-3 text-xs text-ink-secondary">
            <Info size={16} className="text-electric-text shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong className="text-ink">About Google Keep:</strong> The official Google Keep API (<span className="font-mono">keep</span>, <span className="font-mono">keep.readonly</span>) is enterprise-only and requires a Google Workspace domain with service-account domain-wide delegation—it is unavailable via standard Google OAuth sign-in. Your notes here sync in real time with <strong className="text-ink">Firebase Firestore</strong> across sessions.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleSaveNote}
              className="lg:col-span-5 rounded-lg border border-outline bg-surface p-5 space-y-4 h-fit"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-ink">
                  {editingNoteId ? 'Edit Cloud Note' : 'New Cloud Note'}
                </h3>
                {editingNoteId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNoteId(null);
                      setNoteTitle('');
                      setNoteContent('');
                      setNoteTagsInput('');
                      setNotePinned(false);
                    }}
                    className="text-xs font-semibold text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink-secondary">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.noteTitleMax}
                  placeholder="e.g., Behavioral Interview STAR Stories"
                  className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-ink-secondary">
                    Category
                  </label>
                  <select
                    value={noteCategory}
                    onChange={(e) => setNoteCategory(e.target.value as NoteCategory)}
                    className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                  >
                    {NOTE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-ink-secondary">
                    Tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={noteTagsInput}
                    onChange={(e) => setNoteTagsInput(e.target.value)}
                    placeholder="resume, backend"
                    className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-ink-secondary">
                  Notes
                </label>
                <textarea
                  rows={5}
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  maxLength={BLUEPRINT_LIMITS.noteContentMax}
                  placeholder="Capture key takeaways from mentor calls, lectures, or interview prep..."
                  className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={notePinned}
                  onChange={(e) => setNotePinned(e.target.checked)}
                  className="rounded border-outline"
                />
                Pin note to top
              </label>

              <button
                type="submit"
                disabled={noteBusy || !firebaseUser || !noteTitle.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
              >
                <StickyNote size={15} />
                {noteBusy
                  ? 'Saving...'
                  : editingNoteId
                  ? 'Update Note'
                  : 'Save Cloud Note'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {!firebaseUser ? (
                <div className="rounded-lg border border-dashed border-outline bg-surface p-8 text-center space-y-3">
                  <p className="text-sm text-ink-secondary">
                    Sign in with Google to unlock real-time Firestore Cloud Notes.
                  </p>
                  <GoogleSignInButton onClick={handleGoogleLogin} disabled={isLoggingIn} />
                </div>
              ) : sortedNotes.length === 0 ? (
                <div className="rounded-lg border border-dashed border-outline bg-surface p-8 text-center text-sm text-ink-secondary">
                  No cloud notes yet. Create your first note on the left to test real-time Firestore sync.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {sortedNotes.map((note) => (
                    <article
                      key={note.id}
                      className={`rounded-lg border bg-surface p-4 flex flex-col justify-between gap-3 ${
                        note.pinned ? 'border-electric' : 'border-outline'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="font-mono text-[11px] font-semibold text-electric-text">
                              {note.category}
                            </span>
                            <h4 className="font-display text-base font-bold text-ink leading-snug">
                              {note.title}
                            </h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleToggleNotePin(note)}
                            title={note.pinned ? 'Unpin note' : 'Pin note'}
                            className={`p-1.5 rounded-md cursor-pointer ${
                              note.pinned
                                ? 'text-electric-text bg-electric-soft'
                                : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            <Pin size={14} />
                          </button>
                        </div>

                        {note.content && (
                          <p className="text-xs text-ink-secondary whitespace-pre-wrap leading-relaxed break-words">
                            {note.content}
                          </p>
                        )}
                      </div>

                      <div className="pt-2.5 border-t border-divider flex items-center justify-between gap-2">
                        <div className="text-[11px] text-ink-muted truncate">
                          {note.tags && note.tags.length > 0
                            ? note.tags.map((t) => `#${t}`).join(' ')
                            : 'Cloud synced'}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingNoteId(note.id);
                              setNoteTitle(note.title);
                              setNoteContent(note.content);
                              setNoteCategory(note.category);
                              setNotePinned(note.pinned);
                              setNoteTagsInput((note.tags || []).join(', '));
                            }}
                            title="Edit note"
                            className="p-1.5 rounded-md text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => requestDeleteNote(note)}
                            title="Delete note"
                            className="p-1.5 rounded-md text-ink-muted hover:text-status-danger cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {(tab === 'gmail' || tab === 'chat' || tab === 'forms') && (
        <WorkspaceCommsView
          mode={tab as CommsTab}
          accessToken={accessToken}
          needsAuth={needsAuth}
          isLoggingIn={isLoggingIn}
          onGoogleLogin={handleGoogleLogin}
          onQuickAdd={onQuickAdd}
          onNotify={onNotify}
          onApiError={handleWorkspaceApiError}
          onRequestConfirm={setConfirmAction}
          onCloseConfirm={() => setConfirmAction(null)}
          setConfirmBusy={setConfirmBusy}
        />
      )}

      {(tab === 'gmail' || tab === 'chat' || tab === 'forms') && (
        <WorkspaceCommsView
          mode={tab as CommsTab}
          accessToken={accessToken}
          needsAuth={needsAuth}
          isLoggingIn={isLoggingIn}
          onGoogleLogin={handleGoogleLogin}
          onQuickAdd={onQuickAdd}
          onNotify={onNotify}
          onApiError={handleWorkspaceApiError}
          onRequestConfirm={setConfirmAction}
          onCloseConfirm={() => setConfirmAction(null)}
          setConfirmBusy={setConfirmBusy}
        />
      )}

      {(tab === 'drive' ||
        tab === 'tasks' ||
        tab === 'docs' ||
        tab === 'slides' ||
        tab === 'sheets') && (
        <WorkspaceDocsSuiteView
          mode={tab as DocsSuiteTab}
          firebaseUser={firebaseUser}
          accessToken={accessToken}
          needsAuth={needsAuth}
          isLoggingIn={isLoggingIn}
          onGoogleLogin={handleGoogleLogin}
          onSwitchMode={(nextMode) => setTab(nextMode)}
          onQuickAdd={onQuickAdd}
          onNotify={onNotify}
          onApiError={handleWorkspaceApiError}
          onRequestConfirm={setConfirmAction}
          onCloseConfirm={() => setConfirmAction(null)}
          setConfirmBusy={setConfirmBusy}
        />
      )}

      <ConfirmActionModal
        action={confirmAction}
        busy={confirmBusy}
        onClose={() => {
          if (!confirmBusy) setConfirmAction(null);
        }}
      />
    </div>
  );
}
