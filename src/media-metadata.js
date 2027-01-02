import { open, stat } from "node:fs/promises";
import { extname, relative, resolve, sep } from "node:path";

const DEFAULT_WINDOW = 4 * 1024 * 1024;
const MEDIA_EXTENSIONS = new Set([".mp4", ".m4v", ".mov", ".m4a", ".webm", ".mp3", ".ogg", ".opus", ".wav", ".flac"]);

export function formatMediaDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "Unknown duration";
  const whole = Math.floor(seconds + .5);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const rest = whole % 60;
  return hours ? `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}` : `${String(Math.floor(whole / 60)).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function result(seconds, container, confidence = "container", extra = {}) {
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 7 * 24 * 3600) return null;
  const dims = Number.isInteger(extra.width) && extra.width > 0 && Number.isInteger(extra.height) && extra.height > 0
    ? { width: extra.width, height: extra.height }
    : {};
  return Object.freeze({ durationSeconds: Number(seconds.toFixed(3)), durationLabel: formatMediaDuration(seconds), container, confidence, ...dims });
}

function boxHeader(buffer, offset, limit) {
  if (offset + 8 > limit) return null;
  let size = buffer.readUInt32BE(offset);
  const type = buffer.toString("ascii", offset + 4, offset + 8);
  let header = 8;
  if (size === 1) {
    if (offset + 16 > limit) return null;
    const wide = buffer.readBigUInt64BE(offset + 8);
    if (wide > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    size = Number(wide); header = 16;
  } else if (size === 0) size = limit - offset;
  if (size < header || offset + size > limit) return null;
  return { type, offset, size, header, end: offset + size };
}

function mp4DimensionsFromTrack(trak) {
  let pos = trak.readUInt32BE(0) === 1 ? 16 : 8;
  while (pos + 8 <= trak.length) {
    const box = boxHeader(trak, pos, trak.length);
    if (!box) break;
    if (box.type === "tkhd") {
      const start = box.offset + box.header;
      const version = trak[start];
      const widthOffset = start + (version === 1 ? 88 : 76);
      if (widthOffset + 8 <= box.end) {
        const width = trak.readUInt32BE(widthOffset) >>> 16;
        const height = trak.readUInt32BE(widthOffset + 4) >>> 16;
        if (width > 0 && height > 0 && width <= 16384 && height <= 16384) return { width, height };
      }
    }
    pos = box.end;
  }
  return null;
}

function mp4DurationFromMovie(movie) {
  const end = movie.length;
  let position = movie.readUInt32BE(0) === 1 ? 16 : 8;
  let seconds = null;
  let dims = null;
  while (position + 8 <= end) {
    const box = boxHeader(movie, position, end);
    if (!box) break;
    if (box.type === "mvhd" && seconds === null) {
      const start = box.offset + box.header;
      const version = movie[start];
      const timescaleAt = start + (version === 1 ? 20 : 12);
      const durationAt = timescaleAt + 4;
      if (durationAt + (version === 1 ? 8 : 4) <= box.end) {
        const timescale = movie.readUInt32BE(timescaleAt);
        const duration = version === 1 ? Number(movie.readBigUInt64BE(durationAt)) : movie.readUInt32BE(durationAt);
        if (timescale) seconds = duration / timescale;
      }
    } else if (box.type === "trak" && !dims) {
      dims = mp4DimensionsFromTrack(movie.subarray(box.offset, box.end));
    }
    position = box.end;
  }
  return seconds !== null ? result(seconds, "mp4", "container", dims || {}) : null;
}

function scanMp4(buffer) {
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    const box = boxHeader(buffer, offset, buffer.length);
    if (!box) break;
    if (box.type === "moov") return mp4DurationFromMovie(buffer.subarray(box.offset, box.end));
    offset = box.end;
  }
  for (let typeAt = buffer.indexOf("moov", 4); typeAt >= 4; typeAt = buffer.indexOf("moov", typeAt + 4)) {
    const start = typeAt - 4;
    const box = boxHeader(buffer, start, buffer.length);
    if (box?.type === "moov") {
      const found = mp4DurationFromMovie(buffer.subarray(box.offset, box.end));
      if (found) return found;
    }
  }
  return null;
}

function scanWav(buffer) {
  if (buffer.length < 12 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") return null;
  let offset = 12, byteRate = 0, dataBytes = 0;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (type === "fmt " && size >= 16 && start + 16 <= buffer.length) byteRate = buffer.readUInt32LE(start + 8);
    if (type === "data") { dataBytes = size; break; }
    offset = start + size + (size % 2);
  }
  return byteRate && dataBytes ? result(dataBytes / byteRate, "wav") : null;
}

function ebmlVint(buffer, offset, identifier = false) {
  if (offset >= buffer.length) return null;
  const first = buffer[offset];
  let length = 1, mask = 0x80;
  while (length <= 8 && !(first & mask)) { length++; mask >>= 1; }
  if (length > 8 || offset + length > buffer.length || identifier && length > 4) return null;
  let value = identifier ? first : first & (mask - 1);
  for (let index = 1; index < length; index++) value = value * 256 + buffer[offset + index];
  const unknown = !identifier && value === 2 ** (7 * length) - 1;
  return { value, length, unknown };
}

function scanWebm(buffer) {
  let position = 0, segmentEnd = buffer.length, segmentStart = -1;
  while (position < buffer.length) {
    const id = ebmlVint(buffer, position, true);
    if (!id) return null;
    const size = ebmlVint(buffer, position + id.length);
    if (!size) return null;
    const data = position + id.length + size.length;
    const end = size.unknown ? buffer.length : data + size.value;
    // Segment size covers the entire film. Only Info must fit the probe.
    if (id.value === 0x18538067) { segmentStart = data; segmentEnd = Math.min(end, buffer.length); break; }
    if (end > buffer.length) return null;
    position = end;
  }
  if (segmentStart < 0) return null;
  let scale = 1000000, duration = null;
  position = segmentStart;
  while (position < segmentEnd) {
    const id = ebmlVint(buffer, position, true), size = id && ebmlVint(buffer, position + id.length);
    if (!id || !size) break;
    const data = position + id.length + size.length, end = data + size.value;
    if (end > segmentEnd || end > buffer.length) break;
    if (id.value === 0x1549a966) {
      let cursor = data;
      while (cursor < end) {
        const childId = ebmlVint(buffer, cursor, true), childSize = childId && ebmlVint(buffer, cursor + childId.length);
        if (!childId || !childSize) break;
        const childData = cursor + childId.length + childSize.length, childEnd = childData + childSize.value;
        if (childEnd > end) break;
        if (childId.value === 0x2ad7b1 && childSize.value > 0 && childSize.value <= 8) {
          scale = 0; for (let i = childData; i < childEnd; i++) scale = scale * 256 + buffer[i];
        }
        if (childId.value === 0x4489 && childSize.value === 4) duration = buffer.readFloatBE(childData);
        if (childId.value === 0x4489 && childSize.value === 8) duration = buffer.readDoubleBE(childData);
        cursor = childEnd;
      }
      return duration !== null ? result(duration * scale / 1e9, "webm") : null;
    }
    position = end;
  }
  return null;
}

function mp3Header(buffer, offset) {
  if (offset + 4 > buffer.length) return null;
  const word = buffer.readUInt32BE(offset);
  if (((word & 0xffe00000) >>> 0) !== 0xffe00000) return null;
  const versionBits = (word >>> 19) & 3, layerBits = (word >>> 17) & 3;
  const bitrateIndex = (word >>> 12) & 15, sampleIndex = (word >>> 10) & 3;
  if (versionBits === 1 || layerBits !== 1 || bitrateIndex === 0 || bitrateIndex === 15 || sampleIndex === 3) return null;
  const version = versionBits === 3 ? 1 : versionBits === 2 ? 2 : 2.5;
  const rates = version === 1 ? [44100, 48000, 32000] : version === 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
  const bitrates = version === 1 ? [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320] : [0,8,16,24,32,40,48,56,64,80,96,112,128,144,160];
  const bitrate = bitrates[bitrateIndex] * 1000, sampleRate = rates[sampleIndex];
  const padding = (word >>> 9) & 1, frameLength = Math.floor((version === 1 ? 144 : 72) * bitrate / sampleRate) + padding;
  return { version, bitrate, sampleRate, frameLength, samples: version === 1 ? 1152 : 576, mode: (word >>> 6) & 3, crc: ((word >>> 16) & 1) === 0 };
}

function scanMp3(buffer, totalBytes) {
  let start = 0;
  if (buffer.toString("ascii", 0, 3) === "ID3" && buffer.length >= 10) {
    const size = ((buffer[6] & 0x7f) << 21) | ((buffer[7] & 0x7f) << 14) | ((buffer[8] & 0x7f) << 7) | (buffer[9] & 0x7f);
    start = Math.min(buffer.length, 10 + size + ((buffer[5] & 0x10) ? 10 : 0));
  }
  let firstAt = -1, header = null;
  for (let offset = start; offset + 4 < buffer.length && offset < start + 65536; offset++) {
    const found = mp3Header(buffer, offset);
    if (!found || offset + found.frameLength + 4 > buffer.length) continue;
    const next = mp3Header(buffer, offset + found.frameLength);
    if (next && next.sampleRate === found.sampleRate) { firstAt = offset; header = found; break; }
  }
  if (!header) return null;
  const crcBytes = header.crc ? 2 : 0;
  const sideInfoBytes = header.version === 1 ? (header.mode === 3 ? 17 : 32) : (header.mode === 3 ? 9 : 17);
  const xingAt = firstAt + 4 + crcBytes + sideInfoBytes;
  if (xingAt + 12 <= firstAt + header.frameLength && ["Xing", "Info"].includes(buffer.toString("ascii", xingAt, xingAt + 4))) {
    const flags = buffer.readUInt32BE(xingAt + 4);
    if (flags & 1) {
      let samples = buffer.readUInt32BE(xingAt + 8) * header.samples;
      // The extension follows the *present* Xing fields. The two 12-bit
      // counts describe encoder priming and end padding, not audible content.
      const encoder = xingAt + 12 + (flags & 2 ? 4 : 0) + (flags & 4 ? 100 : 0) + (flags & 8 ? 4 : 0);
      if (encoder + 24 <= firstAt + header.frameLength && /^(?:LAME|Lavc|Lavf|GOGO)/.test(buffer.toString("ascii", encoder, encoder + 4))) {
        const packed = buffer.readUIntBE(encoder + 21, 3);
        const trim = (packed >>> 12) + (packed & 4095);
        if (trim < samples) samples -= trim;
      }
      if (samples > 0) return result(samples / header.sampleRate, "mp3");
    }
  }
  const vbriAt = buffer.indexOf("VBRI", firstAt + 4);
  if (vbriAt >= firstAt && vbriAt + 18 <= firstAt + header.frameLength) {
    const frames = buffer.readUInt32BE(vbriAt + 14);
    if (frames) return result(frames * header.samples / header.sampleRate, "mp3");
  }
  if (totalBytes <= buffer.length) {
    let offset = firstAt, frames = 0;
    while (offset + 4 <= totalBytes) {
      const frame = mp3Header(buffer, offset);
      if (!frame || frame.sampleRate !== header.sampleRate || offset + frame.frameLength > totalBytes) break;
      frames++;
      offset += frame.frameLength;
    }
    return frames ? result(frames * header.samples / header.sampleRate, "mp3", "frame-count") : null;
  }
  return null;
}

function scanOgg(head, tail) {
  const signature = Buffer.from("OggS");
  const opusAt = head.indexOf("OpusHead");
  let sampleRate = 48000, preSkip = 0;
  if (opusAt >= 0 && opusAt + 12 <= head.length) preSkip = head.readUInt16LE(opusAt + 10);
  else {
    const vorbisAt = head.indexOf("\x01vorbis");
    if (vorbisAt < 0 || vorbisAt + 16 > head.length) return null;
    sampleRate = head.readUInt32LE(vorbisAt + 12);
  }
  const first = head.indexOf(signature);
  if (first < 0 || first + 27 > head.length) return null;
  const serial = head.readUInt32LE(first + 14);
  let lastGranule = null, lastEnd = -1;
  for (let at = tail.indexOf(signature); at >= 0; at = tail.indexOf(signature, at + 4)) {
    if (at + 27 > tail.length) continue;
    if (tail[at + 4] !== 0 || tail.readUInt32LE(at + 14) !== serial) continue;
    const segments = tail[at + 26];
    if (at + 27 + segments > tail.length) continue;
    let payload = 0;
    for (let index = 0; index < segments; index++) payload += tail[at + 27 + index];
    if (at + 27 + segments + payload > tail.length) continue;
    const granule = tail.readBigUInt64LE(at + 6);
    if (granule !== 0xffffffffffffffffn && at > lastEnd) { lastGranule = Number(granule); lastEnd = at; }
  }
  return lastGranule !== null && sampleRate > 0 ? result(Math.max(0, lastGranule - preSkip) / sampleRate, opusAt >= 0 ? "opus" : "ogg") : null;
}

function scanFlac(head) {
  if (head.length < 42 || head.toString("ascii", 0, 4) !== "fLaC" ||
      (head[4] & 127) !== 0 || head.readUIntBE(5, 3) !== 34) return null;
  const sampleRate = head.readUIntBE(18, 3) >>> 4;
  const samples = head.readUIntBE(21, 5) % 2 ** 36;
  return sampleRate ? result(samples / sampleRate, "flac") : null;
}

export async function readMediaMetadata(file, { maxWindow = DEFAULT_WINDOW } = {}) {
  const extension = extname(file).toLowerCase();
  if (!MEDIA_EXTENSIONS.has(extension)) return null;
  const info = await stat(file);
  if (!info.isFile() || info.size < 16) return null;
  const limit = Math.min(info.size, Math.max(65536, Math.min(DEFAULT_WINDOW, Math.floor(Number(maxWindow) || DEFAULT_WINDOW))));
  const handle = await open(file, "r");
  const read = async (start, size) => {
    const bytes = Buffer.allocUnsafe(Math.min(size, info.size - start));
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, start);
    return bytes.subarray(0, bytesRead);
  };
  try {
    const head = await read(0, Math.min(limit, 65536));
    const more = () => limit <= head.length ? head : read(0, limit);
    switch (extension) {
      case ".flac": return scanFlac(head);
      case ".wav": return scanWav(head) || scanWav(await more());
      case ".webm": return scanWebm(head) || scanWebm(await more());
      case ".mp3": {
        const indexed = scanMp3(head, info.size);
        if (indexed || head.length >= limit) return indexed;
        // Large ID3 artwork can occupy most of the file. Seek straight past
        // the tag instead of allocating a buffer for its contents.
        let start = 0;
        if (head.toString("ascii", 0, 3) === "ID3") {
          start = 10 + ((head[5] & 16) ? 10 : 0);
          for (let i = 6; i < 10; i++) start += (head[i] & 127) * 128 ** (9 - i);
        }
        return start < info.size ? scanMp3(await read(start, limit), info.size - start) : null;
      }
      case ".ogg": case ".opus": {
        const length = Math.min(131072, limit);
        return scanOgg(head, info.size <= head.length ? head : await read(info.size - length, length));
      }
      default: {
        // Jump over mdat, even when it is gigabytes long. Probe a bounded
        // tail only for malformed box tables.
        const early = scanMp4(head);
        if (early || info.size <= head.length) return early;
        let at = 0;
        for (let count = 0; count < 128 && at + 8 <= info.size; count++) {
          const prefix = at + 16 <= head.length ? head.subarray(at, at + 16) : await read(at, 16);
          if (prefix.length < 8 || (prefix.readUInt32BE(0) === 1 && prefix.length < 16)) break;
          const box = boxHeader(prefix, 0, info.size - at);
          if (!box) break;
          if (box.type === "moov") return mp4DurationFromMovie(await read(at, Math.min(box.size, limit)));
          at += box.size;
        }
        return scanMp4(await read(info.size - limit, limit));
      }
    }
  } finally { await handle.close(); }
}

export async function createMediaMetadataIndex(directories, cwd = process.cwd()) {
  const index = {};
  for (const directory of directories.filter(Boolean)) {
    const root = resolve(cwd, directory);
    let files = [];
    try { files = await collectFiles(root); } catch (error) { if (error.code !== "ENOENT") throw error; }
    for (const file of files) {
      if (!MEDIA_EXTENSIONS.has(extname(file).toLowerCase())) continue;
      const metadata = await readMediaMetadata(file);
      if (!metadata) continue;
      const route = "/" + relative(root, file).split(sep).join("/");
      const stemPath = file.slice(0, -extname(file).length) + ".chunks.json";
      let manifestRoute = null;
      try {
        const s = await stat(stemPath);
        if (s.isFile()) manifestRoute = "/" + relative(root, stemPath).split(sep).join("/");
      } catch {}
      index[route] = manifestRoute ? Object.freeze({ ...metadata, manifest: manifestRoute }) : metadata;
    }
  }
  return Object.freeze(index);
}

async function collectFiles(directory) {
  const { readdir } = await import("node:fs/promises");
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectFiles(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

export function mediaInfo(index, src, pageUrl = "/") {
  if (!src || /^(?:[a-z][\w+.-]*:|\/\/|\\)/i.test(src)) return;
  try {
    const base = new URL(pageUrl, "https://local.invalid");
    const route = decodeURIComponent(new URL(src.replaceAll("&amp;", "&"), base).pathname);
    return Object.hasOwn(index, route) ? index[route] : undefined;
  } catch { return; }
}

function mediaSource(attributes, inner) {
  const direct = attributes.match(/(?:^|\s)(?:src|data-ep-media-src)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
  if (direct) return direct[1] || direct[2] || direct[3] || "";
  const source = inner.match(/<source\b[^>]*\s(?:src|data-ep-media-src)\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
  return source ? source[1] || source[2] || source[3] || "" : "";
}

export function annotateMediaDurations(html, index = {}, pageUrl) {
  return String(html || "").replace(/<(audio|video)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (whole, type, attributes, inner) => {
    const source = mediaSource(attributes, inner);
    const metadata = mediaInfo(index, source, pageUrl);
    if (!metadata || !Number.isFinite(metadata.durationSeconds)) return whole;
    const updated = attributes.replace(/\sdata-ep-duration(?:-label)?\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    const dims = type.toLowerCase() === "video" && metadata.width && metadata.height && !/\bwidth\s*=/i.test(updated) && !/\bheight\s*=/i.test(updated)
      ? ` width="${metadata.width}" height="${metadata.height}"`
      : "";
    const manifestAttr = metadata.manifest && !/\bdata-ep-manifest\s*=/i.test(updated)
      ? ` data-ep-manifest="${metadata.manifest}"`
      : "";
    return `<${type}${updated}${dims}${manifestAttr} data-ep-duration="${metadata.durationSeconds}" data-ep-duration-label="${metadata.durationLabel}">${inner}</${type}>`;
  });
}
