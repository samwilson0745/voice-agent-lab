import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument } from "mongoose";

export type AgentDocument = HydratedDocument<Agent>;

@Schema({ timestamps: true })
export class Agent {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true })
  prompt!: string;

  @Prop({
    type: {
      voiceName: String,
      lang: { type: String, default: "en-US" },
      rate: { type: Number, default: 1 },
      pitch: { type: Number, default: 1 }
    },
    default: {}
  })
  voiceSettings!: {
    voiceName?: string;
    lang?: string;
    rate?: number;
    pitch?: number;
  };

  @Prop({
    type: {
      model: { type: String, default: "stub-realtime-llm" },
      temperature: { type: Number, default: 0.3 },
      maxTokens: { type: Number, default: 220 }
    },
    default: {}
  })
  modelSettings!: {
    model?: string;
    temperature?: number;
    maxTokens?: number;
  };
}

export const AgentSchema = SchemaFactory.createForClass(Agent);
