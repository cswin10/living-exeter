// Binary container used for chunks and landmarks. Works in Node and the browser.
// Layout: u32 magic 'LXC1' | u32 jsonByteLength | json (utf8, padded to 4) | buffers (each padded to 4).
// json.buffers = { name: { off, len, type } } with off relative to the start of the buffer area.
const MAGIC = 0x3143584c; // 'LXC1' little-endian
const TYPES = { i8: Int8Array, u8: Uint8Array, i16: Int16Array, u16: Uint16Array, i32: Int32Array, u32: Uint32Array, f32: Float32Array };
const typeName = (a) => Object.keys(TYPES).find(k => a.constructor === TYPES[k]);
const pad4 = (n) => (n + 3) & ~3;

export function packChunk(json, buffers) {
  const meta = {}; let off = 0;
  for (const [name, a] of Object.entries(buffers)) { meta[name] = { off, len: a.length, type: typeName(a) }; off += pad4(a.byteLength); }
  const head = new TextEncoder().encode(JSON.stringify({ ...json, buffers: meta }));
  const out = new Uint8Array(8 + pad4(head.length) + off), dv = new DataView(out.buffer);
  dv.setUint32(0, MAGIC, true); dv.setUint32(4, head.length, true); out.set(head, 8);
  const base = 8 + pad4(head.length);
  for (const [name, a] of Object.entries(buffers)) out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), base + meta[name].off);
  return out;
}
export function unpackChunk(arrayBuffer) {
  const dv = new DataView(arrayBuffer);
  if (dv.getUint32(0, true) !== MAGIC) throw new Error('not an LXC1 file');
  const n = dv.getUint32(4, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer, 8, n))), base = 8 + pad4(n);
  const get = (name) => { const m = json.buffers[name]; if (!m) return null; return new TYPES[m.type](arrayBuffer, base + m.off, m.len); };
  return { json, get };
}
