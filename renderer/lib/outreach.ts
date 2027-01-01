import type { OutreachEmail, OutreachPerson, OutreachWork } from "./job-board-api";

const FOLLOW_UP_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** People who've been emailed but not followed up with, soonest first. */
export function followUps(
  outreach: OutreachWork | undefined,
): { person: OutreachPerson; from: number }[] {
  const sent = (e: OutreachEmail) => e.sentAt !== null;
  return (outreach?.people ?? [])
    .flatMap((person) => {
      const emails = outreach?.emails.filter((e) => e.personId === person.id && sent(e)) ?? [];
      const first = emails.find((e) => !e.followUp);
      if (!first?.sentAt || emails.some((e) => e.followUp)) return [];
      return [{ person, from: first.sentAt + FOLLOW_UP_AFTER_MS }];
    })
    .sort((a, b) => a.from - b.from);
}

export function formatDay(time: number): string {
  return new Date(time).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
