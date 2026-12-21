/* Shared contracts for the local-only Pipecat + Whisper voice sidecar.
   Every staged write requires a human click on Confirm in the browser. */
import { z } from "zod";
import type { Command } from "./commands.js";

export type VoicePreviewDetails = {
  stageProgress?: string;
  projectedBefore?: string | null;
  projectedAfter?: string | null;
  severityBefore?: string;
  severityAfter?: string;
};

export type VoicePreviewResult =
  | {
      ok: true;
      command: Command;
      summary: string;
      po: string | null;
      warnings: string[];
      preview?: VoicePreviewDetails;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

export type VoiceProposal = {
  proposalId: string;
  command: Command;
  summary: string;
  po: string | null;
  warnings: string[];
  preview?: VoicePreviewDetails;
};

export const VoiceConnectBody = z.strictObject({
  token: z.string().min(1),
});
