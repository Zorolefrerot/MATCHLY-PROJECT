import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, CheckCheck, FileText, Image as ImageIcon, LoaderCircle, MessageCircle, Mic, MoreHorizontal, Paperclip, Plus, Search, Send, Square, Users, X } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Avatar } from '../components/ui/avatar';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { Field, Input, Textarea } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useFamilyRealtime } from '../hooks/useFamilyRealtime';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { Conversation, ConversationMember, Message, MessageAttachment, Profile } from '../lib/types';
import { cn, displayName, errorMessage, formatRelative } from '../lib/utils';

function useSignedUrl(path?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let mounted = true;
    if (!path) { setUrl(null); return; }
    void supabase.storage.from('family-media').createSignedUrl(path, 3600).then(({ data, error }) => {
      if (mounted && !error && data?.signedUrl) setUrl(data.signedUrl);
    });
    return () => { mounted = false; };
  }, [path]);
  return url;
}

function AttachmentView({ attachment }: { attachment: MessageAttachment }) {
  const url = useSignedUrl(attachment.storage_path);
  if (!url) return <div className="attachment-loading"><LoaderCircle className="spin" size={16} /> Chargement du média privé…</div>;
  if (attachment.mime_type.startsWith('image/')) return <a href={url} target="_blank" rel="noreferrer" className="message-image"><img src={url} alt={attachment.file_name} /></a>;
  if (attachment.mime_type.startsWith('video/')) return <video className="message-video" src={url} controls preload="metadata" />;
  if (attachment.mime_type.startsWith('audio/')) return <audio className="message-audio" src={url} controls preload="metadata" />;
  return <a className="attachment-file" href={url} target="_blank" rel="noreferrer"><FileText size={18} /><span>{attachment.file_name}<small>{Math.max(1, Math.round(attachment.size_bytes / 1024))} Ko</small></span></a>;
}

function conversationTitle(conversation: Conversation, members: ConversationMember[], profileMap: Map<string, Profile>, userId?: string) {
  if (conversation.type === 'family') return 'Famille';
  if (conversation.type === 'group') return conversation.name || 'Groupe familial';
  const other = members.find((member) => member.conversation_id === conversation.id && member.user_id !== userId);
  return displayName(profileMap.get(other?.user_id || ''));
}

export function MessagesPage() {
  const { user, profile } = useAuth();
  const { family, members } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('conversation') || '';
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [conversationSearch, setConversationSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [newConversationOpen, setNewConversationOpen] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupMembers, setGroupMembers] = useState<string[]>([]);
  const [olderMessages, setOlderMessages] = useState<Message[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);
  const bottomRef = useRef<HTMLDivElement>(null);
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);

  const conversationsQuery = useQuery({
    queryKey: ['conversations', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('conversations').select('*').eq('family_id', familyId!).order('last_message_at', { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data || []) as Conversation[];
    },
  });
  const conversations = conversationsQuery.data || [];
  const conversationIds = conversations.map((conversation) => conversation.id);
  const membersQuery = useQuery({
    queryKey: ['conversation_members', familyId, conversationIds.join(',')], enabled: conversationIds.length > 0,
    queryFn: async () => (await supabase.from('conversation_members').select('*').in('conversation_id', conversationIds)).data as ConversationMember[],
  });
  const conversationMembers = membersQuery.data || [];
  const selectedConversation = conversations.find((conversation) => conversation.id === selectedId) || conversations[0];
  const activeId = selectedConversation?.id || selectedId;

  const messagesQuery = useQuery({
    queryKey: ['messages', familyId, activeId], enabled: Boolean(activeId),
    queryFn: async () => {
      const { data, error } = await supabase.from('messages').select('*, attachments:message_attachments(*), reactions:message_reactions(*), receipts:message_receipts(*)').eq('conversation_id', activeId).is('deleted_at', null).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      const rows = (data || []) as unknown as Message[];
      setHasMore(rows.length === 50);
      return rows.reverse();
    },
  });
  const messages = useMemo(() => [...(messagesQuery.data || []), ...olderMessages].sort((a, b) => a.created_at.localeCompare(b.created_at)), [messagesQuery.data, olderMessages]);
  const visibleMessages = useMemo(() => messages.filter((message) => !search || message.body.toLowerCase().includes(search.toLowerCase()) || message.attachments?.some((attachment) => attachment.file_name.toLowerCase().includes(search.toLowerCase()))), [messages, search]);

  useEffect(() => {
    if (!activeId) return;
    const channel = supabase.channel(`messages-${activeId}`);
    const refreshMessages = () => {
      void queryClient.invalidateQueries({ queryKey: ['messages', familyId, activeId] });
      void queryClient.invalidateQueries({ queryKey: ['conversations', familyId] });
    };
    channel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: `conversation_id=eq.${activeId}` }, refreshMessages)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_attachments' }, refreshMessages)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, refreshMessages)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'message_receipts' }, refreshMessages)
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [activeId, familyId, user?.id, queryClient]);

  useEffect(() => {
    if (!activeId || !user || !messages.length) return;
    const incoming = messages.filter((message) => message.sender_id !== user.id && !message.receipts?.some((receipt) => receipt.user_id === user.id));
    if (incoming.length) void supabase.from('message_receipts').upsert(incoming.map((message) => ({ message_id: message.id, user_id: user.id, received_at: new Date().toISOString() })), { onConflict: 'message_id,user_id' });
    void supabase.from('conversation_members').update({ last_read_at: new Date().toISOString() }).eq('conversation_id', activeId).eq('user_id', user.id);
  }, [activeId, user, messages.length]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [activeId, messages.length]);

  const selectConversation = useCallback((id: string) => { setParams({ conversation: id }); setOlderMessages([]); setSearch(''); setReplyTo(null); }, [setParams]);
  useEffect(() => { if (!selectedId && conversations[0]) selectConversation(conversations[0].id); }, [selectedId, conversations, selectConversation]);

  async function sendMessage() {
    if (!text.trim() || !activeId || !user) return;
    setSending(true);
    try {
      const { error } = await supabase.from('messages').insert({ conversation_id: activeId, sender_id: user.id, body: text.trim(), message_type: 'text', reply_to_id: replyTo?.id || null });
      if (error) throw error;
      await supabase.from('conversations').update({ last_message_at: new Date().toISOString() }).eq('id', activeId);
      setText(''); setReplyTo(null);
      await queryClient.invalidateQueries({ queryKey: ['messages', familyId, activeId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSending(false); }
  }

  async function uploadFiles(files: File[]) {
    if (!files.length || !familyId || !user || !activeId) return;
    setUploading(true);
    try {
      for (const file of files) {
        if (file.size > 25 * 1024 * 1024) throw new Error(`${file.name} dépasse la limite de 25 Mo.`);
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const path = `${familyId}/${user.id}/${crypto.randomUUID()}/${safeName}`;
        const { error: uploadError } = await supabase.storage.from('family-media').upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
        if (uploadError) throw uploadError;
        const type = file.type.startsWith('image/') ? 'image' : file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'voice' : 'file';
        const { data: message, error: messageError } = await supabase.from('messages').insert({ conversation_id: activeId, sender_id: user.id, body: file.name, message_type: type }).select().single();
        if (messageError) throw messageError;
        const { error: attachmentError } = await supabase.from('message_attachments').insert({ message_id: message.id, storage_path: path, file_name: file.name, mime_type: file.type || 'application/octet-stream', size_bytes: file.size });
        if (attachmentError) throw attachmentError;
        await supabase.from('conversations').update({ last_message_at: new Date().toISOString() }).eq('id', activeId);
      }
      toast(files.length > 1 ? `${files.length} médias envoyés.` : 'Média envoyé.');
      await queryClient.invalidateQueries({ queryKey: ['messages', familyId, activeId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setUploading(false); if (fileInputRef.current) fileInputRef.current.value = ''; }
  }

  function onFiles(event: ChangeEvent<HTMLInputElement>) { void uploadFiles(Array.from(event.target.files || [])); }

  async function toggleRecording() {
    if (recording) { mediaRecorderRef.current?.stop(); setRecording(false); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder; recorderChunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) recorderChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        const blob = new Blob(recorderChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        void uploadFiles([new File([blob], `vocal-${Date.now()}.webm`, { type: blob.type })]);
      };
      recorder.start(); setRecording(true); toast('Enregistrement vocal en cours…', 'info');
    } catch (cause) { toast(`Micro inaccessible : ${errorMessage(cause)}`, 'error'); }
  }

  async function openPrivateConversation(memberId: string) {
    const { data, error } = await supabase.rpc('create_private_conversation', { other_user: memberId });
    if (error) { toast(errorMessage(error), 'error'); return; }
    setNewConversationOpen(false); selectConversation(data);
  }
  async function createGroup() {
    if (!familyId || groupName.trim().length < 2) return;
    const { data, error } = await supabase.rpc('create_group_conversation', { target_family: familyId, group_name: groupName, member_ids: groupMembers });
    if (error) { toast(errorMessage(error), 'error'); return; }
    setGroupOpen(false); setGroupName(''); setGroupMembers([]); selectConversation(data); toast('Groupe créé.');
  }
  async function toggleReaction(message: Message) {
    if (!user) return;
    const existing = message.reactions?.find((reaction) => reaction.user_id === user.id && reaction.emoji === '❤️');
    if (existing) await supabase.from('message_reactions').delete().eq('id', existing.id);
    else await supabase.from('message_reactions').insert({ message_id: message.id, user_id: user.id, emoji: '❤️' });
    await queryClient.invalidateQueries({ queryKey: ['messages', familyId, activeId] });
  }
  async function loadOlder() {
    if (!activeId || !messages.length) return;
    const oldest = messages[0];
    const { data, error } = await supabase.from('messages').select('*, attachments:message_attachments(*), reactions:message_reactions(*), receipts:message_receipts(*)').eq('conversation_id', activeId).is('deleted_at', null).lt('created_at', oldest.created_at).order('created_at', { ascending: false }).limit(50);
    if (error) { toast(errorMessage(error), 'error'); return; }
    const rows = (data || []) as unknown as Message[];
    setHasMore(rows.length === 50); setOlderMessages((current) => [...rows.reverse(), ...current]);
  }

  const filteredConversations = conversations.filter((conversation) => conversationTitle(conversation, conversationMembers, profileMap, user?.id).toLowerCase().includes(conversationSearch.toLowerCase()));
  const activeTitle = selectedConversation ? conversationTitle(selectedConversation, conversationMembers, profileMap, user?.id) : 'Messages';

  return <div className="messages-page"><PageHeader eyebrow="MESSAGERIE FAMILIALE" title="Restez proches." description="Messages, photos et messages vocaux dans un espace privé." actions={<><Button variant="outline" onClick={() => setGroupOpen(true)}><Users size={17} /> Nouveau groupe</Button><Button onClick={() => setNewConversationOpen(true)}><Plus size={17} /> Nouveau message</Button></>} />
    <div className="messenger-shell">
      <aside className={cn('conversation-sidebar', activeId && 'conversation-open-mobile')}>
        <div className="conversation-search"><Search size={16} /><input value={conversationSearch} onChange={(event) => setConversationSearch(event.target.value)} placeholder="Rechercher une conversation…" aria-label="Rechercher une conversation" /></div>
        <div className="conversation-list">{conversationsQuery.isLoading ? <LoadingState label="Chargement…" /> : filteredConversations.length ? filteredConversations.map((conversation) => {
          const title = conversationTitle(conversation, conversationMembers, profileMap, user?.id);
          const other = conversation.type === 'private' ? conversationMembers.find((member) => member.conversation_id === conversation.id && member.user_id !== user?.id) : null;
          return <button key={conversation.id} className={cn('conversation-item', activeId === conversation.id && 'active')} onClick={() => selectConversation(conversation.id)}><Avatar profile={other ? profileMap.get(other.user_id) : undefined} size="md" /><div><strong>{title}</strong><span>{conversation.type === 'family' ? 'Conversation familiale' : conversation.type === 'group' ? 'Groupe personalized' : 'Conversation privée'}</span></div>{activeId === conversation.id && <span className="conversation-active-dot" />}</button>;
        }) : <EmptyState icon={<MessageCircle size={22} />} title="Aucune conversation" description="Créez un message privé ou un groupe familial." />}</div>
      </aside>
      <section className={cn('chat-panel', !activeId && 'chat-empty-mobile')}>
        {selectedConversation ? <>
          <header className="chat-header"><button className="chat-back" onClick={() => setParams({})} aria-label="Retour aux conversations"><ArrowLeft size={19} /></button><Avatar profile={selectedConversation.type === 'private' ? profileMap.get(conversationMembers.find((member) => member.conversation_id === selectedConversation.id && member.user_id !== user?.id)?.user_id || '') : undefined} /><div><strong>{activeTitle}</strong><span>{selectedConversation.type === 'family' ? `${members.length} membres · temps réel` : selectedConversation.type === 'group' ? 'Groupe familial' : 'Conversation privée'}</span></div></header>
          <div className="message-search"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher dans l’historique chargé…" />{search && <button onClick={() => setSearch('')} aria-label="Effacer la recherche"><X size={14} /></button>}</div>
          <div className="messages-scroll">{hasMore && <Button variant="ghost" size="sm" className="load-older" onClick={() => void loadOlder()}>Charger les messages précédents</Button>}{messagesQuery.isLoading ? <LoadingState full label="Chargement de la conversation…" /> : messagesQuery.isError ? <ErrorState message={errorMessage(messagesQuery.error)} retry={() => void messagesQuery.refetch()} /> : visibleMessages.length ? visibleMessages.map((message) => {
            const own = message.sender_id === user?.id;
            const sender = profileMap.get(message.sender_id);
            const reply = messages.find((item) => item.id === message.reply_to_id);
            return <div key={message.id} className={cn('message-row', own && 'own')}>{!own && <Avatar profile={sender} size="sm" />}<div className="message-stack"><div className={cn('message-bubble', own && 'own')}><div className="message-meta"><strong>{own ? 'Vous' : displayName(sender)}</strong><time>{formatRelative(message.created_at)}</time></div>{reply && <button className="reply-quote" onClick={() => document.getElementById(`message-${reply.id}`)?.scrollIntoView()}><span>Réponse à {displayName(profileMap.get(reply.sender_id))}</span><p>{reply.body || 'Pièce jointe'}</p></button>}{message.body && <p className="message-body">{message.body}</p>}{message.attachments?.map((attachment) => <AttachmentView key={attachment.id} attachment={attachment} />)}{message.edited_at && <small className="edited-label">Modifié</small>}<div className="message-actions"><button onClick={() => setReplyTo(message)}>Répondre</button><button onClick={() => void toggleReaction(message)} aria-label="Réagir avec un cœur">♥</button></div></div><div className="message-footer">{message.reactions && message.reactions.length > 0 && <span className="reaction-chip">♥ {message.reactions.length}</span>}{own && <span className={message.receipts?.some((receipt) => receipt.read_at) ? 'read-receipt' : ''}>{message.receipts?.some((receipt) => receipt.read_at) ? <><CheckCheck size={13} /> Lu</> : <><Check size={13} /> Envoyé</>}</span>}</div></div></div>;
          }) : <EmptyState icon={<MessageCircle size={23} />} title={search ? 'Aucun résultat' : 'Commencez la conversation'} description={search ? 'Essayez un autre mot dans l’historique chargé.' : 'Écrivez un message, joignez une photo ou enregistrez un vocal.'} />}<div ref={bottomRef} /></div>
          {replyTo && <div className="replying-bar"><span>Réponse à {displayName(profileMap.get(replyTo.sender_id))}</span><button onClick={() => setReplyTo(null)} aria-label="Annuler la réponse"><X size={15} /></button></div>}
          <footer className="composer"><input ref={fileInputRef} type="file" multiple accept="image/*,video/*,audio/*,.pdf,.txt" onChange={onFiles} hidden /><Button variant="ghost" size="icon" onClick={() => fileInputRef.current?.click()} disabled={uploading} aria-label="Joindre des fichiers"><Paperclip size={19} /></Button><Button variant={recording ? 'danger' : 'ghost'} size="icon" onClick={() => void toggleRecording()} aria-label={recording ? 'Arrêter l’enregistrement' : 'Enregistrer un message vocal'}>{recording ? <Square size={16} /> : <Mic size={19} />}</Button><Textarea value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event: KeyboardEvent<HTMLTextAreaElement>) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void sendMessage(); } }} placeholder="Écrivez votre message…" rows={1} /><Button size="icon" onClick={() => void sendMessage()} disabled={!text.trim() || sending} loading={sending} aria-label="Envoyer le message"><Send size={18} /></Button></footer>
          {uploading && <div className="upload-status"><LoaderCircle className="spin" size={14} /> Envoi sécurisé des pièces jointes…</div>}
        </> : <EmptyState icon={<MessageCircle size={25} />} title="Votre messagerie est prête" description="Sélectionnez une conversation ou créez un nouveau message." action={<Button onClick={() => setNewConversationOpen(true)}>Nouveau message</Button>} />}
      </section>
    </div>
    <Modal open={newConversationOpen} onOpenChange={setNewConversationOpen} title="Nouveau message privé" description="Choisissez un membre de la famille.">
      <div className="member-picker">{members.filter((member) => member.user_id !== user?.id).map((member) => <button key={member.id} onClick={() => void openPrivateConversation(member.user_id)}><Avatar profile={profileMap.get(member.user_id)} /><span><strong>{displayName(profileMap.get(member.user_id))}</strong><small>{member.relation || 'Membre familial'}</small></span></button>)}{members.filter((member) => member.user_id !== user?.id).length === 0 && <EmptyState title="Aucun autre membre" description="Invitez d’abord un membre depuis l’administration." />}</div>
    </Modal>
    <Modal open={groupOpen} onOpenChange={setGroupOpen} title="Créer un groupe familial" description="Rassemblez plusieurs membres dans une conversation partagée.">
      <div className="modal-form"><Field label="Nom du groupe" htmlFor="groupName"><Input id="groupName" value={groupName} onChange={(event) => setGroupName(event.target.value)} placeholder="Ex. Les grands-parents" /></Field><p className="field-label">Membres à ajouter</p><div className="group-member-picker">{members.filter((member) => member.user_id !== user?.id).map((member) => <label className="check-label" key={member.id}><input type="checkbox" checked={groupMembers.includes(member.user_id)} onChange={(event) => setGroupMembers((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} /><Avatar profile={profileMap.get(member.user_id)} size="sm" />{displayName(profileMap.get(member.user_id))}</label>)}</div><div className="dialog-actions"><Button variant="ghost" onClick={() => setGroupOpen(false)}>Annuler</Button><Button disabled={groupName.trim().length < 2} onClick={() => void createGroup()}>Créer le groupe</Button></div></div>
    </Modal>
  </div>;
}
