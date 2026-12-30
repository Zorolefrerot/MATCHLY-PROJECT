import * as AvatarPrimitive from '@radix-ui/react-avatar';
import { useEffect, useState } from 'react';
import { cn, initials } from '../../lib/utils';
import type { Profile } from '../../lib/types';
import { supabase } from '../../lib/supabase';

export function Avatar({ profile, className, size = 'md' }: { profile?: Partial<Profile> | null; className?: string; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const source = profile?.avatar_url || null;
  const isPrivatePath = Boolean(source && !/^(https?:|data:|blob:)/.test(source));
  useEffect(() => {
    let mounted = true;
    if (!source || !isPrivatePath) { setSignedUrl(null); return; }
    void supabase.storage.from('family-media').createSignedUrl(source, 3600).then(({ data }) => {
      if (mounted) setSignedUrl(data?.signedUrl || null);
    });
    return () => { mounted = false; };
  }, [source, isPrivatePath]);
  const imageSource = isPrivatePath ? signedUrl : source;
  return <AvatarPrimitive.Root className={cn('avatar', `avatar-${size}`, className)}>
    {imageSource && <AvatarPrimitive.Image className="avatar-image" src={imageSource} alt="" />}
    <AvatarPrimitive.Fallback className="avatar-fallback" delayMs={imageSource ? 300 : 0}>{initials(profile as Profile)}</AvatarPrimitive.Fallback>
  </AvatarPrimitive.Root>;
}
