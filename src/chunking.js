import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { readMediaMetadata } from "./media-metadata.js";

const execFileAsync = promisify(execFile);

export const CLOUDFLARE_CDN_MAX_CACHE_BYTES = 128 * 1024 * 1024;
export const CLOUDFLARE_PAGES_MAX_ASSET_BYTES = 25 * 1024 * 1024;
export const DEFAULT_CHUNK_BYTES = 4 * 1024 * 1024;
export const MIN_CHUNK_BYTES = 64 * 1024;
export const MAX_RECOMMENDED_CHUNK_BYTES = 24 * 1024 * 1024;

const MEDIA_TYPES = Object.freeze({
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".opus": "audio/opus",
  ".wav": "audio/wav",
  ".flac": "audio/flac",
  ".pdf": "application/pdf",
  ".glb": "model/gltf-binary",
  ".obj": "text/plain; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8"
});

export function inferMediaType(filePath) {
  return MEDIA_TYPES[extname(String(filePath || "")).toLowerCase()] || "application/octet-stream";
}

function sha256Hex(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function normalizeUrlPrefix(prefix) {
  const clean = String(prefix || "").trim().replace(/\\/g, "/");
  if (!clean) return "";
  if (!clean.startsWith("/") || clean.startsWith("//") || clean.includes("..")) {
    throw new Error("urlPrefix must be a safe root-relative path starting with /");
  }
  return clean.endsWith("/") ? clean.slice(0, -1) : clean;
}

/**
 * Split any static asset (video, audio, PDF, GLB, text/markdown) into immutable
 * CDN-cache-safe chunks strictly under Cloudflare's 128 MiB CDN cache limit and
 * 25 MiB static asset limit, emitting a compact JSON manifest for static GET 200 delivery.
 */
export async function chunkAsset(inputPath, options = {}) {
  const resolvedInput = resolve(inputPath);
  const info = await stat(resolvedInput);
  if (!info.isFile()) throw new Error(`Input is not a file: ${resolvedInput}`);

  const strategy = options.strategy === "pages"
    ? "pages"
    : options.strategy === "time-segments"
      ? "time-segments"
      : "byte-chunks";
  const ext = extname(resolvedInput);
  const stem = basename(resolvedInput, ext);
  const outDir = resolve(options.outDir || join(dirname(resolvedInput), `${stem}-chunks`));
  const manifestPath = resolve(options.manifestPath || join(dirname(resolvedInput), `${stem}.chunks.json`));
  const urlPrefix = normalizeUrlPrefix(options.urlPrefix || `/${basename(outDir)}`);
  const mediaType = options.mediaType || inferMediaType(resolvedInput);

  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await mkdir(dirname(manifestPath), { recursive: true });

  if (strategy === "time-segments") {
    const segSeconds = Math.max(5, Math.min(180, Number(options.segmentSeconds) || 30));
    const segExt = ext.toLowerCase() || ".m4a";
    const pattern = join(outDir, `seg-%04d${segExt}`);
    const ffArgs = [
      "-y", "-v", "error", "-i", resolvedInput,
      "-map", "0", "-c", "copy",
      "-f", "segment", "-segment_time", String(segSeconds),
      "-reset_timestamps", "1"
    ];
    if ([".mp4", ".m4v", ".m4a"].includes(segExt)) {
      ffArgs.push("-segment_format_options", "movflags=+faststart");
    }
    ffArgs.push(pattern);
    await execFileAsync("ffmpeg", ffArgs);

    const rawNames = (await readdir(outDir))
      .filter((n) => n.startsWith("seg-") && n.endsWith(segExt))
      .sort();
    if (!rawNames.length) throw new Error(`ffmpeg produced no segments for ${resolvedInput}`);

    const segments = [];
    let cursorSec = 0;
    let totalBytes = 0;
    const hashAll = createHash("sha256");
    for (let i = 0; i < rawNames.length; i++) {
      const oldPath = join(outDir, rawNames[i]);
      const buf = await readFile(oldPath);
      const segHash = sha256Hex(buf).slice(0, 8);
      hashAll.update(buf);
      const meta = await readMediaMetadata(oldPath);
      const duration = Number(meta?.durationSeconds) || segSeconds;
      const finalName = `seg-${String(i).padStart(4, "0")}.${segHash}${segExt}`;
      await rename(oldPath, join(outDir, finalName));
      segments.push({
        index: i,
        url: `${urlPrefix}/${finalName}`,
        start: Number(cursorSec.toFixed(3)),
        duration: Number(duration.toFixed(3)),
        bytes: buf.byteLength,
        sha256: segHash
      });
      cursorSec += duration;
      totalBytes += buf.byteLength;
    }

    const manifest = {
      schemaVersion: 1,
      strategy: "time-segments",
      mediaType,
      fileName: basename(resolvedInput),
      segmentSeconds: segSeconds,
      totalDuration: Number(cursorSec.toFixed(3)),
      totalBytes,
      maxCdnCacheBytes: CLOUDFLARE_CDN_MAX_CACHE_BYTES,
      pagesSafe: segments.every((s) => s.bytes <= MAX_RECOMMENDED_CHUNK_BYTES),
      sha256: hashAll.digest("hex"),
      segments,
      chunks: segments
    };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    return { manifestPath, outDir, manifest };
  }

  const raw = await readFile(resolvedInput);
  const fullHash = sha256Hex(raw);

  if (strategy === "pages") {
    const text = raw.toString("utf8").replace(/\r\n?/g, "\n");
    const linesPerPage = Math.max(20, Math.min(2000, Number(options.linesPerPage) || 120));
    const lines = text.split("\n");
    const pages = [];
    for (let i = 0; i < lines.length; i += linesPerPage) {
      const slice = lines.slice(i, i + linesPerPage).join("\n");
      const bytes = Buffer.from(slice, "utf8");
      const hash = sha256Hex(bytes).slice(0, 8);
      const index = pages.length;
      const fileName = `page-${String(index + 1).padStart(4, "0")}.${hash}.txt`;
      await writeFile(join(outDir, fileName), bytes);
      pages.push({
        index,
        page: index + 1,
        url: `${urlPrefix}/${fileName}`,
        bytes: bytes.byteLength,
        sha256: hash
      });
    }
    const manifest = {
      schemaVersion: 1,
      strategy: "pages",
      mediaType,
      fileName: basename(resolvedInput),
      totalBytes: raw.byteLength,
      totalPages: pages.length,
      maxCdnCacheBytes: CLOUDFLARE_CDN_MAX_CACHE_BYTES,
      sha256: fullHash,
      chunks: pages
    };
    await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
    return { manifestPath, outDir, manifest };
  }

  const requestedChunkBytes = Number(options.chunkBytes || DEFAULT_CHUNK_BYTES);
  if (!Number.isInteger(requestedChunkBytes) || requestedChunkBytes < MIN_CHUNK_BYTES || requestedChunkBytes > CLOUDFLARE_CDN_MAX_CACHE_BYTES) {
    throw new Error(`chunkBytes must be an integer between ${MIN_CHUNK_BYTES} and ${CLOUDFLARE_CDN_MAX_CACHE_BYTES} (128 MiB).`);
  }

  const chunks = [];
  for (let offset = 0, index = 0; offset < raw.byteLength; offset += requestedChunkBytes, index++) {
    const end = Math.min(raw.byteLength, offset + requestedChunkBytes);
    const slice = raw.subarray(offset, end);
    const hash = sha256Hex(slice).slice(0, 8);
    const fileName = `chunk-${String(index).padStart(4, "0")}.${hash}.bin`;
    await writeFile(join(outDir, fileName), slice);
    chunks.push({
      index,
      url: `${urlPrefix}/${fileName}`,
      bytes: slice.byteLength,
      start: offset,
      end: end - 1,
      sha256: hash
    });
  }

  const manifest = {
    schemaVersion: 1,
    strategy: "byte-chunks",
    mediaType,
    fileName: basename(resolvedInput),
    totalBytes: raw.byteLength,
    chunkBytes: requestedChunkBytes,
    maxCdnCacheBytes: CLOUDFLARE_CDN_MAX_CACHE_BYTES,
    pagesSafe: requestedChunkBytes <= MAX_RECOMMENDED_CHUNK_BYTES,
    sha256: fullHash,
    chunks
  };
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  return { manifestPath, outDir, manifest };
}
