import React, { useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  Bookmark,
  CheckCircle2,
  Circle,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  FolderPlus,
  ListTodo,
  Pencil,
  Plus,
  Presentation,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getFirebaseIdToken } from '../firebase';
import type { ResourceType } from '../types';
import {
  appendGoogleSheetRow,
  appendSlideToPresentation,
  appendTextToGoogleDoc,
  createDriveFile,
  createGoogleDoc,
  createGooglePresentation,
  createGoogleSpreadsheet,
  createGoogleTask,
  createGoogleTaskList,
  deleteDriveFile,
  deleteGoogleTask,
  deletePinnedWorkspaceItem,
  type DriveFile,
  fetchPinnedWorkspaceItems,
  getGoogleDoc,
  getGooglePresentation,
  getGoogleSheetValues,
  getGoogleSpreadsheetMeta,
  type GoogleDocDetail,
  type GooglePresentationDetail,
  type GoogleSpreadsheetMeta,
  type GoogleTaskItem,
  type GoogleTaskList,
  listDriveFiles,
  listGoogleTaskLists,
  listGoogleTasks,
  MIME_TYPES,
  openGoogleDrivePicker,
  type PinnedWorkspaceItem,
  renameDriveFile,
  savePinnedWorkspaceItem,
  updateGoogleTask,
} from '../workspaceApi';
import type { ConfirmActionState } from './ConfirmActionModal';
import { GoogleSignInButton } from './GoogleSignInButton';

export type DocsSuiteTab = 'drive' | 'tasks' | 'docs' | 'slides' | 'sheets';

interface WorkspaceDocsSuiteViewProps {
  mode: DocsSuiteTab;
  firebaseUser: FirebaseUser | null;
  accessToken: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => Promise<void>;
  onSwitchMode: (mode: DocsSuiteTab) => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string) => void;
  onApiError: (err: unknown) => void;
  onRequestConfirm: (action: ConfirmActionState) => void;
  onCloseConfirm: () => void;
  setConfirmBusy: (busy: boolean) => void;
}

export function WorkspaceDocsSuiteView({
  mode,
  firebaseUser,
  accessToken,
  needsAuth,
  isLoggingIn,
  onGoogleLogin,
  onSwitchMode,
  onQuickAdd,
  onNotify,
  onApiError,
  onRequestConfirm,
  onCloseConfirm,
  setConfirmBusy,
}: WorkspaceDocsSuiteViewProps) {
  // Pinned Career Library (backed silently by PostgreSQL via Firebase Auth)
  const [pinnedItems, setPinnedItems] = useState<PinnedWorkspaceItem[]>([]);
  const [pinnedLoading, setPinnedLoading] = useState(false);

  // Google Drive & Picker state
  const [driveFiles, setDriveFiles] = useState<DriveFile[]>([]);
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveSearch, setDriveSearch] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [newFileMime, setNewFileMime] = useState<string>(MIME_TYPES.doc);
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Google Tasks state
  const [taskLists, setTaskLists] = useState<GoogleTaskList[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState('');
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [newTaskListTitle, setNewTaskListTitle] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [newTaskDue, setNewTaskDue] = useState('');

  // Google Docs state
  const [docFiles, setDocFiles] = useState<DriveFile[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<GoogleDocDetail | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [docAppendText, setDocAppendText] = useState('');

  // Google Slides state
  const [slideFiles, setSlideFiles] = useState<DriveFile[]>([]);
  const [selectedDeck, setSelectedDeck] = useState<GooglePresentationDetail | null>(null);
  const [slideLoading, setSlideLoading] = useState(false);
  const [newDeckTitle, setNewDeckTitle] = useState('');

  // Google Sheets state
  const [sheetFiles, setSheetFiles] = useState<DriveFile[]>([]);
  const [selectedSheetMeta, setSelectedSheetMeta] = useState<GoogleSpreadsheetMeta | null>(null);
  const [selectedSheetTab, setSelectedSheetTab] = useState('');
  const [sheetRows, setSheetRows] = useState<string[][]>([]);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [newSheetTitle, setNewSheetTitle] = useState('');
  const [sheetAppendRowText, setSheetAppendRowText] = useState('');

  useEffect(() => {
    if (!firebaseUser) {
      setPinnedItems([]);
      return;
    }
    void loadPinnedLibrary();
  }, [firebaseUser]);

  useEffect(() => {
    if (!accessToken) return;
    if (mode === 'drive') {
      void loadDriveFiles(accessToken);
    } else if (mode === 'tasks') {
      void loadTaskLists(accessToken);
    } else if (mode === 'docs') {
      void loadTypedFiles(accessToken, MIME_TYPES.doc, setDocFiles);
    } else if (mode === 'slides') {
      void loadTypedFiles(accessToken, MIME_TYPES.slide, setSlideFiles);
    } else if (mode === 'sheets') {
      void loadTypedFiles(accessToken, MIME_TYPES.sheet, setSheetFiles);
    }
  }, [accessToken, mode]);

  async function loadPinnedLibrary() {
    setPinnedLoading(true);
    try {
      const idToken = await getFirebaseIdToken();
      if (!idToken) return;
      const items = await fetchPinnedWorkspaceItems(idToken);
      setPinnedItems(items);
    } catch {
      // Fail gracefully in UI without exposing backend internals
    } finally {
      setPinnedLoading(false);
    }
  }

  async function pinItemToLibrary(item: {
    externalId: string;
    kind: PinnedWorkspaceItem['kind'];
    title: string;
    mimeType?: string;
    webUrl?: string;
    notes?: string;
  }) {
    const idToken = await getFirebaseIdToken();
    if (!idToken) {
      onNotify('Sign in with Google to save items to your Career Library.');
      return;
    }
    try {
      const saved = await savePinnedWorkspaceItem(idToken, item);
      setPinnedItems((prev) => [
        saved,
        ...prev.filter((x) => x.externalId !== saved.externalId),
      ]);
      onNotify(`Pinned "${item.title}" to your Career Library.`);
    } catch (err) {
      onApiError(err);
    }
  }

  function requestRemovePinnedItem(item: PinnedWorkspaceItem) {
    onRequestConfirm({
      title: 'Remove pinned item from Career Library?',
      description:
        'This unpins the item from your CareerOS library without modifying the file in Google Drive.',
      items: [item.title],
      confirmLabel: 'Unpin Item',
      destructive: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          const idToken = await getFirebaseIdToken();
          if (!idToken) return;
          await deletePinnedWorkspaceItem(idToken, item.id);
          setPinnedItems((prev) => prev.filter((x) => x.id !== item.id));
          onCloseConfirm();
          onNotify('Removed from Career Library.');
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Drive & Picker handlers
  // --------------------------------------------------------------------------
  async function loadDriveFiles(tokenOverride?: string, q = driveSearch) {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setDriveLoading(true);
    try {
      const files = await listDriveFiles(token, { query: q, pageSize: 30 });
      setDriveFiles(files);
    } catch (err) {
      onApiError(err);
    } finally {
      setDriveLoading(false);
    }
  }

  async function loadTypedFiles(
    token: string,
    mimeType: string,
    setter: React.Dispatch<React.SetStateAction<DriveFile[]>>
  ) {
    try {
      const files = await listDriveFiles(token, { mimeType, pageSize: 20 });
      setter(files);
    } catch (err) {
      onApiError(err);
    }
  }

  async function handleLaunchPicker(
    view: 'DOCS' | 'DOCUMENTS' | 'PRESENTATIONS' | 'SPREADSHEETS'
  ) {
    if (!accessToken) return;
    try {
      const picked = await openGoogleDrivePicker(accessToken, view);
      if (!picked) return;

      const kind: PinnedWorkspaceItem['kind'] =
        picked.mimeType === MIME_TYPES.doc
          ? 'doc'
          : picked.mimeType === MIME_TYPES.slide
          ? 'slide'
          : picked.mimeType === MIME_TYPES.sheet
          ? 'sheet'
          : 'drive';

      await pinItemToLibrary({
        externalId: picked.id,
        kind,
        title: picked.name,
        mimeType: picked.mimeType,
        webUrl: picked.url || '',
      });

      if (kind === 'doc') {
        onSwitchMode('docs');
        await openDocumentById(picked.id, accessToken);
      } else if (kind === 'slide') {
        onSwitchMode('slides');
        await openPresentationById(picked.id, accessToken);
      } else if (kind === 'sheet') {
        onSwitchMode('sheets');
        await openSpreadsheetById(picked.id, accessToken);
      } else {
        await loadDriveFiles(accessToken);
      }
    } catch (err) {
      onApiError(err);
    }
  }

  async function handleCreateDriveFile(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !newFileName.trim()) return;
    setDriveLoading(true);
    try {
      const created = await createDriveFile(accessToken, newFileName.trim(), newFileMime);
      setDriveFiles((prev) => [created, ...prev]);
      setNewFileName('');
      onNotify(`Created "${created.name}" in Google Drive.`);
    } catch (err) {
      onApiError(err);
    } finally {
      setDriveLoading(false);
    }
  }

  function requestRenameDriveFile(file: DriveFile) {
    if (!renameDraft.trim()) return;
    const nextName = renameDraft.trim();
    onRequestConfirm({
      title: 'Rename file in Google Drive?',
      description: `This renames "${file.name}" to "${nextName}" in your Google Drive.`,
      items: [`${file.name} → ${nextName}`],
      confirmLabel: 'Rename File',
      onConfirm: async () => {
        if (!accessToken) return;
        setConfirmBusy(true);
        try {
          const updated = await renameDriveFile(accessToken, file.id, nextName);
          setDriveFiles((prev) => prev.map((f) => (f.id === file.id ? updated : f)));
          setRenamingFileId(null);
          onCloseConfirm();
          onNotify(`Renamed to "${updated.name}".`);
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestDeleteDriveFile(file: DriveFile) {
    onRequestConfirm({
      title: 'Permanently delete Google Drive file?',
      description:
        'This permanently deletes the file from Google Drive and cannot be undone.',
      items: [file.name],
      confirmLabel: 'Delete Permanently',
      destructive: true,
      onConfirm: async () => {
        if (!accessToken) return;
        setConfirmBusy(true);
        try {
          await deleteDriveFile(accessToken, file.id);
          setDriveFiles((prev) => prev.filter((f) => f.id !== file.id));
          onCloseConfirm();
          onNotify(`Deleted "${file.name}".`);
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Tasks handlers
  // --------------------------------------------------------------------------
  async function loadTaskLists(tokenOverride?: string) {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setTasksLoading(true);
    try {
      const lists = await listGoogleTaskLists(token);
      setTaskLists(lists);
      const targetId =
        selectedTaskListId && lists.some((l) => l.id === selectedTaskListId)
          ? selectedTaskListId
          : lists[0]?.id || '';
      setSelectedTaskListId(targetId);
      if (targetId) {
        const items = await listGoogleTasks(token, targetId);
        setGoogleTasks(items);
      } else {
        setGoogleTasks([]);
      }
    } catch (err) {
      onApiError(err);
    } finally {
      setTasksLoading(false);
    }
  }

  async function handleSelectTaskList(listId: string) {
    setSelectedTaskListId(listId);
    if (!accessToken) return;
    setTasksLoading(true);
    try {
      const items = await listGoogleTasks(accessToken, listId);
      setGoogleTasks(items);
    } catch (err) {
      onApiError(err);
    } finally {
      setTasksLoading(false);
    }
  }

  function requestCreateTaskList(e: React.FormEvent) {
    e.preventDefault();
    const title = newTaskListTitle.trim();
    if (!title) return;
    onRequestConfirm({
      title: 'Create Google Tasks list?',
      description: `Create a new task list named "${title}" in Google Tasks.`,
      items: [title],
      confirmLabel: 'Create List',
      onConfirm: async () => {
        if (!accessToken) return;
        setConfirmBusy(true);
        try {
          const created = await createGoogleTaskList(accessToken, title);
          setTaskLists((prev) => [...prev, created]);
          setSelectedTaskListId(created.id);
          setGoogleTasks([]);
          setNewTaskListTitle('');
          onCloseConfirm();
          onNotify(`Created task list "${created.title}".`);
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  async function handleCreateGoogleTask(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !selectedTaskListId || !newTaskTitle.trim()) return;
    setTasksLoading(true);
    try {
      const created = await createGoogleTask(accessToken, selectedTaskListId, {
        title: newTaskTitle.trim(),
        notes: newTaskNotes.trim(),
        dueDate: newTaskDue || undefined,
      });
      setGoogleTasks((prev) => [created, ...prev]);
      setNewTaskTitle('');
      setNewTaskNotes('');
      setNewTaskDue('');
      onNotify(`Added "${created.title}" to Google Tasks.`);
    } catch (err) {
      onApiError(err);
    } finally {
      setTasksLoading(false);
    }
  }

  function requestToggleGoogleTask(task: GoogleTaskItem) {
    const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';
    onRequestConfirm({
      title:
        nextStatus === 'completed'
          ? 'Mark Google Task completed?'
          : 'Reopen Google Task?',
      description: `Update "${task.title}" status in your Google Tasks account.`,
      items: [task.title],
      confirmLabel: nextStatus === 'completed' ? 'Mark Completed' : 'Reopen Task',
      onConfirm: async () => {
        if (!accessToken || !selectedTaskListId) return;
        setConfirmBusy(true);
        try {
          const updated = await updateGoogleTask(
            accessToken,
            selectedTaskListId,
            task.id,
            { status: nextStatus }
          );
          setGoogleTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)));
          onCloseConfirm();
          onNotify('Google Task updated.');
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestDeleteGoogleTask(task: GoogleTaskItem) {
    onRequestConfirm({
      title: 'Delete Google Task?',
      description: 'This permanently deletes the task from your Google Tasks list.',
      items: [task.title],
      confirmLabel: 'Delete Task',
      destructive: true,
      onConfirm: async () => {
        if (!accessToken || !selectedTaskListId) return;
        setConfirmBusy(true);
        try {
          await deleteGoogleTask(accessToken, selectedTaskListId, task.id);
          setGoogleTasks((prev) => prev.filter((t) => t.id !== task.id));
          onCloseConfirm();
          onNotify(`Deleted "${task.title}".`);
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Docs handlers
  // --------------------------------------------------------------------------
  async function openDocumentById(documentId: string, tokenOverride?: string) {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setDocLoading(true);
    try {
      const detail = await getGoogleDoc(token, documentId);
      setSelectedDoc(detail);
    } catch (err) {
      onApiError(err);
    } finally {
      setDocLoading(false);
    }
  }

  async function handleCreateGoogleDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !newDocTitle.trim()) return;
    setDocLoading(true);
    try {
      const created = await createGoogleDoc(accessToken, newDocTitle.trim());
      setNewDocTitle('');
      await loadTypedFiles(accessToken, MIME_TYPES.doc, setDocFiles);
      await openDocumentById(created.documentId, accessToken);
      onNotify(`Created Google Doc "${created.title}".`);
    } catch (err) {
      onApiError(err);
    } finally {
      setDocLoading(false);
    }
  }

  function requestAppendDocText(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDoc || !docAppendText.trim()) return;
    const textToInsert = docAppendText.trim();
    onRequestConfirm({
      title: 'Append text to Google Doc?',
      description: `Insert new text into "${selectedDoc.title}" in your Google Docs account.`,
      items: [textToInsert.length > 100 ? `${textToInsert.slice(0, 100)}…` : textToInsert],
      confirmLabel: 'Append Text',
      onConfirm: async () => {
        if (!accessToken || !selectedDoc) return;
        setConfirmBusy(true);
        try {
          await appendTextToGoogleDoc(
            accessToken,
            selectedDoc.documentId,
            selectedDoc.endIndex,
            textToInsert
          );
          setDocAppendText('');
          const refreshed = await getGoogleDoc(accessToken, selectedDoc.documentId);
          setSelectedDoc(refreshed);
          onCloseConfirm();
          onNotify('Updated Google Doc.');
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Slides handlers
  // --------------------------------------------------------------------------
  async function openPresentationById(presentationId: string, tokenOverride?: string) {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setSlideLoading(true);
    try {
      const detail = await getGooglePresentation(token, presentationId);
      setSelectedDeck(detail);
    } catch (err) {
      onApiError(err);
    } finally {
      setSlideLoading(false);
    }
  }

  async function handleCreatePresentation(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !newDeckTitle.trim()) return;
    setSlideLoading(true);
    try {
      const created = await createGooglePresentation(accessToken, newDeckTitle.trim());
      setNewDeckTitle('');
      await loadTypedFiles(accessToken, MIME_TYPES.slide, setSlideFiles);
      await openPresentationById(created.presentationId, accessToken);
      onNotify(`Created presentation "${created.title}".`);
    } catch (err) {
      onApiError(err);
    } finally {
      setSlideLoading(false);
    }
  }

  function requestAddSlide() {
    if (!selectedDeck) return;
    onRequestConfirm({
      title: 'Add a new slide to presentation?',
      description: `Append a blank Title & Body slide to "${selectedDeck.title}".`,
      items: [selectedDeck.title],
      confirmLabel: 'Add Slide',
      onConfirm: async () => {
        if (!accessToken || !selectedDeck) return;
        setConfirmBusy(true);
        try {
          await appendSlideToPresentation(accessToken, selectedDeck.presentationId);
          const refreshed = await getGooglePresentation(
            accessToken,
            selectedDeck.presentationId
          );
          setSelectedDeck(refreshed);
          onCloseConfirm();
          onNotify('New slide added.');
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // --------------------------------------------------------------------------
  // Google Sheets handlers (fetches actual tab metadata first!)
  // --------------------------------------------------------------------------
  async function openSpreadsheetById(spreadsheetId: string, tokenOverride?: string) {
    const token = tokenOverride || accessToken;
    if (!token) return;
    setSheetLoading(true);
    try {
      const meta = await getGoogleSpreadsheetMeta(token, spreadsheetId);
      setSelectedSheetMeta(meta);
      const firstTab = meta.sheetTitles[0] || '';
      setSelectedSheetTab(firstTab);
      if (firstTab) {
        const rows = await getGoogleSheetValues(token, spreadsheetId, firstTab);
        setSheetRows(rows);
      } else {
        setSheetRows([]);
      }
    } catch (err) {
      onApiError(err);
    } finally {
      setSheetLoading(false);
    }
  }

  async function handleSelectSheetTab(tabName: string) {
    if (!accessToken || !selectedSheetMeta) return;
    setSelectedSheetTab(tabName);
    setSheetLoading(true);
    try {
      const rows = await getGoogleSheetValues(
        accessToken,
        selectedSheetMeta.spreadsheetId,
        tabName
      );
      setSheetRows(rows);
    } catch (err) {
      onApiError(err);
    } finally {
      setSheetLoading(false);
    }
  }

  async function handleCreateSpreadsheet(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !newSheetTitle.trim()) return;
    setSheetLoading(true);
    try {
      const created = await createGoogleSpreadsheet(accessToken, newSheetTitle.trim());
      setNewSheetTitle('');
      await loadTypedFiles(accessToken, MIME_TYPES.sheet, setSheetFiles);
      setSelectedSheetMeta(created);
      const firstTab = created.sheetTitles[0] || '';
      setSelectedSheetTab(firstTab);
      setSheetRows([]);
      onNotify(`Created Google Sheet "${created.title}".`);
    } catch (err) {
      onApiError(err);
    } finally {
      setSheetLoading(false);
    }
  }

  function requestAppendSheetRow(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedSheetMeta || !selectedSheetTab || !sheetAppendRowText.trim()) return;
    const cells = sheetAppendRowText
      .split(',')
      .map((cell) => cell.trim())
      .filter((c) => c.length > 0);
    if (cells.length === 0) return;

    onRequestConfirm({
      title: 'Append row to Google Sheet?',
      description: `Add a new row to "${selectedSheetMeta.title}" (tab: ${selectedSheetTab}).`,
      items: [cells.join(' | ')],
      confirmLabel: 'Append Row',
      onConfirm: async () => {
        if (!accessToken || !selectedSheetMeta || !selectedSheetTab) return;
        setConfirmBusy(true);
        try {
          await appendGoogleSheetRow(
            accessToken,
            selectedSheetMeta.spreadsheetId,
            selectedSheetTab,
            cells
          );
          setSheetAppendRowText('');
          const rows = await getGoogleSheetValues(
            accessToken,
            selectedSheetMeta.spreadsheetId,
            selectedSheetTab
          );
          setSheetRows(rows);
          onCloseConfirm();
          onNotify('Row appended to Google Sheet.');
        } catch (err) {
          onApiError(err);
          onCloseConfirm();
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  if (needsAuth) {
    return (
      <div className="rounded-lg border border-dashed border-outline bg-surface p-8 text-center space-y-4">
        <p className="text-sm text-ink-secondary max-w-md mx-auto">
          Sign in with Google to access Google Drive, Picker, Tasks, Docs, Slides, and Sheets inside CareerOS.
        </p>
        <GoogleSignInButton onClick={onGoogleLogin} disabled={isLoggingIn} />
      </div>
    );
  }

  // ============================================================================
  // DRIVE + PICKER + PINNED LIBRARY VIEW
  // ============================================================================
  if (mode === 'drive') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <div className="rounded-lg border border-outline bg-surface p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-ink">
                    Google Picker & Quick Create
                  </h3>
                  <p className="text-xs text-ink-secondary mt-0.5">
                    Pick any file visually from Google Drive or create a new career asset.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void handleLaunchPicker('DOCS')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
              >
                <FolderOpen size={15} />
                Open Google Picker
              </button>

              <form onSubmit={handleCreateDriveFile} className="space-y-3 pt-3 border-t border-divider">
                <p className="text-xs font-semibold text-ink-secondary">
                  Create new Drive item
                </p>
                <input
                  type="text"
                  required
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="e.g., Fall 2026 Portfolio Folder"
                  className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                />
                <div className="flex gap-2">
                  <select
                    value={newFileMime}
                    onChange={(e) => setNewFileMime(e.target.value)}
                    className="flex-1 px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
                  >
                    <option value={MIME_TYPES.doc}>Google Doc</option>
                    <option value={MIME_TYPES.slide}>Google Slides</option>
                    <option value={MIME_TYPES.sheet}>Google Sheet</option>
                    <option value={MIME_TYPES.folder}>Drive Folder</option>
                  </select>
                  <button
                    type="submit"
                    disabled={driveLoading || !newFileName.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink hover:bg-surface-muted cursor-pointer disabled:opacity-50"
                  >
                    <FolderPlus size={14} />
                    Create
                  </button>
                </div>
              </form>
            </div>

            <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-base font-bold text-ink">
                    Pinned Career Library
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    Your bookmarked Docs, Decks, Sheets & Drive assets.
                  </p>
                </div>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {pinnedItems.length}
                </span>
              </div>

              {pinnedLoading ? (
                <div className="h-16 rounded-md bg-surface-muted animate-pulse" />
              ) : pinnedItems.length === 0 ? (
                <p className="text-xs text-ink-secondary border border-dashed border-outline rounded-md p-4 text-center">
                  Use Google Picker or click Pin on any Drive file to bookmark it here.
                </p>
              ) : (
                <div className="divide-y divide-divider max-h-72 overflow-y-auto">
                  {pinnedItems.map((item) => (
                    <div
                      key={item.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-ink truncate">
                          {item.title}
                        </p>
                        <p className="font-mono text-[11px] text-electric-text uppercase">
                          {item.kind}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {item.kind === 'doc' && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchMode('docs');
                              void openDocumentById(item.externalId);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        {item.kind === 'slide' && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchMode('slides');
                              void openPresentationById(item.externalId);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        {item.kind === 'sheet' && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchMode('sheets');
                              void openSpreadsheetById(item.externalId);
                            }}
                            className="px-2 py-1 text-[11px] font-semibold rounded border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            Open
                          </button>
                        )}
                        {item.webUrl && (
                          <a
                            href={item.webUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1 text-ink-muted hover:text-ink"
                            title="Open in Google"
                          >
                            <ExternalLink size={13} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => requestRemovePinnedItem(item)}
                          className="p-1 text-ink-muted hover:text-status-danger cursor-pointer"
                          title="Unpin"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7 rounded-lg border border-outline bg-surface p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-ink">
                  Recent Google Drive Files
                </h3>
                <p className="text-xs text-ink-secondary">
                  Browse, rename, open in Workspace editors, or pin to CareerOS.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadDriveFiles(undefined, driveSearch);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative">
                  <Search
                    size={14}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                  />
                  <input
                    type="text"
                    value={driveSearch}
                    onChange={(e) => setDriveSearch(e.target.value)}
                    placeholder="Filter by name..."
                    className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
                  />
                </div>
                <button
                  type="submit"
                  disabled={driveLoading}
                  className="p-1.5 rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                  title="Refresh Drive files"
                >
                  <RefreshCw size={14} className={driveLoading ? 'animate-spin' : ''} />
                </button>
              </form>
            </div>

            {driveLoading ? (
              <div className="space-y-2.5">
                {[0, 1, 2, 3].map((idx) => (
                  <div key={idx} className="h-12 rounded-md bg-surface-muted animate-pulse" />
                ))}
              </div>
            ) : driveFiles.length === 0 ? (
              <div className="rounded-md border border-dashed border-outline p-6 text-center text-sm text-ink-secondary">
                No Google Drive files matched. Try clearing your filter or picking a file via Google Picker.
              </div>
            ) : (
              <div className="divide-y divide-divider max-h-[540px] overflow-y-auto pr-1">
                {driveFiles.map((file) => {
                  const isDoc = file.mimeType === MIME_TYPES.doc;
                  const isSlide = file.mimeType === MIME_TYPES.slide;
                  const isSheet = file.mimeType === MIME_TYPES.sheet;
                  const kind: PinnedWorkspaceItem['kind'] = isDoc
                    ? 'doc'
                    : isSlide
                    ? 'slide'
                    : isSheet
                    ? 'sheet'
                    : 'drive';

                  return (
                    <div key={file.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-ink truncate">
                            {file.name}
                          </p>
                          <p className="text-xs text-ink-muted truncate">
                            {file.mimeType.replace('application/vnd.google-apps.', 'Google ')}
                            {file.modifiedTime
                              ? ` · Updated ${new Date(file.modifiedTime).toLocaleDateString()}`
                              : ''}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {(isDoc || isSlide || isSheet) && (
                            <button
                              type="button"
                              onClick={() => {
                                if (isDoc) {
                                  onSwitchMode('docs');
                                  void openDocumentById(file.id);
                                } else if (isSlide) {
                                  onSwitchMode('slides');
                                  void openPresentationById(file.id);
                                } else {
                                  onSwitchMode('sheets');
                                  void openSpreadsheetById(file.id);
                                }
                              }}
                              className="px-2.5 py-1 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer"
                            >
                              Inspect
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              void pinItemToLibrary({
                                externalId: file.id,
                                kind,
                                title: file.name,
                                mimeType: file.mimeType,
                                webUrl: file.webViewLink || '',
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                          >
                            <Bookmark size={12} />
                            Pin
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFileId(
                                renamingFileId === file.id ? null : file.id
                              );
                              setRenameDraft(file.name);
                            }}
                            title="Rename"
                            className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-ink cursor-pointer"
                          >
                            <Pencil size={13} />
                          </button>
                          {file.webViewLink && (
                            <a
                              href={file.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-ink"
                              title="Open in Google Drive"
                            >
                              <ExternalLink size={13} />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => requestDeleteDriveFile(file)}
                            title="Delete permanently"
                            className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-status-danger cursor-pointer"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {renamingFileId === file.id && (
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
                          />
                          <button
                            type="button"
                            onClick={() => requestRenameDriveFile(file)}
                            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer"
                          >
                            Save Name
                          </button>
                          <button
                            type="button"
                            onClick={() => setRenamingFileId(null)}
                            className="px-2.5 py-1.5 text-xs rounded-md border border-outline text-ink-secondary cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // GOOGLE TASKS VIEW
  // ============================================================================
  if (mode === 'tasks') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-6">
          <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-ink">
                Google Task Lists
              </h3>
              <button
                type="button"
                disabled={tasksLoading}
                onClick={() => void loadTaskLists()}
                className="p-1.5 rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                title="Refresh lists"
              >
                <RefreshCw size={14} className={tasksLoading ? 'animate-spin' : ''} />
              </button>
            </div>

            <div className="space-y-1.5">
              {taskLists.map((list) => (
                <button
                  key={list.id}
                  type="button"
                  onClick={() => void handleSelectTaskList(list.id)}
                  className={`w-full text-left px-3 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                    list.id === selectedTaskListId
                      ? 'border-ocean bg-electric-soft/60 text-ink'
                      : 'border-outline bg-canvas text-ink-secondary hover:text-ink'
                  }`}
                >
                  {list.title}
                </button>
              ))}
            </div>

            <form
              onSubmit={requestCreateTaskList}
              className="flex items-center gap-2 pt-3 border-t border-divider"
            >
              <input
                type="text"
                value={newTaskListTitle}
                onChange={(e) => setNewTaskListTitle(e.target.value)}
                placeholder="New list name..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
              />
              <button
                type="submit"
                disabled={!newTaskListTitle.trim()}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer disabled:opacity-50"
              >
                Add List
              </button>
            </form>
          </div>

          <form
            onSubmit={handleCreateGoogleTask}
            className="rounded-lg border border-outline bg-surface p-5 space-y-3"
          >
            <h3 className="font-display text-base font-bold text-ink">
              New Google Task
            </h3>
            <input
              type="text"
              required
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Task title *"
              className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
            />
            <textarea
              rows={2}
              value={newTaskNotes}
              onChange={(e) => setNewTaskNotes(e.target.value)}
              placeholder="Optional notes..."
              className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
            />
            <input
              type="date"
              value={newTaskDue}
              onChange={(e) => setNewTaskDue(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
            />
            <button
              type="submit"
              disabled={!selectedTaskListId || !newTaskTitle.trim() || tasksLoading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
            >
              <Plus size={14} />
              Add Google Task
            </button>
          </form>
        </div>

        <div className="lg:col-span-8 rounded-lg border border-outline bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListTodo size={17} className="text-electric-text" />
              <h3 className="font-display text-base font-bold text-ink">
                {taskLists.find((l) => l.id === selectedTaskListId)?.title || 'Tasks'}
              </h3>
            </div>
            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {googleTasks.length} tasks
            </span>
          </div>

          {tasksLoading ? (
            <div className="space-y-2.5">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-14 rounded-md bg-surface-muted animate-pulse" />
              ))}
            </div>
          ) : googleTasks.length === 0 ? (
            <div className="rounded-md border border-dashed border-outline p-6 text-center text-sm text-ink-secondary">
              No tasks in this Google Tasks list yet.
            </div>
          ) : (
            <div className="divide-y divide-divider">
              {googleTasks.map((task) => {
                const done = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => requestToggleGoogleTask(task)}
                        className="mt-0.5 text-electric-text hover:opacity-80 cursor-pointer shrink-0"
                        title={done ? 'Reopen task' : 'Mark completed'}
                      >
                        {done ? <CheckCircle2 size={17} /> : <Circle size={17} />}
                      </button>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-semibold truncate ${
                            done ? 'line-through text-ink-muted' : 'text-ink'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.notes && (
                          <p className="text-xs text-ink-secondary line-clamp-2">
                            {task.notes}
                          </p>
                        )}
                        {task.due && (
                          <p className="text-[11px] font-mono text-ink-muted tabular-nums mt-0.5">
                            Due {task.due.slice(0, 10)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void onQuickAdd('tasks', {
                            title: task.title,
                            category: 'Roadmap',
                            due_date: task.due ? task.due.slice(0, 10) : '',
                            status: done ? 'Completed' : 'Pending',
                          })
                        }
                        className="px-2.5 py-1 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                      >
                        Import to Roadmap
                      </button>
                      <button
                        type="button"
                        onClick={() => requestDeleteGoogleTask(task)}
                        className="p-1.5 rounded-md border border-outline text-ink-muted hover:text-status-danger cursor-pointer"
                        title="Delete Google Task"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // GOOGLE DOCS VIEW
  // ============================================================================
  if (mode === 'docs') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-ink">
                Google Docs
              </h3>
              <button
                type="button"
                onClick={() => void handleLaunchPicker('DOCUMENTS')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline cursor-pointer"
              >
                <FolderOpen size={13} />
                Pick Doc
              </button>
            </div>

            <form onSubmit={handleCreateGoogleDoc} className="flex gap-2">
              <input
                type="text"
                value={newDocTitle}
                onChange={(e) => setNewDocTitle(e.target.value)}
                placeholder="New resume or cover letter..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
              />
              <button
                type="submit"
                disabled={!newDocTitle.trim() || docLoading}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer disabled:opacity-50"
              >
                New Doc
              </button>
            </form>

            <div className="divide-y divide-divider max-h-80 overflow-y-auto pt-1">
              {docFiles.length === 0 ? (
                <p className="text-xs text-ink-secondary py-2">
                  No Google Docs found yet. Create one above or use Google Picker.
                </p>
              ) : (
                docFiles.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => void openDocumentById(f.id)}
                    className={`w-full text-left py-2.5 px-2 rounded flex items-center justify-between gap-2 text-xs font-medium cursor-pointer ${
                      selectedDoc?.documentId === f.id
                        ? 'bg-electric-soft/60 text-ink font-semibold'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{f.name}</span>
                    <FileText size={13} className="shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 rounded-lg border border-outline bg-surface p-5 space-y-4">
          {docLoading ? (
            <div className="h-56 rounded-md bg-surface-muted animate-pulse" />
          ) : !selectedDoc ? (
            <div className="rounded-md border border-dashed border-outline p-8 text-center text-sm text-ink-secondary">
              Select a Google Doc on the left, create a new document, or choose one with Google Picker to read and append notes.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-ink">
                    {selectedDoc.title}
                  </h3>
                  <p className="font-mono text-[11px] text-ink-muted">
                    ID: {selectedDoc.documentId}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void pinItemToLibrary({
                        externalId: selectedDoc.documentId,
                        kind: 'doc',
                        title: selectedDoc.title,
                        mimeType: MIME_TYPES.doc,
                        webUrl: `https://docs.google.com/document/d/${selectedDoc.documentId}/edit`,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Bookmark size={13} />
                    Pin
                  </button>
                  <a
                    href={`https://docs.google.com/document/d/${selectedDoc.documentId}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast"
                  >
                    Open in Docs
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              <div className="rounded-md border border-divider bg-canvas p-4 max-h-72 overflow-y-auto whitespace-pre-wrap text-sm text-ink leading-relaxed">
                {selectedDoc.plainText.trim() || '(Empty Google Doc)'}
              </div>

              <form onSubmit={requestAppendDocText} className="space-y-2.5 pt-2">
                <label className="block text-xs font-semibold text-ink-secondary">
                  Append paragraph to document
                </label>
                <textarea
                  rows={3}
                  value={docAppendText}
                  onChange={(e) => setDocAppendText(e.target.value)}
                  placeholder="Write summary bullets or project reflections to append..."
                  className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
                />
                <button
                  type="submit"
                  disabled={!docAppendText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
                >
                  <Plus size={14} />
                  Append to Google Doc
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // GOOGLE SLIDES VIEW
  // ============================================================================
  if (mode === 'slides') {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-ink">
                Google Slides
              </h3>
              <button
                type="button"
                onClick={() => void handleLaunchPicker('PRESENTATIONS')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline cursor-pointer"
              >
                <FolderOpen size={13} />
                Pick Deck
              </button>
            </div>

            <form onSubmit={handleCreatePresentation} className="flex gap-2">
              <input
                type="text"
                value={newDeckTitle}
                onChange={(e) => setNewDeckTitle(e.target.value)}
                placeholder="New project showcase deck..."
                className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
              />
              <button
                type="submit"
                disabled={!newDeckTitle.trim() || slideLoading}
                className="px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer disabled:opacity-50"
              >
                New Deck
              </button>
            </form>

            <div className="divide-y divide-divider max-h-80 overflow-y-auto pt-1">
              {slideFiles.length === 0 ? (
                <p className="text-xs text-ink-secondary py-2">
                  No Google Slides decks found yet.
                </p>
              ) : (
                slideFiles.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => void openPresentationById(f.id)}
                    className={`w-full text-left py-2.5 px-2 rounded flex items-center justify-between gap-2 text-xs font-medium cursor-pointer ${
                      selectedDeck?.presentationId === f.id
                        ? 'bg-electric-soft/60 text-ink font-semibold'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    <span className="truncate">{f.name}</span>
                    <Presentation size={13} className="shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 rounded-lg border border-outline bg-surface p-5 space-y-4">
          {slideLoading ? (
            <div className="h-56 rounded-md bg-surface-muted animate-pulse" />
          ) : !selectedDeck ? (
            <div className="rounded-md border border-dashed border-outline p-8 text-center text-sm text-ink-secondary">
              Select a presentation on the left, create a new deck, or pick one from Drive to preview its slides.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider pb-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-ink">
                    {selectedDeck.title}
                  </h3>
                  <p className="text-xs text-ink-muted tabular-nums">
                    {selectedDeck.slides.length} slide{selectedDeck.slides.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={requestAddSlide}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink hover:bg-surface-muted cursor-pointer"
                  >
                    <Plus size={13} />
                    Add Slide
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void pinItemToLibrary({
                        externalId: selectedDeck.presentationId,
                        kind: 'slide',
                        title: selectedDeck.title,
                        mimeType: MIME_TYPES.slide,
                        webUrl: `https://docs.google.com/presentation/d/${selectedDeck.presentationId}/edit`,
                      })
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Bookmark size={13} />
                    Pin
                  </button>
                  <a
                    href={`https://docs.google.com/presentation/d/${selectedDeck.presentationId}/edit`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast"
                  >
                    Open in Slides
                    <ExternalLink size={12} />
                  </a>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[420px] overflow-y-auto">
                {selectedDeck.slides.map((slide) => (
                  <div
                    key={slide.objectId}
                    className="rounded-md border border-outline bg-canvas p-4 space-y-2"
                  >
                    <span className="font-mono text-[11px] font-semibold text-electric-text tabular-nums">
                      Slide {slide.index}
                    </span>
                    {slide.textLines.length === 0 ? (
                      <p className="text-xs text-ink-muted italic">(No text content)</p>
                    ) : (
                      <div className="space-y-1">
                        {slide.textLines.map((line, i) => (
                          <p
                            key={`${slide.objectId}-${i}`}
                            className={`text-xs break-words ${
                              i === 0 ? 'font-semibold text-ink' : 'text-ink-secondary'
                            }`}
                          >
                            {line}
                          </p>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // ============================================================================
  // GOOGLE SHEETS VIEW
  // ============================================================================
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 space-y-4">
        <div className="rounded-lg border border-outline bg-surface p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold text-ink">
              Google Sheets
            </h3>
            <button
              type="button"
              onClick={() => void handleLaunchPicker('SPREADSHEETS')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-electric-text hover:underline cursor-pointer"
            >
              <FolderOpen size={13} />
              Pick Sheet
            </button>
          </div>

          <form onSubmit={handleCreateSpreadsheet} className="flex gap-2">
            <input
              type="text"
              value={newSheetTitle}
              onChange={(e) => setNewSheetTitle(e.target.value)}
              placeholder="New internship tracker..."
              className="flex-1 px-2.5 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
            />
            <button
              type="submit"
              disabled={!newSheetTitle.trim() || sheetLoading}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast cursor-pointer disabled:opacity-50"
            >
              New Sheet
            </button>
          </form>

          <div className="divide-y divide-divider max-h-80 overflow-y-auto pt-1">
            {sheetFiles.length === 0 ? (
              <p className="text-xs text-ink-secondary py-2">
                No Google Sheets found yet.
              </p>
            ) : (
              sheetFiles.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => void openSpreadsheetById(f.id)}
                  className={`w-full text-left py-2.5 px-2 rounded flex items-center justify-between gap-2 text-xs font-medium cursor-pointer ${
                    selectedSheetMeta?.spreadsheetId === f.id
                      ? 'bg-electric-soft/60 text-ink font-semibold'
                      : 'text-ink-secondary hover:text-ink'
                  }`}
                >
                  <span className="truncate">{f.name}</span>
                  <FileSpreadsheet size={13} className="shrink-0" />
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <div className="lg:col-span-8 rounded-lg border border-outline bg-surface p-5 space-y-4">
        {sheetLoading ? (
          <div className="h-56 rounded-md bg-surface-muted animate-pulse" />
        ) : !selectedSheetMeta ? (
          <div className="rounded-md border border-dashed border-outline p-8 text-center text-sm text-ink-secondary">
            Select a Google Sheet on the left, create a new tracker, or pick one via Google Picker to inspect tabs and append rows.
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-divider pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-ink">
                  {selectedSheetMeta.title}
                </h3>
                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {selectedSheetMeta.sheetTitles.map((tabName) => (
                    <button
                      key={tabName}
                      type="button"
                      onClick={() => void handleSelectSheetTab(tabName)}
                      className={`px-2.5 py-1 text-xs font-semibold rounded border cursor-pointer ${
                        selectedSheetTab === tabName
                          ? 'border-ocean bg-ocean text-ocean-contrast'
                          : 'border-outline bg-canvas text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {tabName}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void pinItemToLibrary({
                      externalId: selectedSheetMeta.spreadsheetId,
                      kind: 'sheet',
                      title: selectedSheetMeta.title,
                      mimeType: MIME_TYPES.sheet,
                      webUrl:
                        selectedSheetMeta.spreadsheetUrl ||
                        `https://docs.google.com/spreadsheets/d/${selectedSheetMeta.spreadsheetId}/edit`,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                >
                  <Bookmark size={13} />
                  Pin
                </button>
                <a
                  href={
                    selectedSheetMeta.spreadsheetUrl ||
                    `https://docs.google.com/spreadsheets/d/${selectedSheetMeta.spreadsheetId}/edit`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast"
                >
                  Open in Sheets
                  <ExternalLink size={12} />
                </a>
              </div>
            </div>

            {sheetRows.length === 0 ? (
              <p className="text-xs text-ink-secondary rounded-md border border-dashed border-outline p-5 text-center">
                No rows in "{selectedSheetTab}" yet. Append a row below to start tracking data.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-md border border-divider">
                <table className="w-full text-left border-collapse text-xs">
                  <tbody>
                    {sheetRows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          rIdx === 0
                            ? 'bg-surface-low font-semibold text-ink border-b border-outline'
                            : 'border-b border-divider last:border-b-0 text-ink-secondary'
                        }
                      >
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-3 py-2 whitespace-nowrap">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <form onSubmit={requestAppendSheetRow} className="flex flex-col sm:flex-row gap-2 pt-2">
              <input
                type="text"
                value={sheetAppendRowText}
                onChange={(e) => setSheetAppendRowText(e.target.value)}
                placeholder="Comma-separated row (e.g., Stripe, SWE Intern, Applied)"
                className="flex-1 px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
              />
              <button
                type="submit"
                disabled={!sheetAppendRowText.trim() || !selectedSheetTab}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Sparkles size={13} />
                Append Row
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
