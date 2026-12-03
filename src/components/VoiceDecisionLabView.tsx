import React, { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  Copy,
  FileAudio,
  Languages,
  Mic,
  MicOff,
  Plus,
  Scale,
  Send,
  Square,
  Upload,
  Volume2,
} from "lucide-react";
import { getAuthToken, request } from "../api";
import type { Opportunity, Project, ResourceType } from "../types";
import {
  blobToBase64,
  buildWebSocketUrl,
  GaplessPcmPlayer,
  pcmFloat32ToBase64,
} from "../utils/liveAudio";

type LabTab = "voice" | "transcribe" | "translate" | "decide";
type VoiceName = "Zephyr" | "Puck" | "Charon" | "Kore" | "Fenrir";
type VoiceRole = "mentor" | "interviewer" | "pitch" | "general";
type DecisionPreset = "project_readiness" | "resume_bullet" | "opportunity_fit" | "custom";

interface VoiceTurn {
  id: string;
  speaker: "You" | "Gemini";
  text: string;
}

interface DecisionAnswer {
  type: "noul" | "choice" | "score";
  noul?: number;
  choice?: string;
  score?: number;
  confidence: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

interface VoiceDecisionLabViewProps {
  projects: Project[];
  opportunities: Opportunity[];
  onQuickAdd: (resource: ResourceType, payload: Record<string, unknown>) => Promise<void>;
  onNotify: (msg: string) => void;
}

const VOICES: Array<{ id: VoiceName; desc: string }> = [
  { id: "Zephyr", desc: "Bright & natural" },
  { id: "Puck", desc: "Upbeat & energetic" },
  { id: "Kore", desc: "Clear & articulate" },
  { id: "Charon", desc: "Warm & grounded" },
  { id: "Fenrir", desc: "Crisp & direct" },
];

const VOICE_ROLES: Array<{ id: VoiceRole; label: string }> = [
  { id: "mentor", label: "Career Mentor" },
  { id: "interviewer", label: "Mock Interviewer" },
  { id: "pitch", label: "Elevator Pitch Coach" },
  { id: "general", label: "General Assistant" },
];

const TRANSLATE_LANGUAGES = [
  { code: "es", label: "Spanish" },
  { code: "fr", label: "French" },
  { code: "de", label: "German" },
  { code: "hi", label: "Hindi" },
  { code: "ja", label: "Japanese" },
  { code: "ko", label: "Korean" },
  { code: "zh", label: "Chinese (Mandarin)" },
  { code: "pt", label: "Portuguese" },
  { code: "ar", label: "Arabic" },
  { code: "it", label: "Italian" },
  { code: "te", label: "Telugu" },
  { code: "ta", label: "Tamil" },
  { code: "nl", label: "Dutch" },
  { code: "ru", label: "Russian" },
  { code: "en", label: "English" },
];

export function VoiceDecisionLabView({
  projects,
  opportunities,
  onQuickAdd,
  onNotify,
}: VoiceDecisionLabViewProps) {
  const [tab, setTab] = useState<LabTab>("voice");
  const [errorMsg, setErrorMsg] = useState("");

  // --- Live Audio Refs (shared cleanup across Live Voice / Live Transcribe / Live Translate) ---
  const wsRef = useRef<WebSocket | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<GaplessPcmPlayer | null>(null);
  const activeModeRef = useRef<LabTab | null>(null);

  // Voice Conversation state
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceConnecting, setVoiceConnecting] = useState(false);
  const [voiceName, setVoiceName] = useState<VoiceName>("Zephyr");
  const [voiceRole, setVoiceRole] = useState<VoiceRole>("mentor");
  const [voiceTurns, setVoiceTurns] = useState<VoiceTurn[]>([]);
  const [voiceTextNudge, setVoiceTextNudge] = useState("");

  // Transcription state
  const [transcribeMode, setTranscribeMode] = useState<"live" | "file">("live");
  const [liveTranscribeActive, setLiveTranscribeActive] = useState(false);
  const [interimText, setInterimText] = useState("");
  const [finalTranscript, setFinalTranscript] = useState("");
  const [fileBusy, setFileBusy] = useState(false);
  const [fileName, setFileName] = useState("");
  const [recordingClip, setRecordingClip] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Live Translation state
  const [translateActive, setTranslateActive] = useState(false);
  const [translateConnecting, setTranslateConnecting] = useState(false);
  const [targetLang, setTargetLang] = useState("es");
  const [sourceTranscript, setSourceTranscript] = useState("");
  const [translatedTranscript, setTranslatedTranscript] = useState("");

  // Decisions API state
  const [decisionPreset, setDecisionPreset] = useState<DecisionPreset>("project_readiness");
  const [decisionInput, setDecisionInput] = useState("");
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [decisionResults, setDecisionResults] = useState<Record<string, DecisionAnswer> | null>(null);
  const [customYesNo, setCustomYesNo] = useState("Does this submission demonstrate concrete technical ownership?");
  const [customChoicePrompt, setCustomChoicePrompt] = useState("Which seniority or readiness tier fits best?");
  const [customChoiceOptions, setCustomChoiceOptions] = useState(
    "starter: Needs clearer deliverables\ninterview_ready: Solid portfolio proof\nstandout: Production quality with clear metrics"
  );
  const [customScorePrompt, setCustomScorePrompt] = useState("Rate technical clarity from weakest to strongest.");
  const [customScoreLevels, setCustomScoreLevels] = useState(
    "Unclear goal\nBasic outline\nClear architecture & tools\nCompelling impact & metrics"
  );

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  async function stopLivePipeline() {
    activeModeRef.current = null;
    setVoiceActive(false);
    setVoiceConnecting(false);
    setLiveTranscribeActive(false);
    setTranslateActive(false);
    setTranslateConnecting(false);

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (micStreamRef.current) {
      for (const track of micStreamRef.current.getTracks()) {
        track.stop();
      }
      micStreamRef.current = null;
    }

    if (inputCtxRef.current && inputCtxRef.current.state !== "closed") {
      try {
        await inputCtxRef.current.close();
      } catch {
        // Ignore close error
      }
    }
    inputCtxRef.current = null;

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore close error
      }
      wsRef.current = null;
    }

    if (playerRef.current) {
      await playerRef.current.dispose();
      playerRef.current = null;
    }
  }

  useEffect(() => {
    return () => {
      void stopLivePipeline();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  async function startLiveSession(mode: "voice" | "transcribe" | "translate") {
    await stopLivePipeline();
    setErrorMsg("");

    const token = getAuthToken();
    if (!token) {
      setErrorMsg("Your session token is missing. Please sign in again.");
      return;
    }

    let wsPath = "";
    if (mode === "voice") {
      setVoiceConnecting(true);
      wsPath = `/ws/live-voice?token=${encodeURIComponent(token)}&voice=${encodeURIComponent(
        voiceName
      )}&role=${encodeURIComponent(voiceRole)}`;
    } else if (mode === "transcribe") {
      setLiveTranscribeActive(true);
      setInterimText("");
      wsPath = `/ws/live-transcribe?token=${encodeURIComponent(token)}`;
    } else {
      setTranslateConnecting(true);
      wsPath = `/ws/live-translate?token=${encodeURIComponent(token)}&targetLang=${encodeURIComponent(
        targetLang
      )}`;
    }

    activeModeRef.current = mode;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (activeModeRef.current !== mode) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      micStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputCtxRef.current = inputCtx;

      if (mode !== "transcribe") {
        playerRef.current = new GaplessPcmPlayer();
      }

      const ws = new WebSocket(buildWebSocketUrl(wsPath));
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            ready?: boolean;
            error?: string;
            audio?: string;
            interrupted?: boolean;
            inputTranscript?: string;
            outputTranscript?: string;
            transcript?: string;
            interimTranscript?: string;
            closed?: boolean;
          };

          if (msg.error) {
            setErrorMsg(msg.error);
            void stopLivePipeline();
            return;
          }

          if (msg.ready) {
            if (mode === "voice") {
              setVoiceConnecting(false);
              setVoiceActive(true);
            } else if (mode === "translate") {
              setTranslateConnecting(false);
              setTranslateActive(true);
            }
          }

          if (msg.audio && playerRef.current) {
            playerRef.current.enqueueBase64Pcm(msg.audio);
          }
          if (msg.interrupted && playerRef.current) {
            playerRef.current.interrupt();
          }

          if (mode === "voice") {
            if (msg.inputTranscript) {
              setVoiceTurns((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.speaker === "You") {
                  return [
                    ...prev.slice(0, -1),
                    { ...last, text: `${last.text} ${msg.inputTranscript}`.trim() },
                  ];
                }
                return [
                  ...prev,
                  { id: `${Date.now()}-u`, speaker: "You", text: msg.inputTranscript! },
                ];
              });
            }
            if (msg.outputTranscript) {
              setVoiceTurns((prev) => {
                const last = prev[prev.length - 1];
                if (last && last.speaker === "Gemini") {
                  return [
                    ...prev.slice(0, -1),
                    { ...last, text: `${last.text}${msg.outputTranscript}` },
                  ];
                }
                return [
                  ...prev,
                  { id: `${Date.now()}-g`, speaker: "Gemini", text: msg.outputTranscript! },
                ];
              });
            }
          } else if (mode === "transcribe") {
            if (msg.interimTranscript !== undefined) {
              setInterimText(msg.interimTranscript);
            }
            if (msg.transcript) {
              setInterimText("");
              setFinalTranscript((prev) =>
                prev ? `${prev.trim()} ${msg.transcript}`.trim() : msg.transcript!
              );
            }
          } else if (mode === "translate") {
            if (msg.inputTranscript) {
              setSourceTranscript((prev) =>
                prev ? `${prev.trim()} ${msg.inputTranscript}`.trim() : msg.inputTranscript!
              );
            }
            if (msg.outputTranscript) {
              setTranslatedTranscript((prev) => `${prev}${msg.outputTranscript}`);
            }
          }
        } catch {
          // Ignore invalid JSON frames
        }
      };

      ws.onerror = () => {
        setErrorMsg("Live audio WebSocket connection failed.");
        void stopLivePipeline();
      };

      ws.onclose = () => {
        if (activeModeRef.current === mode) {
          void stopLivePipeline();
        }
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      processorRef.current = processor;

      processor.onaudioprocess = (ev) => {
        if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
        const pcmBase64 = pcmFloat32ToBase64(ev.inputBuffer.getChannelData(0));
        wsRef.current.send(JSON.stringify({ audio: pcmBase64 }));
      };

      source.connect(processor);
      processor.connect(inputCtx.destination);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Microphone access was denied or unavailable."
      );
      await stopLivePipeline();
    }
  }

  function handleSendVoiceNudge(e: React.FormEvent) {
    e.preventDefault();
    const text = voiceTextNudge.trim();
    if (!text || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ text }));
    setVoiceTurns((prev) => [...prev, { id: `${Date.now()}-u`, speaker: "You", text }]);
    setVoiceTextNudge("");
  }

  async function handleTranscribeBlob(blob: Blob, mimeType: string, label: string) {
    setErrorMsg("");
    setFileBusy(true);
    setFileName(label);
    try {
      const audioBase64 = await blobToBase64(blob);
      const res = await request<{ transcript: string }>("/audio/transcribe", {
        method: "POST",
        body: JSON.stringify({ audioBase64, mimeType }),
      });
      setFinalTranscript(res.transcript || "(No speech detected in audio.)");
      onNotify("Audio transcribed.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to transcribe audio file.");
    } finally {
      setFileBusy(false);
    }
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) {
      setErrorMsg("Please choose an audio file under 16 MB.");
      return;
    }
    const mimeType = file.type || "audio/mp3";
    await handleTranscribeBlob(file, mimeType, file.name);
    e.target.value = "";
  }

  async function toggleClipRecording() {
    if (recordingClip && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecordingClip(false);
      return;
    }
    setErrorMsg("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      recordedChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        for (const t of stream.getTracks()) t.stop();
        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        await handleTranscribeBlob(blob, mime, "Recorded voice clip");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingClip(true);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Could not access microphone.");
    }
  }

  async function handleEvaluateDecision(e: React.FormEvent) {
    e.preventDefault();
    if (!decisionInput.trim()) return;
    setErrorMsg("");
    setDecisionBusy(true);
    try {
      const payload: Record<string, unknown> = {
        preset: decisionPreset,
        inputText: decisionInput,
      };
      if (decisionPreset === "custom") {
        const choiceOptions = customChoiceOptions
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => {
            const colon = line.indexOf(":");
            if (colon > 0) {
              return {
                id: line.slice(0, colon).trim(),
                description: line.slice(colon + 1).trim(),
              };
            }
            return { id: line, description: "" };
          });
        const scoreLevels = customScoreLevels
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
        payload.custom = {
          yesNoQuestion: customYesNo,
          choiceQuestion: customChoicePrompt,
          choiceOptions,
          scoreQuestion: customScorePrompt,
          scoreLevels,
        };
      }
      const res = await request<{ answers: Record<string, DecisionAnswer> }>(
        "/decisions/evaluate",
        {
          method: "POST",
          body: JSON.stringify(payload),
        }
      );
      setDecisionResults(res.answers);
      onNotify("Evaluation complete.");
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Evaluation failed.");
    } finally {
      setDecisionBusy(false);
    }
  }

  async function copyText(text: string, key: string) {
    if (!text) return;
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  }

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <nav
        aria-label="Voice and decision lab tools"
        className="flex flex-wrap items-center gap-2 border-b border-divider pb-3"
      >
        {(
          [
            { id: "voice", label: "Voice Conversations", icon: AudioLines },
            { id: "transcribe", label: "Transcribe Audio", icon: FileAudio },
            { id: "translate", label: "Live Translation", icon: Languages },
            { id: "decide", label: "Sort, Score & Decide", icon: Scale },
          ] as Array<{
            id: LabTab;
            label: string;
            icon: React.ComponentType<{ size?: number }>;
          }>
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                if (activeModeRef.current && activeModeRef.current !== id) {
                  void stopLivePipeline();
                }
                setTab(id);
                setErrorMsg("");
              }}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-ocean text-ocean-contrast"
                  : "border border-outline bg-surface text-ink-secondary hover:bg-surface-low hover:text-ink"
              }`}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-status-danger/40 bg-status-danger-bg px-4 py-3 text-xs font-medium text-status-danger flex items-center justify-between gap-3"
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg("")}
            className="underline shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 1: REAL-TIME VOICE CONVERSATIONS (gemini-3.8-live)             */}
      {/* ================================================================== */}
      {tab === "voice" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 rounded-lg border border-outline bg-surface p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Live Voice Session
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Low-latency spoken conversation powered by <span className="font-mono">gemini-3.8-live</span>.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-secondary">
                Coaching Role
              </label>
              <select
                disabled={voiceActive || voiceConnecting}
                value={voiceRole}
                onChange={(e) => setVoiceRole(e.target.value as VoiceRole)}
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink disabled:opacity-60"
              >
                {VOICE_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-ink-secondary">
                Voice Persona
              </label>
              <select
                disabled={voiceActive || voiceConnecting}
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value as VoiceName)}
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink disabled:opacity-60"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id} — {v.desc}
                  </option>
                ))}
              </select>
            </div>

            {voiceActive || voiceConnecting ? (
              <button
                type="button"
                onClick={() => void stopLivePipeline()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-status-danger text-white hover:opacity-90 transition-opacity cursor-pointer"
              >
                <MicOff size={15} />
                {voiceConnecting ? "Connecting..." : "End Voice Conversation"}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void startLiveSession("voice")}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast transition-colors cursor-pointer"
              >
                <Mic size={15} />
                Start Voice Conversation
              </button>
            )}

            <div className="pt-2 border-t border-divider text-xs text-ink-muted flex items-center justify-between">
              <span>Status</span>
              <span className="font-mono text-ink">
                {voiceActive ? "Microphone Live" : voiceConnecting ? "Connecting" : "Idle"}
              </span>
            </div>
          </div>

          <div className="lg:col-span-8 rounded-lg border border-outline bg-surface flex flex-col h-[540px]">
            <div className="px-5 py-3.5 border-b border-divider flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Volume2 size={16} className="text-electric-text" />
                <h3 className="font-display text-sm font-semibold text-ink">
                  Spoken Transcript
                </h3>
              </div>
              {voiceTurns.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        voiceTurns.map((t) => `${t.speaker}: ${t.text}`).join("\n\n"),
                        "voice"
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                  >
                    {copiedKey === "voice" ? <Check size={12} /> : <Copy size={12} />}
                    {copiedKey === "voice" ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoiceTurns([])}
                    className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {voiceTurns.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-2">
                  <Mic size={24} className="text-ink-muted" />
                  <p className="text-sm font-semibold text-ink">
                    Speak naturally when connected
                  </p>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Start a session to practice behavioral interview answers, pitch your project, or brainstorm your roadmap hands-free. You can interrupt the voice anytime by speaking.
                  </p>
                </div>
              ) : (
                voiceTurns.map((turn) => (
                  <div
                    key={turn.id}
                    className={`rounded-lg px-4 py-3 text-sm ${
                      turn.speaker === "You"
                        ? "bg-ocean text-ocean-contrast ml-8"
                        : "bg-surface-low border border-outline text-ink mr-8"
                    }`}
                  >
                    <p className="text-[11px] font-mono uppercase tracking-wide opacity-75 mb-1">
                      {turn.speaker}
                    </p>
                    <p className="leading-relaxed whitespace-pre-wrap">{turn.text}</p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSendVoiceNudge}
              className="p-3.5 border-t border-divider flex items-center gap-2"
            >
              <input
                value={voiceTextNudge}
                onChange={(e) => setVoiceTextNudge(e.target.value)}
                disabled={!voiceActive}
                placeholder={
                  voiceActive
                    ? "Optionally type a topic or prompt mid-conversation..."
                    : "Start the voice session above to speak or send prompts"
                }
                className="flex-1 px-3.5 py-2 text-xs rounded-md border border-outline bg-canvas text-ink disabled:opacity-60"
              />
              <button
                type="submit"
                disabled={!voiceActive || !voiceTextNudge.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-ocean text-ocean-contrast disabled:opacity-50 cursor-pointer"
              >
                <Send size={13} />
                Send
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 2: AUDIO TRANSCRIPTION (Live + Pre-recorded)                   */}
      {/* ================================================================== */}
      {tab === "transcribe" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 rounded-lg border border-outline bg-surface p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-ink">
                Audio Transcription
              </h2>
              <div className="inline-flex rounded-md border border-outline bg-surface-low p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    if (liveTranscribeActive) void stopLivePipeline();
                    setTranscribeMode("live");
                  }}
                  className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                    transcribeMode === "live"
                      ? "bg-ocean text-ocean-contrast"
                      : "text-ink-secondary"
                  }`}
                >
                  Live Mic
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (liveTranscribeActive) void stopLivePipeline();
                    setTranscribeMode("file");
                  }}
                  className={`px-2.5 py-1 rounded font-medium cursor-pointer ${
                    transcribeMode === "file"
                      ? "bg-ocean text-ocean-contrast"
                      : "text-ink-secondary"
                  }`}
                >
                  File / Clip
                </button>
              </div>
            </div>

            {transcribeMode === "live" ? (
              <div className="space-y-4">
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Real-time streaming speech-to-text via <span className="font-mono">gemini-3.5-transcribe-live</span> with automatic language detection.
                </p>

                {liveTranscribeActive ? (
                  <button
                    type="button"
                    onClick={() => void stopLivePipeline()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-status-danger text-white cursor-pointer"
                  >
                    <Square size={14} />
                    Stop Live Transcription
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startLiveSession("transcribe")}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
                  >
                    <Mic size={15} />
                    Start Live Mic Transcription
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Upload lecture audio, mock interviews, or record a quick memo for <span className="font-mono">gemini-3.5-transcribe</span>.
                </p>

                <label className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-outline bg-surface-low p-6 text-center cursor-pointer hover:border-ocean transition-colors">
                  <Upload size={20} className="text-electric-text" />
                  <span className="text-xs font-semibold text-ink">
                    {fileBusy ? `Transcribing ${fileName}...` : "Choose audio file (MP3, WAV, WebM, M4A)"}
                  </span>
                  <span className="text-[11px] text-ink-muted">Up to 16 MB</span>
                  <input
                    type="file"
                    accept="audio/*,.mp3,.wav,.webm,.m4a,.ogg"
                    onChange={handleFileSelect}
                    disabled={fileBusy}
                    className="hidden"
                  />
                </label>

                <button
                  type="button"
                  disabled={fileBusy}
                  onClick={() => void toggleClipRecording()}
                  className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                    recordingClip
                      ? "border-status-danger bg-status-danger text-white"
                      : "border-outline bg-surface-low text-ink hover:bg-surface-muted"
                  }`}
                >
                  {recordingClip ? <Square size={14} /> : <Mic size={14} />}
                  {recordingClip ? "Stop & Transcribe Recording" : "Record Voice Memo Clip"}
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-lg border border-outline bg-surface p-5 space-y-4 min-h-[420px] flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-ink">
                Transcript Output
              </h3>
              <div className="flex items-center gap-2">
                {finalTranscript && (
                  <>
                    <button
                      type="button"
                      onClick={() => void copyText(finalTranscript, "transcript")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-outline text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      {copiedKey === "transcript" ? <Check size={12} /> : <Copy size={12} />}
                      {copiedKey === "transcript" ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void onQuickAdd("tasks", {
                          title: `Review notes: ${finalTranscript.slice(0, 80)}${
                            finalTranscript.length > 80 ? "..." : ""
                          }`,
                          category: "Learning",
                          status: "Pending",
                          due_date: "",
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-electric-soft text-electric-text cursor-pointer"
                    >
                      <Plus size={12} />
                      Save as Roadmap Task
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFinalTranscript("");
                        setInterimText("");
                      }}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="flex-1 rounded-md border border-outline bg-canvas p-4 text-sm text-ink leading-relaxed whitespace-pre-wrap overflow-y-auto min-h-[280px]">
              {finalTranscript || interimText ? (
                <>
                  <span>{finalTranscript}</span>
                  {interimText && (
                    <span className="text-ink-muted italic">
                      {finalTranscript ? " " : ""}
                      {interimText}
                    </span>
                  )}
                </>
              ) : (
                <p className="text-xs text-ink-muted">
                  Your live or uploaded transcription will appear here.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 3: LIVE TRANSLATION (gemini-3.5-live-translate-preview)        */}
      {/* ================================================================== */}
      {tab === "translate" && (
        <div className="space-y-5">
          <div className="rounded-lg border border-outline bg-surface p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-base font-bold text-ink">
                Real-Time Speech-to-Speech Translation
              </h2>
              <p className="text-xs text-ink-secondary">
                Speak in your microphone and hear instantaneous spoken translation via{" "}
                <span className="font-mono">gemini-3.5-live-translate-preview</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-ink-secondary mb-1">
                  Translate spoken audio into
                </label>
                <select
                  disabled={translateActive || translateConnecting}
                  value={targetLang}
                  onChange={(e) => setTargetLang(e.target.value)}
                  className="px-3 py-2 text-xs rounded-md border border-outline bg-canvas text-ink disabled:opacity-60"
                >
                  {TRANSLATE_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>
                      {lang.label} ({lang.code})
                    </option>
                  ))}
                </select>
              </div>

              {translateActive || translateConnecting ? (
                <button
                  type="button"
                  onClick={() => void stopLivePipeline()}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-status-danger text-white cursor-pointer mt-4"
                >
                  <MicOff size={14} />
                  {translateConnecting ? "Connecting..." : "Stop Translation"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startLiveSession("translate")}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer mt-4"
                >
                  <Languages size={14} />
                  Start Live Translation
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="rounded-lg border border-outline bg-surface p-5 space-y-3 min-h-[300px] flex flex-col">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-ink">
                  Spoken Input
                </h3>
                {sourceTranscript && (
                  <button
                    type="button"
                    onClick={() => setSourceTranscript("")}
                    className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="flex-1 rounded-md border border-outline bg-canvas p-4 text-sm text-ink leading-relaxed whitespace-pre-wrap overflow-y-auto">
                {sourceTranscript || (
                  <span className="text-xs text-ink-muted">
                    Detected spoken phrases appear here as you speak...
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-outline bg-surface p-5 space-y-3 min-h-[300px] flex flex-col">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-ink">
                  Translated Output (
                  {TRANSLATE_LANGUAGES.find((l) => l.code === targetLang)?.label || targetLang})
                </h3>
                {translatedTranscript && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText(translatedTranscript, "translated")}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-outline text-ink-secondary cursor-pointer"
                    >
                      {copiedKey === "translated" ? <Check size={12} /> : <Copy size={12} />}
                      {copiedKey === "translated" ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTranslatedTranscript("")}
                      className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
              <div className="flex-1 rounded-md border border-outline bg-canvas p-4 text-sm text-ink leading-relaxed whitespace-pre-wrap overflow-y-auto">
                {translatedTranscript || (
                  <span className="text-xs text-ink-muted">
                    Live audio playback and translated text will appear here...
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* TAB 4: SORT, SCORE & DECIDE (gemini-decision-1)                    */}
      {/* ================================================================== */}
      {tab === "decide" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleEvaluateDecision}
            className="lg:col-span-6 rounded-lg border border-outline bg-surface p-5 space-y-4"
          >
            <div>
              <h2 className="font-display text-base font-bold text-ink">
                Calibrated Decision &amp; Rubric Evaluator
              </h2>
              <p className="text-xs text-ink-secondary mt-0.5">
                Runs calibrated yes/no (<span className="font-mono">noul</span>), category routing (
                <span className="font-mono">choice</span>), and rubric scoring (
                <span className="font-mono">score</span>) via <span className="font-mono">gemini-decision-1</span>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Evaluation Mode
              </label>
              <select
                value={decisionPreset}
                onChange={(e) => {
                  setDecisionPreset(e.target.value as DecisionPreset);
                  setDecisionResults(null);
                }}
                className="w-full px-3 py-2 text-sm rounded-md border border-outline bg-canvas text-ink"
              >
                <option value="project_readiness">Portfolio Project Readiness</option>
                <option value="resume_bullet">Resume Bullet Impact</option>
                <option value="opportunity_fit">Opportunity Fit vs. My Profile</option>
                <option value="custom">Custom Yes/No, Choice &amp; Rubric</option>
              </select>
            </div>

            {(projects.length > 0 || opportunities.length > 0) && (
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold text-ink-secondary">
                  Load from your CareerOS workspace
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {projects.slice(0, 3).map((proj) => (
                    <button
                      key={`p-${proj.id}`}
                      type="button"
                      onClick={() => {
                        setDecisionPreset("project_readiness");
                        setDecisionInput(
                          `Project: ${proj.title}\nTech Stack: ${proj.tech_stack}\nStatus: ${proj.status}\nDescription: ${proj.description}`
                        );
                      }}
                      className="px-2.5 py-1 text-xs rounded border border-outline bg-surface-low hover:bg-surface-muted text-ink cursor-pointer"
                    >
                      Project: {proj.title}
                    </button>
                  ))}
                  {opportunities.slice(0, 3).map((opp) => (
                    <button
                      key={`o-${opp.id}`}
                      type="button"
                      onClick={() => {
                        setDecisionPreset("opportunity_fit");
                        setDecisionInput(
                          `Opportunity: ${opp.title} at ${opp.organization} (${opp.type}, deadline ${opp.deadline || "TBD"})`
                        );
                      }}
                      className="px-2.5 py-1 text-xs rounded border border-outline bg-surface-low hover:bg-surface-muted text-ink cursor-pointer"
                    >
                      Role: {opp.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-ink-secondary mb-1.5">
                Candidate Input Text
              </label>
              <textarea
                required
                rows={5}
                value={decisionInput}
                onChange={(e) => setDecisionInput(e.target.value)}
                placeholder="Paste a project summary, resume bullet point, or job/internship description to evaluate..."
                className="w-full px-3.5 py-2.5 text-sm rounded-md border border-outline bg-canvas text-ink focus:outline-none focus:ring-2 focus:ring-ocean"
              />
            </div>

            {decisionPreset === "custom" && (
              <div className="rounded-md border border-outline bg-surface-low p-3.5 space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Yes/No Gate Question (optional)
                  </label>
                  <input
                    value={customYesNo}
                    onChange={(e) => setCustomYesNo(e.target.value)}
                    className="w-full px-3 py-1.5 rounded border border-outline bg-surface text-ink"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Single-Select Classification Question
                  </label>
                  <input
                    value={customChoicePrompt}
                    onChange={(e) => setCustomChoicePrompt(e.target.value)}
                    className="w-full px-3 py-1.5 rounded border border-outline bg-surface text-ink mb-1.5"
                  />
                  <textarea
                    rows={3}
                    value={customChoiceOptions}
                    onChange={(e) => setCustomChoiceOptions(e.target.value)}
                    placeholder="id: description (one per line)"
                    className="w-full px-3 py-1.5 rounded border border-outline bg-surface text-ink font-mono text-[11px]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">
                    Ordered Rubric Question (lowest to highest, one level per line)
                  </label>
                  <input
                    value={customScorePrompt}
                    onChange={(e) => setCustomScorePrompt(e.target.value)}
                    className="w-full px-3 py-1.5 rounded border border-outline bg-surface text-ink mb-1.5"
                  />
                  <textarea
                    rows={4}
                    value={customScoreLevels}
                    onChange={(e) => setCustomScoreLevels(e.target.value)}
                    className="w-full px-3 py-1.5 rounded border border-outline bg-surface text-ink font-mono text-[11px]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={decisionBusy || !decisionInput.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Scale size={15} />
              {decisionBusy ? "Evaluating probabilities..." : "Run Calibrated Evaluation"}
            </button>
          </form>

          <div className="lg:col-span-6 rounded-lg border border-outline bg-surface p-5 space-y-4">
            <h3 className="font-display text-base font-bold text-ink">
              Decision Probabilities &amp; Rubric Score
            </h3>

            {!decisionResults ? (
              <div className="rounded-md border border-dashed border-outline p-8 text-center text-xs text-ink-secondary">
                Select a workspace project or paste text on the left, then run an evaluation to see calibrated probabilities for Yes/No gates, category routing, and rubric scoring.
              </div>
            ) : (
              <div className="space-y-4">
                {Object.entries(decisionResults).map(([key, ans]) => (
                  <div
                    key={key}
                    className="rounded-md border border-outline bg-surface-low p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-ink">
                        {key.replace(/_/g, " ")}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {ans.type.toUpperCase()} · {Math.round(ans.confidence * 100)}% conf.
                      </span>
                    </div>

                    {ans.type === "noul" && typeof ans.noul === "number" && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-ink">
                            {ans.noul >= 0.5 ? "Yes (Passes check)" : "No (Needs improvement)"}
                          </span>
                          <span className="font-mono font-semibold text-electric-text tabular-nums">
                            P(yes) = {(ans.noul * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                          <div
                            className="h-full bg-ocean transition-all"
                            style={{ width: `${Math.round(ans.noul * 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {ans.type === "choice" && (
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-electric-text">
                          Top match: <span className="font-mono">{ans.choice}</span>
                        </p>
                        {ans.probabilities && (
                          <div className="space-y-1.5">
                            {Object.entries(ans.probabilities)
                              .sort(([, a], [, b]) => b - a)
                              .map(([opt, prob]) => (
                                <div key={opt} className="space-y-0.5 text-[11px]">
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono text-ink">{opt}</span>
                                    <span className="font-mono text-ink-secondary tabular-nums">
                                      {(prob * 100).toFixed(1)}%
                                    </span>
                                  </div>
                                  <div className="h-1.5 rounded-full bg-surface-muted overflow-hidden">
                                    <div
                                      className="h-full bg-ocean"
                                      style={{ width: `${Math.round(prob * 100)}%` }}
                                    />
                                  </div>
                                </div>
                              ))}
                          </div>
                        )}
                      </div>
                    )}

                    {ans.type === "score" && typeof ans.score === "number" && (
                      <div className="space-y-2">
                        {(() => {
                          const totalLevels = ans.legend ? Object.keys(ans.legend).length : 4;
                          const maxIdx = Math.max(1, totalLevels - 1);
                          const pct = Math.round((ans.score / maxIdx) * 100);
                          return (
                            <>
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-semibold text-ink">
                                  Expected score: {ans.score.toFixed(2)} / {maxIdx}
                                </span>
                                <span className="font-mono font-semibold text-electric-text tabular-nums">
                                  {pct}%
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                                <div
                                  className="h-full bg-ocean"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </>
                          );
                        })()}
                        {ans.legend && ans.probabilities && (
                          <div className="space-y-1 pt-1">
                            {Object.entries(ans.legend).map(([idxKey, label]) => {
                              const p = ans.probabilities?.[idxKey] ?? 0;
                              return (
                                <div
                                  key={idxKey}
                                  className="flex items-center justify-between gap-2 text-[11px] text-ink-secondary"
                                >
                                  <span className="truncate">
                                    {idxKey}. {label}
                                  </span>
                                  <span className="font-mono tabular-nums shrink-0">
                                    {(p * 100).toFixed(0)}%
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
