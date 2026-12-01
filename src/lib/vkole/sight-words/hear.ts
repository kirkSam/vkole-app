import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { accountIdOf } from "@/lib/school-account";
import { schoolMiddleware } from "@/lib/school-middleware";

const hearSchema = z.object({
  word: z.string().trim().min(1).max(40),
  band: z.string().trim().max(12),
  alternatives: z.array(z.string()),
});

/** The child's alternatives are judged on the server, against the current list. */
export const hearSightWord = createServerFn({ method: "POST" })
  .validator((data: unknown) => hearSchema.parse(data))
  .middleware([schoolMiddleware])
  .handler(async ({ context, data }) => {
    const { readSchoolAccount } = await import("@/lib/school-account.server");
    const { scoreSightHearing } = await import("./hear.server.ts");
    const profile = await readSchoolAccount(accountIdOf(context.userId));
    return scoreSightHearing(profile.voiceConsent, data.word, data.band, data.alternatives);
  });
