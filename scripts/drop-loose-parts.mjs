// Removes loose bits that float above a car in its .glb file (meshopt-compressed, quantized positions).
// Their points are folded onto one point of the same part, so their triangles vanish and nothing else moves.
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';

const EXT = 'EXT_meshopt_compression';
const pad4 = (n) => (n + 3) & ~3;

/** `top` is in metres, in the file's own upright (Y up) space. Returns a new .glb buffer. */
export async function dropAbove(glb, top) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const jsonLength = glb.readUInt32LE(12);
  const gltf = JSON.parse(glb.subarray(20, 20 + jsonLength).toString('utf8'));
  const bin = glb.subarray(20 + jsonLength + 8);
  const chunks = [bin.subarray(0, gltf.buffers[0].byteLength)];
  let end = chunks[0].length;
  let dropped = 0;

  for (const node of gltf.nodes) {
    if (node.mesh === undefined) continue;
    if (node.matrix || node.rotation || node.children) throw new Error('dropAbove: expected flat, unrotated car parts');
    for (const { attributes } of gltf.meshes[node.mesh].primitives) {
      const acc = gltf.accessors[attributes.POSITION];
      if (acc.componentType !== 5122 || !acc.normalized) throw new Error('dropAbove: expected 16-bit positions');
      const y = (q) => (node.translation?.[1] ?? 0) + (node.scale?.[1] ?? 1) * Math.max(q / 32767, -1);
      if (y(acc.max[1]) <= top) continue;

      const view = gltf.bufferViews[acc.bufferView];
      const packed = view.extensions[EXT];
      const { count, byteStride: stride, mode, filter } = packed;
      const raw = new Uint8Array(count * stride);
      MeshoptDecoder.decodeGltfBuffer(raw, count, stride, bin.subarray(packed.byteOffset, packed.byteOffset + packed.byteLength), mode, filter);
      const data = new DataView(raw.buffer);
      const at = (i, axis) => (acc.byteOffset ?? 0) + i * stride + axis * 2;
      const high = (i) => y(data.getInt16(at(i, 1), true)) > top;

      let keep = 0;
      while (high(keep)) keep++;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < acc.count; i++) {
        const loose = high(i);
        if (loose) dropped++;
        for (let axis = 0; axis < 3; axis++) {
          if (loose) data.setInt16(at(i, axis), data.getInt16(at(keep, axis), true), true);
          const v = data.getInt16(at(i, axis), true);
          min[axis] = Math.min(min[axis], v);
          max[axis] = Math.max(max[axis], v);
        }
      }
      Object.assign(acc, { min, max });

      const again = Buffer.from(MeshoptEncoder.encodeGltfBuffer(raw, count, stride, 'ATTRIBUTES'));
      chunks.push(Buffer.alloc(pad4(end) - end));
      view.extensions[EXT] = { buffer: packed.buffer, byteOffset: pad4(end), byteLength: again.length, mode: 'ATTRIBUTES', byteStride: stride, count };
      chunks.push(again);
      end = pad4(end) + again.length;
    }
  }
  if (!dropped) throw new Error('dropAbove: nothing found above the car');

  chunks.push(Buffer.alloc(pad4(end) - end));
  gltf.buffers[0].byteLength = pad4(end);
  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc(pad4(text.length) - text.length, 0x20)]);
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + json.length + body.length, 8);
  head.writeUInt32LE(json.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(body.length, 0);
  binHead.writeUInt32LE(0x004e4942, 4);
  console.log('dropped', dropped, 'loose points');
  return Buffer.concat([head, json, binHead, body]);
}
