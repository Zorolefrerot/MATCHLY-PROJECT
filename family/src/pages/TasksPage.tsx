import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CheckCircle2, Clock3, ListChecks, Plus, ShoppingBasket, Trash2, UserRound } from 'lucide-react';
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
import type { ShoppingItem, Task } from '../lib/types';
import { errorMessage, formatDate } from '../lib/utils';

export function TasksPage() {
  const { user } = useAuth();
  const { family, members, isManager } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'shopping' | 'tasks'>('shopping');
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [category, setCategory] = useState('autre');
  const [comment, setComment] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [taskOpen, setTaskOpen] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [priority, setPriority] = useState<Task['priority']>('normal');
  const [assignees, setAssignees] = useState<string[]>([]);
  const familyId = family?.id;
  useFamilyRealtime(familyId, user?.id);

  const listsQuery = useQuery({ queryKey: ['shopping_lists', familyId], enabled: Boolean(familyId), queryFn: async () => (await supabase.from('shopping_lists').select('*').eq('family_id', familyId!)).data || [] });
  const lists = listsQuery.data || [];
  const listIds = lists.map((list) => list.id);
  const itemsQuery = useQuery({ queryKey: ['shopping_items', familyId, listIds.join(',')], enabled: listIds.length > 0, queryFn: async () => (await supabase.from('shopping_items').select('*').in('list_id', listIds).order('created_at', { ascending: false })).data as ShoppingItem[] });
  const items = itemsQuery.data || [];
  const tasksQuery = useQuery({ queryKey: ['tasks', familyId], enabled: Boolean(familyId), queryFn: async () => (await supabase.from('tasks').select('*').eq('family_id', familyId!).order('created_at', { ascending: false })).data as Task[] });
  const tasks = tasksQuery.data || [];

  async function addItem(event: FormEvent) {
    event.preventDefault(); if (!user || !listIds[0] || !itemName.trim()) return; setAddingItem(true);
    try {
      const { error } = await supabase.from('shopping_items').insert({ list_id: listIds[0], name: itemName.trim(), quantity: quantity.trim() || '1', category, comment: comment.trim(), created_by: user.id });
      if (error) throw error;
      setItemName(''); setQuantity('1'); setComment(''); toast('Produit ajouté à la liste.');
      await queryClient.invalidateQueries({ queryKey: ['shopping_items', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setAddingItem(false); }
  }
  async function toggleItem(item: ShoppingItem) {
    const { error } = await supabase.from('shopping_items').update({ is_checked: !item.is_checked, checked_by: !item.is_checked ? user?.id : null }).eq('id', item.id);
    if (error) { toast(errorMessage(error), 'error'); return; }
    await queryClient.invalidateQueries({ queryKey: ['shopping_items', familyId] });
  }
  async function removeItem(item: ShoppingItem) {
    const { error } = await supabase.from('shopping_items').delete().eq('id', item.id); if (error) { toast(errorMessage(error), 'error'); return; }
    await queryClient.invalidateQueries({ queryKey: ['shopping_items', familyId] });
  }
  async function createList() {
    if (!familyId || !user) return;
    const { error } = await supabase.from('shopping_lists').insert({ family_id: familyId, name: 'Courses de la famille', created_by: user.id }); if (error) { toast(errorMessage(error), 'error'); return; }
    await queryClient.invalidateQueries({ queryKey: ['shopping_lists', familyId] });
  }
  async function saveTask(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user || !title.trim()) return; setSavingTask(true);
    try {
      const { data: task, error } = await supabase.from('tasks').insert({ family_id: familyId, title: title.trim(), description: description.trim(), due_date: dueDate || null, priority, status: 'todo', created_by: user.id }).select().single(); if (error) throw error;
      const ids = Array.from(new Set([user.id, ...assignees]));
      const { error: assignmentError } = await supabase.from('task_assignments').insert(ids.map((userId) => ({ task_id: task.id, user_id: userId }))); if (assignmentError) throw assignmentError;
      setTaskOpen(false); setTitle(''); setDescription(''); setDueDate(''); setAssignees([]); toast('Tâche créée.');
      await queryClient.invalidateQueries({ queryKey: ['tasks', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSavingTask(false); }
  }
  async function updateTask(task: Task, status: Task['status']) {
    const { error } = await supabase.from('tasks').update({ status }).eq('id', task.id); if (error) { toast(errorMessage(error), 'error'); return; }
    await queryClient.invalidateQueries({ queryKey: ['tasks', familyId] });
  }
  async function removeTask(task: Task) {
    if (!window.confirm(`Supprimer la tâche « ${task.title} » ?`)) return;
    const { error } = await supabase.from('tasks').delete().eq('id', task.id); if (error) { toast(errorMessage(error), 'error'); return; }
    await queryClient.invalidateQueries({ queryKey: ['tasks', familyId] });
  }

  return <div><PageHeader eyebrow="ORGANISATION FAMILIALE" title="Courses et tâches, synchronisées." description="Une liste partagée et des responsibilities claires, mises à jour en temps réel." actions={<Button onClick={() => tab === 'shopping' ? document.getElementById('itemName')?.focus() : setTaskOpen(true)}><Plus size={17} />{tab === 'shopping' ? 'Ajouter un produit' : 'Nouvelle tâche'}</Button>} />
    <div className="segmented-tabs page-tabs"><button className={tab === 'shopping' ? 'active' : ''} onClick={() => setTab('shopping')}><ShoppingBasket size={17} /> Liste de courses</button><button className={tab === 'tasks' ? 'active' : ''} onClick={() => setTab('tasks')}><ListChecks size={17} /> Tâches</button></div>
    {tab === 'shopping' ? <div className="organization-grid"><Card><CardHeader><div><CardTitle>{lists[0]?.name || 'Liste de courses'}</CardTitle><CardDescription>{items.filter((item) => !item.is_checked).length} produit(s) à acheter · {items.filter((item) => item.is_checked).length} acheté(s)</CardDescription></div><ShoppingBasket size={20} /></CardHeader><CardContent>
      <form className="quick-add-form" onSubmit={addItem}><Input id="itemName" value={itemName} onChange={(event) => setItemName(event.target.value)} placeholder="Ex. Riz, lait, savon…" required /><Input value={quantity} onChange={(event) => setQuantity(event.target.value)} aria-label="Quantité" className="quantity-input" /><Select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Catégorie"><option value="alimentation">Alimentation</option><option value="maison">Maison</option><option value="hygiene">Hygiène</option><option value="autre">Autre</option></Select><Button type="submit" loading={addingItem} disabled={!itemName.trim() || !lists.length}><Plus size={17} /> Ajouter</Button></form>
      <Input value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Commentaire pour le prochain produit (facultatif)" className="item-comment-input" />
      {!lists.length && <EmptyState title="Aucune liste" description="Créez une liste partageable pour commencer." action={<Button onClick={() => void createList()}>Créer la liste</Button>} />}
      {itemsQuery.isLoading ? <LoadingState label="Chargement des courses…" /> : items.length ? <div className="shopping-list">{items.map((item) => <div className={`shopping-item ${item.is_checked ? 'checked' : ''}`} key={item.id}><button className="check-button" onClick={() => void toggleItem(item)} aria-label={item.is_checked ? 'Marquer comme non acheté' : 'Marquer comme acheté'}>{item.is_checked && <Check size={15} />}</button><div><strong>{item.name}</strong><span>Quantité : {item.quantity} · {item.category}{item.comment ? ` · ${item.comment}` : ''}</span>{item.is_checked && item.checked_by && <small>Acheté par {profileMap.get(item.checked_by)?.full_name || 'un membre'}</small>}</div><Button size="icon" variant="ghost" onClick={() => void removeItem(item)} aria-label="Supprimer le produit"><Trash2 size={15} /></Button></div>)}</div> : lists.length > 0 && <EmptyState icon={<ShoppingBasket size={23} />} title="La liste est vide" description="Ajoutez votre premier produit ci-dessus." />}
    </CardContent></Card><Card className="organization-aside"><CardHeader><div><CardTitle>Synchronisation</CardTitle><CardDescription>Les cochages affichent qui a acheté le produit.</CardDescription></div></CardHeader><CardContent><div className="sync-note"><span className="status-dot online" /><p>Les modifications sont envoyées à Supabase et reçues par les autres appareils connectés.</p></div></CardContent></Card></div> : <Card><CardHeader><div><CardTitle>Tableau des tâches</CardTitle><CardDescription>Responsables, priorités et échéances réelles</CardDescription></div><Button size="sm" onClick={() => setTaskOpen(true)}><Plus size={16} /> Nouvelle tâche</Button></CardHeader><CardContent>{tasksQuery.isLoading ? <LoadingState label="Chargement des tâches…" /> : tasks.length ? <div className="tasks-list">{tasks.map((task) => <div className="task-row" key={task.id}><span className={`task-priority ${task.priority}`} /><div className="task-main"><div><strong>{task.title}</strong><Badge tone={task.priority === 'high' ? 'red' : task.priority === 'low' ? 'neutral' : 'blue'}>{task.priority === 'high' ? 'Prioritaire' : task.priority === 'low' ? 'Basse' : 'Normale'}</Badge></div><p>{task.description || 'Aucune description'}</p><span><Clock3 size={14} /> {task.due_date ? formatDate(task.due_date) : 'Sans échéance'} · par {profileMap.get(task.created_by)?.full_name || 'un membre'}</span></div><Select value={task.status} onChange={(event) => void updateTask(task, event.target.value as Task['status'])} aria-label="Statut de la tâche"><option value="todo">À faire</option><option value="doing">En cours</option><option value="done">Terminée</option></Select>{(isManager || task.created_by === user?.id) && <Button size="icon" variant="ghost" onClick={() => void removeTask(task)} aria-label="Supprimer la tâche"><Trash2 size={16} /></Button>}</div>)}</div> : <EmptyState icon={<CheckCircle2 size={24} />} title="Aucune tâche" description="Créez une tâche avec un responsable et une échéance." action={<Button onClick={() => setTaskOpen(true)}>Créer une tâche</Button>} />}</CardContent></Card>}
    <Modal open={taskOpen} onOpenChange={setTaskOpen} title="Nouvelle tâche familiale" description="Attribuez la tâche à un ou plusieurs membres.">
      <form onSubmit={saveTask} className="modal-form"><Field label="Titre" htmlFor="taskTitle"><Input id="taskTitle" value={title} onChange={(event) => setTitle(event.target.value)} required /></Field><Field label="Description" htmlFor="taskDescription"><Textarea id="taskDescription" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} /></Field><div className="form-row"><Field label="Échéance" htmlFor="taskDueDate"><Input id="taskDueDate" type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></Field><Field label="Priorité" htmlFor="taskPriority"><Select id="taskPriority" value={priority} onChange={(event) => setPriority(event.target.value as Task['priority'])}><option value="low">Basse</option><option value="normal">Normale</option><option value="high">Haute</option></Select></Field></div><div><p className="field-label">Responsables</p><div className="group-member-picker">{members.map((member) => <label className="check-label" key={member.id}><input type="checkbox" checked={assignees.includes(member.user_id)} onChange={(event) => setAssignees((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} /><Avatar profile={profileMap.get(member.user_id)} size="sm" />{member.user_id === user?.id ? 'Vous' : profileMap.get(member.user_id)?.full_name}</label>)}</div></div><div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => setTaskOpen(false)}>Annuler</Button><Button type="submit" loading={savingTask}>Créer la tâche</Button></div></form>
    </Modal>
  </div>;
}
