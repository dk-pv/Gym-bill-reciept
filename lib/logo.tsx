import { logoUrl } from './api/client';

/**
 * A logo served by the API, by content hash (so it never changes under a receipt).
 * Plain <img>: next/image would need the API host configured at build time, and logos are tiny.
 */
export function Logo({ sha256, alt = '', className }: { sha256: string; alt?: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={logoUrl(sha256)} alt={alt} className={className} />;
}
