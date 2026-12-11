'use client';

import { useState } from 'react';
import Image, { type ImageProps } from 'next/image';

type PhotoProps = Omit<ImageProps, 'onError' | 'src'> & {
  src?: ImageProps['src'];
  fallback?: string;
};

export function Photo({ src, fallback, alt, ...props }: PhotoProps) {
  const [failedSource, setFailedSource] = useState<PhotoProps['src']>();

  if (!src || failedSource === src) {
    return fallback ? <span className="photo-status">{fallback}</span> : null;
  }

  return <Image {...props} unoptimized={props.unoptimized || typeof src === 'string' && src.startsWith('/catalogue-media/')} src={src} alt={alt} onError={() => setFailedSource(src)} />;
}
