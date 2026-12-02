/**
 * Pure TypeScript ZIP File Creator & Downloader
 * Zero external dependencies. Creates standard PKZIP archives in the browser.
 */

// CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function calculateCRC32(bytes: Uint8Array): number {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Converts a JS Date into MS-DOS date and time (2 bytes each)
 */
function toDosDateTime(date: Date = new Date()): { time: number; date: number } {
  const dosTime =
    ((date.getHours() & 0x1F) << 11) |
    ((date.getMinutes() & 0x3F) << 5) |
    ((Math.floor(date.getSeconds() / 2)) & 0x1F);

  const dosDate =
    (((date.getFullYear() - 1980) & 0x7F) << 9) |
    (((date.getMonth() + 1) & 0x0F) << 5) |
    (date.getDate() & 0x1F);

  return { time: dosTime, date: dosDate };
}

export interface ZipFileInput {
  name: string;
  data: Uint8Array | ArrayBuffer | string;
  lastModified?: Date;
}

/**
 * Generates an uncompressed PKZIP Blob containing the provided files
 */
export function createZipBlob(files: ZipFileInput[]): Blob {
  const encoder = new TextEncoder();
  const fileRecords: Array<{
    nameBytes: Uint8Array;
    dataBytes: Uint8Array;
    crc: number;
    dosTime: number;
    dosDate: number;
    localHeaderOffset: number;
  }> = [];

  const chunks: Uint8Array[] = [];
  let currentOffset = 0;

  // 1. Process files and write Local File Headers + File Data
  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    let dataBytes: Uint8Array;
    if (typeof file.data === 'string') {
      dataBytes = encoder.encode(file.data);
    } else if (file.data instanceof Uint8Array) {
      dataBytes = file.data;
    } else {
      dataBytes = new Uint8Array(file.data);
    }

    const crc = calculateCRC32(dataBytes);
    const { time: dosTime, date: dosDate } = toDosDateTime(file.lastModified || new Date());
    const localHeaderOffset = currentOffset;

    // Local file header (30 bytes + filename length)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const view = new DataView(localHeader.buffer);

    view.setUint32(0, 0x04034B50, true); // Local file header signature
    view.setUint16(4, 20, true);         // Version needed to extract (2.0)
    view.setUint16(6, 0x0800, true);     // General purpose bit flag (UTF-8 enabled)
    view.setUint16(8, 0, true);          // Compression method (0 = Store)
    view.setUint16(10, dosTime, true);   // Last mod file time
    view.setUint16(12, dosDate, true);   // Last mod file date
    view.setUint32(14, crc, true);       // CRC-32
    view.setUint32(18, dataBytes.length, true); // Compressed size
    view.setUint32(22, dataBytes.length, true); // Uncompressed size
    view.setUint16(26, nameBytes.length, true); // Filename length
    view.setUint16(28, 0, true);                // Extra field length

    localHeader.set(nameBytes, 30);

    chunks.push(localHeader);
    chunks.push(dataBytes);

    currentOffset += localHeader.length + dataBytes.length;

    fileRecords.push({
      nameBytes,
      dataBytes,
      crc,
      dosTime,
      dosDate,
      localHeaderOffset,
    });
  }

  // 2. Central Directory
  const centralDirStart = currentOffset;
  let centralDirSize = 0;

  for (const record of fileRecords) {
    const cdHeader = new Uint8Array(46 + record.nameBytes.length);
    const view = new DataView(cdHeader.buffer);

    view.setUint32(0, 0x02014B50, true); // Central directory header signature
    view.setUint16(4, 20, true);         // Version made by
    view.setUint16(6, 20, true);         // Version needed to extract
    view.setUint16(8, 0x0800, true);     // General purpose bit flag (UTF-8)
    view.setUint16(10, 0, true);         // Compression method (Store)
    view.setUint16(12, record.dosTime, true);
    view.setUint16(14, record.dosDate, true);
    view.setUint32(16, record.crc, true);
    view.setUint32(20, record.dataBytes.length, true);
    view.setUint32(24, record.dataBytes.length, true);
    view.setUint16(28, record.nameBytes.length, true);
    view.setUint16(30, 0, true);         // Extra field length
    view.setUint16(32, 0, true);         // File comment length
    view.setUint16(34, 0, true);         // Disk number start
    view.setUint16(36, 0, true);         // Internal file attributes
    view.setUint32(38, 0, true);         // External file attributes
    view.setUint32(42, record.localHeaderOffset, true); // Relative offset of local header

    cdHeader.set(record.nameBytes, 46);

    chunks.push(cdHeader);
    centralDirSize += cdHeader.length;
    currentOffset += cdHeader.length;
  }

  // 3. End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);

  eocdView.setUint32(0, 0x06054B50, true);       // EOCD signature
  eocdView.setUint16(4, 0, true);                // Number of this disk
  eocdView.setUint16(6, 0, true);                // Disk where central directory starts
  eocdView.setUint16(8, fileRecords.length, true);  // Number of central directory records on this disk
  eocdView.setUint16(10, fileRecords.length, true); // Total number of central directory records
  eocdView.setUint32(12, centralDirSize, true);     // Size of central directory
  eocdView.setUint32(16, centralDirStart, true);    // Offset of start of central directory
  eocdView.setUint16(20, 0, true);               // Comment length

  chunks.push(eocd);

  const blobParts: BlobPart[] = chunks.map((chunk) => {
    const part = new Uint8Array(chunk.length);
    part.set(chunk);
    return part.buffer;
  });

  return new Blob(blobParts, { type: 'application/zip' });
}

/**
 * Triggers a browser download for a Blob
 */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 200);
}

/**
 * Fetches a file URL and triggers browser download
 */
export async function downloadFileFromUrl(url: string, fileName: string): Promise<void> {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Failed to fetch file: ${response.statusText}`);
    const blob = await response.blob();
    triggerBlobDownload(blob, fileName);
  } catch {
    // Fallback: directly open link
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.target = '_blank';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => document.body.removeChild(a), 200);
  }
}
