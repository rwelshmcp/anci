import express from "express";
import http from "http";
import path from "path";
import os from "os";
import { WebSocketServer, WebSocket } from "ws";
import qrcode from "qrcode-terminal";
import {
  query,
  type SDKMessage,
  type SDKAssistantMessage,
  type SDKResultMessage,
  type SDKSystemMessage,
} from "@anthropic-ai/claude-agent-sdk";

const PORT = parseInt(process.env.PORT || "3000", 10);
const CWD = process.env.CLAUDE_CWD || process.cwd();

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, "../public")));

// Track active sessions: wsId -> abort flag
const activeSessions = new Map<string, { abort: () => void }>();

function getLocalIp(): string {
  const interfaces = os.networkInterfaces();
  for (const iface of Object.values(interfaces)) {
    if (!iface) continue;
    for (const alias of iface) {
      if (alias.family === "IPv4" && !alias.internal) {
        return alias.address;
      }
    }
  }
  return "localhost";
}

function send(ws: WebSocket, type: string, data: Record<string, unknown> = {}) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, ...data }));
  }
}

wss.on("connection", (ws) => {
  const wsId = Math.random().toString(36).slice(2);
  console.log(`[ws] client connected: ${wsId}`);

  send(ws, "connected", { cwd: CWD });

  ws.on("message", async (raw) => {
    let msg: { type: string; prompt?: string; tools?: string[]; sessionId?: string };
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      send(ws, "error", { message: "Invalid JSON" });
      return;
    }

    if (msg.type === "prompt") {
      if (!msg.prompt?.trim()) {
        send(ws, "error", { message: "Prompt is required" });
        return;
      }

      // Cancel any existing session for this connection
      activeSessions.get(wsId)?.abort();
      activeSessions.delete(wsId);

      let aborted = false;
      activeSessions.set(wsId, { abort: () => { aborted = true; } });

      send(ws, "start", { prompt: msg.prompt });

      try {
        const allowedTools = msg.tools ?? ["Read", "Glob", "Grep", "Bash", "Write", "Edit"];

        const queryOptions = {
          cwd: CWD,
          allowedTools,
          permissionMode: "default" as const,
          ...(msg.sessionId ? { resume: msg.sessionId } : {}),
        };

        for await (const message of query({ prompt: msg.prompt, options: queryOptions })) {
          if (aborted) break;

          const m = message as SDKMessage;

          if (m.type === "system" && (m as SDKSystemMessage).subtype === "init") {
            const sysMsg = m as SDKSystemMessage;
            send(ws, "session", { sessionId: sysMsg.session_id });
          } else if (m.type === "assistant") {
            const assistantMsg = m as SDKAssistantMessage;
            for (const block of assistantMsg.message.content) {
              if (block.type === "text") {
                send(ws, "delta", { text: block.text });
              } else if (block.type === "tool_use") {
                send(ws, "tool_use", { name: block.name, id: block.id });
              }
            }
          } else if (m.type === "result") {
            const resultMsg = m as SDKResultMessage;
            if (resultMsg.subtype === "success") {
              send(ws, "done", { result: resultMsg.result, stopReason: resultMsg.stop_reason });
            } else {
              send(ws, "error", { message: "Claude Code returned an error" });
            }
          }
        }
      } catch (err) {
        if (!aborted) {
          send(ws, "error", { message: err instanceof Error ? err.message : String(err) });
        }
      } finally {
        activeSessions.delete(wsId);
        if (!aborted) send(ws, "end", {});
      }

    } else if (msg.type === "cancel") {
      activeSessions.get(wsId)?.abort();
      activeSessions.delete(wsId);
      send(ws, "cancelled", {});
    }
  });

  ws.on("close", () => {
    console.log(`[ws] client disconnected: ${wsId}`);
    activeSessions.get(wsId)?.abort();
    activeSessions.delete(wsId);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  const ip = getLocalIp();
  const url = `http://${ip}:${PORT}`;
  console.log(`\n🚀 Claude Code Remote running at ${url}\n`);
  console.log(`Working directory: ${CWD}`);
  console.log("\nScan this QR code with your phone:\n");
  qrcode.generate(url, { small: true });
  console.log(`\nOr open: ${url}\n`);
});
