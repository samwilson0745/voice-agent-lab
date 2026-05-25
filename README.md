# 🎙️ Voice Agent Lab

A high-performance, lightweight **NestJS + TypeScript + MongoDB** developer playground for configuring voice agents, running isolated live speech sessions, streaming model outputs in real time via WebSockets, and observing the end-to-end **STT (Speech-to-Text) ➔ LLM ➔ TTS (Text-to-Speech)** pipeline.

This codebase is designed as an interactive sandbox. It uses native browser APIs to handle audio ingestion and speech synthesis, while utilizing a robust backend orchestration layer and an event-driven MongoDB telemetry model. The server-side LLM and TTS layers are powered by deterministic stubs, allowing you to test streaming, orchestration, metrics tracking, and observability without any cloud costs, external APIs, or infrastructure complexity.

---

## 🏗️ System Architecture

Voice Agent Lab utilizes a **Hybrid Client-Server Architecture**. By delegating intensive audio processing to the client's web browser and centralizing state management, persistence, and telemetry on the NestJS backend, it achieves near-zero latency streaming and eliminates the need for expensive audio-streaming backend infra.

### High-Level Data & Event Flow

The diagram below details the real-time interaction between the **Browser Operator Console**, the **NestJS Backend Gateway**, and **MongoDB** during a single voice agent execution cycle.

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Browser as Operator Console (Browser)
    participant Nest as NestJS Server (Gateway + Service)
    database DB as MongoDB

    Note over User,Browser: Phase 1: Session Setup
    User->>Browser: Select Agent & Click "Start"
    Browser->>Nest: Emit "session:start" { agentId }
    Nest->>DB: Create Session in DB (status: active)
    Nest-->>Browser: Emit "session:started" { sessionId, agent }

    Note over User,Browser: Phase 2: Speech-to-Text (STT)
    User->>Browser: Speak into microphone
    Browser->>Nest: Emit "stt:start"
    Nest->>DB: Log Event ("stt_started", status: "started")
    Browser->>Browser: Local SpeechRecognition (Transcribes Audio)
    Browser->>Nest: Emit "transcript:final" { transcript }
    Nest->>DB: Append Transcript & Create User Message
    Nest->>DB: Log Event ("stt_completed", status: "completed")

    Note over User,Nest: Phase 3: LLM Streaming
    Nest->>Nest: Initialize PipelineService (Stub LLM)
    Nest->>DB: Log Event ("llm_streaming", status: "started")
    loop For each word chunk
        Nest->>Nest: 45ms synthetic delay (simulates token output)
        Nest-->>Browser: Emit "llm:chunk" { chunk, tokenIndex }
        Browser->>Browser: Render chunk in Live Stream UI
        Note over Nest,Browser: First chunk triggers TTFT metric
        Nest->>DB: Log Metric ("first_token_latency_ms")
    end
    Nest->>DB: Log Message (assistant) & Log Metric ("total_pipeline_latency_ms")
    Nest->>DB: Log Event ("llm_completed", status: "completed")

    Note over Nest,Browser: Phase 4: Text-to-Speech (TTS)
    Nest->>DB: Log Event ("tts_generated", status: "completed")
    Nest-->>Browser: Emit "tts:speak" { text, voiceSettings }
    Browser->>Browser: Local SpeechSynthesis (Plays Audio)
    Nest-->>Browser: Emit "metrics:update" { aggregation }
```

### Component Breakdown

#### 1. Backend Server (NestJS Framework)
* **`AppModule`**: Bootstraps the application, loads configuration via `dotenv`, and establishes a connection with MongoDB via `@nestjs/mongoose`.
* **`AgentsModule`**: Exposes a standard REST API (`/api/agents`) for full CRUD capabilities. Saves, retrieves, updates, and deletes agent configurations (system prompts, voice characteristics, model parameters).
* **`SessionsModule`**: The core real-time communication orchestrator.
  * **`SessionsGateway`**: A Socket.io gateway handling bidirectional event streams. It coordinates the lifecycle of live sessions and broadcasts structured events.
  * **`PipelineService`**: A service yielding generated text chunks dynamically using an **Asynchronous Generator (`AsyncGenerator<string>`)** combined with a synthetic 45ms token interval to emulate a real LLM stream.
  * **`SessionsService`**: Interacts with the data layer to persist session metadata, chat transcript logs, system events, latency telemetry, and execution errors.
* **`MetricsModule`**: Provides an aggregation endpoint (`/api/metrics/summary`) to serve computed statistics (total sessions, error rates, and average/maximum latencies).

#### 2. Frontend Client (Vanilla Web Interface)
* **`index.html` & `styles.css`**: A premium, responsive grid-based dashboard providing configuration panels, a live chat stream, a visual pipeline event timeline, and real-time observability widgets.
* **`app.js`**: Integrates the browser client with the Socket.io gateway and manages native web browser utilities:
  * **STT**: Uses `SpeechRecognition` / `webkitSpeechRecognition` to transcribe microphone inputs locally.
  * **TTS**: Uses `window.speechSynthesis` to speak assistant responses. Dynamically queries the client OS for available voices (e.g., Apple, Google, or Microsoft voices) and matches them to the active Agent Configuration.
  * **Event Timeline UI**: Listens for granular events (`stt_started`, `llm_streaming`, `tts_generated`, etc.) and renders them as a chronological visual audit trail.

---

## 🗄️ Database Schemas & Data Model

To achieve high-fidelity observability without sacrificing performance, the MongoDB database structure uses a highly structured, indexed schema system with **five normalized collections**. 

```
               ┌────────────────┐
               │    Session     │  <── Main session context
               └───────┬────────┘
                       │
       ┌───────────────┼───────────────┬───────────────┐
       ▼               ▼               ▼               ▼
┌────────────┐  ┌────────────┐  ┌────────────┐  ┌────────────┐
│  Message   │  │PipelineEvt │  │   Metric   │  │  ErrorLog  │
└────────────┘  └────────────┘  └────────────┘  └────────────┘
Chat History    Audit Trail/    Latency & TTFT   Stack Traces
(sequence index) Timeline Logs   Numerical Data  & Failures
```

### 1. `Session` Schema
Tracks the metadata, status, and active transcript of a call session.
* **Fields**: `sessionId` (indexed, unique), `agentId` (references `Agent`), `status` (`"active" | "completed" | "errored"`), `transcript`, `startedAt`, `endedAt`, `lastActivityAt`.

### 2. `Message` Schema
Maintains a clean chat history of the agent-user conversation for context representation.
* **Fields**: `sessionId` (indexed), `role` (`"user" | "assistant" | "system"`), `content`, `sequence` (sorting index).
* **Index**: `{ sessionId: 1, sequence: 1 }` (compound index for fast, ordered chat retrieval).

### 3. `PipelineEvent` Schema
Acts as a granular log/audit trail of each phase within the pipeline. This collection powers the **Pipeline Timeline** UI component.
* **Fields**: `sessionId` (indexed), `type` (`"stt_started" | "stt_completed" | "llm_streaming" | "first_token_latency" | "llm_completed" | "tts_generated" | "error"`), `status` (`"started" | "completed" | "failed"`), `data` (mixed metadata), `at` (timestamp).
* **Index**: `{ sessionId: 1, at: 1 }` (compound index for fast chronological event querying).

### 4. `Metric` Schema
Stores raw, numerical telemetry markers for processing performance analysis.
* **Fields**: `sessionId` (indexed), `name` (`"first_token_latency_ms" | "total_pipeline_latency_ms"`), `value` (milliseconds), `tags` (key-value metadata like `agentId`), `at`.
* **Index**: `{ name: 1, at: -1 }` (compound index for aggregate analysis of recent performance trends).

### 5. `ErrorLog` Schema
Isolates pipeline failure traces for deep debugging.
* **Fields**: `sessionId` (indexed), `stage` (`"pipeline" | "stt" | "tts"`), `message`, `details` (stores JSON stack traces), `at`.

---

## ⚖️ Architectural Trade-offs & Decisions

Designing real-time voice applications requires balances between latency, cost, dependency management, and audio fidelity. Here is the engineering rationale behind the key trade-offs in this architecture:

### 1. Native Browser Web APIs vs. Cloud APIs (OpenAI Whisper, Deepgram, ElevenLabs)

The system relies on native browser APIs (`SpeechRecognition` and `speechSynthesis`) rather than cloud services for voice processing.

* **Trade-off Pros**:
  * **⚡ Zero Audio Network Overhead**: Raw audio is captured and synthesized directly on the client machine. The network only carries lightweight JSON text events. Streaming raw binary audio packets over WebSockets or WebRTC is completely bypassed.
  * **💰 Zero Cloud Cost**: Completely avoids expensive per-minute audio transcription and per-character synthesis APIs, enabling unlimited local testing.
  * **🛠️ Absolute Simplicity**: No server-side audio decoders, sample rate converters, or WebRTC channels to manage.
* **Trade-off Cons**:
  * **❌ Browser Inconsistency**: Native `SpeechRecognition` is highly browser-dependent. It works excellently in Google Chrome and Safari but is completely unsupported or has poor accuracy in Firefox and Brave.
  * **🔊 OS-Dependent Voices**: Text-to-speech voices depend entirely on the host operating system's built-in sound engine. An agent voice configured on macOS might sound completely different (or fall back to a default system voice) when tested on a Windows or Linux browser.
  * **🌐 Hidden Internet Dependency**: Many browsers (such as Google Chrome) do not execute speech-to-text locally; they send captured audio to Google's cloud servers in the background.

### 2. Deterministic Stubbed LLM vs. Live LLM API Integration

Instead of invoking live APIs (like Google Gemini or OpenAI GPT-4o), the server acts as a deterministic response generator with a synthetic token-by-token delay.

* **Trade-off Pros**:
  * **📈 Predictable Latency Baselines**: By putting a fixed `setTimeout` of 45ms between token emissions, we create a stable, noise-free performance profile for debugging UI rendering and WebSocket gateway behavior.
  * **🧪 Isolated Offline Testability**: The entire system can be tested offline. Automated integration tests (using `mongodb-memory-server`) run instantaneously without network requests, API keys, or mock-routing layers.
  * **🛡️ Zero Rate Limiting**: Enables aggressive load testing and continuous UI exploration without risking rate-limit bans or running up API bills.
* **Trade-off Cons**:
  * **🧠 Non-Intelligent Responses**: The agent lacks actual cognitive reasoning, responding with structured templates (`I heard: "..." As Concierge, I would handle this with...`) rather than dynamic conversational dialog.
  * **📊 Artificial Metrics**: Recorded performance parameters (such as Time-to-First-Token) do not match the real-world variability, latency spikes, and chunk size changes of commercial LLMs.

### 3. Highly Normalized Multi-Schema DB vs. Denormalized Session Documents

Telemetry is written to 5 normalized collections (`sessions`, `messages`, `pipelineevents`, `metrics`, `errorlogs`) linked by `sessionId`, rather than nesting this data within a single `Session` document.

* **Trade-off Pros**:
  * **📈 Scalable Writes**: Real-time applications write data continuously. Appending events, error logs, and metrics as independent documents avoids heavy database write-locks and document expansion limits (MongoDB's 16MB cap) that occur when pushing to a single huge document.
  * **📊 Clean Aggregations**: Enables clean, high-performance aggregation pipelines (e.g. computing average and maximum latencies in `MetricsModule` via MongoDB's `$group` operator) without parsing or downloading nested sub-documents.
  * **🔍 Granular Observability**: Allows the browser UI to query chronological telemetry steps independently, facilitating clean timeline renders.
* **Trade-off Cons**:
  * **🏎️ Read Aggregation Overhead**: Fetching a complete, detailed session history (`SessionsService.getHistory`) requires executing five parallel MongoDB read requests. Under high throughput, this can increase connection pool usage.
  * **🧱 Schema Proliferation**: Managing five separate database schemas and maintaining relational consistency (linked by `sessionId`) manually within application code increases developer cognitive overhead compared to a single denormalized schema.

### 4. WebSocket-Only Pipeline Events vs. Stateless HTTP REST APIs

All actions in the active session pipeline (speech detection, transcript finalization, LLM token streaming, TTS initiation) are driven by a long-lived WebSockets/Socket.io channel.

* **Trade-off Pros**:
  * **🔄 Bidirectional Real-time Coordination**: Enables instantaneous reactions (e.g. streaming LLM chunks immediately as they emerge and initiating client playback on completion).
  * **🛰️ Low Overhead Per Event**: Socket.io maintains a single open TCP connection. Sending small text packets avoids the constant handshake, header compilation, and authorization validation overhead of HTTP requests.
* **Trade-off Cons**:
  * **🧱 Server Statefulness**: The NestJS server must maintain active memory runtimes (`runtimes` Map in `SessionsGateway`) and open socket descriptors for every single active agent session. This model makes horizontal autoscaling more complex, as clients must route to the same server node (requiring sticky sessions or a shared Redis adapter).
  * **🛑 Complex Interruption Handling**: In a voice session, users frequently interrupt the agent. Handling client barge-in requires sending sudden cancel-events over WebSockets that must immediately halt the server's async generator and purge the client's audio buffer, creating complex race conditions.

---

## 🚀 Getting Started

### 1. Installation

Clone the repository and install the dependencies:

```bash
git clone https://github.com/samwilson0745/voice-agent-lab.git
cd voice-agent-lab
npm install
```

### 2. Running Locally

To run the application, ensure you have a running MongoDB instance. Start the development server by executing:

```bash
MONGO_URI=mongodb://127.0.0.1:27017/voice-agent-lab npm run start:dev
```

Once the server compiles, open your web browser and navigate to:
👉 **`http://localhost:3000`**

### 3. Running Tests

The test suite runs an integration pipeline utilizing an isolated, ephemeral MongoDB instance (`mongodb-memory-server`) to validate database CRUD operations, socket session persistence, pipeline logging, and latency aggregates.

To run the tests, execute:

```bash
npm test
```

---

## 📋 Architectural Recommendations for Production Scaling

If transitioning this codebase from a local development lab to a production-grade enterprise voice solution, we recommend the following modifications:

1. **Deploy Specialized External STT/TTS Providers**: Transition browser speech synthesis and recognition to highly accurate, resilient systems like **Deepgram** (for ultra-fast STT) and **ElevenLabs** (for highly expressive, natural human voice TTS) or **OpenAI Realtime API**.
2. **Move Audio Streaming to the Server (WebRTC/RTP)**: Stream raw audio binary streams directly from the client to the server using WebRTC. This enables:
   * Native call-in support via SIP/PSTN telephony.
   * Precise server-side barge-in / interruption handling.
   * Raw audio recording, archiving, and analysis.
3. **Introduce a Shared State / Cache Layer (Redis)**: Replace the local memory-based `runtimes` Map in NestJS with a Redis-backed session cache. This allows the NestJS application nodes to scale horizontally behind a load balancer while maintaining consistent session states.
4. **Implement Queue Workers (BullMQ/RabbitMQ)**: Offload LLM generation and complex pipeline aggregations to background worker threads or worker queues, protecting the main WebSocket thread from getting blocked.
