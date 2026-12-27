import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const scriptPath = path.resolve("scripts/backup-restore-drill.sh");

describe("backup-restore drill safety", () => {
  let tempDir;
  let binDir;
  let commandLog;

  const writeCommand = (name, source) => {
    const commandPath = path.join(binDir, name);
    fs.writeFileSync(commandPath, ["#!/usr/bin/env bash", "set -e", source, ""].join("\n"), { mode: 0o755 });
  };

  const runDrill = (overrides = {}) => spawnSync("bash", [scriptPath], {
    cwd: path.resolve("."),
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: [binDir, process.env.PATH].join(path.delimiter),
      COMMAND_LOG: commandLog,
      BACKUP_DIR: path.join(tempDir, "backups"),
      MONGODB_URI: "mongodb://source.example",
      MONGODB_RESTORE_URI: "mongodb://restore.example",
      MONGODB_SOURCE_DB: "service_booking",
      MONGODB_RESTORE_DB: "service_booking_restore",
      ...overrides,
    },
  });

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "backup-restore-drill-"));
    binDir = path.join(tempDir, "bin");
    commandLog = path.join(tempDir, "commands.log");
    fs.mkdirSync(binDir);

    writeCommand("mongodump", [
      'printf "mongodump\\n" >> "$COMMAND_LOG"',
      'for arg in "$@"; do',
      '  case "$arg" in',
      '    --archive=*) touch "${arg#*=}" ;;',
      '  esac',
      'done',
    ].join("\n"));
    writeCommand("mongorestore", 'printf "mongorestore\\n" >> "$COMMAND_LOG"');
    writeCommand("mongosh", [
      'printf "mongosh %s\\n" "$*" >> "$COMMAND_LOG"',
      'if [[ "$*" == *"Restore preflight failed"* && "${MOCK_NON_EMPTY_TARGET:-0}" == "1" ]]; then',
      '  echo "Restore preflight failed: target database is not empty." >&2',
      '  exit 2',
      'fi',
      'if [[ "$*" == *"Restore verification passed"* ]]; then',
      '  echo "Restore verification passed. Collections=1, documents=1"',
      'fi',
    ].join("\n"));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test("refuses to use the source database as the restore target", () => {
    const result = runDrill({ MONGODB_RESTORE_DB: "service_booking" });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("source and restore database names must differ");
    expect(fs.existsSync(commandLog)).toBe(false);
  });

  test("stops before backup and restore when the target already contains collections", () => {
    const result = runDrill({ MOCK_NON_EMPTY_TARGET: "1" });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("target database is not empty");
    expect(fs.readFileSync(commandLog, "utf8")).toContain("mongosh");
    expect(fs.readFileSync(commandLog, "utf8")).not.toContain("mongodump");
    expect(fs.readFileSync(commandLog, "utf8")).not.toContain("mongorestore");
  });

  test("backs up, restores, and verifies when the target is empty", () => {
    const result = runDrill();

    expect(result.status).toBe(0);
    const commands = fs.readFileSync(commandLog, "utf8");
    expect(commands).toContain("mongodump");
    expect(commands).toContain("mongorestore");
    expect(commands.match(/mongosh/g)).toHaveLength(2);
    expect(result.stdout).toContain("Restore verification passed");
  });
});
