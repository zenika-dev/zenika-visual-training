export type SceneKind = 'kafka' | 'kubernetes';

/** Les deux formations disponibles ont chacune une scène d'ouverture dédiée. */
export function sceneKind(slug: string): SceneKind {
  return slug === 'kubernetes' ? 'kubernetes' : 'kafka';
}
