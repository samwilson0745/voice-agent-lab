export type PipelineEventType =
  | "stt_started"
  | "stt_completed"
  | "llm_streaming"
  | "first_token_latency"
  | "llm_completed"
  | "tts_generated"
  | "error";

export type SessionStatus = "active" | "completed" | "errored";
