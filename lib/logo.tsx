import { assetUrl, logoUrl } from './api/client';

/**
 * A receipt image served by the API (by asset URL or legacy content hash).
 * Plain <img>: next/image would need the API host configured at build time, and logos are tiny.
 */
export function Logo({
  sha256,
  src,
  alt = '',
  className,
  style,
}: {
  sha256?: string | null;
  src?: string | null;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const resolved = src ? assetUrl(src) : sha256 ? logoUrl(sha256) : null;
  if (!resolved) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={resolved} alt={alt} className={className} style={style} />;
}
