import { AdminSidebar } from '../components/AdminSidebar';
import { Dices, Loader2, Plus, X, Pencil, Trash2, ToggleLeft, ToggleRight, Gift } from 'lucide-react';
import { useState, useEffect, useCallback } from 'react';
import {
  listAllAdminMerchants, listAdminRewardCatalog, uploadMediaFile,
  listMerchantGames, createMerchantGame, updateMerchantGame, toggleMerchantGame, deleteMerchantGame,
  listMerchantGamePrizes, upsertMerchantGamePrize, deleteMerchantGamePrize,
} from '@dabo/services';
import type {
  MerchantGameRow, MerchantGameUpsertParams,
  MerchantGamePrizeRow, MerchantGamePrizeUpsertParams,
  MerchantPrizeType, MerchantGameType, AdminRewardCatalogItem,
} from '@dabo/services';

type Merchant = { id: string; name: string; logo_url: string | null; is_active: boolean };

const GAME_TYPES: { value: MerchantGameType; label: string }[] = [
  { value: 'scratch', label: 'Scratch Card' },
  { value: 'spin', label: 'Spin (coming soon)' },
  { value: 'instant_win', label: 'Instant Win (coming soon)' },
];
const PRIZE_TYPES: MerchantPrizeType[] = ['points', 'tokens', 'tickets', 'voucher', 'none'];

const EMPTY_GAME: MerchantGameUpsertParams = {
  merchant_id: '', game_type: 'scratch', title: '', title_ms: '', title_zh: '',
  theme: { primary: '#8215E8', accent: '#FEBF46' }, is_active: true,
  starts_at: null, ends_at: null, daily_play_limit: null, per_user_daily_limit: null,
};

const EMPTY_PRIZE: MerchantGamePrizeUpsertParams = {
  game_id: '', label: '', label_ms: '', label_zh: '', image_url: null,
  prize_type: 'points', prize_amount: 10, reward_id: null, weight: 10,
  stock_total: null, stock_remaining: null, guaranteed_every: null, is_active: true, sort_order: 0,
};

// Convert a datetime-local input value to/from ISO
const toLocalInput = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function AdminMerchantGames() {
  const [merchants, setMerchants] = useState<Merchant[]>([]);
  const [rewards, setRewards] = useState<AdminRewardCatalogItem[]>([]);
  const [merchantId, setMerchantId] = useState('');
  const [games, setGames] = useState<MerchantGameRow[]>([]);
  const [prizesByGame, setPrizesByGame] = useState<Record<string, MerchantGamePrizeRow[]>>({});
  const [loading, setLoading] = useState(true);

  // Game modal
  const [gameModal, setGameModal] = useState<{ open: boolean; id?: string }>({ open: false });
  const [gameForm, setGameForm] = useState<MerchantGameUpsertParams>(EMPTY_GAME);
  const [savingGame, setSavingGame] = useState(false);
  const [gameErr, setGameErr] = useState('');

  // Prize modal
  const [prizeModal, setPrizeModal] = useState<{ open: boolean; gameId: string; id?: string }>({ open: false, gameId: '' });
  const [prizeForm, setPrizeForm] = useState<MerchantGamePrizeUpsertParams>(EMPTY_PRIZE);
  const [savingPrize, setSavingPrize] = useState(false);
  const [prizeErr, setPrizeErr] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    Promise.all([listAllAdminMerchants(), listAdminRewardCatalog()])
      .then(([ms, rs]) => {
        const active = (ms as Merchant[]).filter((m) => m.is_active);
        setMerchants(active);
        setRewards(rs);
        if (active.length) setMerchantId(active[0].id);
      })
      .finally(() => setLoading(false));
  }, []);

  const loadGames = useCallback(async (mid: string) => {
    if (!mid) return;
    const gs = await listMerchantGames(mid);
    setGames(gs);
    const entries = await Promise.all(gs.map(async (g) => [g.id, await listMerchantGamePrizes(g.id)] as const));
    setPrizesByGame(Object.fromEntries(entries));
  }, []);

  useEffect(() => { if (merchantId) loadGames(merchantId); }, [merchantId, loadGames]);

  // ── Game CRUD ───────────────────────────────────────────────────────────────
  const openCreateGame = () => {
    setGameForm({ ...EMPTY_GAME, merchant_id: merchantId });
    setGameErr(''); setGameModal({ open: true });
  };
  const openEditGame = (g: MerchantGameRow) => {
    setGameForm({
      merchant_id: g.merchant_id, game_type: g.game_type, title: g.title,
      title_ms: g.title_ms ?? '', title_zh: g.title_zh ?? '', theme: g.theme ?? {},
      is_active: g.is_active, starts_at: g.starts_at, ends_at: g.ends_at,
      daily_play_limit: g.daily_play_limit, per_user_daily_limit: g.per_user_daily_limit,
    });
    setGameErr(''); setGameModal({ open: true, id: g.id });
  };
  const saveGame = async (e: React.FormEvent) => {
    e.preventDefault(); setSavingGame(true); setGameErr('');
    try {
      if (!gameForm.title.trim()) throw new Error('Title is required');
      if (gameModal.id) await updateMerchantGame(gameModal.id, gameForm);
      else await createMerchantGame({ ...gameForm, merchant_id: merchantId });
      setGameModal({ open: false });
      await loadGames(merchantId);
    } catch (err) { setGameErr((err as { message?: string })?.message ?? 'Save failed'); }
    finally { setSavingGame(false); }
  };
  const removeGame = async (id: string) => {
    if (!confirm('Delete this game and all its prizes?')) return;
    await deleteMerchantGame(id); await loadGames(merchantId);
  };

  // ── Prize CRUD ──────────────────────────────────────────────────────────────
  const openCreatePrize = (gameId: string) => {
    setPrizeForm({ ...EMPTY_PRIZE, game_id: gameId });
    setPrizeErr(''); setPrizeModal({ open: true, gameId });
  };
  const openEditPrize = (gameId: string, p: MerchantGamePrizeRow) => {
    setPrizeForm({
      game_id: gameId, label: p.label, label_ms: p.label_ms ?? '', label_zh: p.label_zh ?? '',
      image_url: p.image_url, prize_type: p.prize_type, prize_amount: p.prize_amount,
      reward_id: p.reward_id, weight: p.weight, stock_total: p.stock_total,
      stock_remaining: p.stock_remaining, guaranteed_every: p.guaranteed_every,
      is_active: p.is_active, sort_order: p.sort_order,
    });
    setPrizeErr(''); setPrizeModal({ open: true, gameId, id: p.id });
  };
  const savePrize = async (e: React.FormEvent) => {
    e.preventDefault(); setSavingPrize(true); setPrizeErr('');
    try {
      if (!prizeForm.label.trim()) throw new Error('Label is required');
      if (prizeForm.prize_type === 'voucher' && !prizeForm.reward_id) throw new Error('Pick a catalog reward for the voucher');
      await upsertMerchantGamePrize(prizeForm, prizeModal.id);
      setPrizeModal({ open: false, gameId: '' });
      await loadGames(merchantId);
    } catch (err) { setPrizeErr((err as { message?: string })?.message ?? 'Save failed'); }
    finally { setSavingPrize(false); }
  };
  const removePrize = async (id: string) => {
    if (!confirm('Delete this prize?')) return;
    await deleteMerchantGamePrize(id); await loadGames(merchantId);
  };
  const onUploadImage = async (file: File) => {
    setUploading(true);
    try {
      const path = `merchant-games/${Date.now()}-${file.name.replace(/[^\w.-]/g, '_')}`;
      const url = await uploadMediaFile('rewards', path, file);
      setPrizeForm((f) => ({ ...f, image_url: url }));
    } catch (err) { setPrizeErr((err as { message?: string })?.message ?? 'Upload failed'); }
    finally { setUploading(false); }
  };

  const odds = (prizes: MerchantGamePrizeRow[]) => {
    const total = prizes.filter((p) => p.is_active && p.weight > 0).reduce((s, p) => s + p.weight, 0);
    return (p: MerchantGamePrizeRow) =>
      total > 0 && p.is_active && p.weight > 0 ? `${((p.weight / total) * 100).toFixed(1)}%` : '—';
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <AdminSidebar />
      <div className="md:ml-64 mt-14 md:mt-0">
        <div className="p-8">
          <div className="mb-6">
            <h1 className="text-gray-900 text-3xl font-bold flex items-center gap-2"><Dices className="w-7 h-7 text-[#8215E8]" /> Merchant Games</h1>
            <p className="text-gray-600 mt-2">Configure per-merchant instant-reward games (scratch card). Any of the merchant's QRs launches their active game after a claim.</p>
          </div>

          {loading ? (
            <div className="flex justify-center py-20"><Loader2 className="w-8 h-8 text-[#8215E8] animate-spin" /></div>
          ) : (
            <>
              {/* Merchant selector */}
              <div className="flex flex-wrap items-center gap-3 mb-6">
                <label className="text-sm font-semibold text-gray-700">Merchant</label>
                <select value={merchantId} onChange={(e) => setMerchantId(e.target.value)} className="px-4 py-2 rounded-xl border border-gray-300 bg-white text-sm min-w-[220px]">
                  {merchants.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
                <button onClick={openCreateGame} disabled={!merchantId} className="ml-auto inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#8215E8] text-white text-sm font-semibold disabled:opacity-50">
                  <Plus className="w-4 h-4" /> New Game
                </button>
              </div>

              {games.length === 0 ? (
                <div className="rounded-3xl bg-white border border-dashed border-gray-300 p-12 text-center text-gray-500">No games for this merchant yet.</div>
              ) : games.map((g) => {
                const prizes = prizesByGame[g.id] ?? [];
                const pct = odds(prizes);
                return (
                  <div key={g.id} className="rounded-3xl bg-white border border-gray-200 p-6 shadow-sm mb-6">
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="text-gray-900 font-bold text-lg">{g.title}</h2>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{g.game_type}</span>
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${g.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-400'}`}>{g.is_active ? 'Active' : 'Off'}</span>
                        </div>
                        <p className="text-gray-500 text-xs mt-1">
                          {g.per_user_daily_limit ? `${g.per_user_daily_limit}/user/day` : 'Unlimited/user'} · {g.daily_play_limit ? `${g.daily_play_limit}/day total` : 'No daily cap'}
                          {g.starts_at || g.ends_at ? ` · ${g.starts_at ? new Date(g.starts_at).toLocaleDateString() : '…'} → ${g.ends_at ? new Date(g.ends_at).toLocaleDateString() : '…'}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button onClick={() => toggleMerchantGame(g.id, !g.is_active).then(() => loadGames(merchantId))} className="p-2 text-gray-500 hover:text-[#8215E8]" title="Toggle active">
                          {g.is_active ? <ToggleRight className="w-5 h-5 text-green-500" /> : <ToggleLeft className="w-5 h-5" />}
                        </button>
                        <button onClick={() => openEditGame(g)} className="p-2 text-gray-500 hover:text-[#8215E8]"><Pencil className="w-4 h-4" /></button>
                        <button onClick={() => removeGame(g.id)} className="p-2 text-gray-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                    </div>

                    {/* Prize pool */}
                    <div className="border-t border-gray-100 pt-4">
                      <div className="flex items-center justify-between mb-3">
                        <h3 className="text-sm font-bold text-gray-700">Prize Pool ({prizes.length})</h3>
                        <button onClick={() => openCreatePrize(g.id)} className="inline-flex items-center gap-1.5 text-[#8215E8] text-sm font-semibold"><Plus className="w-4 h-4" /> Add Prize</button>
                      </div>
                      {prizes.length === 0 ? (
                        <p className="text-gray-400 text-sm py-2">No prizes — add at least one winning + one "Better Luck" (none) prize.</p>
                      ) : (
                        <div className="space-y-2">
                          {prizes.map((p) => (
                            <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-gray-50">
                              {(() => {
                                const img = p.image_url ?? (p.reward_id ? rewards.find((r) => r.id === p.reward_id)?.image_url ?? null : null);
                                return (
                                  <div className="w-9 h-9 rounded-lg bg-white border border-gray-200 overflow-hidden flex items-center justify-center flex-shrink-0">
                                    {img ? <img src={img} alt="" className="w-full h-full object-cover" /> : <Gift className="w-4 h-4 text-gray-400" />}
                                  </div>
                                );
                              })()}
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-gray-900 truncate">{p.label}</p>
                                <p className="text-xs text-gray-500">
                                  {p.prize_type}{p.prize_type !== 'none' && p.prize_type !== 'voucher' ? ` · ${p.prize_amount}` : ''}
                                  {p.stock_remaining != null ? ` · stock ${p.stock_remaining}` : ''}
                                  {p.guaranteed_every ? ` · every ${p.guaranteed_every}` : ''}
                                  {!p.is_active ? ' · off' : ''}
                                </p>
                              </div>
                              <div className="text-right">
                                <p className="text-sm font-bold text-[#8215E8]">{pct(p)}</p>
                                <p className="text-[10px] text-gray-400">w{p.weight}</p>
                              </div>
                              <button onClick={() => openEditPrize(g.id, p)} className="p-1.5 text-gray-400 hover:text-[#8215E8]"><Pencil className="w-4 h-4" /></button>
                              <button onClick={() => removePrize(p.id)} className="p-1.5 text-gray-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* ── Game modal ── */}
      {gameModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <form onSubmit={saveGame} className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-gray-900 text-lg font-bold">{gameModal.id ? 'Edit Game' : 'New Game'}</h3>
                <button type="button" onClick={() => setGameModal({ open: false })} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
              </div>
              <div className="space-y-3">
                <Field label="Title (EN)"><input className="inp" value={gameForm.title} onChange={(e) => setGameForm({ ...gameForm, title: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Title (MS)"><input className="inp" value={gameForm.title_ms ?? ''} onChange={(e) => setGameForm({ ...gameForm, title_ms: e.target.value })} /></Field>
                  <Field label="Title (ZH)"><input className="inp" value={gameForm.title_zh ?? ''} onChange={(e) => setGameForm({ ...gameForm, title_zh: e.target.value })} /></Field>
                </div>
                <Field label="Game type">
                  <select className="inp" value={gameForm.game_type} onChange={(e) => setGameForm({ ...gameForm, game_type: e.target.value as MerchantGameType })}>
                    {GAME_TYPES.map((t) => <option key={t.value} value={t.value} disabled={t.value !== 'scratch'}>{t.label}</option>)}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Primary color"><input type="color" className="inp h-10 p-1" value={gameForm.theme?.primary ?? '#8215E8'} onChange={(e) => setGameForm({ ...gameForm, theme: { ...gameForm.theme, primary: e.target.value } })} /></Field>
                  <Field label="Accent color"><input type="color" className="inp h-10 p-1" value={gameForm.theme?.accent ?? '#FEBF46'} onChange={(e) => setGameForm({ ...gameForm, theme: { ...gameForm.theme, accent: e.target.value } })} /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Per-user / day (blank = every scan)"><input type="number" min={1} className="inp" value={gameForm.per_user_daily_limit ?? ''} onChange={(e) => setGameForm({ ...gameForm, per_user_daily_limit: e.target.value ? Number(e.target.value) : null })} placeholder="∞ every scan" /></Field>
                  <Field label="Total / day"><input type="number" min={1} className="inp" value={gameForm.daily_play_limit ?? ''} onChange={(e) => setGameForm({ ...gameForm, daily_play_limit: e.target.value ? Number(e.target.value) : null })} placeholder="∞" /></Field>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Starts"><input type="datetime-local" className="inp" value={toLocalInput(gameForm.starts_at ?? null)} onChange={(e) => setGameForm({ ...gameForm, starts_at: fromLocalInput(e.target.value) })} /></Field>
                  <Field label="Ends"><input type="datetime-local" className="inp" value={toLocalInput(gameForm.ends_at ?? null)} onChange={(e) => setGameForm({ ...gameForm, ends_at: fromLocalInput(e.target.value) })} /></Field>
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={gameForm.is_active} onChange={(e) => setGameForm({ ...gameForm, is_active: e.target.checked })} /> Active</label>
              </div>
              {gameErr && <p className="text-red-500 text-sm mt-3">{gameErr}</p>}
              <button type="submit" disabled={savingGame} className="w-full mt-5 py-3 rounded-full bg-[#8215E8] text-white font-bold disabled:opacity-50">{savingGame ? 'Saving…' : 'Save Game'}</button>
            </form>
          </div>
        </div>
      )}

      {/* ── Prize modal ── */}
      {prizeModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <form onSubmit={savePrize} className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-gray-900 text-lg font-bold">{prizeModal.id ? 'Edit Prize' : 'New Prize'}</h3>
                <button type="button" onClick={() => setPrizeModal({ open: false, gameId: '' })} className="p-2 rounded-full hover:bg-gray-100"><X className="w-5 h-5 text-gray-500" /></button>
              </div>
              <div className="space-y-3">
                <Field label="Label (EN)"><input className="inp" value={prizeForm.label} onChange={(e) => setPrizeForm({ ...prizeForm, label: e.target.value })} /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Label (MS)"><input className="inp" value={prizeForm.label_ms ?? ''} onChange={(e) => setPrizeForm({ ...prizeForm, label_ms: e.target.value })} /></Field>
                  <Field label="Label (ZH)"><input className="inp" value={prizeForm.label_zh ?? ''} onChange={(e) => setPrizeForm({ ...prizeForm, label_zh: e.target.value })} /></Field>
                </div>
                <Field label="Prize type">
                  <select className="inp" value={prizeForm.prize_type} onChange={(e) => setPrizeForm({ ...prizeForm, prize_type: e.target.value as MerchantPrizeType })}>
                    {PRIZE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Field>
                {(prizeForm.prize_type === 'points' || prizeForm.prize_type === 'tokens' || prizeForm.prize_type === 'tickets') && (
                  <Field label="Amount"><input type="number" min={0} className="inp" value={prizeForm.prize_amount ?? 0} onChange={(e) => setPrizeForm({ ...prizeForm, prize_amount: Number(e.target.value) })} /></Field>
                )}
                {prizeForm.prize_type === 'voucher' && (() => {
                  const merchantRewards = rewards.filter((r) => r.merchant_id === merchantId);
                  return (
                    <Field label="Reward from this merchant">
                      <select className="inp" value={prizeForm.reward_id ?? ''} onChange={(e) => setPrizeForm({ ...prizeForm, reward_id: e.target.value || null })}>
                        <option value="">— pick a reward —</option>
                        {merchantRewards.map((r) => <option key={r.id} value={r.id}>{r.name}{r.category ? ` · ${r.category}` : ''}</option>)}
                      </select>
                      {merchantRewards.length === 0 && (
                        <p className="text-amber-600 text-xs mt-1">This merchant has no rewards in the catalog yet. Add one in Reward Control (set its provider to this merchant).</p>
                      )}
                    </Field>
                  );
                })()}
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Weight (odds)"><input type="number" min={0} className="inp" value={prizeForm.weight} onChange={(e) => setPrizeForm({ ...prizeForm, weight: Number(e.target.value) })} /></Field>
                  <Field label="Stock (blank = ∞)"><input type="number" min={0} className="inp" value={prizeForm.stock_remaining ?? ''} onChange={(e) => { const v = e.target.value ? Number(e.target.value) : null; setPrizeForm({ ...prizeForm, stock_total: v, stock_remaining: v }); }} placeholder="∞" /></Field>
                </div>
                <Field label="Guaranteed every N plays (blank = weighted only)">
                  <input type="number" min={1} className="inp" value={prizeForm.guaranteed_every ?? ''} onChange={(e) => setPrizeForm({ ...prizeForm, guaranteed_every: e.target.value ? Number(e.target.value) : null })} placeholder="e.g. 50 = won on every 50th scan" />
                </Field>
                {prizeForm.prize_type === 'voucher' ? (
                  (() => {
                    const rImg = prizeForm.reward_id ? rewards.find((r) => r.id === prizeForm.reward_id)?.image_url : null;
                    return (
                      <Field label="Image">
                        <div className="flex items-center gap-3">
                          {(prizeForm.image_url || rImg) && <img src={prizeForm.image_url || rImg || ''} alt="" className="w-12 h-12 rounded-lg object-cover border border-gray-200" />}
                          <p className="text-xs text-gray-500">Auto-uses the reward's image. Upload only to override.</p>
                          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && onUploadImage(e.target.files[0])} className="text-xs" />
                          {uploading && <Loader2 className="w-4 h-4 animate-spin text-[#8215E8]" />}
                        </div>
                      </Field>
                    );
                  })()
                ) : (
                  <Field label="Image">
                    <div className="flex items-center gap-3">
                      {prizeForm.image_url && <img src={prizeForm.image_url} alt="" className="w-12 h-12 rounded-lg object-cover border border-gray-200" />}
                      <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && onUploadImage(e.target.files[0])} className="text-sm" />
                      {uploading && <Loader2 className="w-4 h-4 animate-spin text-[#8215E8]" />}
                    </div>
                  </Field>
                )}
                <label className="flex items-center gap-2 text-sm text-gray-700"><input type="checkbox" checked={prizeForm.is_active ?? true} onChange={(e) => setPrizeForm({ ...prizeForm, is_active: e.target.checked })} /> Active</label>
              </div>
              {prizeErr && <p className="text-red-500 text-sm mt-3">{prizeErr}</p>}
              <button type="submit" disabled={savingPrize} className="w-full mt-5 py-3 rounded-full bg-[#8215E8] text-white font-bold disabled:opacity-50">{savingPrize ? 'Saving…' : 'Save Prize'}</button>
            </form>
          </div>
        </div>
      )}

      <style>{`.inp{width:100%;padding:0.55rem 0.75rem;border:1px solid #D1D5DB;border-radius:0.75rem;font-size:0.875rem;background:#fff}.inp:focus{outline:none;border-color:#8215E8}`}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
      {children}
    </div>
  );
}
