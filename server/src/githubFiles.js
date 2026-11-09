/**
 * Private file store: GitHub repo cpgchat-files.
 * Token stays in env only. Never log it or return a github.com URL to clients.
 */
import path from "node:path";

const API = "https://api.github.com";
const CONTENTS_MAX = 1024 * 1024;
export const FILE_MAX_BYTES = 100 * 1024 * 1024;
// Files above this are split into parts so each GitHub blob request stays small.
const SPLIT_THRESHOLD = 40 * 1024 * 1024;
const PART_BYTES = 20 * 1024 * 1024;

export function partPath(githubPath, i) {
  return `${githubPath}.part${i}`;
}

function cfg() {
  return {
    token: String(process.env.GITHUB_FILES_TOKEN || "").trim(),
    owner: String(process.env.GITHUB_FILES_OWNER || "yavarimohammad-8160").trim(),
    repo: String(process.env.GITHUB_FILES_REPO || "cpgchat-files").trim()
  };
}

export function filesStorageReady() {
  return Boolean(cfg().token);
}

function encodeRepoPath(githubPath) {
  return String(githubPath).split("/").map((seg) => encodeURIComponent(seg)).join("/");
}

export function safeUploadName(name) {
  const base = path.basename(String(name || "file"));
  const extRaw = path.extname(base).toLowerCase();
  const ext = /^\.[a-z0-9]{1,8}$/.test(extRaw) ? extRaw : "";
  const stem = base.slice(0, base.length - extRaw.length)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${stem || "file"}${ext}`;
}

export function githubPathFor(id, originalName, when = new Date()) {
  const y = when.getUTCFullYear();
  const m = String(when.getUTCMonth() + 1).padStart(2, "0");
  return `uploads/${y}/${m}/${id}-${safeUploadName(originalName)}`;
}

async function gh(pathname, { method = "GET", body, raw = false } = {}) {
  const { token } = cfg();
  const res = await fetch(`${API}${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json",
      "User-Agent": "cpgchat",
      "X-GitHub-Api-Version": "2022-11-28",
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  return res;
}

async function readErr(res) {
  const text = await res.text().catch(() => "");
  const err = new Error(`github ${res.status}`);
  err.status = res.status;
  err.detail = text.slice(0, 180);
  return err;
}

async function putContents(githubPath, buffer) {
  const { owner, repo } = cfg();
  const encoded = encodeRepoPath(githubPath);
  const content = buffer.toString("base64");
  let last;
  // Paths include a unique file id — skip GET-for-sha on the first try.
  for (let attempt = 0; attempt < 4; attempt++) {
    let sha = "";
    if (attempt > 0) {
      const existing = await gh(`/repos/${owner}/${repo}/contents/${encoded}`);
      if (existing.status === 200) {
        const meta = await existing.json().catch(() => ({}));
        sha = meta.sha || "";
      } else {
        await existing.arrayBuffer().catch(() => {});
      }
    }
    const res = await gh(`/repos/${owner}/${repo}/contents/${encoded}`, {
      method: "PUT",
      body: {
        message: `upload ${path.posix.basename(githubPath)}`,
        content,
        ...(sha ? { sha } : {})
      }
    });
    if (res.ok) {
      await res.arrayBuffer().catch(() => {});
      return;
    }
    last = await readErr(res);
    if (res.status !== 409 && res.status !== 422) break;
  }
  throw last || new Error("github put failed");
}

async function createFirstCommit(owner, repo, branch, githubPath, entries) {
  const treeRes = await gh(`/repos/${owner}/${repo}/git/trees`, {
    method: "POST",
    body: { tree: entries }
  });
  if (!treeRes.ok) throw await readErr(treeRes);
  const tree = await treeRes.json();
  const commitRes = await gh(`/repos/${owner}/${repo}/git/commits`, {
    method: "POST",
    body: { message: `upload ${path.posix.basename(githubPath)}`, tree: tree.sha, parents: [] }
  });
  if (!commitRes.ok) throw await readErr(commitRes);
  const commit = await commitRes.json();
  const refRes = await gh(`/repos/${owner}/${repo}/git/refs`, {
    method: "POST",
    body: { ref: `refs/heads/${branch}`, sha: commit.sha }
  });
  if (!refRes.ok && refRes.status !== 422) throw await readErr(refRes);
  await refRes.arrayBuffer().catch(() => {});
}

async function createBlob(owner, repo, buffer) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const blobRes = await gh(`/repos/${owner}/${repo}/git/blobs`, {
        method: "POST",
        body: { content: buffer.toString("base64"), encoding: "base64" }
      });
      if (blobRes.ok) return (await blobRes.json()).sha;
      last = await readErr(blobRes);
      if (blobRes.status < 500 && blobRes.status !== 429) throw last;
    } catch (err) {
      if (err?.status && err.status < 500 && err.status !== 429) throw err;
      last = err;
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
  }
  throw last || new Error("github blob failed");
}

/** One commit that adds every { path, buffer } entry. */
async function putGitData(githubPath, files) {
  const { owner, repo } = cfg();
  const entries = [];
  for (const f of files) {
    const sha = await createBlob(owner, repo, f.buffer);
    entries.push({ path: f.path, mode: "100644", type: "blob", sha });
  }
  const repoRes = await gh(`/repos/${owner}/${repo}`);
  if (!repoRes.ok) throw await readErr(repoRes);
  const info = await repoRes.json();
  const branch = info.default_branch || "main";
  let last;
  for (let attempt = 0; attempt < 4; attempt++) {
    const refRes = await gh(`/repos/${owner}/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
    if (refRes.status === 404 || refRes.status === 409) {
      await refRes.arrayBuffer().catch(() => {});
      await createFirstCommit(owner, repo, branch, githubPath, entries);
      return;
    }
    if (!refRes.ok) throw await readErr(refRes);
    const ref = await refRes.json();
    const parentSha = ref.object?.sha;
    const parentRes = await gh(`/repos/${owner}/${repo}/git/commits/${parentSha}`);
    if (!parentRes.ok) throw await readErr(parentRes);
    const parent = await parentRes.json();
    const treeRes = await gh(`/repos/${owner}/${repo}/git/trees`, {
      method: "POST",
      body: {
        base_tree: parent.tree?.sha,
        tree: entries
      }
    });
    if (!treeRes.ok) throw await readErr(treeRes);
    const tree = await treeRes.json();
    const commitRes = await gh(`/repos/${owner}/${repo}/git/commits`, {
      method: "POST",
      body: {
        message: `upload ${path.posix.basename(githubPath)}`,
        tree: tree.sha,
        parents: [parentSha]
      }
    });
    if (!commitRes.ok) throw await readErr(commitRes);
    const commit = await commitRes.json();
    const upd = await gh(`/repos/${owner}/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
      method: "PATCH",
      body: { sha: commit.sha }
    });
    if (upd.ok) {
      await upd.arrayBuffer().catch(() => {});
      return;
    }
    last = await readErr(upd);
    if (upd.status !== 409 && upd.status !== 422) throw last;
  }
  throw last || new Error("github ref update failed");
}

export async function putGithubFile(githubPath, buffer) {
  if (!filesStorageReady()) {
    const err = new Error("files_storage_unconfigured");
    err.code = "files_storage_unconfigured";
    throw err;
  }
  const buf = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (buf.length > FILE_MAX_BYTES) {
    const err = new Error("file_too_large");
    err.code = "LIMIT_FILE_SIZE";
    throw err;
  }
  if (buf.length <= CONTENTS_MAX) {
    await putContents(githubPath, buf);
    return { parts: 0 };
  }
  if (buf.length <= SPLIT_THRESHOLD) {
    await putGitData(githubPath, [{ path: githubPath, buffer: buf }]);
    return { parts: 0 };
  }
  const files = [];
  for (let off = 0, i = 0; off < buf.length; off += PART_BYTES, i++) {
    files.push({ path: partPath(githubPath, i), buffer: buf.subarray(off, Math.min(off + PART_BYTES, buf.length)) });
  }
  await putGitData(githubPath, files);
  return { parts: files.length };
}

export async function openGithubFile(githubPath) {
  const { owner, repo } = cfg();
  return await gh(`/repos/${owner}/${repo}/contents/${encodeRepoPath(githubPath)}`, { raw: true }).then(async (res) => {
    if (!res.ok) throw await readErr(res);
    return res;
  });
}

/** Whole file as a Buffer; split files (parts > 0) are reassembled in order. */
export async function readGithubFile(githubPath, { parts = 0, attempts = 4, timeoutMs = 45_000 } = {}) {
  const n = Number(parts) || 0;
  if (n > 0) {
    const bufs = [];
    for (let i = 0; i < n; i++) bufs.push(await readGithubBlobPath(partPath(githubPath, i), { attempts, timeoutMs }));
    return Buffer.concat(bufs);
  }
  return readGithubBlobPath(githubPath, { attempts, timeoutMs });
}

async function readGithubBlobPath(githubPath, { attempts = 4, timeoutMs = 45_000 } = {}) {
  const { owner, repo } = cfg();
  const url = `/repos/${owner}/${repo}/contents/${encodeRepoPath(githubPath)}`;
  let last;
  for (let i = 0; i < attempts; i++) {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const { token } = cfg();
      const res = await fetch(`${API}${url}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github.raw",
          "User-Agent": "cpgchat",
          "X-GitHub-Api-Version": "2022-11-28"
        },
        signal: ac.signal
      });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      const err = await readErr(res);
      if (res.status === 404 || res.status === 401 || res.status === 403) throw Object.assign(err, { permanent: true });
      last = err;
    } catch (err) {
      if (err?.permanent) throw err;
      last = err;
    } finally {
      clearTimeout(timer);
    }
    await new Promise((r) => setTimeout(r, 500 * 2 ** i));
  }
  throw last || new Error("github read failed");
}

export async function deleteGithubFile(githubPath, { parts = 0 } = {}) {
  if (!githubPath || !filesStorageReady()) return;
  const n = Number(parts) || 0;
  if (n > 0) {
    for (let i = 0; i < n; i++) await deleteGithubPath(partPath(githubPath, i));
    return;
  }
  await deleteGithubPath(githubPath);
}

async function deleteGithubPath(githubPath) {
  const { owner, repo } = cfg();
  const encoded = encodeRepoPath(githubPath);
  const metaRes = await gh(`/repos/${owner}/${repo}/contents/${encoded}`);
  if (metaRes.status === 404) return;
  if (!metaRes.ok) {
    console.error("github delete lookup", metaRes.status);
    await metaRes.arrayBuffer().catch(() => {});
    return;
  }
  const meta = await metaRes.json().catch(() => ({}));
  if (!meta.sha) return;
  const del = await gh(`/repos/${owner}/${repo}/contents/${encoded}`, {
    method: "DELETE",
    body: { message: `delete ${path.posix.basename(githubPath)}`, sha: meta.sha }
  });
  if (!del.ok && del.status !== 404) console.error("github delete", del.status);
  await del.arrayBuffer().catch(() => {});
}
