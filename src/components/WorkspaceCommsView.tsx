import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  ClipboardList,
  ExternalLink,
  FilePlus2,
  Inbox,
  Info,
  ListChecks,
  Loader2,
  Mail,
  MailOpen,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { request } from '../api';
import type { ResourceType } from '../types';
import {
  addGoogleFormQuestion,
  type ChatMessage,
  type ChatSpace,
  createChatSpace,
  createGmailDraft,
  createGoogleForm,
  deleteChatMessage,
  type DriveFile,
  getGoogleForm,
  type GmailMessageSummary,
  type GoogleFormDetail,
  type GoogleFormResponseEntry,
  listChatMessages,
  listChatSpaces,
  listDriveForms,
  listGmailMessages,
  listGoogleFormResponses,
  modifyGmailMessageLabels,
  type NewFormQuestionKind,
  sendChatMessage,
  sendGmailMessage,
  trashGmailMessage,
} from '../workspaceApi';
import type { ConfirmActionState } from './ConfirmActionModal';
import { GoogleSignInButton } from './GoogleSignInButton';

export type CommsTab = 'gmail' | 'chat' | 'forms';

interface WorkspaceCommsViewProps {
  mode: CommsTab;
  accessToken: string | null;
  needsAuth: boolean;
  isLoggingIn: boolean;
  onGoogleLogin: () => void;
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string) => void;
  onApiError: (err: unknown) => void;
  onRequestConfirm: (action: ConfirmActionState) => void;
  onCloseConfirm: () => void;
  setConfirmBusy: (busy: boolean) => void;
}

const CHAT_CONSOLE_CONFIG_URL =
  'https://console.cloud.google.com/apis/api/chat.googleapis.com/hangouts-chat?project=funky-land-n41j7';

const GMAIL_LABELS: Array<{ id: string; label: string }> = [
  { id: 'INBOX', label: 'Inbox' },
  { id: 'SENT', label: 'Sent' },
  { id: 'DRAFT', label: 'Drafts' },
  { id: 'STARRED', label: 'Starred' },
  { id: 'ALL', label: 'All Mail' },
];

const QUESTION_KINDS: Array<{ id: NewFormQuestionKind; label: string }> = [
  { id: 'TEXT', label: 'Short answer' },
  { id: 'PARAGRAPH', label: 'Paragraph' },
  { id: 'RADIO', label: 'Multiple choice' },
  { id: 'CHECKBOX', label: 'Checkboxes' },
  { id: 'SCALE', label: 'Linear scale (1–5)' },
];

function safeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function extractFormIdFromInput(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/forms\/d\/(?:e\/)?([a-zA-Z0-9_-]+)/);
  if (match && match[1]) return match[1];
  return trimmed;
}

function formatDateCompact(raw?: string): string {
  if (!raw) return '';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return raw;
  return dt.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function parseSenderName(fromHeader: string): string {
  const trimmed = fromHeader.trim();
  const angleIdx = trimmed.indexOf('<');
  if (angleIdx > 0) {
    return trimmed.slice(0, angleIdx).replace(/^"|"$/g, '').trim() || trimmed;
  }
  return trimmed;
}

export function WorkspaceCommsView({
  mode,
  accessToken,
  needsAuth,
  isLoggingIn,
  onGoogleLogin,
  onQuickAdd,
  onNotify,
  onApiError,
  onRequestConfirm,
  onCloseConfirm,
  setConfirmBusy,
}: WorkspaceCommsViewProps) {
  // ── Gmail state ────────────────────────────────────────────────────────────
  const [gmailLabel, setGmailLabel] = useState<string>('INBOX');
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const [gmailActionBusy, setGmailActionBusy] = useState(false);
  const [showCompose, setShowCompose] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [draftSaving, setDraftSaving] = useState(false);

  // ── Smart Email Parse state ────────────────────────────────────────────────
  interface ParsedEmailDraft {
    emailId: string;
    summary: string;
    includeOpp: boolean;
    opp: {
      title: string;
      organization: string;
      type: string;
      status: string;
      deadline: string;
      link: string;
    };
    tasks: Array<{
      include: boolean;
      title: string;
      category: string;
      due_date: string;
    }>;
  }
  const [parseBusy, setParseBusy] = useState(false);
  const [parseError, setParseError] = useState('');
  const [parsedDraft, setParsedDraft] = useState<ParsedEmailDraft | null>(null);
  const [savingParsed, setSavingParsed] = useState(false);

  // ── Google Chat state ──────────────────────────────────────────────────────
  const [chatSpaces, setChatSpaces] = useState<ChatSpace[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [selectedSpaceName, setSelectedSpaceName] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatMessagesLoading, setChatMessagesLoading] = useState(false);
  const [newSpaceName, setNewSpaceName] = useState('');
  const [newSpaceType, setNewSpaceType] = useState<'SPACE' | 'GROUP_CHAT'>('SPACE');
  const [chatDraft, setChatDraft] = useState('');

  // ── Google Forms state ─────────────────────────────────────────────────────
  const [formFiles, setFormFiles] = useState<DriveFile[]>([]);
  const [formsLoading, setFormsLoading] = useState(false);
  const [formIdInput, setFormIdInput] = useState('');
  const [newFormTitle, setNewFormTitle] = useState('');
  const [creatingForm, setCreatingForm] = useState(false);
  const [selectedForm, setSelectedForm] = useState<GoogleFormDetail | null>(null);
  const [formDetailLoading, setFormDetailLoading] = useState(false);
  const [formResponses, setFormResponses] = useState<GoogleFormResponseEntry[]>([]);
  const [responsesLoading, setResponsesLoading] = useState(false);
  const [questionTitle, setQuestionTitle] = useState('');
  const [questionKind, setQuestionKind] = useState<NewFormQuestionKind>('TEXT');
  const [questionRequired, setQuestionRequired] = useState(false);
  const [questionOptionsInput, setQuestionOptionsInput] = useState('');

  // ── Gmail loaders & handlers ───────────────────────────────────────────────
  const loadGmail = useCallback(
    async (labelOverride?: string, queryOverride?: string) => {
      if (!accessToken) return;
      setGmailLoading(true);
      try {
        const list = await listGmailMessages(accessToken, {
          labelId: labelOverride ?? gmailLabel,
          q: queryOverride ?? gmailQuery,
          maxResults: 15,
        });
        setGmailMessages(list);
        setSelectedEmailId((prev) =>
          prev && list.some((m) => m.id === prev) ? prev : list[0]?.id ?? null
        );
      } catch (err) {
        onApiError(err);
      } finally {
        setGmailLoading(false);
      }
    },
    [accessToken, gmailLabel, gmailQuery, onApiError]
  );

  useEffect(() => {
    if (mode === 'gmail' && accessToken && !needsAuth) {
      void loadGmail(gmailLabel, gmailQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, accessToken, needsAuth, gmailLabel]);

  const selectedEmail = useMemo(
    () => gmailMessages.find((m) => m.id === selectedEmailId) || null,
    [gmailMessages, selectedEmailId]
  );

  async function handleToggleRead(msg: GmailMessageSummary) {
    if (!accessToken) return;
    setGmailActionBusy(true);
    try {
      const addLabels = msg.isUnread ? [] : ['UNREAD'];
      const removeLabels = msg.isUnread ? ['UNREAD'] : [];
      await modifyGmailMessageLabels(accessToken, msg.id, addLabels, removeLabels);
      setGmailMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isUnread: !msg.isUnread } : m))
      );
      onNotify(msg.isUnread ? 'Marked email as read.' : 'Marked email as unread.');
    } catch (err) {
      onApiError(err);
    } finally {
      setGmailActionBusy(false);
    }
  }

  async function handleToggleStar(msg: GmailMessageSummary) {
    if (!accessToken) return;
    setGmailActionBusy(true);
    try {
      const addLabels = msg.isStarred ? [] : ['STARRED'];
      const removeLabels = msg.isStarred ? ['STARRED'] : [];
      await modifyGmailMessageLabels(accessToken, msg.id, addLabels, removeLabels);
      setGmailMessages((prev) =>
        prev.map((m) => (m.id === msg.id ? { ...m, isStarred: !msg.isStarred } : m))
      );
      onNotify(msg.isStarred ? 'Removed star.' : 'Starred email.');
    } catch (err) {
      onApiError(err);
    } finally {
      setGmailActionBusy(false);
    }
  }

  function requestTrashEmail(msg: GmailMessageSummary) {
    if (!accessToken) return;
    onRequestConfirm({
      title: 'Move email to Trash?',
      description:
        'This moves the selected message to your Gmail Trash. You can restore it later from Gmail if needed.',
      items: [`${msg.subject} — from ${parseSenderName(msg.from)}`],
      confirmLabel: 'Move to Trash',
      destructive: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await trashGmailMessage(accessToken, msg.id);
          setGmailMessages((prev) => {
            const next = prev.filter((m) => m.id !== msg.id);
            setSelectedEmailId((curr) => (curr === msg.id ? next[0]?.id ?? null : curr));
            return next;
          });
          onNotify('Moved email to Gmail Trash.');
          onCloseConfirm();
        } catch (err) {
          onApiError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  async function handleSaveDraft() {
    if (!accessToken) return;
    if (!composeTo.trim() && !composeSubject.trim() && !composeBody.trim()) {
      onNotify('Add a recipient, subject, or body before saving a draft.');
      return;
    }
    setDraftSaving(true);
    try {
      await createGmailDraft(accessToken, {
        to: composeTo.trim(),
        subject: composeSubject.trim(),
        body: composeBody,
      });
      onNotify('Saved draft to Gmail.');
      setComposeTo('');
      setComposeSubject('');
      setComposeBody('');
      setShowCompose(false);
      if (gmailLabel === 'DRAFT') {
        void loadGmail('DRAFT', gmailQuery);
      }
    } catch (err) {
      onApiError(err);
    } finally {
      setDraftSaving(false);
    }
  }

  function requestSendEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !composeTo.trim()) return;
    const to = composeTo.trim();
    const subject = composeSubject.trim() || '(No subject)';
    const body = composeBody;
    const preview =
      body.trim().length > 140 ? `${body.trim().slice(0, 140)}…` : body.trim() || '(Empty body)';

    onRequestConfirm({
      title: 'Send email via Gmail?',
      description: 'Review the recipient and message details before sending from your Google account.',
      items: [`To: ${to}`, `Subject: ${subject}`, `Preview: ${preview}`],
      confirmLabel: 'Send Email',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await sendGmailMessage(accessToken, { to, subject, body });
          onNotify(`Email sent to ${to}.`);
          setComposeTo('');
          setComposeSubject('');
          setComposeBody('');
          setShowCompose(false);
          onCloseConfirm();
          if (gmailLabel === 'SENT') {
            void loadGmail('SENT', gmailQuery);
          }
        } catch (err) {
          onApiError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  async function handleSaveEmailAsOpportunity(msg: GmailMessageSummary) {
    await onQuickAdd('opportunities', {
      title: msg.subject,
      organization: parseSenderName(msg.from),
      type: 'Internship',
      status: 'Saved',
      deadline: '',
      link: `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(msg.threadId)}`,
    });
    onNotify('Saved email to Internships & Jobs / Opportunities.');
  }

  async function handleAddEmailTask(msg: GmailMessageSummary) {
    await onQuickAdd('tasks', {
      title: `Follow up: ${msg.subject}`,
      category: 'Application',
      status: 'Pending',
      due_date: '',
    });
    onNotify('Added follow-up task to Roadmap.');
  }

  async function handleSmartParseEmail(msg: GmailMessageSummary) {
    setParseBusy(true);
    setParseError('');
    setParsedDraft(null);
    try {
      const res = await request<{
        summary: string;
        opportunity: {
          detected: boolean;
          title: string;
          organization: string;
          type: string;
          status: string;
          deadline: string;
          link: string;
        };
        tasks: Array<{ title: string; category: string; due_date: string }>;
      }>('/ai/parse-email', {
        method: 'POST',
        body: JSON.stringify({
          subject: msg.subject,
          from: msg.from,
          body: msg.bodyText || msg.snippet || '',
        }),
      });
      const fallbackLink = `https://mail.google.com/mail/u/0/#all/${encodeURIComponent(msg.threadId)}`;
      setParsedDraft({
        emailId: msg.id,
        summary: res.summary || '',
        includeOpp: Boolean(res.opportunity?.detected),
        opp: {
          title: res.opportunity?.title || msg.subject,
          organization: res.opportunity?.organization || parseSenderName(msg.from),
          type: res.opportunity?.type || 'Internship',
          status: res.opportunity?.status || 'Saved',
          deadline: res.opportunity?.deadline || '',
          link: res.opportunity?.link || fallbackLink,
        },
        tasks: (res.tasks || []).map((t) => ({
          include: true,
          title: t.title,
          category: t.category || 'Application',
          due_date: t.due_date || '',
        })),
      });
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Could not parse email.');
    } finally {
      setParseBusy(false);
    }
  }

  async function handleSaveParsedDraft() {
    if (!parsedDraft) return;
    setSavingParsed(true);
    try {
      let savedCount = 0;
      if (parsedDraft.includeOpp && parsedDraft.opp.title.trim()) {
        await onQuickAdd('opportunities', {
          title: parsedDraft.opp.title.trim(),
          organization: parsedDraft.opp.organization.trim(),
          type: parsedDraft.opp.type,
          status: parsedDraft.opp.status,
          deadline: parsedDraft.opp.deadline.trim(),
          link: parsedDraft.opp.link.trim(),
        });
        savedCount += 1;
      }
      for (const task of parsedDraft.tasks) {
        if (task.include && task.title.trim()) {
          await onQuickAdd('tasks', {
            title: task.title.trim(),
            category: task.category,
            status: 'Pending',
            due_date: task.due_date.trim(),
          });
          savedCount += 1;
        }
      }
      if (savedCount === 0) {
        onNotify('Select at least one opportunity or task to save.');
      } else {
        onNotify(`Saved ${savedCount} item${savedCount > 1 ? 's' : ''} from email.`);
        setParsedDraft(null);
      }
    } catch (err) {
      onApiError(err);
    } finally {
      setSavingParsed(false);
    }
  }

  // ── Google Chat loaders & handlers ─────────────────────────────────────────
  const loadChatSpaces = useCallback(async () => {
    if (!accessToken) return;
    setChatLoading(true);
    setChatError('');
    try {
      const spaces = await listChatSpaces(accessToken);
      setChatSpaces(spaces);
      setSelectedSpaceName((prev) =>
        prev && spaces.some((s) => s.name === prev) ? prev : spaces[0]?.name ?? null
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to load Google Chat spaces.';
      setChatError(message);
      onApiError(err);
    } finally {
      setChatLoading(false);
    }
  }, [accessToken, onApiError]);

  const loadChatMessages = useCallback(
    async (spaceName: string) => {
      if (!accessToken) return;
      setChatMessagesLoading(true);
      setChatError('');
      try {
        const msgs = await listChatMessages(accessToken, spaceName, 30);
        setChatMessages(msgs);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to load Google Chat messages.';
        setChatError(message);
        onApiError(err);
      } finally {
        setChatMessagesLoading(false);
      }
    },
    [accessToken, onApiError]
  );

  useEffect(() => {
    if (mode === 'chat' && accessToken && !needsAuth) {
      void loadChatSpaces();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, accessToken, needsAuth]);

  useEffect(() => {
    if (mode === 'chat' && accessToken && !needsAuth && selectedSpaceName) {
      void loadChatMessages(selectedSpaceName);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, accessToken, needsAuth, selectedSpaceName]);

  function requestCreateSpace(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !newSpaceName.trim()) return;
    const displayName = newSpaceName.trim();
    const spaceType = newSpaceType;

    onRequestConfirm({
      title: 'Create Google Chat space?',
      description: 'This creates a new space in your connected Google Workspace Chat account.',
      items: [`Name: ${displayName}`, `Type: ${spaceType === 'SPACE' ? 'Space' : 'Group chat'}`],
      confirmLabel: 'Create Space',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          const created = await createChatSpace(accessToken, displayName, spaceType);
          setChatSpaces((prev) => [created, ...prev]);
          setSelectedSpaceName(created.name);
          setNewSpaceName('');
          onNotify(`Created Chat space "${created.displayName || displayName}".`);
          onCloseConfirm();
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to create Chat space.';
          setChatError(message);
          onApiError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestSendChatMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !selectedSpaceName || !chatDraft.trim()) return;
    const text = chatDraft.trim();
    const space = chatSpaces.find((s) => s.name === selectedSpaceName);
    const spaceLabel = space?.displayName || selectedSpaceName;

    onRequestConfirm({
      title: 'Send Google Chat message?',
      description: 'This message will be posted immediately to the selected Chat space.',
      items: [`Space: ${spaceLabel}`, `Message: ${text.length > 140 ? `${text.slice(0, 140)}…` : text}`],
      confirmLabel: 'Send Message',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          const sent = await sendChatMessage(accessToken, selectedSpaceName, text);
          setChatMessages((prev) => [...prev, sent]);
          setChatDraft('');
          onNotify('Message sent to Google Chat.');
          onCloseConfirm();
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to send Chat message.';
          setChatError(message);
          onApiError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  function requestDeleteChatMessage(msg: ChatMessage) {
    if (!accessToken) return;
    const snippet = msg.text || msg.formattedText || 'Chat message';
    onRequestConfirm({
      title: 'Delete Google Chat message?',
      description: 'This permanently removes the message from the Chat space.',
      items: [snippet.length > 120 ? `${snippet.slice(0, 120)}…` : snippet],
      confirmLabel: 'Delete Message',
      destructive: true,
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await deleteChatMessage(accessToken, msg.name);
          setChatMessages((prev) => prev.filter((m) => m.name !== msg.name));
          onNotify('Deleted Google Chat message.');
          onCloseConfirm();
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to delete Chat message.';
          setChatError(message);
          onApiError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  // ── Google Forms loaders & handlers ────────────────────────────────────────
  const loadDriveForms = useCallback(async () => {
    if (!accessToken) return;
    setFormsLoading(true);
    try {
      const files = await listDriveForms(accessToken);
      setFormFiles(files);
    } catch (err) {
      onApiError(err);
    } finally {
      setFormsLoading(false);
    }
  }, [accessToken, onApiError]);

  const loadFormDetails = useCallback(
    async (rawFormId: string) => {
      if (!accessToken) return;
      const formId = extractFormIdFromInput(rawFormId);
      if (!formId) return;
      setFormDetailLoading(true);
      setResponsesLoading(true);
      try {
        const [detail, responses] = await Promise.all([
          getGoogleForm(accessToken, formId),
          listGoogleFormResponses(accessToken, formId).catch(() => []),
        ]);
        setSelectedForm(detail);
        setFormResponses(responses);
      } catch (err) {
        onApiError(err);
      } finally {
        setFormDetailLoading(false);
        setResponsesLoading(false);
      }
    },
    [accessToken, onApiError]
  );

  useEffect(() => {
    if (mode === 'forms' && accessToken && !needsAuth) {
      void loadDriveForms();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, accessToken, needsAuth]);

  async function handleCreateForm(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !newFormTitle.trim()) return;
    setCreatingForm(true);
    try {
      const created = await createGoogleForm(accessToken, newFormTitle.trim());
      setNewFormTitle('');
      setSelectedForm(created);
      setFormResponses([]);
      onNotify(`Created Google Form "${created.info?.title || 'Untitled Form'}".`);
      void loadDriveForms();
    } catch (err) {
      onApiError(err);
    } finally {
      setCreatingForm(false);
    }
  }

  function requestAddQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!accessToken || !selectedForm || !questionTitle.trim()) return;
    const title = questionTitle.trim();
    const kind = questionKind;
    const required = questionRequired;
    const options =
      kind === 'RADIO' || kind === 'CHECKBOX'
        ? questionOptionsInput
            .split(/[,\n]/)
            .map((o) => o.trim())
            .filter(Boolean)
        : undefined;
    const insertIndex = selectedForm.items?.length ?? 0;

    const previewItems = [
      `Form: ${selectedForm.info?.title || selectedForm.formId}`,
      `Question: ${title} (${QUESTION_KINDS.find((k) => k.id === kind)?.label || kind})`,
      ...(options && options.length > 0 ? [`Options: ${options.join(', ')}`] : []),
    ];

    onRequestConfirm({
      title: 'Add question to Google Form?',
      description: 'This updates the live Google Form structure with a new question item.',
      items: previewItems,
      confirmLabel: 'Add Question',
      onConfirm: async () => {
        setConfirmBusy(true);
        try {
          await addGoogleFormQuestion(accessToken, selectedForm.formId, {
            title,
            kind,
            required,
            options,
            index: insertIndex,
          });
          setQuestionTitle('');
          setQuestionOptionsInput('');
          setQuestionRequired(false);
          onNotify('Added question to Google Form.');
          onCloseConfirm();
          await loadFormDetails(selectedForm.formId);
        } catch (err) {
          onApiError(err);
        } finally {
          setConfirmBusy(false);
        }
      },
    });
  }

  const questionTitleById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of selectedForm?.items || []) {
      const qid = item.questionItem?.question?.questionId;
      if (qid) {
        map[qid] = item.title || 'Untitled question';
      }
    }
    return map;
  }, [selectedForm]);

  // ── Shared Auth Gate ───────────────────────────────────────────────────────
  if (needsAuth || !accessToken) {
    return (
      <div className="rounded-lg border border-dashed border-outline bg-surface p-8 text-center space-y-3">
        <p className="text-sm text-ink-secondary">
          Sign in or reconnect Google Workspace to access{' '}
          {mode === 'gmail' ? 'Gmail' : mode === 'chat' ? 'Google Chat' : 'Google Forms'}.
        </p>
        <GoogleSignInButton
          onClick={onGoogleLogin}
          disabled={isLoggingIn}
          label={isLoggingIn ? 'Connecting Google...' : 'Connect Google Workspace'}
        />
      </div>
    );
  }

  // ── GMAIL UI ───────────────────────────────────────────────────────────────
  if (mode === 'gmail') {
    return (
      <div className="space-y-5">
        <div className="rounded-lg border border-outline bg-surface p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {GMAIL_LABELS.map((lbl) => (
              <button
                key={lbl.id}
                type="button"
                onClick={() => setGmailLabel(lbl.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                  gmailLabel === lbl.id
                    ? 'bg-ocean text-ocean-contrast'
                    : 'border border-outline bg-surface-low text-ink-secondary hover:text-ink'
                }`}
              >
                {lbl.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadGmail(gmailLabel, gmailQuery);
              }}
              className="flex items-center gap-1.5"
            >
              <div className="relative">
                <Search
                  size={14}
                  className="text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="text"
                  value={gmailQuery}
                  onChange={(e) => setGmailQuery(e.target.value)}
                  placeholder="Search emails..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink w-48 sm:w-56"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
              >
                Filter
              </button>
            </form>

            <button
              type="button"
              onClick={() => void loadGmail(gmailLabel, gmailQuery)}
              disabled={gmailLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={13} className={gmailLoading ? 'animate-spin' : ''} />
              Refresh
            </button>

            <button
              type="button"
              onClick={() => setShowCompose((prev) => !prev)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
            >
              {showCompose ? <X size={13} /> : <Plus size={13} />}
              {showCompose ? 'Close Compose' : 'Compose'}
            </button>
          </div>
        </div>

        {showCompose && (
          <form
            onSubmit={requestSendEmail}
            className="rounded-lg border border-outline bg-surface p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-ink">New Email</h3>
              <span className="text-[11px] text-ink-muted">
                Sending requires confirmation before dispatch
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="email"
                required
                value={composeTo}
                onChange={(e) => setComposeTo(e.target.value)}
                placeholder="To (e.g., recruiter@company.com)"
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
              />
              <input
                type="text"
                required
                value={composeSubject}
                onChange={(e) => setComposeSubject(e.target.value)}
                placeholder="Subject"
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
              />
            </div>

            <textarea
              rows={5}
              value={composeBody}
              onChange={(e) => setComposeBody(e.target.value)}
              placeholder="Write your plain-text message..."
              className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
            />

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={draftSaving}
                onClick={() => void handleSaveDraft()}
                className="px-3.5 py-2 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
              >
                {draftSaving ? 'Saving draft...' : 'Save Draft'}
              </button>
              <button
                type="submit"
                disabled={!composeTo.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
              >
                <Send size={13} />
                Send Email
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Message List */}
          <div className="lg:col-span-5 rounded-lg border border-outline bg-surface overflow-hidden">
            <div className="px-4 py-3 border-b border-divider flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                {GMAIL_LABELS.find((l) => l.id === gmailLabel)?.label || 'Messages'}
              </span>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {gmailMessages.length}
              </span>
            </div>

            {gmailLoading ? (
              <div className="p-4 space-y-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-14 rounded-md bg-surface-low animate-pulse"
                  />
                ))}
              </div>
            ) : gmailMessages.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-sm text-ink-secondary">
                <Inbox size={22} className="mx-auto text-ink-muted" />
                <p>No emails found for this label or search.</p>
              </div>
            ) : (
              <ul className="divide-y divide-divider max-h-[540px] overflow-y-auto">
                {gmailMessages.map((msg) => {
                  const active = msg.id === selectedEmailId;
                  return (
                    <li key={msg.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEmailId(msg.id);
                          setParseError('');
                          if (parsedDraft?.emailId !== msg.id) setParsedDraft(null);
                        }}
                        className={`w-full text-left px-4 py-3 transition-colors cursor-pointer ${
                          active ? 'bg-surface-muted' : 'hover:bg-surface-low'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`text-xs truncate ${
                              msg.isUnread
                                ? 'font-bold text-ink'
                                : 'font-medium text-ink-secondary'
                            }`}
                          >
                            {parseSenderName(msg.from)}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {msg.isStarred && (
                              <Star size={12} className="text-status-warn fill-current" />
                            )}
                            <span className="text-[10px] text-ink-muted tabular-nums">
                              {formatDateCompact(msg.date)}
                            </span>
                          </div>
                        </div>
                        <p
                          className={`text-xs truncate mt-0.5 ${
                            msg.isUnread ? 'font-semibold text-ink' : 'text-ink-secondary'
                          }`}
                        >
                          {msg.subject}
                        </p>
                        <p className="text-[11px] text-ink-muted truncate mt-0.5">
                          {msg.snippet}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Reading Pane */}
          <div className="lg:col-span-7 rounded-lg border border-outline bg-surface p-5 space-y-4 min-h-[360px]">
            {!selectedEmail ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-12 text-sm text-ink-secondary gap-2">
                <Mail size={24} className="text-ink-muted" />
                <p>Select an email to read its contents or take action.</p>
              </div>
            ) : (
              <>
                <div className="space-y-2 border-b border-divider pb-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-lg font-bold text-ink leading-snug">
                      {selectedEmail.subject}
                    </h3>
                    <span className="text-[11px] text-ink-muted shrink-0 tabular-nums">
                      {formatDateCompact(selectedEmail.date)}
                    </span>
                  </div>
                  <div className="text-xs text-ink-secondary space-y-0.5 break-all">
                    <p>
                      <strong className="text-ink">From:</strong> {selectedEmail.from}
                    </p>
                    {selectedEmail.to && (
                      <p>
                        <strong className="text-ink">To:</strong> {selectedEmail.to}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={gmailActionBusy}
                    onClick={() => void handleToggleRead(selectedEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                  >
                    {selectedEmail.isUnread ? <MailOpen size={13} /> : <Mail size={13} />}
                    {selectedEmail.isUnread ? 'Mark read' : 'Mark unread'}
                  </button>
                  <button
                    type="button"
                    disabled={gmailActionBusy}
                    onClick={() => void handleToggleStar(selectedEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                  >
                    <Star
                      size={13}
                      className={selectedEmail.isStarred ? 'text-status-warn fill-current' : ''}
                    />
                    {selectedEmail.isStarred ? 'Unstar' : 'Star'}
                  </button>
                  <button
                    type="button"
                    disabled={parseBusy}
                    onClick={() => void handleSmartParseEmail(selectedEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-60"
                  >
                    {parseBusy ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <Sparkles size={13} />
                    )}
                    {parseBusy ? 'Parsing...' : 'Smart Parse'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveEmailAsOpportunity(selectedEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <Briefcase size={13} />
                    Save Role
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAddEmailTask(selectedEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    <ListChecks size={13} />
                    Add Task
                  </button>
                  <button
                    type="button"
                    onClick={() => requestTrashEmail(selectedEmail)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-status-danger/40 bg-status-danger-bg text-status-danger hover:opacity-90 cursor-pointer ml-auto"
                  >
                    <Trash2 size={13} />
                    Trash
                  </button>
                </div>

                {parseError && (
                  <div
                    role="alert"
                    className="rounded-md border border-status-danger/40 bg-status-danger-bg px-3 py-2 text-xs text-status-danger"
                  >
                    {parseError}
                  </div>
                )}

                {parsedDraft && parsedDraft.emailId === selectedEmail.id && (
                  <div className="rounded-lg border border-ocean/40 bg-surface-low p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                          <Sparkles size={13} className="text-electric-text" />
                          Parsed from email — review before saving
                        </p>
                        {parsedDraft.summary && (
                          <p className="text-[11px] text-ink-secondary mt-0.5">
                            {parsedDraft.summary}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setParsedDraft(null)}
                        aria-label="Close parsed preview"
                        className="p-1 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <X size={14} />
                      </button>
                    </div>

                    {/* Opportunity Draft */}
                    <div className="rounded-md border border-outline bg-surface p-3 space-y-2.5">
                      <label className="flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                        <input
                          type="checkbox"
                          checked={parsedDraft.includeOpp}
                          onChange={(e) =>
                            setParsedDraft((prev) =>
                              prev ? { ...prev, includeOpp: e.target.checked } : prev
                            )
                          }
                          className="rounded border-outline"
                        />
                        Save as Role / Opportunity
                      </label>
                      {parsedDraft.includeOpp && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={parsedDraft.opp.title}
                            onChange={(e) =>
                              setParsedDraft((prev) =>
                                prev
                                  ? { ...prev, opp: { ...prev.opp, title: e.target.value } }
                                  : prev
                              )
                            }
                            placeholder="Role or opportunity title"
                            className="px-2.5 py-1.5 text-xs rounded border border-outline bg-canvas text-ink"
                          />
                          <input
                            type="text"
                            value={parsedDraft.opp.organization}
                            onChange={(e) =>
                              setParsedDraft((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      opp: { ...prev.opp, organization: e.target.value },
                                    }
                                  : prev
                              )
                            }
                            placeholder="Company / Organization"
                            className="px-2.5 py-1.5 text-xs rounded border border-outline bg-canvas text-ink"
                          />
                          <select
                            value={parsedDraft.opp.type}
                            onChange={(e) =>
                              setParsedDraft((prev) =>
                                prev
                                  ? { ...prev, opp: { ...prev.opp, type: e.target.value } }
                                  : prev
                              )
                            }
                            className="px-2.5 py-1.5 text-xs rounded border border-outline bg-canvas text-ink"
                          >
                            <option value="Internship">Internship</option>
                            <option value="Job">Job</option>
                            <option value="Hackathon">Hackathon</option>
                            <option value="Competition">Competition</option>
                            <option value="Scholarship">Scholarship</option>
                            <option value="Event">Event</option>
                            <option value="Program">Program</option>
                            <option value="Other">Other</option>
                          </select>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={parsedDraft.opp.status}
                              onChange={(e) =>
                                setParsedDraft((prev) =>
                                  prev
                                    ? { ...prev, opp: { ...prev.opp, status: e.target.value } }
                                    : prev
                                )
                              }
                              className="px-2 py-1.5 text-xs rounded border border-outline bg-canvas text-ink"
                            >
                              <option value="Saved">Saved</option>
                              <option value="Interested">Interested</option>
                              <option value="Applied">Applied</option>
                              <option value="Shortlisted">Shortlisted</option>
                              <option value="Rejected">Rejected</option>
                              <option value="Completed">Completed</option>
                            </select>
                            <input
                              type="date"
                              value={parsedDraft.opp.deadline}
                              onChange={(e) =>
                                setParsedDraft((prev) =>
                                  prev
                                    ? { ...prev, opp: { ...prev.opp, deadline: e.target.value } }
                                    : prev
                                )
                              }
                              className="px-2 py-1.5 text-xs rounded border border-outline bg-canvas text-ink"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Tasks Draft */}
                    {parsedDraft.tasks.length > 0 && (
                      <div className="rounded-md border border-outline bg-surface p-3 space-y-2">
                        <p className="text-xs font-semibold text-ink">
                          Extracted follow-up tasks ({parsedDraft.tasks.length})
                        </p>
                        <div className="space-y-2">
                          {parsedDraft.tasks.map((task, idx) => (
                            <div
                              key={idx}
                              className="flex flex-col sm:flex-row sm:items-center gap-2"
                            >
                              <label className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={task.include}
                                  onChange={(e) =>
                                    setParsedDraft((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            tasks: prev.tasks.map((t, i) =>
                                              i === idx ? { ...t, include: e.target.checked } : t
                                            ),
                                          }
                                        : prev
                                    )
                                  }
                                  className="rounded border-outline shrink-0"
                                />
                                <input
                                  type="text"
                                  value={task.title}
                                  onChange={(e) =>
                                    setParsedDraft((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            tasks: prev.tasks.map((t, i) =>
                                              i === idx ? { ...t, title: e.target.value } : t
                                            ),
                                          }
                                        : prev
                                    )
                                  }
                                  className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded border border-outline bg-canvas text-ink"
                                />
                              </label>
                              <input
                                type="date"
                                value={task.due_date}
                                onChange={(e) =>
                                  setParsedDraft((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          tasks: prev.tasks.map((t, i) =>
                                            i === idx ? { ...t, due_date: e.target.value } : t
                                          ),
                                        }
                                      : prev
                                  )
                                }
                                className="px-2 py-1 text-xs rounded border border-outline bg-canvas text-ink w-36 shrink-0"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setParsedDraft(null)}
                        className="px-3 py-1.5 text-xs font-medium rounded-md border border-outline bg-surface text-ink-secondary hover:text-ink cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={savingParsed}
                        onClick={() => void handleSaveParsedDraft()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-60"
                      >
                        {savingParsed ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Check size={13} />
                        )}
                        {savingParsed ? 'Saving...' : 'Save selected'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="rounded-md border border-divider bg-canvas p-4 max-h-[380px] overflow-y-auto">
                  <p className="text-sm text-ink whitespace-pre-wrap leading-relaxed break-words">
                    {selectedEmail.bodyText || '(No text content)'}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── GOOGLE CHAT UI ─────────────────────────────────────────────────────────
  if (mode === 'chat') {
    const activeSpace = chatSpaces.find((s) => s.name === selectedSpaceName) || null;

    return (
      <div className="space-y-5">
        <div className="rounded-lg border border-outline bg-surface-low px-4 py-3 flex items-start gap-3 text-xs text-ink-secondary">
          <Info size={16} className="text-electric-text shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-ink">Google Chat prerequisites:</strong> (1) Requires a{' '}
            <strong className="text-ink">Business or Enterprise Google Workspace account</strong>{' '}
            (consumer <span className="font-mono">@gmail.com</span> accounts are not supported by
            the Chat API). (2) A one-time Chat app setup (App name, Avatar URL, Description) is
            required in{' '}
            <a
              href={CHAT_CONSOLE_CONFIG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="underline text-electric-text hover:opacity-80 inline-flex items-center gap-0.5"
            >
              Google Cloud Console
              <ExternalLink size={11} />
            </a>
            .
          </p>
        </div>

        {chatError && (
          <div
            role="alert"
            className="rounded-lg border border-status-danger/40 bg-status-danger-bg px-4 py-3 text-xs text-status-danger space-y-1.5"
          >
            <p className="font-semibold break-words">{chatError}</p>
            {chatError.toLowerCase().includes('chat app not found') && (
              <p>
                Configure your Chat app in the console to enable live spaces and messages:{' '}
                <a
                  href={CHAT_CONSOLE_CONFIG_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline font-semibold inline-flex items-center gap-1"
                >
                  Open Google Chat API Configuration
                  <ExternalLink size={12} />
                </a>
              </p>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Spaces Sidebar */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-lg border border-outline bg-surface overflow-hidden">
              <div className="px-4 py-3 border-b border-divider flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Chat Spaces</span>
                <button
                  type="button"
                  onClick={() => void loadChatSpaces()}
                  disabled={chatLoading}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={12} className={chatLoading ? 'animate-spin' : ''} />
                  Refresh
                </button>
              </div>

              {chatLoading ? (
                <div className="p-4 space-y-2">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-10 rounded-md bg-surface-low animate-pulse" />
                  ))}
                </div>
              ) : chatSpaces.length === 0 ? (
                <div className="p-6 text-center text-xs text-ink-secondary space-y-1">
                  <MessageSquare size={20} className="mx-auto text-ink-muted" />
                  <p>No Chat spaces found.</p>
                </div>
              ) : (
                <ul className="divide-y divide-divider max-h-[340px] overflow-y-auto">
                  {chatSpaces.map((space) => {
                    const active = space.name === selectedSpaceName;
                    return (
                      <li key={space.name}>
                        <button
                          type="button"
                          onClick={() => setSelectedSpaceName(space.name)}
                          className={`w-full text-left px-4 py-2.5 cursor-pointer transition-colors ${
                            active ? 'bg-surface-muted' : 'hover:bg-surface-low'
                          }`}
                        >
                          <p className="text-xs font-semibold text-ink truncate">
                            {space.displayName || space.name}
                          </p>
                          <p className="text-[10px] text-ink-muted uppercase tracking-wide">
                            {space.spaceType || space.type || 'SPACE'}
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <form
              onSubmit={requestCreateSpace}
              className="rounded-lg border border-outline bg-surface p-4 space-y-3"
            >
              <h3 className="font-display text-sm font-bold text-ink">Create Space</h3>
              <input
                type="text"
                required
                value={newSpaceName}
                onChange={(e) => setNewSpaceName(e.target.value)}
                placeholder="e.g., Interview Prep Cohort"
                className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
              />
              <select
                value={newSpaceType}
                onChange={(e) => setNewSpaceType(e.target.value as 'SPACE' | 'GROUP_CHAT')}
                className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
              >
                <option value="SPACE">Space</option>
                <option value="GROUP_CHAT">Group chat</option>
              </select>
              <button
                type="submit"
                disabled={!newSpaceName.trim()}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
              >
                <Plus size={13} />
                Create Space
              </button>
            </form>
          </div>

          {/* Messages Panel */}
          <div className="lg:col-span-8 rounded-lg border border-outline bg-surface flex flex-col min-h-[460px]">
            <div className="px-4 py-3 border-b border-divider flex items-center justify-between">
              <div>
                <h3 className="font-display text-sm font-bold text-ink">
                  {activeSpace?.displayName || activeSpace?.name || 'Select a space'}
                </h3>
                {activeSpace && (
                  <p className="text-[11px] text-ink-muted font-mono">{activeSpace.name}</p>
                )}
              </div>
              {activeSpace && (
                <button
                  type="button"
                  onClick={() => void loadChatMessages(activeSpace.name)}
                  disabled={chatMessagesLoading}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={12} className={chatMessagesLoading ? 'animate-spin' : ''} />
                  Reload
                </button>
              )}
            </div>

            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[360px]">
              {!activeSpace ? (
                <div className="h-full flex flex-col items-center justify-center text-sm text-ink-secondary py-12 gap-2">
                  <MessageSquare size={22} className="text-ink-muted" />
                  <p>Choose a Google Chat space to view and post messages.</p>
                </div>
              ) : chatMessagesLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-12 rounded-md bg-surface-low animate-pulse" />
                  ))}
                </div>
              ) : chatMessages.length === 0 ? (
                <p className="text-center text-xs text-ink-secondary py-12">
                  No messages in this space yet.
                </p>
              ) : (
                chatMessages.map((msg) => (
                  <div
                    key={msg.name}
                    className="rounded-md border border-divider bg-canvas p-3 flex items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-semibold text-ink">
                          {msg.sender?.displayName || msg.sender?.name || 'Member'}
                        </span>
                        <span className="text-ink-muted tabular-nums">
                          {formatDateCompact(msg.createTime)}
                        </span>
                      </div>
                      <p className="text-xs text-ink whitespace-pre-wrap break-words">
                        {msg.text || msg.formattedText || ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => requestDeleteChatMessage(msg)}
                      title="Delete message"
                      className="p-1.5 rounded-md text-ink-muted hover:text-status-danger cursor-pointer shrink-0"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))
              )}
            </div>

            {activeSpace && (
              <form
                onSubmit={requestSendChatMessage}
                className="p-3 border-t border-divider flex items-center gap-2"
              >
                <input
                  type="text"
                  value={chatDraft}
                  onChange={(e) => setChatDraft(e.target.value)}
                  placeholder="Write a message to this space..."
                  className="flex-1 px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
                />
                <button
                  type="submit"
                  disabled={!chatDraft.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
                >
                  <Send size={13} />
                  Send
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── GOOGLE FORMS UI ────────────────────────────────────────────────────────
  const responderUrl = safeExternalUrl(
    selectedForm?.responderUri ||
      (selectedForm?.formId
        ? `https://docs.google.com/forms/d/${encodeURIComponent(selectedForm.formId)}/viewform`
        : null)
  );
  const editFormUrl = safeExternalUrl(
    selectedForm?.formId
      ? `https://docs.google.com/forms/d/${encodeURIComponent(selectedForm.formId)}/edit`
      : null
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left column: Forms list + create + load by URL/ID */}
      <div className="lg:col-span-4 space-y-4">
        <form
          onSubmit={handleCreateForm}
          className="rounded-lg border border-outline bg-surface p-4 space-y-3"
        >
          <h3 className="font-display text-sm font-bold text-ink">Create Google Form</h3>
          <input
            type="text"
            required
            value={newFormTitle}
            onChange={(e) => setNewFormTitle(e.target.value)}
            placeholder="e.g., Peer Feedback Survey"
            className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
          />
          <button
            type="submit"
            disabled={creatingForm || !newFormTitle.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
          >
            <FilePlus2 size={13} />
            {creatingForm ? 'Creating...' : 'Create Form'}
          </button>
        </form>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadFormDetails(formIdInput);
          }}
          className="rounded-lg border border-outline bg-surface p-4 space-y-2.5"
        >
          <label className="block text-xs font-semibold text-ink">
            Load Form by ID or URL
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={formIdInput}
              onChange={(e) => setFormIdInput(e.target.value)}
              placeholder="Paste Form URL or ID..."
              className="flex-1 px-3 py-1.5 text-xs rounded-md border border-outline bg-canvas text-ink"
            />
            <button
              type="submit"
              disabled={!formIdInput.trim()}
              className="px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
            >
              Load
            </button>
          </div>
        </form>

        <div className="rounded-lg border border-outline bg-surface overflow-hidden">
          <div className="px-4 py-3 border-b border-divider flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">Forms in Drive</span>
            <button
              type="button"
              onClick={() => void loadDriveForms()}
              disabled={formsLoading}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={formsLoading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>

          {formsLoading ? (
            <div className="p-4 space-y-2">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-10 rounded-md bg-surface-low animate-pulse" />
              ))}
            </div>
          ) : formFiles.length === 0 ? (
            <div className="p-6 text-center text-xs text-ink-secondary space-y-1">
              <ClipboardList size={20} className="mx-auto text-ink-muted" />
              <p>No Google Forms found in your Drive yet.</p>
            </div>
          ) : (
            <ul className="divide-y divide-divider max-h-[340px] overflow-y-auto">
              {formFiles.map((file) => {
                const active = selectedForm?.formId === file.id;
                return (
                  <li key={file.id}>
                    <button
                      type="button"
                      onClick={() => void loadFormDetails(file.id)}
                      className={`w-full text-left px-4 py-2.5 cursor-pointer transition-colors ${
                        active ? 'bg-surface-muted' : 'hover:bg-surface-low'
                      }`}
                    >
                      <p className="text-xs font-semibold text-ink truncate">{file.name}</p>
                      <p className="text-[10px] text-ink-muted font-mono truncate">{file.id}</p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Right column: Selected Form details, add question, responses */}
      <div className="lg:col-span-8 space-y-5">
        {formDetailLoading ? (
          <div className="rounded-lg border border-outline bg-surface p-6 space-y-3">
            <div className="h-6 w-1/2 rounded bg-surface-low animate-pulse" />
            <div className="h-24 rounded bg-surface-low animate-pulse" />
          </div>
        ) : !selectedForm ? (
          <div className="rounded-lg border border-dashed border-outline bg-surface p-10 text-center space-y-2 text-sm text-ink-secondary">
            <ClipboardList size={24} className="mx-auto text-ink-muted" />
            <p>Select a Google Form from Drive, paste its URL, or create a new one.</p>
          </div>
        ) : (
          <>
            <section className="rounded-lg border border-outline bg-surface p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-ink">
                    {selectedForm.info?.title || 'Untitled Form'}
                  </h3>
                  {selectedForm.info?.description && (
                    <p className="text-xs text-ink-secondary mt-1">
                      {selectedForm.info.description}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {responderUrl && (
                    <a
                      href={responderUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md border border-outline bg-surface-low text-ink-secondary hover:text-ink"
                    >
                      Responder Link
                      <ExternalLink size={12} />
                    </a>
                  )}
                  {editFormUrl && (
                    <a
                      href={editFormUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast"
                    >
                      Edit in Forms
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-divider">
                <h4 className="text-xs font-semibold text-ink">
                  Questions ({selectedForm.items?.length ?? 0})
                </h4>
                {!selectedForm.items || selectedForm.items.length === 0 ? (
                  <p className="text-xs text-ink-secondary">
                    No questions yet. Use the form below to add your first question.
                  </p>
                ) : (
                  <ol className="space-y-2">
                    {selectedForm.items.map((item, idx) => {
                      const q = item.questionItem?.question;
                      const kindLabel = q?.textQuestion
                        ? q.textQuestion.paragraph
                          ? 'Paragraph'
                          : 'Short answer'
                        : q?.choiceQuestion
                        ? q.choiceQuestion.type || 'Choice'
                        : q?.scaleQuestion
                        ? `Scale ${q.scaleQuestion.low ?? 1}–${q.scaleQuestion.high ?? 5}`
                        : 'Item';
                      return (
                        <li
                          key={item.itemId || idx}
                          className="rounded-md border border-divider bg-canvas px-3 py-2.5 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-ink">
                              {idx + 1}. {item.title || 'Untitled question'}
                              {q?.required && (
                                <span className="text-status-danger ml-1">*</span>
                              )}
                            </p>
                            {q?.choiceQuestion?.options && q.choiceQuestion.options.length > 0 && (
                              <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                                Options: {q.choiceQuestion.options.map((o) => o.value).join(', ')}
                              </p>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-ink-muted shrink-0 uppercase">
                            {kindLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </section>

            {/* Add Question */}
            <form
              onSubmit={requestAddQuestion}
              className="rounded-lg border border-outline bg-surface p-5 space-y-3"
            >
              <h4 className="font-display text-sm font-bold text-ink">Add Question</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={questionTitle}
                  onChange={(e) => setQuestionTitle(e.target.value)}
                  placeholder="Question prompt..."
                  className="sm:col-span-2 px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
                />
                <select
                  value={questionKind}
                  onChange={(e) => setQuestionKind(e.target.value as NewFormQuestionKind)}
                  className="px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
                >
                  {QUESTION_KINDS.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </div>

              {(questionKind === 'RADIO' || questionKind === 'CHECKBOX') && (
                <input
                  type="text"
                  value={questionOptionsInput}
                  onChange={(e) => setQuestionOptionsInput(e.target.value)}
                  placeholder="Options separated by commas (e.g., Strongly Agree, Agree, Neutral)"
                  className="w-full px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink"
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={questionRequired}
                    onChange={(e) => setQuestionRequired(e.target.checked)}
                    className="rounded border-outline"
                  />
                  Required question
                </label>
                <button
                  type="submit"
                  disabled={!questionTitle.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer disabled:opacity-50"
                >
                  <Plus size={13} />
                  Add Question
                </button>
              </div>
            </form>

            {/* Responses Viewer */}
            <section className="rounded-lg border border-outline bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-display text-sm font-bold text-ink">
                  Responses ({formResponses.length})
                </h4>
                <button
                  type="button"
                  onClick={() => void loadFormDetails(selectedForm.formId)}
                  disabled={responsesLoading}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-ink-secondary hover:text-ink cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={12} className={responsesLoading ? 'animate-spin' : ''} />
                  Refresh responses
                </button>
              </div>

              {responsesLoading ? (
                <div className="h-16 rounded-md bg-surface-low animate-pulse" />
              ) : formResponses.length === 0 ? (
                <p className="text-xs text-ink-secondary">
                  No responses submitted yet. Share the responder link to collect entries.
                </p>
              ) : (
                <div className="space-y-3 max-h-[360px] overflow-y-auto">
                  {formResponses.map((resp) => (
                    <article
                      key={resp.responseId}
                      className="rounded-md border border-divider bg-canvas p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                        <span className="font-semibold text-ink">
                          {resp.respondentEmail || 'Anonymous respondent'}
                        </span>
                        <span className="tabular-nums">
                          {formatDateCompact(resp.lastSubmittedTime || resp.createTime)}
                        </span>
                      </div>
                      <dl className="space-y-1.5">
                        {Object.entries(resp.answers || {}).map(([qid, ans]) => {
                          const values = (ans.textAnswers?.answers || [])
                            .map((a) => a.value || '')
                            .filter(Boolean)
                            .join(', ');
                          return (
                            <div key={qid} className="text-xs">
                              <dt className="font-semibold text-ink-secondary">
                                {questionTitleById[qid] || qid}
                              </dt>
                              <dd className="text-ink break-words">{values || '—'}</dd>
                            </div>
                          );
                        })}
                      </dl>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
