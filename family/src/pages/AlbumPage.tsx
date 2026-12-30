import { useEffect, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Camera, Heart, Image as ImageIcon, MessageCircle, Plus, Send, ShieldCheck } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { Field, Input, Select, Textarea } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { FamilyPost } from '../lib/types';
import { displayName, errorMessage, formatDate } from '../lib/utils';

const postTypes = { news: 'Nouvelle', photo: 'Photo', announcement: 'Annonce', celebration: 'Célébration', event: 'Événement', memory: 'Souvenir' };

function PrivateImage({ path, alt }: { path: string; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { void supabase.storage.from('family-media').createSignedUrl(path, 3600).then(({ data }) => setUrl(data?.signedUrl || null)); }, [path]);
  if (!url) return <div className="attachment-loading">Chargement de la photo privée…</div>;
  return <img className="post-image" src={url} alt={alt} />;
}

export function AlbumPage() {
  const { user } = useAuth();
  const { family, members } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);
  const [albumOpen, setAlbumOpen] = useState(false);
  const [albumTitle, setAlbumTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState<FamilyPost['post_type']>('news');
  const [media, setMedia] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [commentsFor, setCommentsFor] = useState<FamilyPost | null>(null);
  const [comment, setComment] = useState('');
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);

  const postsQuery = useQuery({ queryKey: ['family_posts', familyId], enabled: Boolean(familyId), queryFn: async () => (await supabase.from('family_posts').select('*').eq('family_id', familyId!).order('created_at', { ascending: false })).data as FamilyPost[] });
  const posts = postsQuery.data || [];
  const postIds = posts.map((post) => post.id);
  const commentsQuery = useQuery({ queryKey: ['post_comments', familyId, postIds.join(',')], enabled: postIds.length > 0, queryFn: async () => (await supabase.from('post_comments').select('*').in('post_id', postIds).order('created_at')).data || [] });
  const reactionsQuery = useQuery({ queryKey: ['post_reactions', familyId, postIds.join(',')], enabled: postIds.length > 0, queryFn: async () => (await supabase.from('post_reactions').select('*').in('post_id', postIds)).data || [] });
  const albumsQuery = useQuery({ queryKey: ['albums', familyId], enabled: Boolean(familyId), queryFn: async () => (await supabase.from('albums').select('*').eq('family_id', familyId!)).data || [] });
  const comments = commentsQuery.data || [];
  const reactions = reactionsQuery.data || [];

  async function savePost(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user || (!content.trim() && !media)) return; setSaving(true);
    try {
      let mediaPath: string | null = null;
      if (media) {
        if (media.size > 25 * 1024 * 1024) throw new Error('La photo dépasse la limite de 25 Mo.');
        mediaPath = `${familyId}/${user.id}/${crypto.randomUUID()}/${media.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
        const { error } = await supabase.storage.from('family-media').upload(mediaPath, media, { contentType: media.type, upsert: false }); if (error) throw error;
      }
      const { data: post, error } = await supabase.from('family_posts').insert({ family_id: familyId, author_id: user.id, content: content.trim(), post_type: media ? 'photo' : type, media_path: mediaPath }).select().single(); if (error) throw error;
      if (mediaPath) {
        let album = albumsQuery.data?.[0];
        if (!album) {
          const { data: newAlbum, error: albumError } = await supabase.from('albums').insert({ family_id: familyId, title: 'Souvenirs de la famille', created_by: user.id }).select().single(); if (albumError) throw albumError; album = newAlbum;
        }
        const { error: mediaError } = await supabase.from('media_files').insert({ album_id: album.id, family_id: familyId, uploader_id: user.id, storage_path: mediaPath, file_name: media!.name, mime_type: media!.type, size_bytes: media!.size }); if (mediaError) throw mediaError;
      }
      setComposerOpen(false); setContent(''); setMedia(null); toast('Publication familiale partagée.');
      await queryClient.invalidateQueries({ queryKey: ['family_posts', familyId] }); await queryClient.invalidateQueries({ queryKey: ['albums', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSaving(false); }
  }
  async function createAlbum(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user || albumTitle.trim().length < 2) return;
    const { error } = await supabase.from('albums').insert({ family_id: familyId, title: albumTitle.trim(), created_by: user.id }); if (error) { toast(errorMessage(error), 'error'); return; }
    setAlbumOpen(false); setAlbumTitle(''); toast('Album créé.'); await queryClient.invalidateQueries({ queryKey: ['albums', familyId] });
  }
  async function toggleReaction(post: FamilyPost) {
    if (!user) return;
    const existing = reactions.find((reaction) => reaction.post_id === post.id && reaction.user_id === user.id && reaction.emoji === '❤️');
    if (existing) await supabase.from('post_reactions').delete().eq('id', existing.id);
    else await supabase.from('post_reactions').insert({ post_id: post.id, user_id: user.id, emoji: '❤️' });
    await queryClient.invalidateQueries({ queryKey: ['post_reactions', familyId] });
  }
  async function addComment(event: FormEvent) {
    event.preventDefault(); if (!user || !commentsFor || !comment.trim()) return;
    const { error } = await supabase.from('post_comments').insert({ post_id: commentsFor.id, author_id: user.id, content: comment.trim() }); if (error) { toast(errorMessage(error), 'error'); return; }
    setComment(''); toast('Commentaire publié.'); await queryClient.invalidateQueries({ queryKey: ['post_comments', familyId] });
  }

  return <div><PageHeader eyebrow="ALBUM & JOURNAL" title="Gardons les souvenirs proches." description="Photos, nouvelles et announcements dans un album familial privé." actions={<><Button variant="outline" onClick={() => setAlbumOpen(true)}><Plus size={17} /> Nouvel album</Button><Button onClick={() => setComposerOpen(true)}><Camera size={17} /> Publier</Button></>} />
    <div className="album-meta"><ShieldCheck size={16} /><span>{albumsQuery.data?.length || 0} album(s) · médias stockés dans un bucket privé Supabase</span></div>
    {postsQuery.isLoading ? <LoadingState full label="Chargement du journal…" /> : postsQuery.isError ? <ErrorState message={errorMessage(postsQuery.error)} retry={() => void postsQuery.refetch()} /> : posts.length ? <div className="posts-feed">{posts.map((post) => <Card className="post-card" key={post.id}><CardHeader><div className="post-author"><Avatar profile={profileMap.get(post.author_id)} /><div><strong>{displayName(profileMap.get(post.author_id))}</strong><span>{formatDate(post.created_at, true)}</span></div></div><Badge tone={post.post_type === 'announcement' ? 'amber' : 'blue'}>{postTypes[post.post_type]}</Badge></CardHeader><CardContent>{post.content && <p className="post-content">{post.content}</p>}{post.media_path && <PrivateImage path={post.media_path} alt={`Publication de ${displayName(profileMap.get(post.author_id))}`} />}<div className="post-actions"><button onClick={() => void toggleReaction(post)} className={reactions.some((reaction) => reaction.post_id === post.id && reaction.user_id === user?.id) ? 'active' : ''}><Heart size={17} /> {reactions.filter((reaction) => reaction.post_id === post.id).length || ''}</button><button onClick={() => setCommentsFor(post)}><MessageCircle size={17} /> {comments.filter((entry) => entry.post_id === post.id).length || 'Commenter'}</button></div></CardContent></Card>)}</div> : <EmptyState icon={<Camera size={25} />} title="Le journal attend son premier souvenir" description="Publiez une nouvelle, une annonce ou une photo privée pour la famille." action={<Button onClick={() => setComposerOpen(true)}>Créer une publication</Button>} />}
    <Modal open={composerOpen} onOpenChange={setComposerOpen} title="Nouvelle publication familiale" description="Le contenu sera visible par les membres autorisés de la famille.">
      <form onSubmit={savePost} className="modal-form"><Field label="Type" htmlFor="postType"><Select id="postType" value={type} onChange={(event) => setType(event.target.value as FamilyPost['post_type'])}>{Object.entries(postTypes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field><Field label="Votre message" htmlFor="postContent"><Textarea id="postContent" value={content} onChange={(event) => setContent(event.target.value)} rows={4} placeholder="Racontez un moment, une nouvelle ou une annonce…" /></Field><Field label="Photo ou vidéo (facultative)" htmlFor="postMedia"><Input id="postMedia" type="file" accept="image/*,video/*" onChange={(event) => setMedia(event.target.files?.[0] || null)} /></Field><div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => setComposerOpen(false)}>Annuler</Button><Button type="submit" loading={saving} disabled={!content.trim() && !media}><Send size={16} /> Publier</Button></div></form>
    </Modal>
    <Modal open={albumOpen} onOpenChange={setAlbumOpen} title="Créer un album" description="Les albums regroupent les médias familiaux privés."><form onSubmit={createAlbum} className="modal-form"><Field label="Titre de l’album" htmlFor="albumTitle"><Input id="albumTitle" value={albumTitle} onChange={(event) => setAlbumTitle(event.target.value)} placeholder="Ex. Vacances en famille" required /></Field><div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => setAlbumOpen(false)}>Annuler</Button><Button type="submit">Créer l’album</Button></div></form></Modal>
    <Modal open={Boolean(commentsFor)} onOpenChange={(open) => !open && setCommentsFor(null)} title="Commentaires" description={commentsFor ? `Publication de ${displayName(profileMap.get(commentsFor.author_id))}` : ''}>
      <div className="comments-modal">{commentsFor && comments.filter((entry) => entry.post_id === commentsFor.id).map((entry) => <div className="comment-row" key={entry.id}><Avatar profile={profileMap.get(entry.author_id)} size="sm" /><div><strong>{displayName(profileMap.get(entry.author_id))}</strong><p>{entry.content}</p><small>{formatDate(entry.created_at, true)}</small></div></div>)}{commentsFor && !comments.some((entry) => entry.post_id === commentsFor.id) && <p className="muted">Aucun commentaire pour le moment.</p>}<form onSubmit={addComment} className="comment-form"><Input value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Écrivez un commentaire…" required /><Button size="icon" type="submit" aria-label="Envoyer le commentaire"><Send size={17} /></Button></form></div>
    </Modal>
  </div>;
}
