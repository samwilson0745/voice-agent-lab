import { Injectable } from "@nestjs/common";

export interface StubAgentConfig {
  name: string;
  prompt: string;
  modelSettings?: {
    model?: string;
    maxTokens?: number;
  };
}

@Injectable()
export class PipelineService {
  async *streamResponse(agent: StubAgentConfig, transcript: string): AsyncGenerator<string> {
    const cleanTranscript = transcript.trim();
    const text = [
      `I heard: "${cleanTranscript}".`,
      `As ${agent.name}, I would handle this with: ${this.summarizePrompt(agent.prompt)}.`,
      "Next step: confirm the user's goal, ask for the missing constraint, and keep the response concise."
    ].join(" ");

    const maxTokens = agent.modelSettings?.maxTokens ?? 220;
    const chunks = text.match(/\S+\s*/g)?.slice(0, maxTokens) ?? [text];
    for (const chunk of chunks) {
      await new Promise((resolve) => setTimeout(resolve, 45));
      yield chunk;
    }
  }

  private summarizePrompt(prompt: string) {
    const trimmed = prompt.replace(/\s+/g, " ").trim();
    return trimmed.length > 140 ? `${trimmed.slice(0, 137)}...` : trimmed;
  }
}
