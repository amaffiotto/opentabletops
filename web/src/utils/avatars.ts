/**
 * Placeholder profile avatar catalog.
 * Replace the SVG files inside `web/public/avatars/` (or add entries here)
 * to swap in custom artwork across the lobby, waiting room, and game table.
 */

export interface AvatarOption {
  id: string;
  label: string;
  src: string;
}

export const AVATAR_CATALOG: readonly AvatarOption[] = [
  { id: 'avatar-1', label: 'Re di Picche', src: '/avatars/avatar-1.svg' },
  { id: 'avatar-2', label: 'Regina di Cuori', src: '/avatars/avatar-2.svg' },
  { id: 'avatar-3', label: 'Jolly', src: '/avatars/avatar-3.svg' },
  { id: 'avatar-4', label: 'Asso di Fiori', src: '/avatars/avatar-4.svg' },
  { id: 'avatar-5', label: 'Cavaliere di Quadri', src: '/avatars/avatar-5.svg' },
  { id: 'avatar-6', label: 'Volpe Notturna', src: '/avatars/avatar-6.svg' },
];

export const DEFAULT_AVATAR_ID = 'avatar-1';

/** Resolves an avatar ID to its public asset path, falling back to the default portrait. */
export function resolveAvatarSrc(avatarId?: string): string {
  const match = AVATAR_CATALOG.find((option) => option.id === avatarId);
  return match?.src ?? AVATAR_CATALOG[0]?.src ?? '/avatars/avatar-1.svg';
}

/** Returns the next avatar ID in the catalog for quick cycling. */
export function nextAvatarId(currentId: string): string {
  const index = AVATAR_CATALOG.findIndex((option) => option.id === currentId);
  const nextIndex = (index + 1) % AVATAR_CATALOG.length;
  return AVATAR_CATALOG[nextIndex]?.id ?? DEFAULT_AVATAR_ID;
}
