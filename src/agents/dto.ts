import {
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested
} from "class-validator";
import { Type } from "class-transformer";

export class VoiceSettingsDto {
  @IsOptional()
  @IsString()
  voiceName?: string;

  @IsOptional()
  @IsString()
  lang?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(2)
  rate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  pitch?: number;
}

export class ModelSettingsDto {
  @IsOptional()
  @IsString()
  model?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;

  @IsOptional()
  @IsNumber()
  @Min(16)
  @Max(1024)
  maxTokens?: number;
}

export class CreateAgentDto {
  @IsString()
  name!: string;

  @IsString()
  prompt!: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => VoiceSettingsDto)
  voiceSettings?: VoiceSettingsDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ModelSettingsDto)
  modelSettings?: ModelSettingsDto;
}

export class UpdateAgentDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  prompt?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => VoiceSettingsDto)
  voiceSettings?: VoiceSettingsDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ModelSettingsDto)
  modelSettings?: ModelSettingsDto;
}
