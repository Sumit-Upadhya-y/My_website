/* Unpacks data/ipl.js into typed arrays. Used by the page and by the SQL worker. */

self.unpackIpl = async function unpackIpl() {
  const text = atob(self.IPL_PACK);
  const zipped = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) zipped[i] = text.charCodeAt(i);
  const stream = new Blob([zipped]).stream().pipeThrough(new DecompressionStream("gzip"));
  const buffer = await new Response(stream).arrayBuffer();

  const headerLength = new DataView(buffer).getUint32(0, true);
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, headerLength)));
  let offset = 4 + headerLength;
  for (const [name, bytes] of data.columns) {
    data[name] = bytes === 2 ? new Uint16Array(buffer, offset, data.rows) : new Uint8Array(buffer, offset, data.rows);
    offset += data.rows * bytes;
  }
  return data;
};
