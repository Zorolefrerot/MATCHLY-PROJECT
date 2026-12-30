import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Calculator,
  Crown,
  Globe,
  Package,
  PackagePlus,
  Receipt,
  ShoppingBag,
  TrendingUp,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  CreditEntry,
  ExpenseEntry,
  NavTab,
  Product,
  SaleRecord,
  ShopSettings,
} from '../types';
import { parseSaleDate, formatSaleTime } from '../utils/saleDate';
import { formatMoney, formatSignedMoney, fromDisplayAmount, toDisplayAmount } from '../utils/currency';
import { summarizeShopFinances } from '../utils/finance';

interface DashboardViewProps {
  settings: ShopSettings;
  products: Product[];
  sales: SaleRecord[];
  expenses: ExpenseEntry[];
  credits: CreditEntry[];
  onUpdateSettings: (next: ShopSettings) => void;
  onNavigate: (tab: NavTab) => void;
  onQuickSellProduct: (product: Product) => void;
  onRestockProduct: (product: Product) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  settings,
  products,
  sales,
  expenses,
  credits,
  onUpdateSettings,
  onNavigate,
  onQuickSellProduct,
  onRestockProduct,
}) => {
  const { t: i18nText } = useTranslation();
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(6); // Today by default
  const [capitalGoalDraft, setCapitalGoalDraft] = useState(() => String(toDisplayAmount(settings.capitalGoalFC || 0, settings.currency, settings.usdRateFC)));
  const financeSummary = summarizeShopFinances(products, sales, credits, expenses);
  const capitalGoalFC = Math.max(0, settings.capitalGoalFC || 0);
  const capitalGoalProgress = capitalGoalFC > 0 ? Math.min(100, Math.max(0, (financeSummary.totalCapitalFC / capitalGoalFC) * 100)) : 0;

  useEffect(() => {
    setCapitalGoalDraft(String(toDisplayAmount(settings.capitalGoalFC || 0, settings.currency, settings.usdRateFC)));
  }, [settings.capitalGoalFC, settings.currency, settings.usdRateFC]);

  const saveCapitalGoal = (event: React.FormEvent) => {
    event.preventDefault();
    const amountFC = Math.max(0, fromDisplayAmount(parseFloat(capitalGoalDraft) || 0, settings.currency, settings.usdRateFC));
    onUpdateSettings({ ...settings, capitalGoalFC: amountFC });
  };

  const today = new Date();
  const isToday = (timestamp: string) => {
    const date = parseSaleDate(timestamp);
    return Boolean(date && date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth() && date.getDate() === today.getDate());
  };
  const todaySales = sales.filter((sale) => isToday(sale.timestamp));
  const todayExpenses = expenses.filter((expense) => isToday(expense.timestamp));
  const totalCA = todaySales.reduce((acc, s) => acc + s.totalRevenueFC, 0);
  const totalPurchaseCost = todaySales.reduce((acc, s) => acc + s.totalCostFC, 0);
  const grossMargin = totalCA - totalPurchaseCost;
  const totalExpenses = todayExpenses.reduce((acc, e) => acc + e.amountFC, 0);
  const realNetRevenue = grossMargin - totalExpenses;
  const totalUnitsSold = todaySales.reduce((acc, s) => acc + s.quantity, 0);
  const totalCreditsUnpaid = credits.reduce(
    (acc, c) => acc + Math.max(0, c.totalAmountFC - c.paidAmountFC),
    0
  );

  const lowStockProducts = products.filter((p) => p.stock <= p.minStockAlert);
  const locale = ({ fr: 'fr-CD', en: 'en-US', ln: 'ln-CD', sw: 'sw-CD', zh: 'zh-CN' } as const)[settings.language];

  const chartDays = Array.from({ length: 7 }, (_, idx) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - idx));
    const daySales = sales.filter((sale) => {
      const saleDate = parseSaleDate(sale.timestamp);
      return Boolean(
        saleDate &&
          saleDate.getFullYear() === date.getFullYear() &&
          saleDate.getMonth() === date.getMonth() &&
          saleDate.getDate() === date.getDate()
      );
    });
    return {
      day: idx === 6 ? i18nText('calendar.todayShort') : new Intl.DateTimeFormat(locale, { weekday: 'short' }).format(date).replace('.', ''),
      caFC: daySales.reduce((sum, sale) => sum + sale.totalRevenueFC, 0),
      // SaleRecord.netProfitFC is the margin after purchase cost; it does not include dated expenses.
      netProfitFC: daySales.reduce((sum, sale) => sum + sale.netProfitFC, 0),
    };
  });
  const hasWeekSales = chartDays.some((day) => day.caFC > 0);
  const maxCA = Math.max(...chartDays.map((d) => d.caFC), 100000);
  const activeDay = chartDays[selectedDayIdx] || chartDays[chartDays.length - 1];

  const costRatio = totalCA > 0 ? Math.min(100, Math.round((totalPurchaseCost / totalCA) * 100)) : 0;
  const expenseRatio = totalCA > 0 ? Math.min(100 - costRatio, Math.round((totalExpenses / totalCA) * 100)) : 0;
  const profitRatio = Math.max(0, 100 - costRatio - expenseRatio);

  const fmt = (val: number) => formatMoney(val, settings.currency, settings.usdRateFC);
  const fmtSigned = (val: number) => formatSignedMoney(val, settings.currency, settings.usdRateFC);
  const t = {
    tagline: i18nText('app.tagline'), helloShop: i18nText('app.hello'),
    dashboardSubtitle: i18nText('app.dashboardSubtitle'), askAiBtn: i18nText('action.askAI'),
    onlineStoreTitle: i18nText('store.title'), subscriptionTitle: i18nText('subscription.title'),
    kpiCA: i18nText('kpi.revenue'), kpiCost: i18nText('kpi.cost'),
    kpiExpenses: i18nText('kpi.expenses'), kpiNetProfit: i18nText('kpi.netProfit'),
  };
  const guideCopy = settings.language === 'en' ? {
    startTitle: 'Start here', startSubtitle: 'Just two steps to get going.', addTitle: 'Add your items', addHint: 'Enter the item name, price and quantity.', addDone: (count: number) => `${count} item${count === 1 ? '' : 's'} added.`, addButton: 'Open stock', editItems: 'Manage items', sellTitle: 'Record a sale', sellHint: 'Choose the items and confirm the payment.', sellLocked: 'Add an item first to open the register.', sellButton: 'Open register', today: 'Today:', revenue: 'Sales', net: 'Net', details: 'See detailed activity',
  } : settings.language === 'ln' ? {
    startTitle: 'Bandá awa', startSubtitle: 'Etape mibale kaka mpo na kobanda.', addTitle: 'Bakisa biloko na yo', addHint: 'Koma kombo, motuya mpe motango ya biloko.', addDone: (count: number) => `Biloko ${count} ebakisami.`, addButton: 'Fungola stock', editItems: 'Talá biloko', sellTitle: 'Komá moteki', sellHint: 'Poná biloko mpe ndima kofuta.', sellLocked: 'Bakisa eloko liboso ya kofungola caisse.', sellButton: 'Fungola caisse', today: 'Lelo:', revenue: 'Moteki', net: 'Litomba', details: 'Talá makambo nyonso',
  } : settings.language === 'sw' ? {
    startTitle: 'Anza hapa', startSubtitle: 'Hatua mbili tu za kuanza.', addTitle: 'Ongeza bidhaa zako', addHint: 'Weka jina la bidhaa, bei na kiasi.', addDone: (count: number) => `Bidhaa ${count} zimeongezwa.`, addButton: 'Fungua stoo', editItems: 'Simamia bidhaa', sellTitle: 'Rekodi mauzo', sellHint: 'Chagua bidhaa na uthibitishe malipo.', sellLocked: 'Ongeza bidhaa kwanza ili kufungua kaunta.', sellButton: 'Fungua kaunta', today: 'Leo:', revenue: 'Mauzo', net: 'Faida halisi', details: 'Ona shughuli kwa undani',
  } : settings.language === 'zh' ? {
    startTitle: '从这里开始', startSubtitle: '只需两步即可开始。', addTitle: '添加商品', addHint: '输入商品名称、价格和数量。', addDone: (count: number) => `已添加 ${count} 件商品。`, addButton: '打开库存', editItems: '管理商品', sellTitle: '记录销售', sellHint: '选择商品并确认付款。', sellLocked: '请先添加商品，再打开收银台。', sellButton: '打开收银台', today: '今日：', revenue: '销售额', net: '净利润', details: '查看详细记录',
  } : {
    startTitle: 'Commencez ici', startSubtitle: 'Deux étapes simples pour démarrer.', addTitle: 'Ajoutez vos articles', addHint: 'Saisissez le nom, le prix et la quantité.', addDone: (count: number) => `${count} article${count === 1 ? '' : 's'} ajouté${count === 1 ? '' : 's'}.`, addButton: 'Ouvrir le stock', editItems: 'Gérer mes articles', sellTitle: 'Enregistrez une vente', sellHint: 'Choisissez les articles et confirmez le paiement.', sellLocked: 'Ajoutez d’abord un article pour ouvrir la caisse.', sellButton: 'Ouvrir la caisse', today: 'Aujourd’hui :', revenue: 'Ventes', net: 'Bénéfice net', details: 'Voir le suivi détaillé',
  };

  return (
    <div className="sf-dashboard space-y-6 pb-8">
      <header className="sf-page-heading sf-dashboard-heading">
        <div className="min-w-0">
          <p className="sf-eyebrow">{t.tagline}</p>
          <h1 className="sf-page-title">{t.helloShop}, {settings.shopName}</h1>
          <p className="sf-page-description">{t.dashboardSubtitle}</p>
        </div>
        <button type="button" onClick={() => onNavigate('pos')} className="sf-primary-action sf-dashboard-action"><ShoppingBag className="h-4 w-4" />{guideCopy.sellButton}<ArrowRight className="h-4 w-4" /></button>
      </header>
      <section className="sf-dashboard-metrics" aria-label={guideCopy.today}>
        <article className="sf-metric-card"><div className="sf-metric-top"><span>{guideCopy.revenue}</span><span className="sf-metric-icon"><ShoppingBag aria-hidden="true" /></span></div><strong>{fmt(totalCA)}</strong><small>{guideCopy.today}</small></article>
        <article className="sf-metric-card"><div className="sf-metric-top"><span>{guideCopy.net}</span><span className="sf-metric-icon"><TrendingUp aria-hidden="true" /></span></div><strong>{fmtSigned(realNetRevenue)}</strong><small>{guideCopy.today}</small></article>
        <article className="sf-metric-card"><div className="sf-metric-top"><span>{i18nText('nav.inventory')}</span><span className="sf-metric-icon"><Package aria-hidden="true" /></span></div><strong>{products.length}</strong><small>{i18nText('nav.inventory')}</small></article>
        <article className="sf-metric-card"><div className="sf-metric-top"><span>{i18nText('capital.cashOnHandTitle')}</span><span className="sf-metric-icon"><Wallet aria-hidden="true" /></span></div><strong>{fmt(financeSummary.availableCashFC)}</strong><small>{settings.currency}</small></article>
      </section>

      {/* Middle 2-Column Section: 7-Day Chart + Low Stock & Credit Alerts */}
      <div className="sf-dashboard-insights grid grid-cols-1 gap-6 @lg:grid-cols-12">
        {/* Left: Weekly Evolution */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 @lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Évolution de la semaine (CA et marge sur ventes)
              </h2>
              <p className="text-xs text-slate-500">
                Touchez un jour pour voir le détail exact
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-1.5 text-right text-xs">
              <span className="font-semibold text-slate-500">{activeDay.day} : </span>
              <span className="font-bold text-slate-900 tabular-nums">
                CA {fmt(activeDay.caFC)}
              </span>
              <span className="mx-1.5 text-slate-300">|</span>
              <span className="font-bold text-emerald-600 tabular-nums">
                Marge {fmtSigned(activeDay.netProfitFC)}
              </span>
            </div>
          </div>

          {/* Interactive chart uses only recorded sales; no demo bars are shown. */}
          {!hasWeekSales && (
            <p className="mt-5 rounded-xl bg-slate-50 px-3 py-2 text-center text-xs text-slate-500">
              Vos ventes apparaîtront ici après votre première transaction.
            </p>
          )}
          <div className="mt-6 grid h-48 grid-cols-7 items-end gap-2.5 pt-4">
            {chartDays.map((item, idx) => {
              const caHeightPct = hasWeekSales && item.caFC > 0
                ? Math.max(14, Math.round((item.caFC / maxCA) * 100))
                : 0;
              const profitHeightPct = hasWeekSales && item.netProfitFC !== 0
                ? Math.max(8, Math.round((Math.abs(item.netProfitFC) / maxCA) * 100))
                : 0;
              const isSelected = idx === selectedDayIdx;
              const isToday = idx === chartDays.length - 1;

              return (
                <button
                  key={item.day}
                  type="button"
                  onClick={() => setSelectedDayIdx(idx)}
                  aria-pressed={isSelected}
                  className={`group flex h-full flex-col items-center justify-end rounded-xl p-1.5 transition ${
                    isSelected ? 'bg-emerald-50/70 ring-1 ring-emerald-200' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="relative flex h-full w-full max-w-[36px] items-end justify-center gap-1">
                    <div
                      style={{ height: `${caHeightPct}%` }}
                      className={`w-1/2 rounded-t-md transition-all ${
                        isSelected ? 'bg-slate-700' : 'bg-slate-200 group-hover:bg-slate-300'
                      }`}
                    />
                    <div
                      style={{ height: `${profitHeightPct}%` }}
                      className={`w-1/2 rounded-t-md transition-all ${
                        item.netProfitFC < 0
                          ? (isSelected ? 'bg-red-600' : 'bg-red-400 group-hover:bg-red-500')
                          : (isSelected ? 'bg-emerald-600' : 'bg-emerald-400 group-hover:bg-emerald-500')
                      }`}
                    />
                  </div>
                  <span
                    className={`mt-2 text-xs font-semibold ${
                      isToday
                        ? 'text-emerald-700'
                        : isSelected
                          ? 'text-slate-900'
                          : 'text-slate-500'
                    }`}
                  >
                    {item.day}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex items-center justify-center gap-6 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-slate-700" />
              Chiffre d’Affaires (CA)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500" />
              Marge sur ventes (avant frais)
            </span>
          </div>
        </div>

        {/* Right: Alerts Stock Faible + Résumé Crédits */}
        <div className="flex flex-col justify-between gap-4 @lg:col-span-5">
          {/* Stock Alerts Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-500" />
                <h2 className="text-sm font-bold text-slate-900">
                  Marchandises à racheter bientôt ({lowStockProducts.length})
                </h2>
              </div>
              <button
                onClick={() => onNavigate('inventory')}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                Voir le stock
              </button>
            </div>

            {lowStockProducts.length === 0 ? (
              <p className="mt-4 rounded-xl bg-emerald-50 p-3.5 text-xs font-medium text-emerald-800">
                Tous vos produits ont un bon niveau de stock aujourd’hui.
              </p>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {lowStockProducts.slice(0, 3).map((prod) => (
                  <div
                    key={prod.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-amber-100 bg-amber-50/50 p-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <img
                        src={prod.image}
                        alt={prod.name}
                        className="h-10 w-10 shrink-0 rounded-lg object-cover bg-white"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {prod.name}
                        </p>
                        <p className="text-[11px] font-medium text-amber-700">
                          Reste seulement <strong>{prod.stock} {prod.unit}s</strong> (seuil : {prod.minStockAlert})
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => onRestockProduct(prod)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-700 shadow-2xs ring-1 ring-slate-200 transition hover:bg-emerald-50"
                    >
                      <PackagePlus className="h-3.5 w-3.5" />
                      <span>+ Stock</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Customer Credit Card ("Bon") */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Carnet « Bon / Crédit Clients »
                </span>
                <div className="mt-1 text-xl font-extrabold text-slate-900 tabular-nums">
                  {fmt(totalCreditsUnpaid)}{' '}
                  <span className="text-xs font-medium text-slate-500">dehors à récupérer</span>
                </div>
              </div>
              <button
                onClick={() => onNavigate('credits')}
                className="rounded-xl bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 transition hover:bg-emerald-600 hover:text-white"
              >
                Gérer ({credits.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      <section aria-label={i18nText('capital.cashOnHandTitle')} className="sf-cash-summary min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-3 @sm:flex-row @sm:items-center @sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white"><Wallet className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900">{i18nText('capital.cashOnHandTitle')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{i18nText('capital.cashOnHandHint')}</p>
            </div>
          </div>
          <p className="max-w-full break-words text-xl font-black tracking-tight text-emerald-800 tabular-nums sm:text-2xl">{fmt(financeSummary.availableCashFC)}</p>
        </div>
        <p className="mt-3 break-words rounded-xl bg-white/70 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
          {i18nText('capital.cashFormula', {
            collected: fmt(financeSummary.cashCollectedFC),
            expenses: fmt(financeSummary.expensesFC),
            purchases: fmt(financeSummary.collectionPurchasesFC),
          })}
        </p>
      </section>

      <section className="sf-start-guide rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="mb-4">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#0A4DFF]">{guideCopy.startTitle}</p>
          <p className="mt-1 text-sm text-slate-600">{guideCopy.startSubtitle}</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <article className={`rounded-2xl border p-4 ${products.length ? 'border-emerald-200 bg-emerald-50/70' : 'border-blue-200 bg-white'}`}>
            <div className="flex items-start gap-3">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${products.length ? 'bg-emerald-600 text-white' : 'bg-blue-100 text-blue-800'}`}>{products.length ? '✓' : '1'}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-extrabold text-slate-900">{guideCopy.addTitle}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{products.length ? guideCopy.addDone(products.length) : guideCopy.addHint}</p>
                <button type="button" onClick={() => onNavigate('inventory')} className="mt-3 rounded-xl bg-[#0A4DFF] px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-blue-700">
                  {products.length ? guideCopy.editItems : guideCopy.addButton}
                </button>
              </div>
            </div>
          </article>
          <article className={`rounded-2xl border p-4 ${todaySales.length ? 'border-emerald-200 bg-emerald-50/70' : products.length ? 'border-blue-200 bg-white' : 'border-slate-200 bg-slate-50'}`}>
            <div className="flex items-start gap-3">
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${todaySales.length ? 'bg-emerald-600 text-white' : products.length ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-500'}`}>{todaySales.length ? '✓' : '2'}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-extrabold text-slate-900">{guideCopy.sellTitle}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{products.length ? guideCopy.sellHint : guideCopy.sellLocked}</p>
                <button type="button" disabled={!products.length} onClick={() => onNavigate('pos')} className="mt-3 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300">
                  {guideCopy.sellButton}
                </button>
              </div>
            </div>
          </article>
        </div>
        {todaySales.length > 0 && (
          <p className="mt-4 rounded-xl bg-white/80 px-4 py-3 text-xs font-semibold text-slate-700">
            {guideCopy.today} {todaySales.length} · {guideCopy.revenue} {fmt(totalCA)} · {guideCopy.net} {fmt(realNetRevenue)}
          </p>
        )}
      </section>

      <details className="group rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <summary className="cursor-pointer list-none text-sm font-extrabold text-slate-800 marker:hidden">
          <span className="inline-flex items-center gap-2">{guideCopy.details}<ArrowRight className="h-4 w-4 transition-transform group-open:rotate-90" /></span>
        </summary>
        <div className="mt-5 space-y-6">
      {/* Pro Features Quick Access Strip (AI, Online WhatsApp Store, Subscription) */}
      <div className="grid grid-cols-1 gap-3 @md:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="flex items-center justify-between rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 to-emerald-50 p-4 text-left transition hover:shadow-xs"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0A4DFF] text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                {t.askAiBtn}
              </p>
              <p className="text-[11px] text-slate-600">
                Assistant IA ShopFlow · réponses en ligne selon connexion et disponibilité.
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#0A4DFF]" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('storefront')}
          className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 text-left transition hover:border-blue-300 hover:shadow-xs"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#081844] text-sky-400">
              <Globe className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                {t.onlineStoreTitle}
              </p>
              <p className="text-[11px] text-slate-500">
                Demandes clients via WhatsApp, sans paiement en ligne
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" />
        </button>

        <button
          type="button"
          onClick={() => onNavigate('subscription')}
          className="flex items-center justify-between rounded-2xl border border-amber-200/80 bg-amber-50/50 p-4 text-left transition hover:border-amber-300 hover:shadow-xs"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white">
              <Crown className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-extrabold text-slate-900">
                {t.subscriptionTitle}
              </p>
              <p className="text-[11px] text-slate-600">
                Formules mensuelles · aucun paiement obligatoire pendant les tests
              </p>
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-amber-700" />
        </button>
      </div>

      {/* 4 Main Automatic KPI Cards */}
      <div className="grid grid-cols-1 gap-4 @sm:grid-cols-2 @xl:grid-cols-4">
        {/* 1. Chiffre d'affaires */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {t.kpiCA}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <ShoppingBag className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-extrabold text-slate-900 tabular-nums">
            {fmt(totalCA)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            <strong className="font-semibold text-slate-700">{totalUnitsSold} articles</strong> vendus en {todaySales.length} ventes aujourd’hui
          </p>
        </div>

        {/* 2. Coût d'achat marchandise */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {t.kpiCost}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-[#0A4DFF]">
              <Wallet className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-extrabold text-slate-900 tabular-nums">
            {fmt(totalPurchaseCost)}
          </div>
          <p className="mt-1.5 text-xs text-slate-500">
            Capital à garder pour racheter le stock vendu
          </p>
        </div>

        {/* 3. Dépenses du jour */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              {t.kpiExpenses}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Receipt className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-extrabold text-slate-900 tabular-nums">
            {fmt(totalExpenses)}
          </div>
          <button
            onClick={() => onNavigate('expenses')}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-700 hover:underline"
          >
            <span>{todayExpenses.length} charges enregistrées aujourd’hui</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>

        {/* 4. Revenu Net Réel */}
        <div className="rounded-2xl border border-slate-800 bg-[#081844] p-5 text-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-sky-100 uppercase">
              {t.kpiNetProfit}
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-white">
              <TrendingUp className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-3 text-2xl font-extrabold text-white tabular-nums">
            {realNetRevenue >= 0 ? `+${fmt(realNetRevenue)}` : fmt(realNetRevenue)}
          </div>
          <p className="mt-1.5 text-xs text-sky-100">
            Gain net réel dans votre poche (après achat & dépenses)
          </p>
        </div>
      </div>

      <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700"><Wallet className="h-5 w-5" /></div>
          <div>
            <h2 className="text-base font-extrabold text-slate-900">{i18nText('capital.title')}</h2>
            <p className="mt-1 text-xs text-slate-500">{i18nText('capital.description')}</p>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 @xl:grid-cols-4">
          <div className="rounded-xl bg-blue-50 p-3"><p className="text-[11px] font-semibold text-blue-800">{i18nText('capital.cash')}</p><p className="mt-1 text-base font-extrabold text-blue-950 tabular-nums">{fmt(financeSummary.availableCashFC)}</p></div>
          <div className="rounded-xl bg-emerald-50 p-3"><p className="text-[11px] font-semibold text-emerald-800">{i18nText('capital.profit')}</p><p className="mt-1 text-base font-extrabold text-emerald-950 tabular-nums">{fmt(financeSummary.currentProfitFC)}</p></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-[11px] font-semibold text-slate-600">{i18nText('capital.stock')}</p><p className="mt-1 text-base font-extrabold text-slate-900 tabular-nums">{fmt(financeSummary.stockCapitalFC)}</p></div>
          <div className="rounded-xl bg-amber-50 p-3"><p className="text-[11px] font-semibold text-amber-800">{i18nText('capital.total')}</p><p className="mt-1 text-base font-extrabold text-amber-950 tabular-nums">{fmt(financeSummary.totalCapitalFC)}</p></div>
        </div>
        <form onSubmit={saveCapitalGoal} className="mt-4 rounded-2xl border border-slate-100 bg-slate-50 p-4">
          <div className="flex flex-col gap-3 @md:flex-row @md:items-end @md:justify-between">
            <label className="flex-1 text-xs font-bold text-slate-700">
              {i18nText('capital.goal')} ({settings.currency})
              <input type="number" min="0" step={settings.currency === 'USD' ? '0.01' : '1'} value={capitalGoalDraft} onChange={(event) => setCapitalGoalDraft(event.target.value)} placeholder={i18nText('capital.goalPlaceholder')} className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-bold tabular-nums @md:max-w-xs" />
            </label>
            <button type="submit" className="rounded-xl bg-[#0A4DFF] px-4 py-2.5 text-xs font-extrabold text-white">{i18nText('capital.save')}</button>
          </div>
          {capitalGoalFC > 0 ? (
            <div className="mt-3">
              <div className="mb-1.5 flex flex-wrap justify-between gap-2 text-xs"><span className="font-bold text-slate-700">{i18nText('capital.progress', { current: fmt(financeSummary.totalCapitalFC), goal: fmt(capitalGoalFC) })}</span><strong className="text-blue-700">{financeSummary.totalCapitalFC >= capitalGoalFC ? i18nText('capital.achieved', { amount: fmt(financeSummary.totalCapitalFC - capitalGoalFC) }) : i18nText('capital.missing', { amount: fmt(capitalGoalFC - financeSummary.totalCapitalFC) })}</strong></div>
              <div className="h-2.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${capitalGoalProgress}%` }} /></div>
            </div>
          ) : <p className="mt-2 text-xs text-slate-500">{i18nText('capital.setGoal')}</p>}
          <p className="mt-2 text-[10px] leading-relaxed text-slate-400">{i18nText('capital.disclaimer')}</p>
        </form>
      </section>

      {/* Automatic Formula Visual Breakdown — Simple for every merchant */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-col gap-2 @md:flex-row @md:items-center @md:justify-between">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Calcul automatique ShopFlow : Où va l’argent de votre Chiffre d’Affaires ({fmt(totalCA)}) ?
            </h2>
          </div>
          <span className="text-xs font-medium text-slate-500">
            Mis à jour à chaque vente
          </span>
        </div>

        {/* Segmented Progress Bar */}
        <div className="mt-4 flex h-3.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            style={{ width: `${costRatio}%` }}
            className="bg-slate-400 transition-all duration-300"
            title="Coût d'achat marchandise"
          />
          <div
            style={{ width: `${expenseRatio}%` }}
            className="bg-amber-400 transition-all duration-300"
            title="Dépenses du jour"
          />
          <div
            style={{ width: `${profitRatio}%` }}
            className="bg-emerald-500 transition-all duration-300"
            title="Marge sur ventes (avant frais)"
          />
        </div>

        <div className="mt-3.5 grid grid-cols-1 gap-3 text-xs @md:grid-cols-3">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5">
            <span className="flex items-center gap-2 font-medium text-slate-600">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
              1. Prix d’achat stock ({costRatio}%)
            </span>
            <span className="font-bold text-slate-900 tabular-nums">{fmt(totalPurchaseCost)}</span>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-amber-50/60 px-3.5 py-2.5">
            <span className="flex items-center gap-2 font-medium text-slate-700">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              2. Dépenses du jour ({expenseRatio}%)
            </span>
            <span className="font-bold text-amber-800 tabular-nums">− {fmt(totalExpenses)}</span>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-3.5 py-2.5">
            <span className="flex items-center gap-2 font-semibold text-emerald-900">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              3. Votre Revenu Net ({profitRatio}%)
            </span>
            <span className="font-extrabold text-emerald-700 tabular-nums">{fmt(realNetRevenue)}</span>
          </div>
        </div>
      </div>

      {/* Quick Counter Strip + Latest Daily Sales */}
      <div className="grid grid-cols-1 gap-6 @lg:grid-cols-12">
        {/* Fast 1-Click Sale Strip */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 @lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Vente Éclair « 1 Clic » (Produits les plus vendus)
              </h2>
              <p className="text-xs text-slate-500">
                Appuyez sur +1 pour tester le calcul automatique immédiat
              </p>
            </div>
          </div>

          <div className="mt-3.5 space-y-2.5">
            {products.slice(0, 4).map((prod) => {
              const unitProfit = prod.sellingPriceFC - prod.purchasePriceFC;
              return (
                <div
                  key={prod.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 p-2.5 transition hover:border-emerald-200 hover:bg-slate-50/70"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={prod.image}
                      alt={prod.name}
                      className="h-11 w-11 shrink-0 rounded-lg object-cover"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{prod.name}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {fmt(prod.sellingPriceFC)} ·{' '}
                        <span className="font-semibold text-emerald-700">
                          Gain {fmtSigned(unitProfit)}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => onQuickSellProduct(prod)}
                    disabled={prod.stock <= 0}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white transition hover:bg-emerald-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-slate-300"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    <span>+1 Vendu</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Today's Latest Sales Table */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 @lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Dernières ventes de la journée ({sales.length})
              </h2>
              <p className="text-xs text-slate-500">
                Chaque vente met à jour le stock, le CA et votre revenu net
              </p>
            </div>
            <button
              onClick={() => onNavigate('pos')}
              className="text-xs font-semibold text-emerald-700 hover:underline"
            >
              Tout voir →
            </button>
          </div>

          <div className="mt-3.5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase text-slate-400">
                  <th className="pb-2.5">Marchandise</th>
                  <th className="pb-2.5 text-center">Qté</th>
                  <th className="pb-2.5 text-right">CA Vente</th>
                  <th className="pb-2.5 text-right">Revenu Gagné</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {sales.slice(0, 5).map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 pr-2">
                      <div className="flex items-center gap-2.5">
                        <img
                          src={sale.productImage}
                          alt={sale.productName}
                          className="h-8 w-8 shrink-0 rounded-md object-cover"
                        />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">
                            {sale.productName}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {sale.timestamp} ·{' '}
                            {sale.paymentMethod === 'cash'
                              ? 'Espèces'
                              : sale.paymentMethod === 'mobile_money'
                                ? sale.customerName || 'Mobile Money'
                                : `Crédit (${sale.customerName || 'Client'})`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 text-center font-bold text-slate-700 tabular-nums">
                      ×{sale.quantity}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-slate-900 tabular-nums">
                      {fmt(sale.totalRevenueFC)}
                    </td>
                    <td className="py-2.5 text-right font-bold text-emerald-700 tabular-nums">
                      {fmtSigned(sale.netProfitFC)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </div>
        </div>
      </details>
    </div>
  );
};
