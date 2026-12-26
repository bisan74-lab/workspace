// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { grantsFromPass } from "@/lib/entitlement";
import { ROOT } from "./content/helpers";

// 시험할 이용권을 만드는 명령(scripts/pass-cookie.ts)을 실제로 띄워 본다. 열쇠는 그때 만든다.

const MINUTE = 60_000;
let cwd = "";
let key = "";

function run(args: string[], secret?: string) {
  const env = { ...process.env };
  delete env.PASS_SECRET;
  if (secret !== undefined) env.PASS_SECRET = secret;
  // 빈 폴더에서 돌려, 파일을 쓰면 드러나게 한다.
  const result = spawnSync(process.execPath, [path.join(ROOT, "scripts", "pass-cookie.ts"), ...args], { cwd, env, encoding: "utf8" });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, all: result.stdout + result.stderr };
}

beforeAll(() => {
  cwd = mkdtempSync(path.join(os.tmpdir(), "pass-cookie-"));
  key = run(["--new-key"]).stdout.trim();
});

afterAll(() => {
  const left = readdirSync(cwd);
  rmSync(cwd, { recursive: true, force: true });
  expect(left).toEqual([]);
});

test("--new-key는 `local-`로 시작하는 무작위 열쇠 하나만 찍는다", () => {
  const result = run(["--new-key"]);
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/^local-[\w-]{43}\n$/);
  expect(result.stdout.trim() === key).toBe(false);
});

test("이용권의 쿠키 값 하나만 찍고, 그 값은 판정 함수에서 이용권이 된다", () => {
  const before = Date.now();
  const result = run(["--exam", "gongin", "--minutes", "60"], key);
  const after = Date.now();
  expect(result.status).toBe(0);
  expect(result.stdout).toMatch(/^[\w-]+\.[\w-]+\n$/);
  expect(result.all.includes(key)).toBe(false);
  const grants = grantsFromPass(result.stdout.trim(), key);
  expect(grants).toEqual([{ examId: "gongin", expiresAt: expect.any(Number) }]);
  expect(grants[0].expiresAt).toBeGreaterThanOrEqual(before + 60 * MINUTE);
  expect(grants[0].expiresAt).toBeLessThanOrEqual(after + 60 * MINUTE);
});

test("--minutes -1은 기한이 지난 이용권이다", () => {
  const result = run(["--exam", "gongin", "--minutes", "-1"], key);
  expect(result.status).toBe(0);
  const [grant] = grantsFromPass(result.stdout.trim(), key);
  expect(grant.expiresAt).toBeLessThan(Date.now());
});

test("열쇠가 `local-`로 시작하지 않으면 서명하지 않고, 열쇠를 되찍지 않는다", () => {
  const body = key.slice("local-".length);
  for (const secret of [body, `x${key}`, ` ${key}`, key.toUpperCase(), "배포용 가짜 열쇠 ".repeat(4)]) {
    const result = run(["--exam", "gongin", "--minutes", "60"], secret);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("서명하지 않습니다");
    expect(result.all.includes(secret.trim())).toBe(false);
  }
});

test("열쇠가 없거나 짧으면 종료 코드 1이고 아무 값도 찍지 않는다", () => {
  for (const secret of [undefined, "", "local-짧음"]) {
    const result = run(["--exam", "gongin", "--minutes", "60"], secret);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).not.toContain("local-짧음");
    expect(result.stderr).not.toMatch(/^ {4}at /m);
  }
});

test("모르는 인자, 빠진 인자, 정수가 아닌 분은 받지 않고, 인자를 되찍지 않는다(열쇠를 잘못 적었을 수 있다)", () => {
  const bad = [
    [],
    [key],
    ["--secret", key],
    [`--secret=${key}`],
    ["--new-key", key],
    ["--exam", "gongin"],
    ["--minutes", "60"],
    ["--exam", "--minutes", "60"],
    ["--exam", "gongin", "--minutes", key],
    ["--exam", "gongin", "--minutes", "1.5"],
    ["--exam", "gongin", "--minutes", "9".repeat(400)],
    ["--exam", "gongin", "--exam", "other", "--minutes", "60"],
  ];
  for (const args of bad) {
    const result = run(args, key);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("쓰는 법");
    expect(result.all.includes(key)).toBe(false);
  }
});
