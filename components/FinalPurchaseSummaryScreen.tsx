import React, { useState, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import { SessionItem } from '../types';
import { formatCentsToBRL } from '../utils/currency';
import { PrimaryGradientButton } from './PrimaryGradientButton';

const formatVolume = (ml: number): string => {
  if (ml >= 1000) {
    return `${(ml / 1000).toString().replace('.', ',')} L`;
  }
  return `${ml} ml`;
};

const formatItemSummary = (item: SessionItem) => {
  const price = formatCentsToBRL(item.unitPriceCents);

  if (item.isEstimate && item.estimatedFromUnits && item.pricingMode === 'per_kg') {
    const kgFormatted = item.qty.toFixed(2).replace('.', ',');
    const grams = Math.round((item.qty * 1000) / 5) * 5;
    const gramsFormatted = new Intl.NumberFormat('pt-BR').format(grams);
    return `${item.estimatedFromUnits} un ≈ ${kgFormatted} kg (~${gramsFormatted} g) x ${price}/kg`;
  }

  switch (item.pricingMode) {
    case 'per_kg':
      return `${item.qty} kg x ${price}/kg`;
    case 'per_g':
      return `${item.qty} g x ${price}/g`;
    case 'per_100g':
      return `${item.qty} g x ${price}/100g`;
    case 'per_unit':
    default:
      return `${item.qty} un x ${price}`;
  }
};

interface FinalPurchaseSummaryScreenProps {
  items: SessionItem[];
  totalCents: number;
  onGoHome: () => void;
}

const FinalPurchaseSummaryScreen: React.FC<FinalPurchaseSummaryScreenProps> = ({
  items,
  totalCents,
  onGoHome,
}) => {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied'>('idle');

  const shareText = useMemo(() => {
    const dateDisplay = new Date().toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    return `Resumo da minha compra (${dateDisplay}):\nTotal: ${formatCentsToBRL(
      totalCents
    )}\n\nItens:\n${items
      .map(
        (i) =>
          `- ${i.name} (${formatItemSummary(i)}) = ${formatCentsToBRL(i.subtotalCents)}`
      )
      .join('\n')}`;
  }, [items, totalCents]);

  const handleGenericShare = useCallback(async () => {
    if (!shareText) return;
    const dateStr = new Date().toLocaleDateString('pt-BR');
    if (navigator.share) {
      try {
        await navigator.share({ title: `Minha Compra de ${dateStr}`, text: shareText });
      } catch (e) {
        console.error('Share failed', e);
      }
    } else {
      alert('A função de compartilhar não é suportada neste navegador.');
    }
  }, [shareText]);

  const handleShareWhatsApp = useCallback(() => {
    if (!shareText) return;
    const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(
      shareText
    )}`;
    window.open(whatsappUrl, '_blank');
  }, [shareText]);

  const handleCopyToClipboard = useCallback(() => {
    if (!shareText) return;
    navigator.clipboard
      .writeText(shareText)
      .then(() => {
        setCopyStatus('copied');
        setTimeout(() => setCopyStatus('idle'), 2000);
      })
      .catch((err) => {
        console.error('Failed to copy text: ', err);
        alert('Falha ao copiar texto.');
      });
  }, [shareText]);

  // agora: só voltar pro início, sem salvar de novo
  const handleGoHome = useCallback(() => {
    onGoHome();
  }, [onGoHome]);

  return (
    <motion.div
      key="final-purchase-summary"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 bg-primary-dark flex flex-col p-4 text-text-primary z-40"
    >
      <div className="text-center mb-6 shrink-0 pt-8">
        <i className="fa-solid fa-receipt text-4xl text-accent-start mb-3"></i>
        <h2 className="text-2xl font-bold">Resumo Final da Compra</h2>
        <p className="text-text-secondary">Sua sessão de compras foi finalizada.</p>
      </div>

      <div className="flex-grow bg-surface-dark/50 rounded-2xl p-3 overflow-y-auto mb-4 min-h-0">
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex items-center bg-primary-dark/40 p-3 rounded-xl space-x-3"
            >
              <div className="flex-grow">
                <p className="font-semibold text-sm text-text-primary">
                  {item.name}
                  {item.volume_ml ? ` ${formatVolume(item.volume_ml)}` : ''}
                  {item.isEstimate && (
                    <span className="ml-2 text-xs font-normal text-accent-start/80">
                      (estimado)
                    </span>
                  )}
                </p>
                <p className="text-xs text-text-secondary">{formatItemSummary(item)}</p>
              </div>
              <p className="font-bold text-text-primary">
                {formatCentsToBRL(item.subtotalCents)}
              </p>
            </div>
          ))}
        </div>
      </div>

      <div className="shrink-0 space-y-4">
        <div className="bg-surface-dark/50 rounded-2xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-text-secondary">Total de itens</span>
            <span className="font-bold">{items.length}</span>
          </div>
          <div className="border-t border-white/10 my-2"></div>
          <div className="flex justify-between items-center text-xl">
            <span className="font-bold">TOTAL GERAL</span>
            <span className="font-bold text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">
              {formatCentsToBRL(totalCents)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <button
            onClick={handleShareWhatsApp}
            className="flex flex-col items-center justify-center p-3 rounded-2xl bg-green-500/10 text-green-300 hover:bg-green-500/20 transition-colors"
          >
            <i className="fa-brands fa-whatsapp text-xl"></i>
            <span className="text-xs mt-1 font-semibold">WhatsApp</span>
          </button>
          <button
            onClick={handleCopyToClipboard}
            className="flex flex-col items-center justify-center p-3 rounded-2xl bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 transition-colors"
          >
            <i className="fa-solid fa-copy text-xl"></i>
            <span className="text-xs mt-1 font-semibold">
              {copyStatus === 'copied' ? 'Copiado!' : 'Copiar'}
            </span>
          </button>
          <button
            onClick={handleGenericShare}
            className="flex flex-col items-center justify-center p-3 rounded-2xl bg-gray-500/10 text-gray-300 hover:bg-gray-500/20 transition-colors"
          >
            <i className="fa-solid fa-share-nodes text-xl"></i>
            <span className="text-xs mt-1 font-semibold">Outros</span>
          </button>
        </div>

        <div className="text-center text-sm bg-green-900/30 text-green-200 p-4 rounded-2xl">
          <p>🎉 Parabéns! Sua compra foi registrada com sucesso.</p>
          <p>
            O valor total da sua compra foi{' '}
            <span className="font-bold">{formatCentsToBRL(totalCents)}</span>.
          </p>
        </div>

        <PrimaryGradientButton onClick={handleGoHome}>
          Voltar ao Início
        </PrimaryGradientButton>
      </div>
    </motion.div>
  );
};

export default FinalPurchaseSummaryScreen;
