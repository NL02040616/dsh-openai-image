// DSH checks peer ranges at install time. The updater only accepts our two
// published formats: an exact SDK pin, or RCs through the same final release.
const exact = /^\d+\.\d+\.\d+(?:-rc\.(?:0|[1-9]\d*))?$/;
const series = /^>=(\d+\.\d+\.\d+)-rc\.(0|[1-9]\d*) <=\1$/;
const required = ['dsh-llm', 'dsh-credentials', 'dsh-tools', 'dsh-session-store'];

export function matchesDsh(range, version) {
  if (typeof range !== 'string' || typeof version !== 'string' || !exact.test(version)) return false;
  if (range === version) return true;
  const match = series.exec(range);
  if (!match) return false;
  const [base, rc] = version.split('-rc.');
  return base === match[1] && (rc === undefined || Number(rc) >= Number(match[2]));
}

export function supportsDsh(metadata, version) {
  const peers = metadata?.peerDependencies;
  if (!required.every(name => matchesDsh(peers?.['@deepseek-ai/' + name], version))) return false;
  // engines.dsh overrides peers in DSH. Never accept a conflicting constraint.
  if (metadata.engines?.dsh !== undefined && !matchesDsh(metadata.engines.dsh, version)) return false;
  return Object.entries(peers).every(([name, range]) =>
    !/^@deepseek-ai\/dsh(?:-|$)/.test(name) || matchesDsh(range, version));
}

export function checkHostServices(ctx) {
  for (const [service, method] of [['llm', 'registerAdapter'], ['credentials', 'resolve'],
    ['attachments', 'readImage'], ['attachments', 'saveImage'], ['tools', 'register']]) {
    if (typeof ctx[service]?.[method] !== 'function') {
      throw new Error(`OpenAI 生图无法启动，当前 DSH 缺少 ${service}.${method}。请更新插件。`);
    }
  }
}
