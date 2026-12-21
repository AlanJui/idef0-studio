export function makeZip(files: [string, string][]): Blob {
  const enc = new TextEncoder();
  const local: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  let size = 0;

  function header(n: number, fields: [number, number, number?][]) {
    const u = new Uint8Array(n);
    const v = new DataView(u.buffer);
    for (const [at, x, len] of fields) {
      if (len === 4) v.setUint32(at, x, true);
      else v.setUint16(at, x, true);
    }
    return u;
  }

  for (const [name, text] of files) {
    const path = enc.encode(name);
    const data = enc.encode(text);
    let crc = -1;
    for (const b of data) {
      crc ^= b;
      for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const dt = new Date();
    const day =
      ((dt.getFullYear() - 1980) << 9) | ((dt.getMonth() + 1) << 5) | dt.getDate();
    const time = (dt.getHours() << 11) | (dt.getMinutes() << 5) | (dt.getSeconds() >> 1);
    const fields: [number, number, number?][] = [
      [4, 20],
      [6, 2048],
      [10, time],
      [12, day],
      [14, ~crc, 4],
      [18, data.length, 4],
      [22, data.length, 4],
      [26, path.length],
    ];
    local.push(header(30, [[0, 0x04034b50, 4], ...fields]), path, data);
    central.push(
      header(46, [
        [0, 0x02014b50, 4],
        [4, 20],
        ...fields.map(([at, x, l]) => [at + 2, x, l] as [number, number, number?]),
        [42, offset, 4],
      ]),
      path
    );
    offset += 30 + path.length + data.length;
    size += 46 + path.length;
  }

  const parts: BlobPart[] = [...local, ...central, header(22, [
    [0, 0x06054b50, 4],
    [8, files.length],
    [10, files.length],
    [12, size, 4],
    [16, offset, 4],
  ])].map((part) => Uint8Array.from(part));
  return new Blob(parts, { type: "application/zip" });
}
