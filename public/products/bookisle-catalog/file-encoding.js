(() => {
  'use strict';

  class FileFormatError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }

  function bytesOf(buffer) {
    return buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  }

  function decodeUtf8(buffer) {
    const bytes = bytesOf(buffer);
    const starts = (signature, offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);
    const utf8 = [0xef, 0xbb, 0xbf];
    if ([[0xff, 0xfe], [0xfe, 0xff], [0x00, 0x00, 0xfe, 0xff]].some(signature => starts(signature))) {
      throw new FileFormatError('UNSUPPORTED_BOM', '仅接受 UTF-8 文件，检测到 UTF-16 或 UTF-32 BOM。');
    }
    let offset = 0;
    if (starts(utf8)) {
      offset = utf8.length;
      if (starts(utf8, offset)) throw new FileFormatError('DUPLICATE_BOM', '文件开头含有重复的 UTF-8 BOM。');
    }
    try {
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(offset));
    } catch {
      throw new FileFormatError('INVALID_UTF8', '文件包含无效的 UTF-8 字节。');
    }
  }

  function readBackup(buffer, maxBytes) {
    const bytes = bytesOf(buffer);
    if (bytes.byteLength > maxBytes) {
      throw new FileFormatError('BACKUP_LIMIT', '事件备份须在 2 MiB 以内。');
    }
    const text = decodeUtf8(bytes);
    try {
      return JSON.parse(text);
    } catch {
      throw new FileFormatError('INVALID_JSON', '文件内容不是有效的备份 JSON。');
    }
  }

  globalThis.BookisleEncoding = Object.freeze({ decodeUtf8, readBackup, FileFormatError });
})();
