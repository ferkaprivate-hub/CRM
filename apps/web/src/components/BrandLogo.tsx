import { useState } from 'react';
import type { OrganizationSummary } from '@/api/auth';
import { orgLogoUrl } from '@/lib/logo';

/**
 * EduWay's mark, a transparent PNG drawn as it is in both themes. Pass
 * `alt=""` where the word "EduWay" already stands next to it.
 */
export function BrandLogo({ className = 'h-10 w-10', alt = 'EduWay' }: { className?: string; alt?: string }) {
  return <img src="/logo.png" alt={alt} draggable={false} className={`shrink-0 object-contain ${className}`} />;
}

/**
 * A logo that may not load: an organization's own, shown in place of
 * EduWay's. Missing (`src` null) or broken, EduWay's stands in.
 */
export function LogoImage({ src, className = 'h-10 w-10', alt = '' }: { src: string | null; className?: string; alt?: string }) {
  // Remembers which address failed, so a newly uploaded logo gets its own try.
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return <BrandLogo className={className} alt={alt} />;
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      onError={() => setFailed(src)}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

/** The signed-in organization's logo, or EduWay's until the platform uploads one. */
export function OrgLogo({ organization, className }: { organization: OrganizationSummary | null; className?: string }) {
  return <LogoImage src={orgLogoUrl('/organization/logo', organization?.logoUpdatedAt)} className={className} />;
}
