const socket = io();

const state = {
  agents: [],
  activeAgentId: null,
  sessionId: null,
  sessionAgentId: null,
  sessionRuntimeActive: false,
  pendingSessionStart: null,
  assistantBuffer: "",
  assistantSpeechBuffer: "",
  assistantSpeechQueued: false,
  sessionVoiceSettings: {},
  speechQueue: [],
  speechSpeaking: false,
  recognition: null,
  listening: false
};

const $ = (id) => document.getElementById(id);

const fields = {
  socketDot: $("socketDot"),
  socketStatus: $("socketStatus"),
  agentList: $("agentList"),
  agentName: $("agentName"),
  agentPrompt: $("agentPrompt"),
  modelName: $("modelName"),
  maxTokens: $("maxTokens"),
  voiceName: $("voiceName"),
  voiceLang: $("voiceLang"),
  voiceRate: $("voiceRate"),
  voicePitch: $("voicePitch"),
  saveAgentButton: $("saveAgentButton"),
  agentSaveStatus: $("agentSaveStatus"),
  sessionIdLabel: $("sessionIdLabel"),
  talkButton: $("talkButton"),
  listeningLabel: $("listeningLabel"),
  speechSupport: $("speechSupport"),
  transcript: $("transcript"),
  stream: $("stream"),
  timeline: $("timeline"),
  sessionCount: $("sessionCount"),
  errorCount: $("errorCount"),
  firstTokenLatency: $("firstTokenLatency"),
  pipelineLatency: $("pipelineLatency"),
  recentSessions: $("recentSessions")
};

socket.on("connect", () => setSocketStatus(true));
socket.on("disconnect", () => setSocketStatus(false));

socket.on("session:started", ({ sessionId, agent }) => {
  state.sessionId = sessionId;
  state.sessionAgentId = agent?._id ?? state.activeAgentId;
  state.sessionRuntimeActive = true;
  state.assistantBuffer = "";
  state.assistantSpeechBuffer = "";
  state.assistantSpeechQueued = false;
  state.sessionVoiceSettings = agent?.voiceSettings ?? readAgentPayload().voiceSettings;
  fields.sessionIdLabel.textContent = sessionId;
  addTimeline({
    type: "session_started",
    status: "active",
    at: new Date().toISOString(),
    data: { sessionId }
  });
  if (state.pendingSessionStart) {
    state.pendingSessionStart.resolve({ sessionId, agent });
    state.pendingSessionStart = null;
  }
});

socket.on("session:ended", () => {
  addTimeline({
    type: "session_ended",
    status: "completed",
    at: new Date().toISOString(),
    data: {}
  });
  state.sessionId = null;
  state.sessionAgentId = null;
  state.sessionRuntimeActive = false;
  fields.sessionIdLabel.textContent = "No active session";
  refreshSessions();
});

socket.on("pipeline:event", addTimeline);

socket.on("llm:chunk", ({ chunk, tokenIndex }) => {
  if (tokenIndex === 1) {
    fields.stream.innerHTML += `<p><span class="role">Assistant</span></p>`;
    state.assistantSpeechBuffer = "";
    state.assistantSpeechQueued = false;
  }
  state.assistantBuffer += chunk;
  queueAssistantSpeechChunk(chunk);
  renderAssistantStream();
});

socket.on("tts:speak", ({ text, voiceSettings }) => {
  flushAssistantSpeech(voiceSettings);
  if (!state.assistantSpeechQueued && text.trim()) {
    enqueueSpeech(text, voiceSettings);
  }
  refreshMetrics();
  refreshSessions();
});

socket.on("metrics:update", renderMetrics);

socket.on("pipeline:error", ({ message }) => {
  addTimeline({
    type: "error",
    status: "failed",
    at: new Date().toISOString(),
    data: { message }
  });
});

function setSocketStatus(connected) {
  fields.socketDot.classList.toggle("connected", connected);
  fields.socketDot.classList.toggle("disconnected", !connected);
  fields.socketStatus.textContent = connected ? "Connected" : "Disconnected";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers ?? {}) },
    ...options
  });
  if (!response.ok) {
    throw new Error(await response.text());
  }
  return response.json();
}

async function loadAgents() {
  state.agents = await api("/api/agents");
  renderAgentList();
  clearAgentForm();
}

function renderAgentList() {
  if (state.agents.length === 0) {
    fields.agentList.innerHTML = `<li class="empty">No saved configs</li>`;
    return;
  }

  fields.agentList.innerHTML = state.agents
    .map(
      (agent) =>
        `<li><button class="${agent._id === state.activeAgentId ? "selected" : ""}" data-agent-id="${agent._id}">${escapeHtml(agent.name)}</button></li>`
    )
    .join("");
}

function selectAgent(id) {
  const agent = state.agents.find((item) => item._id === id);
  if (!agent) return;
  setSaveStatus("");
  state.activeAgentId = id;
  fields.agentName.value = agent.name ?? "";
  fields.agentPrompt.value = agent.prompt ?? "";
  fields.modelName.value = agent.modelSettings?.model ?? "stub-realtime-llm";
  fields.maxTokens.value = agent.modelSettings?.maxTokens ?? 220;
  fields.voiceLang.value = agent.voiceSettings?.lang ?? "en-US";
  fields.voiceRate.value = agent.voiceSettings?.rate ?? 1;
  fields.voicePitch.value = agent.voiceSettings?.pitch ?? 1;
  fields.voiceName.value = agent.voiceSettings?.voiceName ?? "";
  renderAgentList();
}

async function saveAgent() {
  const payload = readAgentPayload();
  setSaveStatus("Saving...");
  fields.saveAgentButton.disabled = true;
  try {
    if (state.activeAgentId) {
      await api(`/api/agents/${state.activeAgentId}`, {
        method: "PATCH",
        body: JSON.stringify(payload)
      });
    } else {
      const created = await api("/api/agents", {
        method: "POST",
        body: JSON.stringify(payload)
      });
      state.activeAgentId = created._id;
    }
    state.agents = await api("/api/agents");
    renderAgentList();
    setSaveStatus("Saved", "success");
  } catch (error) {
    setSaveStatus(readApiError(error), "error");
  } finally {
    fields.saveAgentButton.disabled = false;
  }
}

async function deleteAgent() {
  if (!state.activeAgentId) return;
  await api(`/api/agents/${state.activeAgentId}`, { method: "DELETE" });
  await loadAgents();
}

function newAgent() {
  clearAgentForm();
}

function clearAgentForm() {
  setSaveStatus("");
  state.activeAgentId = null;
  fields.agentName.value = "";
  fields.agentPrompt.value = "";
  fields.modelName.value = "stub-realtime-llm";
  fields.maxTokens.value = 220;
  fields.voiceLang.value = "en-US";
  fields.voiceRate.value = 1;
  fields.voicePitch.value = 1;
  fields.voiceName.value = "";
  renderAgentList();
}

function readAgentPayload() {
  return {
    name: fields.agentName.value.trim(),
    prompt: fields.agentPrompt.value.trim(),
    voiceSettings: {
      voiceName: fields.voiceName.value,
      lang: fields.voiceLang.value,
      rate: Number(fields.voiceRate.value),
      pitch: Number(fields.voicePitch.value)
    },
    modelSettings: {
      model: fields.modelName.value,
      maxTokens: Number(fields.maxTokens.value),
      temperature: 0.3
    }
  };
}

function setSaveStatus(message, type = "") {
  fields.agentSaveStatus.textContent = message;
  fields.agentSaveStatus.classList.toggle("success", type === "success");
  fields.agentSaveStatus.classList.toggle("error", type === "error");
}

function readApiError(error) {
  try {
    const parsed = JSON.parse(error.message);
    return (Array.isArray(parsed.message) ? parsed.message.join("; ") : parsed.message) || "Save failed";
  } catch {
    return error.message || "Save failed";
  }
}

async function startSession() {
  const agentId = await ensureAgentForSession();
  if (!agentId) return;
  fields.timeline.innerHTML = "";
  fields.stream.innerHTML = "";
  state.assistantBuffer = "";
  await startRuntimeSession({ agentId });
}

function endSession() {
  if (!state.sessionId) return;
  socket.emit("session:end", { sessionId: state.sessionId });
}

async function sendTranscript() {
  const transcript = fields.transcript.value.trim();
  if (!transcript) return;
  if (!(await ensureRuntimeForTranscript())) return;
  fields.stream.innerHTML += `<p><span class="role">User</span><br>${escapeHtml(transcript)}</p>`;
  state.assistantBuffer = "";
  socket.emit("transcript:final", { sessionId: state.sessionId, transcript });
}

async function ensureAgentForSession() {
  if (state.activeAgentId) return state.activeAgentId;

  const payload = readAgentPayload();
  if (!payload.name || !payload.prompt) {
    setSaveStatus("Add a name and prompt before starting a session.", "error");
    return null;
  }

  try {
    setSaveStatus("Saving config...");
    const created = await api("/api/agents", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    state.activeAgentId = created._id;
    state.agents = await api("/api/agents");
    renderAgentList();
    setSaveStatus("Saved", "success");
    return created._id;
  } catch (error) {
    setSaveStatus(readApiError(error), "error");
    return null;
  }
}

async function ensureRuntimeForTranscript() {
  if (state.sessionId && state.sessionRuntimeActive) return true;

  if (state.sessionId && state.sessionAgentId) {
    return Boolean(await startRuntimeSession({
      agentId: state.sessionAgentId,
      sessionId: state.sessionId
    }));
  }

  const agentId = await ensureAgentForSession();
  if (!agentId) return false;
  return Boolean(await startRuntimeSession({ agentId }));
}

function startRuntimeSession(payload) {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      if (state.pendingSessionStart?.resolve === resolve) {
        state.pendingSessionStart = null;
      }
      reject(new Error("Session did not start. Check the server connection."));
    }, 5000);

    state.pendingSessionStart = {
      resolve: (value) => {
        window.clearTimeout(timeoutId);
        resolve(value);
      }
    };
    socket.emit("session:start", payload);
  }).catch((error) => {
    fields.listeningLabel.textContent = error.message;
    return null;
  });
}

function speakTypedText() {
  const text = fields.transcript.value.trim();
  if (!text) return;
  enqueueSpeech(text, readAgentPayload().voiceSettings);
}

function queueAssistantSpeechChunk(chunk) {
  state.assistantSpeechBuffer += chunk;
  if (shouldFlushSpeech(state.assistantSpeechBuffer)) {
    flushAssistantSpeech(state.sessionVoiceSettings);
  }
}

function shouldFlushSpeech(text) {
  const trimmed = text.trim();
  return /[.!?]\s*$/.test(trimmed) || trimmed.length >= 140;
}

function flushAssistantSpeech(settings = state.sessionVoiceSettings) {
  const text = state.assistantSpeechBuffer.trim();
  if (!text) return;
  enqueueSpeech(text, settings);
  state.assistantSpeechBuffer = "";
  state.assistantSpeechQueued = true;
}

function addTimeline(event) {
  const item = document.createElement("li");
  const at = event.at ? new Date(event.at).toLocaleTimeString() : new Date().toLocaleTimeString();
  item.innerHTML = `<strong>${labelEvent(event.type)} · ${escapeHtml(event.status ?? "completed")}</strong><code>${at} ${escapeHtml(JSON.stringify(event.data ?? {}))}</code>`;
  fields.timeline.prepend(item);
}

function labelEvent(type) {
  return String(type)
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function renderAssistantStream() {
  const nodes = fields.stream.querySelectorAll("p");
  const last = nodes[nodes.length - 1];
  if (last) {
    last.innerHTML = `<span class="role">Assistant</span><br>${escapeHtml(state.assistantBuffer)}`;
    fields.stream.scrollTop = fields.stream.scrollHeight;
  }
}

async function refreshMetrics() {
  renderMetrics(await api("/api/metrics/summary"));
}

function renderMetrics(summary) {
  fields.sessionCount.textContent = summary.sessions ?? 0;
  fields.errorCount.textContent = summary.errors ?? 0;
  const first = (summary.latency ?? []).find((item) => item._id === "first_token_latency_ms");
  const total = (summary.latency ?? []).find((item) => item._id === "total_pipeline_latency_ms");
  fields.firstTokenLatency.textContent = first ? `${Math.round(first.avg)}ms` : "-";
  fields.pipelineLatency.textContent = total ? `${Math.round(total.avg)}ms` : "-";
}

async function refreshSessions() {
  const sessions = await api("/api/sessions?limit=8");
  fields.recentSessions.innerHTML = sessions
    .map(
      (session) =>
        `<li><button data-session-id="${session.sessionId}">${session.sessionId.slice(0, 8)} · ${session.status}</button></li>`
    )
    .join("");
}

async function refreshHistory(sessionId = state.sessionId) {
  if (!sessionId) return;
  const history = await api(`/api/sessions/${sessionId}`);
  state.sessionId = history.session.sessionId;
  state.sessionAgentId = history.session.agentId;
  state.sessionRuntimeActive = false;
  fields.sessionIdLabel.textContent = state.sessionId;
  fields.timeline.innerHTML = "";
  history.events.forEach(addTimeline);
  fields.stream.innerHTML = history.messages
    .map((message) => `<p><span class="role">${message.role}</span><br>${escapeHtml(message.content)}</p>`)
    .join("");
}

function setupSpeech() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  populateVoices();
  window.speechSynthesis?.addEventListener("voiceschanged", populateVoices);

  if (!SpeechRecognition) {
    fields.speechSupport.textContent =
      "Speech recognition is not available in this browser; typed transcripts still work.";
    fields.talkButton.disabled = true;
    return;
  }

  fields.speechSupport.textContent = "Typed text and microphone input use browser speech synthesis.";
  state.recognition = new SpeechRecognition();
  state.recognition.continuous = false;
  state.recognition.interimResults = true;
  state.recognition.lang = fields.voiceLang.value || "en-US";

  state.recognition.onstart = () => {
    state.listening = true;
    fields.talkButton.classList.add("listening");
    fields.listeningLabel.textContent = "Listening";
    if (state.sessionId) {
      socket.emit("stt:start", { sessionId: state.sessionId });
    }
  };

  state.recognition.onresult = (event) => {
    let transcript = "";
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      transcript += event.results[index][0].transcript;
    }
    fields.transcript.value = transcript.trim();
  };

  state.recognition.onend = () => {
    state.listening = false;
    fields.talkButton.classList.remove("listening");
    fields.listeningLabel.textContent = "Ready for microphone input";
    if (fields.transcript.value.trim()) {
      sendTranscript();
    }
  };

  state.recognition.onerror = (event) => {
    fields.listeningLabel.textContent = `Speech error: ${event.error}`;
  };
}

function toggleListening() {
  if (!state.recognition || !state.sessionId) return;
  state.recognition.lang = fields.voiceLang.value || "en-US";
  if (state.listening) {
    state.recognition.stop();
  } else {
    state.recognition.start();
  }
}

function populateVoices() {
  const voices = window.speechSynthesis?.getVoices?.() ?? [];
  const current = fields.voiceName.value;
  fields.voiceName.innerHTML =
    `<option value="">System default</option>` +
    voices
      .map((voice) => `<option value="${escapeHtml(voice.name)}">${escapeHtml(voice.name)} (${voice.lang})</option>`)
      .join("");
  fields.voiceName.value = current;
}

function enqueueSpeech(text, settings = {}) {
  if (!window.speechSynthesis) return;
  const cleanText = text.trim();
  if (!cleanText) return;
  state.speechQueue.push({ text: cleanText, settings });
  playNextSpeech();
}

function playNextSpeech() {
  if (!window.speechSynthesis || state.speechSpeaking || state.speechQueue.length === 0) return;

  const { text, settings } = state.speechQueue.shift();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = settings.lang || fields.voiceLang.value || "en-US";
  utterance.rate = Number(settings.rate ?? fields.voiceRate.value ?? 1);
  utterance.pitch = Number(settings.pitch ?? fields.voicePitch.value ?? 1);
  const voiceName = settings.voiceName || fields.voiceName.value;
  const voice = window.speechSynthesis.getVoices().find((item) => item.name === voiceName);
  if (voice) utterance.voice = voice;

  utterance.onend = finishSpeech;
  utterance.onerror = finishSpeech;
  state.speechSpeaking = true;
  window.speechSynthesis.speak(utterance);
}

function finishSpeech() {
  state.speechSpeaking = false;
  playNextSpeech();
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

$("newAgentButton").addEventListener("click", newAgent);
$("saveAgentButton").addEventListener("click", saveAgent);
$("deleteAgentButton").addEventListener("click", deleteAgent);
$("agentList").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-agent-id]");
  if (button) {
    selectAgent(button.dataset.agentId);
  }
});
$("startSessionButton").addEventListener("click", startSession);
$("endSessionButton").addEventListener("click", endSession);
$("sendTranscriptButton").addEventListener("click", sendTranscript);
$("speakTextButton").addEventListener("click", speakTypedText);
$("clearStreamButton").addEventListener("click", () => {
  fields.stream.innerHTML = "";
  state.assistantBuffer = "";
});
$("talkButton").addEventListener("click", toggleListening);
$("refreshMetricsButton").addEventListener("click", refreshMetrics);
$("refreshHistoryButton").addEventListener("click", () => refreshHistory());
$("recentSessions").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-session-id]");
  if (button) {
    state.sessionId = button.dataset.sessionId;
    fields.sessionIdLabel.textContent = state.sessionId;
    refreshHistory(state.sessionId);
  }
});

void loadAgents();
void refreshMetrics();
void refreshSessions();
setupSpeech();
