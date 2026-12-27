import type { Request } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";

// Questions one IP address may ask per minute, counted over /ask and /ask/stream together.
// Every question spends Gemini quota, which all users share.
export const MAX_QUESTIONS_PER_MINUTE = 10;
export const RATE_LIMIT_MESSAGE = "Çok fazla soru sordunuz. Lütfen bir dakika bekleyip tekrar deneyin.";
// Questions everyone together may ask per day. The limit per address doesn't stop someone with many addresses,
// or one who asks slowly all day, from spending the whole Gemini quota.
export const MAX_QUESTIONS_PER_DAY = 200;
export const DAILY_LIMIT_MESSAGE = "Bugünlük soru sınırına ulaşıldı. Lütfen yarın tekrar deneyin.";

export type QuestionLimitOptions = {
  maxQuestionsPerMinute?: number;
  maxQuestionsPerDay?: number;
  // The header in which the hosting provider's proxy passes on the user's address, e.g. "x-real-ip". Behind a
  // proxy, all users would otherwise share one limit. Set it only when that proxy overwrites the header:
  // anywhere else, a client could write a new address into it for every question.
  clientIpHeader?: string | undefined;
};

// The counts are kept in memory: they reset on restart and aren't shared between instances.
export function questionLimits({
  maxQuestionsPerMinute = MAX_QUESTIONS_PER_MINUTE,
  maxQuestionsPerDay = MAX_QUESTIONS_PER_DAY,
  clientIpHeader,
}: QuestionLimitOptions = {}) {
  const clientAddress = (req: Request) =>
    ipKeyGenerator((clientIpHeader && req.get(clientIpHeader)) || (req.ip ?? "unknown"));
  return [
    rateLimit({
      windowMs: 60_000,
      limit: maxQuestionsPerMinute,
      keyGenerator: clientAddress,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { error: RATE_LIMIT_MESSAGE },
    }),
    // Second, so questions already rejected above don't use up everyone's daily limit.
    rateLimit({
      windowMs: 24 * 60 * 60_000,
      limit: maxQuestionsPerDay,
      keyGenerator: () => "everyone",
      standardHeaders: false,
      legacyHeaders: false,
      message: { error: DAILY_LIMIT_MESSAGE },
    }),
  ];
}
