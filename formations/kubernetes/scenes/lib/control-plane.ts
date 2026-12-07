import type { BlockSpec, CylSpec, PadSpec, ServerSpec } from '@zenika-visual-training/engine/types';
import { block, cyl, K, pad, server } from './board';

export const API_SERVER_LABEL = 'kube-apiserver';

export function controlPlane(x: number, y: number, width: number, depth: number): PadSpec {
  return pad('pad-cp', x, y, width, depth, 'control plane', { color: '#eceaf6' });
}

export function apiServer(x: number, y: number): ServerSpec {
  return server('api', x, y, { color: K.api, label: API_SERVER_LABEL });
}

export function etcd(
  x: number,
  y: number,
  status: Pick<CylSpec, 'note' | 'noteFill'> = {},
): CylSpec {
  return cyl('etcd', x, y, { r: 1.05, h: 1.5, name: 'etcd', icon: 'database', fs: 10, ...status });
}

export function kubectl(x: number, y: number, note?: string): BlockSpec {
  return block('kubectl', x, y, {
    w: 2.2,
    d: 1.6,
    h: 1,
    color: K.client,
    icon: 'terminal',
    label: 'kubectl',
    ...(note === undefined ? {} : { note }),
  });
}
