// A link the reader opens. Only the version built into the app goes into GitHub's public form.
export function bugReportUrl(version: string): string {
  const url = new URL("https://github.com/0t2/hermes-talaria-web/issues/new?template=bug_report.yml");
  if (/^\d+\.\d+\.\d+$/.test(version)) url.searchParams.set("talaria", version);
  return url.href;
}
