'use client';

import type { AlternativesResponse, FontDetails, FontFaceRecord, FontFamilyRecord, StyleGroup } from '@/lib/shared/types';
import { getAlternatives, inspectFace, type FaceRef } from '@/lib/client/api';
import { faceKey } from '@/lib/client/fonts';
import { useQuery } from '@/lib/client/query';

export function defaultStyle(family: FontFamilyRecord): StyleGroup | undefined {
  return (
    family.styles.find((s) => s.style === 'normal' && s.weightMin <= 400 && s.weightMax >= 400) ??
    family.styles.find((s) => s.style === 'normal') ??
    family.styles[0]
  );
}

export function faceForStyle(family: FontFamilyRecord, style: StyleGroup | undefined): FontFaceRecord | undefined {
  if (!style) return family.faces[0];
  return family.faces.find((f) => f.id === style.primaryFaceId) ?? family.faces.find((f) => style.faceIds.includes(f.id)) ?? family.faces[0];
}

export function toFaceRef(face: FontFaceRecord | undefined): FaceRef | undefined {
  if (!face) return undefined;
  return {
    id: face.id,
    src: face.src,
    referer: face.referer,
    format: face.format,
    weightMin: face.weightMin,
    weightMax: face.weightMax,
    style: face.style,
  };
}

/** Text styles that make a preview use exactly the registered face. */
export function faceStyle(face: FaceRef | undefined, family: string | undefined): React.CSSProperties {
  if (!face || !family) return {};
  return {
    fontFamily: `"${family}", var(--font-sans)`,
    fontWeight: face.weightMin === face.weightMax ? face.weightMin : Math.min(Math.max(400, face.weightMin), face.weightMax),
    fontStyle: face.style === 'normal' ? 'normal' : 'italic',
  };
}

export function useDetails(face: FaceRef | undefined) {
  return useQuery<FontDetails>(face ? `inspect:${faceKey(face)}` : null, () => inspectFace(face!));
}

export function alternativesKey(name: string, face: FaceRef | undefined, isIcon: boolean): string {
  return `alts:${name.toLowerCase()}:${face ? faceKey(face) : 'none'}:${isIcon ? 1 : 0}`;
}

export function useAlternatives(name: string, face: FaceRef | undefined, isIcon: boolean, enabled = true) {
  return useQuery<AlternativesResponse>(enabled ? alternativesKey(name, face, isIcon) : null, () =>
    getAlternatives(name, face, { isIcon }),
  );
}
