/**
 * The company's own address, if the posting mentions one: a link or email domain that carries the
 * company's name. Empty otherwise, since a wrong site is worse than asking.
 */
export function findCompanyWebsite(company: string, posting: string): string {
  const letters = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const name = letters(company.replace(/\b(llc|inc|ltd|limited|gmbh|corp|plc|co)\b\.?/gi, ""));
  if (name.length < 3) return "";
  const hosts = posting.match(/(?:[a-z0-9-]+\.)+[a-z]{2,}/gi) ?? [];
  const own = hosts.find((host) => {
    const labels = host.toLowerCase().split(".");
    return labels.slice(-3, -1).some((label) => letters(label) === name);
  });
  return own ? `https://${own.toLowerCase()}` : "";
}
