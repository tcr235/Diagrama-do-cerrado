'use client';

import React, { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  Loader2,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Modal } from './ui/modal';
import {
  ASSET_CLASS_LIST,
  ASSET_CLASS_META,
  formatBRL,
  formatPercent,
  parseDecimalSafe,
  todayBrazilIso,
  type AssetClassType,
  type EnrichedAssetDTO,
  type FixedIncomeIndexer,
  type FixedIncomeSubtype,
  type TransactionType,
} from '@/lib/domain/types';
import {
  composeFixedIncomeName,
  composeFixedIncomeTicker,
  isFixedIncomeSubtypeTaxExempt,
  type B3RegistryEntry,
  type BrazilianBankIssuer,
  type CryptoCatalogEntry,
} from '@/lib/domain/cnpj-registry';
import type { TesouroDiretoBond } from '@/lib/tesouro-direto';

/* -------------------------------------------------------------------------- */
/* 1. CREATE PORTFOLIO MODAL                                                  */
/* -------------------------------------------------------------------------- */

interface CreatePortfolioModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (newPortfolioId: string) => Promise<void>;
}

export function CreatePortfolioModal({
  open,
  onClose,
  onCreated,
}: CreatePortfolioModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetMonthlyIncome, setTargetMonthlyIncome] = useState('5000');
  const [emergencyReserve, setEmergencyReserve] = useState('0');
  const [targets, setTargets] = useState<Record<AssetClassType, string>>({
    RENDA_FIXA: '30',
    ACOES_NACIONAIS: '40',
    FIIS: '20',
    CRIPTO: '5',
    INTERNACIONAL: '5',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sum = ASSET_CLASS_LIST.reduce((acc, cls) => {
    const val = parseFloat((targets[cls] ?? '0').replace(',', '.'));
    return acc.plus(Number.isFinite(val) ? val : 0);
  }, new Decimal(0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!sum.eq(100)) {
      setError(`As metas precisam somar 100% (atual: ${sum.toFixed(1)}%).`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/portfolios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
          targetMonthlyIncome: parseFloat(targetMonthlyIncome.replace(',', '.')) || 0,
          emergencyReserveBalance: parseFloat(emergencyReserve.replace(',', '.')) || 0,
          targets: ASSET_CLASS_LIST.map((cls) => ({
            classType: cls,
            targetPercentage: parseFloat((targets[cls] ?? '0').replace(',', '.')) || 0,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Erro ao criar carteira.');
      } else {
        setName('');
        setDescription('');
        await onCreated(data.id);
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova carteira"
      subtitle="Crie um perfil independente com metas percentuais próprias."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-ink mb-1">
            Nome da carteira *
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Carteira Aposentadoria"
            className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-ink mb-1">
            Descrição (opcional)
          </label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex: Perfil focado em dividendos e renda fixa isenta"
            className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Meta renda mensal (R$)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={targetMonthlyIncome}
              onChange={(e) => setTargetMonthlyIncome(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Reserva de emergência (R$)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={emergencyReserve}
              onChange={(e) => setEmergencyReserve(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-2 pt-2 border-t border-border">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-ink">Metas por classe</span>
            <span
              className={`font-semibold tabular-nums ${
                sum.eq(100) ? 'text-cerrado-700' : 'text-red-600'
              }`}
            >
              Total: {sum.toFixed(1)}%
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ASSET_CLASS_LIST.map((cls) => (
              <div key={cls}>
                <label className="block text-[11px] text-ink-muted mb-0.5">
                  {ASSET_CLASS_META[cls].shortLabel} (%)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  max="100"
                  value={targets[cls]}
                  onChange={(e) =>
                    setTargets((prev) => ({ ...prev, [cls]: e.target.value }))
                  }
                  className="w-full rounded-md border border-border bg-canvas/50 px-2.5 py-1.5 text-sm font-semibold text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting || !sum.eq(100)}
            className="rounded-lg bg-cerrado-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cerrado-700 disabled:opacity-50"
          >
            {submitting ? 'Criando...' : 'Criar carteira'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. CREATE / EDIT ASSET MODAL (WITH BRAZIL AUTOFILL & LIVE PREVIEW)         */
/* -------------------------------------------------------------------------- */

interface LookupPreview {
  ticker: string;
  name: string | null;
  cnpj: string | null;
  price: number | null;
  dividendYield12m: number | null;
  quoteSource: string | null;
  isStale?: boolean;
  updatedAt?: string | null;
}

function formatSourceBadge(source: string | null | undefined): string {
  switch (source) {
    case 'YAHOO':
      return 'Yahoo';
    case 'BRAPI':
      return 'Brapi';
    case 'COINGECKO':
      return 'CoinGecko';
    case 'CACHE':
      return 'Cache';
    case 'MANUAL':
      return 'Manual';
    default:
      return source || 'Automático';
  }
}

const RF_SUBTYPES: { id: FixedIncomeSubtype; label: string }[] = [
  { id: 'TESOURO', label: 'Tesouro Direto' },
  { id: 'CDB', label: 'CDB' },
  { id: 'LCI', label: 'LCI (Isenta)' },
  { id: 'LCA', label: 'LCA (Isenta)' },
  { id: 'OUTRO', label: 'Outro' },
];

interface AssetFormModalProps {
  open: boolean;
  portfolioId: string;
  editingAsset: EnrichedAssetDTO | null;
  onClose: () => void;
  onSaved: (createdAssetId?: string) => Promise<void>;
}

export function AssetFormModal({
  open,
  portfolioId,
  editingAsset,
  onClose,
  onSaved,
}: AssetFormModalProps) {
  const isEditing = Boolean(editingAsset);

  const [classType, setClassType] = useState<AssetClassType>('ACOES_NACIONAIS');
  const [ticker, setTicker] = useState('');
  const [name, setName] = useState('');
  const [broker, setBroker] = useState('');
  const [cnpj, setCnpj] = useState('');
  const [isTaxExempt, setIsTaxExempt] = useState(false);
  const [isForeignExchange, setIsForeignExchange] = useState(false);
  const [manualPrice, setManualPrice] = useState('');
  const [manualDYPct, setManualDYPct] = useState('');
  const [initialScore, setInitialScore] = useState('8');

  // Track fields manually touched by the user so autofill never overwrites manual input
  const dirtyFieldsRef = useRef<Set<'name' | 'cnpj' | 'ticker'>>(new Set());

  // Fixed income fields
  const [rfSubtype, setRfSubtype] = useState<FixedIncomeSubtype>('CDB');
  const [rfSearch, setRfSearch] = useState('');
  const [selectedBank, setSelectedBank] = useState<BrazilianBankIssuer | null>(null);
  const [tesouroOptions, setTesouroOptions] = useState<TesouroDiretoBond[]>([]);
  const [bankOptions, setBankOptions] = useState<BrazilianBankIssuer[]>([]);
  const [showRfDropdown, setShowRfDropdown] = useState(false);

  const [indexer, setIndexer] = useState<FixedIncomeIndexer>('CDI');
  const [contractedRate, setContractedRate] = useState('110');
  const [maturityDate, setMaturityDate] = useState('');
  const [applicationDate, setApplicationDate] = useState(() => todayBrazilIso());
  const [fiCurrentValue, setFiCurrentValue] = useState('');

  // Market lookup state (Ações / FIIs / Cripto / Internacional)
  const [lookupLoading, setLookupLoading] = useState(false);
  const [preview, setPreview] = useState<LookupPreview | null>(null);
  const [tickerSuggestions, setTickerSuggestions] = useState<
    Array<B3RegistryEntry | CryptoCatalogEntry>
  >([]);
  const [showTickerDropdown, setShowTickerDropdown] = useState(false);

  // Optional initial buy transaction when creating
  const [initQty, setInitQty] = useState('');
  const [initUnitPrice, setInitUnitPrice] = useState('');
  const [initDate, setInitDate] = useState(() => todayBrazilIso());

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize form state when modal opens
  useEffect(() => {
    if (!open) return;
    setError(null);
    setTickerSuggestions([]);
    setShowTickerDropdown(false);
    setShowRfDropdown(false);
    setRfSearch('');
    setSelectedBank(null);

    if (editingAsset) {
      dirtyFieldsRef.current = new Set<'name' | 'cnpj' | 'ticker'>(['name', 'cnpj', 'ticker']);
      setClassType(editingAsset.classType);
      setTicker(editingAsset.ticker);
      setName(editingAsset.name);
      setBroker(editingAsset.broker ?? '');
      setCnpj(editingAsset.cnpj ?? '');
      setIsTaxExempt(editingAsset.isTaxExempt);
      setIsForeignExchange(Boolean(editingAsset.isForeignExchange));
      setManualPrice(
        editingAsset.manualPrice !== null ? String(editingAsset.manualPrice) : ''
      );
      setManualDYPct(
        editingAsset.manualDY !== null
          ? (editingAsset.manualDY * 100).toFixed(2)
          : ''
      );
      setInitialScore(String(editingAsset.score));

      if (editingAsset.classType !== 'RENDA_FIXA') {
        setPreview({
          ticker: editingAsset.ticker,
          name: editingAsset.name,
          cnpj: editingAsset.cnpj,
          price: editingAsset.autoPrice ?? (editingAsset.manualPrice === null ? editingAsset.currentPrice : null),
          dividendYield12m: editingAsset.autoDY ?? (editingAsset.manualDY === null ? editingAsset.effectiveDY : null),
          quoteSource: editingAsset.autoQuoteSource ?? (editingAsset.quoteSource !== 'MANUAL' ? editingAsset.quoteSource : null),
          isStale: editingAsset.quoteIsStale,
          updatedAt: editingAsset.quoteUpdatedAt,
        });
      } else {
        setPreview(null);
      }

      if (editingAsset.fixedIncomeDetails) {
        setRfSubtype(editingAsset.fixedIncomeDetails.subtype ?? (editingAsset.isTaxExempt ? 'LCA' : 'CDB'));
        setIndexer(editingAsset.fixedIncomeDetails.indexer);
        setContractedRate(String(editingAsset.fixedIncomeDetails.contractedRate));
        setMaturityDate(editingAsset.fixedIncomeDetails.maturityDate ?? '');
        setApplicationDate(editingAsset.fixedIncomeDetails.applicationDate ?? '');
        setFiCurrentValue(
          editingAsset.fixedIncomeDetails.currentValue !== undefined
            ? String(editingAsset.fixedIncomeDetails.currentValue)
            : String(editingAsset.currentValue)
        );
      }
    } else {
      dirtyFieldsRef.current = new Set();
      setClassType('ACOES_NACIONAIS');
      setTicker('');
      setName('');
      setBroker('');
      setCnpj('');
      setIsTaxExempt(false);
      setIsForeignExchange(false);
      setManualPrice('');
      setManualDYPct('');
      setInitialScore('8');
      setRfSubtype('CDB');
      setIndexer('CDI');
      setContractedRate('110');
      setMaturityDate('');
      setApplicationDate(todayBrazilIso());
      setFiCurrentValue('');
      setInitQty('');
      setInitUnitPrice('');
      setInitDate(todayBrazilIso());
      setPreview(null);
    }
  }, [open, editingAsset]);

  // Execute market lookup for non-RF classes
  const runMarketLookup = async (query: string, cls: AssetClassType) => {
    const trimmed = query.trim();
    if (!trimmed || cls === 'RENDA_FIXA') {
      setPreview(null);
      setTickerSuggestions([]);
      return;
    }

    setLookupLoading(true);
    try {
      const res = await fetch(
        `/api/market/lookup?q=${encodeURIComponent(trimmed)}&classType=${encodeURIComponent(cls)}`
      );
      if (!res.ok) return;
      const data = await res.json();

      if (Array.isArray(data.suggestions)) {
        setTickerSuggestions(data.suggestions);
      }

      if (data.exactMatch) {
        const match = data.exactMatch as LookupPreview;
        setPreview(match);
        setShowTickerDropdown(false);

        // Autofill ONLY name and CNPJ if user has not manually edited them.
        // NEVER autofill manualPrice or manualDY!
        if (!isEditing) {
          if (match.name && !dirtyFieldsRef.current.has('name')) {
            setName(match.name);
          }
          if (match.cnpj && !dirtyFieldsRef.current.has('cnpj')) {
            setCnpj(match.cnpj);
          }
        }
      } else {
        setPreview(null);
      }
    } finally {
      setLookupLoading(false);
    }
  };

  // Debounced lookup while typing ticker on Create mode
  useEffect(() => {
    if (!open || isEditing || classType === 'RENDA_FIXA') return;
    const trimmed = ticker.trim();
    if (trimmed.length < 2) {
      setPreview(null);
      setTickerSuggestions([]);
      return;
    }

    const timer = setTimeout(() => {
      runMarketLookup(trimmed, classType);
    }, 400);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticker, classType, open, isEditing]);

  // Load Fixed Income catalogs (Tesouro Direto + Brazilian Banks) when RENDA_FIXA is active
  useEffect(() => {
    if (!open || classType !== 'RENDA_FIXA') return;
    const timer = setTimeout(async () => {
      const res = await fetch(
        `/api/market/lookup?classType=RENDA_FIXA&q=${encodeURIComponent(rfSearch.trim())}`
      );
      if (res.ok) {
        const data = await res.json();
        setTesouroOptions(data.tesouroBonds ?? []);
        setBankOptions(data.bankIssuers ?? []);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [open, classType, rfSearch]);

  // Auto-compose Fixed Income bank title name & ticker when structural fields change (unless user edited them)
  useEffect(() => {
    if (
      !open ||
      isEditing ||
      classType !== 'RENDA_FIXA' ||
      rfSubtype === 'TESOURO' ||
      !selectedBank
    ) {
      return;
    }

    if (!dirtyFieldsRef.current.has('name')) {
      setName(
        composeFixedIncomeName({
          subtype: rfSubtype,
          issuerName: selectedBank.name,
          indexer,
          contractedRate,
          maturityDate,
        })
      );
    }
    if (!dirtyFieldsRef.current.has('ticker')) {
      setTicker(
        composeFixedIncomeTicker({
          subtype: rfSubtype,
          issuerShortCode: selectedBank.shortCode,
          indexer,
          contractedRate,
          maturityDate,
        })
      );
    }
  }, [open, isEditing, classType, rfSubtype, selectedBank, indexer, contractedRate, maturityDate]);

  const handleSelectSuggestion = (item: B3RegistryEntry | CryptoCatalogEntry) => {
    setTicker(item.ticker);
    setShowTickerDropdown(false);
    if (!dirtyFieldsRef.current.has('name')) {
      setName(item.name);
    }
    if ('cnpj' in item && item.cnpj && !dirtyFieldsRef.current.has('cnpj')) {
      setCnpj(item.cnpj);
    }
    runMarketLookup(item.ticker, classType);
  };

  const handleSelectRfSubtype = (nextSubtype: FixedIncomeSubtype) => {
    setRfSubtype(nextSubtype);
    setIsTaxExempt(isFixedIncomeSubtypeTaxExempt(nextSubtype));
    setRfSearch('');
    setShowRfDropdown(true);
    if (nextSubtype === 'TESOURO') {
      setSelectedBank(null);
      setIndexer('IPCA');
    } else if (nextSubtype === 'LCI' || nextSubtype === 'LCA') {
      setIndexer('PRE');
      setContractedRate('12.5');
    } else if (nextSubtype === 'CDB') {
      setIndexer('CDI');
      setContractedRate('110');
    }
  };

  const handleSelectTesouro = (bond: TesouroDiretoBond) => {
    if (!dirtyFieldsRef.current.has('ticker')) setTicker(bond.code);
    if (!dirtyFieldsRef.current.has('name')) setName(bond.name);
    if (!dirtyFieldsRef.current.has('cnpj')) setCnpj(bond.cnpj);
    setIndexer(bond.indexer);
    setContractedRate(String(bond.contractedRate));
    setMaturityDate(bond.maturityDate);
    setIsTaxExempt(false);
    setRfSearch(bond.name);
    setShowRfDropdown(false);
  };

  const handleSelectBank = (bank: BrazilianBankIssuer) => {
    setSelectedBank(bank);
    setRfSearch(bank.name);
    setShowRfDropdown(false);
    if (!dirtyFieldsRef.current.has('cnpj')) {
      setCnpj(bank.cnpj);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const parsedManualPrice = manualPrice.trim()
        ? parseFloat(manualPrice.replace(',', '.'))
        : null;
      const parsedManualDY = manualDYPct.trim()
        ? parseFloat(manualDYPct.replace(',', '.')) / 100
        : null;

      const fixedIncomeDetails =
        classType === 'RENDA_FIXA'
          ? {
              subtype: rfSubtype,
              issuerName: selectedBank?.name || (rfSubtype === 'TESOURO' ? 'Tesouro Nacional' : undefined),
              indexer,
              contractedRate: parseFloat(contractedRate.replace(',', '.')) || 0,
              maturityDate: maturityDate || undefined,
              applicationDate: applicationDate || undefined,
              currentValue: fiCurrentValue.trim()
                ? parseFloat(fiCurrentValue.replace(',', '.'))
                : undefined,
            }
          : null;

      if (isEditing && editingAsset) {
        const res = await fetch(`/api/assets/${editingAsset.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            broker: broker.trim() || null,
            cnpj: cnpj.trim() || null,
            isTaxExempt,
            isForeignExchange,
            manualPrice: parsedManualPrice,
            manualDY: parsedManualDY,
            fixedIncomeDetails,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? 'Erro ao atualizar ativo.');
        } else {
          await onSaved();
          onClose();
        }
      } else {
        let initialTransaction = null;
        if (classType === 'RENDA_FIXA') {
          const val = parseFloat(fiCurrentValue.replace(',', '.'));
          if (Number.isFinite(val) && val > 0) {
            initialTransaction = {
              quantity: 1,
              unitPrice: val,
              fees: 0,
              date: applicationDate || initDate,
              notes: 'Aplicação inicial',
            };
          }
        } else {
          const qStr = initQty.trim().replace(',', '.');
          const pStr = initUnitPrice.trim().replace(',', '.');
          const qDec = parseDecimalSafe(qStr);
          const pDec = parseDecimalSafe(pStr);
          if (qDec && qDec.gt(0) && pDec && pDec.gte(0)) {
            initialTransaction = {
              quantity: qDec.toString(),
              unitPrice: pDec.toString(),
              fees: '0',
              date: initDate,
              notes: 'Posição inicial',
            };
          }
        }

        const isManualScoreClass = ASSET_CLASS_META[classType].defaultManualScore;

        const res = await fetch('/api/assets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            portfolioId,
            classType,
            ticker: ticker.trim(),
            name: name.trim(),
            broker: broker.trim() || null,
            cnpj: cnpj.trim() || null,
            isTaxExempt,
            isForeignExchange,
            score: isManualScoreClass ? Number(initialScore) || 5 : 0,
            useManualScore: isManualScoreClass,
            manualPrice: parsedManualPrice,
            manualDY: parsedManualDY,
            fixedIncomeDetails,
            initialTransaction,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? 'Erro ao cadastrar ativo.');
        } else {
          await onSaved(data.id);
          onClose();
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingAsset) return;
    if (
      !window.confirm(
        `Remover ${editingAsset.ticker} e todo o seu histórico de transações e proventos?`
      )
    ) {
      return;
    }
    const res = await fetch(`/api/assets/${editingAsset.id}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      await onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={isEditing ? `Editar ${editingAsset?.ticker}` : 'Cadastrar novo ativo'}
      subtitle={
        isEditing
          ? 'Edite nome, CNPJ, cotação ou DY manual. Limpar campos manuais restaura a API automaticamente.'
          : 'Autopreenchimento para ativos do Brasil com todos os campos editáveis.'
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Classe do ativo *
            </label>
            <select
              disabled={isEditing}
              value={classType}
              onChange={(e) => {
                const next = e.target.value as AssetClassType;
                setClassType(next);
                setPreview(null);
                setTickerSuggestions([]);
                if (!isEditing) {
                  dirtyFieldsRef.current = new Set();
                  setTicker('');
                  setName('');
                  setCnpj('');
                }
                if (next === 'FIIS') setIsTaxExempt(true);
                else if (next === 'RENDA_FIXA') setIsTaxExempt(isFixedIncomeSubtypeTaxExempt(rfSubtype));
                else setIsTaxExempt(false);
              }}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink disabled:opacity-60 focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            >
              {ASSET_CLASS_LIST.map((cls) => (
                <option key={cls} value={cls}>
                  {ASSET_CLASS_META[cls].label}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <label className="block text-xs font-medium text-ink mb-1">
              Ticker / Código *
            </label>
            <div className="relative flex items-center">
              <input
                type="text"
                required
                disabled={isEditing}
                value={ticker}
                onFocus={() => {
                  if (!isEditing && tickerSuggestions.length > 0) {
                    setShowTickerDropdown(true);
                  }
                }}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setTicker(val);
                  if (classType === 'RENDA_FIXA') {
                    dirtyFieldsRef.current.add('ticker');
                  } else {
                    setShowTickerDropdown(true);
                  }
                }}
                placeholder={
                  classType === 'RENDA_FIXA'
                    ? 'CDB-BTG-2028'
                    : classType === 'CRIPTO'
                      ? 'BTC, ETH, SOL...'
                      : classType === 'FIIS'
                        ? 'BTLG11, HGLG11...'
                        : classType === 'INTERNACIONAL'
                          ? 'IVVB11, VOO...'
                          : 'BBDC4, BBAS3...'
                }
                className="w-full rounded-lg border border-border bg-canvas/50 pl-3 pr-9 py-2 text-sm font-semibold text-ink uppercase disabled:opacity-60 focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
              {!isEditing && classType !== 'RENDA_FIXA' && (
                <button
                  type="button"
                  onClick={() => runMarketLookup(ticker, classType)}
                  className="absolute right-2 p-1 text-ink-muted hover:text-cerrado-700"
                  title="Buscar dados do ticker"
                >
                  {lookupLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-cerrado-600" />
                  ) : (
                    <Search className="h-4 w-4" />
                  )}
                </button>
              )}
            </div>

            {/* Autocomplete suggestions for Ações, FIIs, Cripto, Internacional */}
            {!isEditing &&
              classType !== 'RENDA_FIXA' &&
              showTickerDropdown &&
              tickerSuggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                  {tickerSuggestions.map((item) => (
                    <button
                      key={item.ticker}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSuggestion(item)}
                      className="w-full px-3 py-2 text-left hover:bg-cerrado-50/70 flex items-center justify-between gap-2 text-xs border-b border-border/50 last:border-b-0"
                    >
                      <span className="font-bold text-ink">{item.ticker}</span>
                      <span className="truncate text-ink-muted">{item.name}</span>
                    </button>
                  ))}
                </div>
              )}
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Corretora (opcional)
            </label>
            <input
              type="text"
              value={broker}
              onChange={(e) => setBroker(e.target.value)}
              placeholder="BTG Pactual, XP..."
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        {/* Live Market Preview Card (for Ações, FIIs, Cripto, Internacional) */}
        {classType !== 'RENDA_FIXA' && (preview || lookupLoading) && (
          <div className="rounded-lg border border-cerrado-200 bg-cerrado-50/50 px-4 py-3 text-xs">
            {lookupLoading && !preview ? (
              <div className="flex items-center gap-2 text-cerrado-800">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Consultando cotação e Dividend Yield 12m...</span>
              </div>
            ) : preview ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 font-semibold text-cerrado-800">
                    <Sparkles className="h-3.5 w-3.5 text-cerrado-600" />
                    <span>
                      Pré-visualização ao vivo ({preview.ticker})
                      {preview.name ? ` — ${preview.name}` : ''}
                    </span>
                  </div>
                  {preview.quoteSource && (
                    <span className="rounded-full bg-surface border border-cerrado-200 px-2 py-0.5 text-[11px] font-medium text-cerrado-700">
                      Fonte: {formatSourceBadge(preview.quoteSource)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-4 flex-wrap tabular-nums text-ink">
                  <span>
                    Cotação:{' '}
                    <strong>
                      {preview.price !== null ? formatBRL(preview.price) : 'Indisponível'}
                    </strong>
                  </span>
                  {classType !== 'CRIPTO' && (
                    <span>
                      DY 12m:{' '}
                      <strong>
                        {preview.dividendYield12m !== null
                          ? formatPercent(preview.dividendYield12m * 100)
                          : 'Indisponível'}
                      </strong>
                    </span>
                  )}
                  {preview.cnpj && (
                    <span className="text-ink-muted">CNPJ: {preview.cnpj}</span>
                  )}
                </div>

                <p className="text-[11px] text-ink-muted">
                  Modo automático ativo: os campos manuais abaixo permanecem vazios por padrão para acompanhar a API.
                </p>
              </div>
            ) : null}
          </div>
        )}

        {/* Fixed Income Assistant (Tesouro Direto + CDB / LCI / LCA Bank Autocomplete) */}
        {classType === 'RENDA_FIXA' && (
          <div className="rounded-lg border border-border bg-canvas/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-ink">
                Assistente de Renda Fixa Brasil
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {RF_SUBTYPES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => handleSelectRfSubtype(st.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                      rfSubtype === st.id
                        ? 'bg-cerrado-600 text-white'
                        : 'bg-surface border border-border text-ink-muted hover:text-ink'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Autocomplete selector for Tesouro Direto OR Brazilian Bank Issuer */}
            {rfSubtype !== 'OUTRO' && (
              <div className="relative">
                <label className="block text-xs font-medium text-ink mb-1">
                  {rfSubtype === 'TESOURO'
                    ? 'Buscar título do Tesouro Direto'
                    : `Buscar banco emissor (${rfSubtype})`}
                </label>
                <input
                  type="text"
                  value={rfSearch}
                  onFocus={() => setShowRfDropdown(true)}
                  onChange={(e) => {
                    setRfSearch(e.target.value);
                    setShowRfDropdown(true);
                  }}
                  placeholder={
                    rfSubtype === 'TESOURO'
                      ? 'Ex: IPCA+ 2035, Selic 2028, Prefixado...'
                      : 'Ex: Banco Votorantim, BTG, Sofisa, Inter, Itaú...'
                  }
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:outline-none"
                />

                {showRfDropdown && (
                  <div className="absolute left-0 right-0 top-full z-20 mt-1 max-h-52 overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                    {rfSubtype === 'TESOURO' ? (
                      tesouroOptions.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-ink-muted">
                          Nenhum título encontrado. Preencha manualmente abaixo.
                        </div>
                      ) : (
                        tesouroOptions.map((bond) => (
                          <button
                            key={bond.code}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => handleSelectTesouro(bond)}
                            className="w-full px-3 py-2 text-left hover:bg-cerrado-50/70 flex items-center justify-between gap-2 text-xs border-b border-border/50 last:border-b-0"
                          >
                            <div>
                              <div className="font-semibold text-ink">{bond.name}</div>
                              <div className="text-[11px] text-ink-muted">
                                Venc. {bond.maturityDate} · {bond.indexer}
                              </div>
                            </div>
                            <span className="font-semibold text-cerrado-700 tabular-nums shrink-0">
                              {bond.indexer === 'PRE'
                                ? `${bond.contractedRate.toFixed(2)}% a.a.`
                                : `${bond.indexer} + ${bond.contractedRate.toFixed(2)}%`}
                            </span>
                          </button>
                        ))
                      )
                    ) : bankOptions.length === 0 ? (
                      <div className="px-3 py-2 text-xs text-ink-muted">
                        Nenhum emissor encontrado. Preencha nome e CNPJ manualmente.
                      </div>
                    ) : (
                      bankOptions.map((bank) => (
                        <button
                          key={bank.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectBank(bank)}
                          className="w-full px-3 py-2 text-left hover:bg-cerrado-50/70 flex items-center justify-between gap-2 text-xs border-b border-border/50 last:border-b-0"
                        >
                          <span className="font-semibold text-ink">{bank.name}</span>
                          <span className="text-ink-muted tabular-nums">{bank.cnpj}</span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  Indexador
                </label>
                <select
                  value={indexer}
                  onChange={(e) => setIndexer(e.target.value as FixedIncomeIndexer)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
                >
                  <option value="CDI">% do CDI</option>
                  <option value="SELIC">Selic + taxa (% a.a.)</option>
                  <option value="IPCA">IPCA + taxa real</option>
                  <option value="PRE">Prefixado (% a.a.)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  {indexer === 'CDI'
                    ? '% do CDI (ex: 110)'
                    : indexer === 'SELIC'
                      ? 'Spread Selic % (ex: 0.05)'
                      : indexer === 'IPCA'
                        ? 'Taxa real % a.a. (ex: 6.5)'
                        : 'Taxa % a.a. (ex: 14.42)'}
                </label>
                <input
                  type="number"
                  step="any"
                  value={contractedRate}
                  onChange={(e) => setContractedRate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold tabular-nums text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  Saldo atualizado (R$)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={fiCurrentValue}
                  onChange={(e) => setFiCurrentValue(e.target.value)}
                  placeholder="10000.00"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm font-semibold tabular-nums text-ink"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  Data de aplicação
                </label>
                <input
                  type="date"
                  value={applicationDate}
                  onChange={(e) => setApplicationDate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink mb-1">
                  Data de vencimento (opcional)
                </label>
                <input
                  type="date"
                  value={maturityDate}
                  onChange={(e) => setMaturityDate(e.target.value)}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={isTaxExempt}
                onChange={(e) => setIsTaxExempt(e.target.checked)}
                className="h-4 w-4 accent-cerrado-600"
              />
              Título isento de IR (LCI, LCA, CRI, CRA ou Debênture Incentivada)
            </label>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-ink mb-1">
              Nome completo do ativo *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => {
                dirtyFieldsRef.current.add('name');
                setName(e.target.value);
              }}
              placeholder="Ex: Banco Bradesco S.A. PN ou LCA Banco Votorantim 14,42% Pré"
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              CNPJ (p/ IRPF futuro)
            </label>
            <input
              type="text"
              value={cnpj}
              onChange={(e) => {
                dirtyFieldsRef.current.add('cnpj');
                setCnpj(e.target.value);
              }}
              placeholder="00.000.000/0001-00"
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink tabular-nums focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        {/* Foreign exchange flag for Crypto / Internacional (Lei 14.754/2023) */}
        {(classType === 'CRIPTO' || classType === 'INTERNACIONAL') && (
          <label className="flex items-start gap-2.5 rounded-lg border border-border bg-canvas/50 px-3.5 py-2.5 text-xs text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={isForeignExchange}
              onChange={(e) => setIsForeignExchange(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-cerrado-600"
            />
            <span>
              <strong>Custodiado em corretora estrangeira (Exterior — Lei 14.754/2023)</strong>
              <span className="block text-[11px] text-ink-muted mt-0.5">
                {classType === 'CRIPTO'
                  ? 'Desmarque para corretora nacional (BTG/Mynt, Mercado Bitcoin — isenção de R$ 35 mil/mês). Marque para corretora no exterior (tributação anual de 15% na DAA).'
                  : 'Marque se negociado diretamente no exterior (ex: NYSE/Nasdaq). Deixe desmarcado para ETFs listados na B3 (ex: IVVB11).'}
              </span>
            </span>
          </label>
        )}

        {/* Manual Override Fields for non-RF (ALWAYS empty by default on create!) */}
        {classType !== 'RENDA_FIXA' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-ink">
                  Cotação manual / fallback (R$, opcional)
                </label>
                {manualPrice.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => setManualPrice('')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-cerrado-700 hover:underline"
                    title="Limpar preço manual e voltar para cotação automática"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Usar automático
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                min="0"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="Vazio = cotação automática"
                className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-ink">
                  Dividend Yield anual manual (%, opcional)
                </label>
                {manualDYPct.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => setManualDYPct('')}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-cerrado-700 hover:underline"
                    title="Limpar DY manual e voltar para DY 12m automático"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Usar automático
                  </button>
                )}
              </div>
              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={manualDYPct}
                onChange={(e) => setManualDYPct(e.target.value)}
                placeholder="Vazio = DY 12m automático"
                className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* Initial score for manual score classes when creating */}
        {!isEditing && ASSET_CLASS_META[classType].defaultManualScore && (
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Nota inicial do ativo (1 a 10)
            </label>
            <input
              type="number"
              min="0"
              max="10"
              value={initialScore}
              onChange={(e) => setInitialScore(e.target.value)}
              className="w-28 rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold tabular-nums text-ink"
            />
          </div>
        )}

        {/* Optional Initial Position on Create (non-RF) */}
        {!isEditing && classType !== 'RENDA_FIXA' && (
          <div className="rounded-lg border border-border bg-canvas/50 p-4 space-y-2.5">
            <div className="text-xs font-semibold text-ink">
              Posição inicial no livro-razão (opcional)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">
                  Quantidade
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={initQty}
                  onChange={(e) => setInitQty(e.target.value)}
                  placeholder={classType === 'CRIPTO' ? '0.00500000' : '100'}
                  className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm tabular-nums text-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">
                  Preço médio pago (R$)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  value={initUnitPrice}
                  onChange={(e) => setInitUnitPrice(e.target.value)}
                  placeholder="32.50"
                  className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm tabular-nums text-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] text-ink-muted mb-1">
                  Data da compra
                </label>
                <input
                  type="date"
                  value={initDate}
                  onChange={(e) => setInitDate(e.target.value)}
                  className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm text-ink"
                />
              </div>
            </div>
          </div>
        )}

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
          {isEditing ? (
            <button
              type="button"
              onClick={handleDelete}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remover ativo
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-cerrado-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cerrado-700 disabled:opacity-50"
            >
              {submitting
                ? 'Salvando...'
                : isEditing
                  ? 'Salvar alterações'
                  : 'Cadastrar ativo'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. TRANSACTION / EXECUTE CONTRIBUTION MODAL                                */
/* -------------------------------------------------------------------------- */

export interface TransactionModalPreset {
  assetId: string;
  type: TransactionType;
  quantity?: string;
  unitPrice?: string;
  notes?: string;
}

interface TransactionModalProps {
  open: boolean;
  assets: EnrichedAssetDTO[];
  preset: TransactionModalPreset | null;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

export function TransactionModal({
  open,
  assets,
  preset,
  onClose,
  onSaved,
}: TransactionModalProps) {
  const [assetId, setAssetId] = useState('');
  const [type, setType] = useState<TransactionType>('BUY');
  const [date, setDate] = useState(() => todayBrazilIso());
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('');
  const [fees, setFees] = useState('0');
  const [irrf, setIrrf] = useState('0');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDate(todayBrazilIso());
    setFees('0');
    setIrrf('0');
    if (preset) {
      setAssetId(preset.assetId);
      setType(preset.type);
      setQuantity(preset.quantity ?? '1');
      setUnitPrice(preset.unitPrice ?? '');
      setNotes(preset.notes ?? '');
    } else {
      const first = assets[0];
      setAssetId(first?.id ?? '');
      setType('BUY');
      setQuantity('1');
      setUnitPrice(first ? String(first.currentPrice) : '');
      setNotes('');
    }
  }, [open, preset, assets]);

  const selectedAsset = assets.find((a) => a.id === assetId);
  const isRF = selectedAsset?.classType === 'RENDA_FIXA';

  const grossPreview =
    (parseFloat(quantity.replace(',', '.')) || 0) *
    (parseFloat(unitPrice.replace(',', '.')) || 0);
  const feesPreview = parseFloat(fees.replace(',', '.')) || 0;
  const irrfPreview = type === 'SELL' ? parseFloat(irrf.replace(',', '.')) || 0 : 0;
  const totalPreview =
    type === 'SELL'
      ? Math.max(0, grossPreview - feesPreview - irrfPreview)
      : grossPreview + feesPreview;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId,
          type,
          date,
          quantity: quantity.replace(',', '.'),
          unitPrice: unitPrice.replace(',', '.') || '0',
          fees: fees.replace(',', '.') || '0',
          irrf: type === 'SELL' ? irrf.replace(',', '.') || '0' : '0',
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Não foi possível registrar a transação.');
      } else {
        await onSaved();
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        preset?.type === 'BUY'
          ? `Registrar aporte — ${selectedAsset?.ticker ?? ''}`
          : 'Registrar movimentação no livro-razão'
      }
      subtitle="Ajuste o preço real executado na corretora e taxas. O preço médio será recalculado automaticamente."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Ativo *
            </label>
            <select
              value={assetId}
              onChange={(e) => {
                const nextId = e.target.value;
                setAssetId(nextId);
                const found = assets.find((a) => a.id === nextId);
                if (found && found.classType !== 'RENDA_FIXA') {
                  setUnitPrice(String(found.currentPrice));
                }
              }}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-medium text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            >
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.ticker} — {a.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Operação *
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as TransactionType)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            >
              <option value="BUY">Compra / Aporte (BUY)</option>
              <option value="SELL">Venda / Resgate (SELL)</option>
              <option value="SPLIT">Desdobramento / Grupamento (SPLIT)</option>
              <option value="BONUS">Bonificação (BONUS)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              {type === 'SPLIT'
                ? 'Fator (ex: 2 p/ 2:1)'
                : isRF
                  ? 'Unidades (1)'
                  : 'Quantidade *'}
            </label>
            <input
              type="number"
              step="any"
              min="0.00000001"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              {isRF ? 'Valor aplicado (R$) *' : 'Preço unitário (R$) *'}
            </label>
            <input
              type="number"
              step="any"
              min="0"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm font-semibold tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>

          <div>
            <label
              className="block text-xs font-medium text-ink mb-1"
              title="Corretagem e emolumentos da B3"
            >
              Taxas (R$)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={fees}
              onChange={(e) => setFees(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        {type === 'SELL' && !isRF && (
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              IRRF &ldquo;dedo-duro&rdquo; retido na nota de corretagem (R$, opcional)
            </label>
            <input
              type="number"
              step="any"
              min="0"
              value={irrf}
              onChange={(e) => setIrrf(e.target.value)}
              placeholder="0.00"
              className="w-full sm:w-56 rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm tabular-nums text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-ink-muted">
              Será abatido automaticamente do DARF mensal na aba IRPF.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Data da operação *
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink mb-1">
              Observação (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ex: Rebalanceamento mensal"
              className="w-full rounded-lg border border-border bg-canvas/50 px-3 py-2 text-sm text-ink focus:border-cerrado-600 focus:bg-surface focus:outline-none"
            />
          </div>
        </div>

        {type !== 'SPLIT' && (
          <div className="rounded-lg bg-cerrado-50 px-4 py-2.5 flex items-center justify-between text-xs">
            <span className="text-cerrado-800 font-medium">
              {type === 'SELL'
                ? 'Valor líquido da venda (descontando taxas e IRRF)'
                : 'Valor total da operação (com taxas)'}
            </span>
            <span className="text-sm font-bold text-cerrado-800 tabular-nums">
              {new Intl.NumberFormat('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              }).format(Number.isFinite(totalPreview) ? totalPreview : 0)}
            </span>
          </div>
        )}

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-canvas"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting || !assetId}
            className="rounded-lg bg-cerrado-600 px-4 py-2 text-sm font-semibold text-white hover:bg-cerrado-700 disabled:opacity-50"
          >
            {submitting ? 'Gravando...' : 'Confirmar no livro-razão'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
