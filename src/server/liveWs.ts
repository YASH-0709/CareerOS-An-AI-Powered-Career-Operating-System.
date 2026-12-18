import type { IncomingMessage, Server as HttpServer } from "http";
import type { Duplex } from "stream";
import { GoogleGenAI, Modality, type LiveServerMessage } from "@google/genai";
import { WebSocket, WebSocketServer } from "ws";

const ALLOWED_VOICES = new Set(["Zephyr", "Puck", "Charon", "Kore", "Fenrir"]);

const VOICE_ROLE_INSTRUCTIONS: Record<string, string> = {
  mentor:
    "You are an encouraging, concise CareerOS mentor speaking aloud with a college student. Keep responses conversational, practical, and focused on skills, portfolio projects, and internship preparation (2-4 spoken sentences per turn).",
  interviewer:
    "You are a constructive technical and behavioral mock interviewer at a top software company. Ask one sharp follow-up question at a time based on what the student says, and give brief spoken feedback when asked.",
  pitch:
    "You are an audience coach helping a student practice their 60-second elevator pitch and project demo walkthrough. Listen closely, highlight what landed, and suggest one crisp spoken improvement.",
  general:
    "You are a helpful, clear, natural-sounding voice assistant inside CareerOS. Keep spoken replies concise and easy to follow.",
};

const ALLOWED_TRANSLATE_LANGS = new Set([
  "es",
  "fr",
  "de",
  "hi",
  "ja",
  "ko",
  "zh",
  "pt",
  "ar",
  "it",
  "te",
  "ta",
  "nl",
  "ru",
  "en",
]);

interface LiveWsOptions {
  httpServer: HttpServer;
  verifyToken: (token: string) => number | null;
  userExists: (userId: number) => boolean;
}

let cachedLiveAi: GoogleGenAI | null = null;
function getLiveAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment secrets.");
  }
  if (!cachedLiveAi) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedLiveAi;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachLiveWebSockets({
  httpServer,
  verifyToken,
  userExists,
}: LiveWsOptions) {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url || "/", "http://localhost");
    const pathname = url.pathname;

    if (
      pathname !== "/ws/live-voice" &&
      pathname !== "/ws/live-transcribe" &&
      pathname !== "/ws/live-translate"
    ) {
      return;
    }

    const token = (url.searchParams.get("token") || "").trim();
    const userId = token ? verifyToken(token) : null;
    if (!userId || !userExists(userId)) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      void handleLiveConnection(clientWs, pathname, url);
    });
  });

  async function handleLiveConnection(clientWs: WebSocket, pathname: string, url: URL) {
    let liveAi: GoogleGenAI;
    try {
      liveAi = getLiveAiClient();
    } catch (err: unknown) {
      sendJson(clientWs, {
        error: err instanceof Error ? err.message : "GEMINI_API_KEY missing.",
      });
      clientWs.close();
      return;
    }

    let session: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;
    let closed = false;

    const closeAll = () => {
      if (closed) return;
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close errors
      }
      session = null;
    };

    clientWs.on("close", closeAll);
    clientWs.on("error", closeAll);

    try {
      if (pathname === "/ws/live-voice") {
        const rawVoice = url.searchParams.get("voice") || "Zephyr";
        const voiceName = ALLOWED_VOICES.has(rawVoice) ? rawVoice : "Zephyr";
        const rawRole = url.searchParams.get("role") || "mentor";
        const systemInstruction =
          VOICE_ROLE_INSTRUCTIONS[rawRole] || VOICE_ROLE_INSTRUCTIONS.mentor;

        session = await liveAi.live.connect({
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              sendJson(clientWs, { ready: true, mode: "voice", voiceName });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendJson(clientWs, { inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendJson(clientWs, { outputTranscript: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, { audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendJson(clientWs, { interrupted: true });
              }
              if (content?.turnComplete) {
                sendJson(clientWs, { turnComplete: true });
              }
            },
            onerror: (err: unknown) => {
              sendJson(clientWs, {
                error:
                  err instanceof Error
                    ? err.message
                    : "Voice session encountered a connection error.",
              });
            },
            onclose: () => {
              sendJson(clientWs, { closed: true });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            },
          },
        });
      } else if (pathname === "/ws/live-transcribe") {
        session = await liveAi.live.connect({
          model: "gemini-3.5-transcribe-live",
          config: {
            responseModalities: [Modality.TEXT],
            inputAudioTranscription: {
              languageCodes: [],
            },
          },
          callbacks: {
            onopen: () => {
              sendJson(clientWs, { ready: true, mode: "transcribe" });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.interimInputTranscription?.text) {
                sendJson(clientWs, {
                  interimTranscript: content.interimInputTranscription.text,
                });
              }
              if (content?.inputTranscription?.text) {
                sendJson(clientWs, {
                  transcript: content.inputTranscription.text,
                });
              }
            },
            onerror: (err: unknown) => {
              sendJson(clientWs, {
                error:
                  err instanceof Error
                    ? err.message
                    : "Live transcription encountered a connection error.",
              });
            },
            onclose: () => {
              sendJson(clientWs, { closed: true });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            },
          },
        });
      } else {
        // /ws/live-translate
        const rawTarget = (url.searchParams.get("targetLang") || "es").trim().toLowerCase();
        const targetLanguageCode = ALLOWED_TRANSLATE_LANGS.has(rawTarget) ? rawTarget : "es";

        session = await liveAi.live.connect({
          model: "gemini-4-live-translate",
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode,
              echoTargetLanguage: false,
            },
          },
          callbacks: {
            onopen: () => {
              sendJson(clientWs, { ready: true, mode: "translate", targetLanguageCode });
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;
              if (content?.inputTranscription?.text) {
                sendJson(clientWs, { inputTranscript: content.inputTranscription.text });
              }
              if (content?.outputTranscription?.text) {
                sendJson(clientWs, { outputTranscript: content.outputTranscription.text });
              }
              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  sendJson(clientWs, { audio: part.inlineData.data });
                }
              }
              if (content?.interrupted) {
                sendJson(clientWs, { interrupted: true });
              }
            },
            onerror: (err: unknown) => {
              sendJson(clientWs, {
                error:
                  err instanceof Error
                    ? err.message
                    : "Live translation encountered a connection error.",
              });
            },
            onclose: () => {
              sendJson(clientWs, { closed: true });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            },
          },
        });
      }

      if (closed) {
        session?.close();
        return;
      }

      clientWs.on("message", (raw) => {
        if (!session || closed) return;
        try {
          const parsed = JSON.parse(raw.toString()) as {
            audio?: string;
            text?: string;
          };
          if (typeof parsed.audio === "string" && parsed.audio.length > 0) {
            session.sendRealtimeInput({
              audio: { data: parsed.audio, mimeType: "audio/pcm;rate=16000" },
            });
          } else if (
            pathname === "/ws/live-voice" &&
            typeof parsed.text === "string" &&
            parsed.text.trim()
          ) {
            session.sendRealtimeInput({ text: parsed.text.trim().slice(0, 1000) });
          }
        } catch {
          // Ignore malformed client frames
        }
      });
    } catch (err: unknown) {
      sendJson(clientWs, {
        error:
          err instanceof Error
            ? err.message
            : "Failed to connect to Gemini Live API.",
      });
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    }
  }
}
