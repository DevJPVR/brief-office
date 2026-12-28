"use strict";

// Pull requests of this computer's user, through their own GitHub CLI (`gh`).
// The building never sees them, nor any key: `gh` keeps the account.

const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const MAX_DIFF = 300_000;
const TIMEOUT_MS = 30_000;
const LIST_FIELDS = "number,title,url,author,repository,updatedAt,isDraft";
const DETAIL_FIELDS =
  "number,title,url,author,body,state,isDraft,additions,deletions,changedFiles,headRefOid,headRefName,baseRefName,reviewDecision,reviews,comments,statusCheckRollup";
const EVENTS = ["APPROVE", "COMMENT", "REQUEST_CHANGES"];
const MAX_REVIEW = 10_000;

/** An error the page knows how to explain. */
class PullsError extends Error {
  constructor(reason) {
    super(reason);
    this.reason = reason;
  }
}

/** Programs that start with the computer do not get the PATH of the terminal. */
const findGh = () => {
  const file = process.platform === "win32" ? "gh.exe" : "gh";
  const usual =
    process.platform === "win32"
      ? [path.join(process.env.ProgramFiles ?? "C:\\Program Files", "GitHub CLI"), path.join(process.env.LOCALAPPDATA ?? "", "Programs", "GitHub CLI")]
      : ["/opt/homebrew/bin", "/usr/local/bin", path.join(os.homedir(), ".local", "bin")];
  const dirs = [...(process.env.PATH ?? "").split(path.delimiter), ...usual].filter((dir) => path.isAbsolute(dir));
  return dirs.map((dir) => path.join(dir, file)).find((candidate) => fs.existsSync(candidate));
};

/** @type {(args: string[], input?: string) => Promise<string>} */
const runGh = (args, input = "") =>
  new Promise((resolve, reject) => {
    const program = findGh();
    if (!program) return reject(new PullsError("missing"));
    const child = execFile(
      program,
      args,
      {
        cwd: os.homedir(),
        encoding: "utf8",
        env: { ...process.env, GH_PROMPT_DISABLED: "1", NO_COLOR: "1" },
        maxBuffer: 32 * 1024 * 1024,
        timeout: TIMEOUT_MS,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        // 4 is what gh answers when nobody is signed in.
        reject(new PullsError(error.code === 4 || /gh auth login/.test(stderr) ? "login" : "failed"));
      },
    );
    child.stdin?.on("error", () => {});
    child.stdin?.end(input);
  });

const text = (value) => (typeof value === "string" ? value : "");
const summary = (pull) => ({
  repo: text(pull.repository?.nameWithOwner),
  number: pull.number,
  title: text(pull.title),
  author: text(pull.author?.login),
  updatedAt: text(pull.updatedAt),
  isDraft: pull.isDraft === true,
});

const checksOf = (checks) => {
  const count = { failed: 0, pending: 0, passed: 0 };
  for (const { conclusion, state, status } of Array.isArray(checks) ? checks : []) {
    const result = conclusion || state || status;
    if (["SUCCESS", "NEUTRAL", "SKIPPED"].includes(result)) count.passed += 1;
    else if (["FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"].includes(result)) count.failed += 1;
    else count.pending += 1;
  }
  return count;
};

/** Both end up in a command, so only what GitHub itself allows gets through. */
const parsePull = (repo, number) => {
  if (!/^\w[\w.-]*\/\w[\w.-]*$/.test(repo ?? "") || !/^[1-9]\d{0,9}$/.test(String(number))) throw new PullsError("invalid");
  return { repo, number: String(number) };
};

/** @param {{ run?: typeof runGh }} [options] */
function createPulls({ run = runGh } = {}) {
  const search = async (filter) =>
    JSON.parse(await run(["search", "prs", filter, "--state=open", "--limit=30", `--json=${LIST_FIELDS}`])).map(summary);
  return {
    async list() {
      const [toReview, mine] = await Promise.all([search("--review-requested=@me"), search("--author=@me")]);
      return { toReview, mine };
    },

    async read(wantedRepo, wantedNumber) {
      const { repo, number } = parsePull(wantedRepo, wantedNumber);
      const [detail, diff] = await Promise.all([
        run(["pr", "view", number, `--repo=${repo}`, `--json=${DETAIL_FIELDS}`]).then(JSON.parse),
        // Too big for GitHub to show: the rest is still worth reading.
        run(["pr", "diff", number, `--repo=${repo}`]).catch(() => ""),
      ]);
      const talk = [
        ...detail.reviews.map(({ author, state, body, submittedAt }) => ({ author: text(author?.login), state, body: text(body), at: text(submittedAt) })),
        ...detail.comments.map(({ author, body, createdAt }) => ({ author: text(author?.login), state: "COMMENTED", body: text(body), at: text(createdAt) })),
      ].filter(({ state, body }) => body || state !== "COMMENTED");
      return {
        ...summary({ ...detail, repository: { nameWithOwner: repo } }),
        url: text(detail.url),
        body: text(detail.body),
        open: detail.state === "OPEN",
        head: text(detail.headRefOid),
        from: text(detail.headRefName),
        to: text(detail.baseRefName),
        additions: detail.additions,
        deletions: detail.deletions,
        files: detail.changedFiles,
        checks: checksOf(detail.statusCheckRollup),
        talk: talk.sort((a, b) => a.at.localeCompare(b.at)),
        diff: diff.slice(0, MAX_DIFF),
        diffCut: diff.length > MAX_DIFF,
      };
    },

    /** About the commit that was on the screen, even if there is a newer one. */
    async review({ repo: wantedRepo, number: wantedNumber, head, event, body }) {
      const { repo, number } = parsePull(wantedRepo, wantedNumber);
      const message = text(body).trim();
      const valid = EVENTS.includes(event) && /^[0-9a-f]{40,64}$/.test(head) && message.length <= MAX_REVIEW;
      if (!valid || (event !== "APPROVE" && !message)) throw new PullsError("invalid");
      await run(
        ["api", "--method=POST", `repos/${repo}/pulls/${number}/reviews`, "--input=-"],
        JSON.stringify({ commit_id: head, event, ...(message ? { body: message } : {}) }),
      );
    },
  };
}

module.exports = { PullsError, createPulls };
