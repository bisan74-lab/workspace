// 콘텐츠 명령(content-structure.ts, content-diff.ts)이 같이 쓰는 인자 읽기.

/** `1-4`, `5`, `1,5-6` 꼴을 쪽 번호 목록(오름차순, 겹침 없음)으로 바꾼다. 읽을 수 없으면 null. */
export function parsePageSpec(spec: string): number[] | null {
  const pages = new Set<number>();
  for (const part of spec.split(",")) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (match === null) return null;
    const first = Number(match[1]);
    const last = match[2] === undefined ? first : Number(match[2]);
    if (first < 1 || last < first || last - first > 10_000) return null;
    for (let page = first; page <= last; page += 1) pages.add(page);
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export type ParsedArgs =
  | { ok: true; files: string[]; pages: number[] | null }
  | { ok: false; problem: string };

/** 파일 인자와 `--pages <쪽>`을 가른다. 모르는 옵션은 받지 않는다. */
export function parseFileArgs(args: readonly string[]): ParsedArgs {
  const files: string[] = [];
  let pages: number[] | null = null;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    const inline = arg.startsWith("--pages=") ? arg.slice("--pages=".length) : null;
    if (arg === "--pages" || inline !== null) {
      const spec = inline ?? args[i + 1];
      if (inline === null) i += 1;
      const parsed = spec === undefined ? null : parsePageSpec(spec);
      if (parsed === null) {
        return { ok: false, problem: `--pages 뒤에 쪽을 적습니다(예: --pages 1-4). 지금: ${spec ?? "없음"}` };
      }
      pages = parsed;
    } else if (arg.startsWith("--")) {
      return { ok: false, problem: `모르는 옵션입니다: ${arg}` };
    } else {
      files.push(arg);
    }
  }
  return { ok: true, files, pages };
}
