import { useMemo, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleDollarSign, Download, Pencil, Plus, ReceiptText, Trash2, WalletCards } from 'lucide-react';
import { PageHeader } from '../components/PageHeader';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState, ErrorState, LoadingState } from '../components/ui/states';
import { Modal } from '../components/ui/dialog';
import { Field, Input, Select } from '../components/ui/input';
import { useAuth } from '../hooks/useAuth';
import { useFamily, useProfileMap } from '../hooks/useFamily';
import { useToast } from '../hooks/useToast';
import { supabase } from '../lib/supabase';
import type { Expense } from '../lib/types';
import { downloadCsv, errorMessage, formatDate } from '../lib/utils';

const categories = ['alimentation', 'logement', 'transport', 'sante', 'ecole', 'loisirs', 'autre'];
const categoryLabels: Record<string, string> = { alimentation: 'Alimentation', logement: 'Logement', transport: 'Transport', sante: 'Santé', ecole: 'École', loisirs: 'Loisirs', autre: 'Autre' };

export function ExpensesPage() {
  const { user } = useAuth();
  const { family, members, isManager } = useFamily();
  const profileMap = useProfileMap();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [saving, setSaving] = useState(false);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'CDF'>('CDF');
  const [category, setCategory] = useState('alimentation');
  const [payer, setPayer] = useState('');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [participants, setParticipants] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<File | null>(null);
  const familyId = family?.id;

  const expensesQuery = useQuery({
    queryKey: ['expenses', familyId], enabled: Boolean(familyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('expenses').select('*').eq('family_id', familyId!).order('expense_date', { ascending: false }).order('created_at', { ascending: false });
      if (error) throw error;
      return (data || []) as Expense[];
    },
  });
  const expenses = expensesQuery.data || [];
  const totals = useMemo(() => (['CDF', 'USD'] as const).map((code) => ({ code, total: expenses.filter((expense) => expense.currency === code).reduce((sum, expense) => sum + Number(expense.amount), 0) })), [expenses]);

  function openCreate() {
    setEditing(null); setDescription(''); setAmount(''); setCurrency('CDF'); setCategory('alimentation'); setPayer(user?.id || ''); setDate(new Date().toISOString().slice(0, 10)); setParticipants(user?.id ? [user.id] : []); setReceipt(null); setFormOpen(true);
  }
  function openEdit(expense: Expense) {
    setEditing(expense); setDescription(expense.description); setAmount(String(expense.amount)); setCurrency(expense.currency); setCategory(expense.category); setPayer(expense.payer_id); setDate(expense.expense_date); setParticipants([expense.payer_id]); setReceipt(null); setFormOpen(true);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (!familyId || !user) return; setSaving(true);
    try {
      let receiptPath = editing?.receipt_path || null;
      if (receipt) {
        const safeName = receipt.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        receiptPath = `${familyId}/${user.id}/${crypto.randomUUID()}/${safeName}`;
        const { error } = await supabase.storage.from('family-media').upload(receiptPath, receipt, { contentType: receipt.type || 'image/jpeg', upsert: false });
        if (error) throw error;
      }
      const payload = { description: description.trim(), amount: Number(amount), currency, category, payer_id: payer, expense_date: date, receipt_path: receiptPath };
      if (editing) {
        const { error } = await supabase.from('expenses').update(payload).eq('id', editing.id); if (error) throw error;
        toast('Dépense mise à jour.');
      } else {
        const { data: expense, error } = await supabase.from('expenses').insert({ ...payload, family_id: familyId, created_by: user.id }).select().single(); if (error) throw error;
        const ids = Array.from(new Set([payer, ...participants]));
        const share = ids.length ? Number(amount) / ids.length : 0;
        const { error: participantError } = await supabase.from('expense_participants').insert(ids.map((userId) => ({ expense_id: expense.id, user_id: userId, share_amount: share }))); if (participantError) throw participantError;
        toast('Dépense ajoutée au suivi familial.');
      }
      setFormOpen(false); await queryClient.invalidateQueries({ queryKey: ['expenses', familyId] });
    } catch (cause) { toast(errorMessage(cause), 'error'); }
    finally { setSaving(false); }
  }
  async function remove(expense: Expense) {
    if (!window.confirm(`Supprimer la dépense « ${expense.description} » ?`)) return;
    const { error } = await supabase.from('expenses').delete().eq('id', expense.id);
    if (error) { toast(errorMessage(error), 'error'); return; }
    toast('Dépense supprimée.', 'info'); await queryClient.invalidateQueries({ queryKey: ['expenses', familyId] });
  }
  function exportCsv() {
    downloadCsv(`madimba-depenses-${new Date().toISOString().slice(0, 10)}.csv`, expenses.map((expense) => ({ date: expense.expense_date, description: expense.description, categorie: categoryLabels[expense.category] || expense.category, payeur: profileMap.get(expense.payer_id)?.full_name || expense.payer_id, montant: expense.amount, devise: expense.currency })));
    toast('Export CSV créé à partir des dépenses réelles.');
  }

  return <div><PageHeader eyebrow="FINANCES FAMILIALES" title="Suivre ensemble, sans paiement fictif." description="Enregistrez les dépenses, les payeurs et la répartition. USD et CDF sont pris en charge." actions={<><Button variant="outline" onClick={exportCsv} disabled={!expenses.length}><Download size={17} /> Export CSV</Button><Button onClick={openCreate}><Plus size={17} /> Ajouter une dépense</Button></>} />
    <div className="expense-totals">{totals.map((item) => <Card key={item.code}><CardContent><span className="status-tile-icon blue"><WalletCards size={19} /></span><div><small>Total {item.code}</small><strong>{new Intl.NumberFormat('fr-FR', { style: 'currency', currency: item.code }).format(item.total)}</strong></div></CardContent></Card>)}<Card><CardContent><span className="status-tile-icon green"><ReceiptText size={19} /></span><div><small>Opérations</small><strong>{expenses.length}</strong></div></CardContent></Card></div>
    <Card><CardHeader><div><CardTitle>Historique des dépenses</CardTitle><CardDescription>Données enregistrées dans PostgreSQL, exportables en CSV</CardDescription></div><CircleDollarSign size={20} /></CardHeader><CardContent>{expensesQuery.isLoading ? <LoadingState label="Chargement des dépenses…" /> : expensesQuery.isError ? <ErrorState message={errorMessage(expensesQuery.error)} retry={() => void expensesQuery.refetch()} /> : expenses.length ? <div className="expense-list">{expenses.map((expense) => <div className="expense-row" key={expense.id}><span className="expense-category"><ReceiptText size={18} /></span><div><strong>{expense.description}</strong><span>{formatDate(expense.expense_date)} · {categoryLabels[expense.category] || expense.category} · Payeur : {profileMap.get(expense.payer_id)?.full_name || 'Membre'}</span></div><Badge tone={expense.currency === 'CDF' ? 'green' : 'blue'}>{new Intl.NumberFormat('fr-FR', { style: 'currency', currency: expense.currency }).format(Number(expense.amount))}</Badge><div className="row-actions">{(isManager || expense.created_by === user?.id) && <><Button size="icon" variant="ghost" onClick={() => openEdit(expense)} aria-label="Modifier la dépense"><Pencil size={16} /></Button><Button size="icon" variant="ghost" onClick={() => void remove(expense)} aria-label="Supprimer la dépense"><Trash2 size={16} /></Button></>}</div></div>)}</div> : <EmptyState icon={<CircleDollarSign size={24} />} title="Aucune dépense enregistrée" description="Ajoutez une première dépense pour suivre les totaux et les contributions." action={<Button onClick={openCreate}>Ajouter une dépense</Button>} />}</CardContent></Card>
    <Modal open={formOpen} onOpenChange={setFormOpen} title={editing ? 'Modifier la dépense' : 'Ajouter une dépense'} description="Cette section sert au suivi familial, pas à un paiement en ligne.">
      <form onSubmit={save} className="modal-form"><Field label="Description" htmlFor="expenseDescription"><Input id="expenseDescription" value={description} onChange={(event) => setDescription(event.target.value)} required /></Field><div className="form-row"><Field label="Montant" htmlFor="expenseAmount"><Input id="expenseAmount" type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></Field><Field label="Devise" htmlFor="expenseCurrency"><Select id="expenseCurrency" value={currency} onChange={(event) => setCurrency(event.target.value as 'USD' | 'CDF')}><option value="CDF">CDF — Franc congolais</option><option value="USD">USD — Dollar américain</option></Select></Field></div><div className="form-row"><Field label="Catégorie" htmlFor="expenseCategory"><Select id="expenseCategory" value={category} onChange={(event) => setCategory(event.target.value)}>{Object.entries(categoryLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Field><Field label="Payeur" htmlFor="expensePayer"><Select id="expensePayer" value={payer} onChange={(event) => setPayer(event.target.value)} required>{members.map((member) => <option key={member.id} value={member.user_id}>{member.user_id === user?.id ? 'Vous' : profileMap.get(member.user_id)?.full_name || 'Membre'}</option>)}</Select></Field></div><Field label="Date" htmlFor="expenseDate"><Input id="expenseDate" type="date" value={date} onChange={(event) => setDate(event.target.value)} required /></Field>{!editing && <div><p className="field-label">Participants à la répartition</p><div className="group-member-picker">{members.map((member) => <label className="check-label" key={member.id}><input type="checkbox" checked={participants.includes(member.user_id)} onChange={(event) => setParticipants((current) => event.target.checked ? [...current, member.user_id] : current.filter((id) => id !== member.user_id))} />{member.user_id === user?.id ? 'Vous' : profileMap.get(member.user_id)?.full_name}</label>)}</div><p className="field-hint">Le montant sera réparti également entre les participants sélectionnés.</p></div>}<Field label="Reçu (facultatif, privé)" htmlFor="expenseReceipt"><Input id="expenseReceipt" type="file" accept="image/*,.pdf" onChange={(event) => setReceipt(event.target.files?.[0] || null)} /></Field><div className="dialog-actions"><Button type="button" variant="ghost" onClick={() => setFormOpen(false)}>Annuler</Button><Button type="submit" loading={saving}>{editing ? 'Enregistrer' : 'Ajouter la dépense'}</Button></div></form>
    </Modal>
  </div>;
}
