import type { EvidenceChunk } from './evidence';
import type { SubQuestion } from './skills/types';
import type { Tier } from './grader';

export type ResumePhase = 'search' | 'generate' | 'verify' | 'framework';

export type CheckpointSource = {
  globalIndex: number;
  subQuestionId: string;
  title: string;
  url: string;
  content: string;
  publishedDate?: string;
  score: number;
  tier: Tier;
  tierReason: string;
  domain: string;
  dateInfo?: { date: string; source: 'metadata' | 'inferred' | 'unknown' };
};

export type ResearchCheckpoint = {
  phase: ResumePhase;
  question: string;
  skillId: string;
  skillName: string;
  topic: string;
  subQuestions: SubQuestion[];
  sourcesText?: string;
  sources?: CheckpointSource[];
  evidenceChunks?: EvidenceChunk[];
  partialReport?: string;
};
