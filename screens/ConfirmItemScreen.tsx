import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { RecognitionMode, SessionItem, GeminiCartResponse, TagOcrResult, PriceCandidate, GeminiResponse, GeminiCartItem } from '../types';
import { geminiService } from '../services/geminiService';
import { parseBrazilianPriceToCents, formatBRLInput, formatCentsToBRL } from '../utils/currency';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { QuantityStepper } from '../components/QuantityStepper';
import { normalizeProduct } from '../services/categoryService';
import { PRODUCE_AVG_WEIGHTS_KG } from '../data/produceData';
import { MEAT_KEYWORDS, BAKERY_KEYWORDS } from '../components/ItemDetailsModal';


interface ConfirmItemScreenProps {
  imageFile: File;
  mode: RecognitionMode;
  onConfirm: (item: Omit<SessionItem, 'id' | 'sessionId' | 'photoPath' | 'categoryId'>) => void;
  onCancel: () => void;
}

type ProcessableCartItem = GeminiCartItem & {
  status: 'pending' | 'added' | 'skipped';
  confirmedName?: string;
  confirmedQty?: number;
  confirmedUnitPriceCents?: number;
  confirmedSubtotalCents?: number;
  mergedCount?: number; // New: track aggregated count
  allBboxes?: [number, number, number, number][]; // New: store all bounding boxes
};

const LoadingSpinner = () => (
    <div className="flex flex-col items-center justify-center h-full text-center p-4">
        <div className="animate-spin rounded-full h-16 w-16 border-b-2 border-accent-start"></div>
        <p className="mt-4 text-lg text-text-primary">Analisando imagem...</p>
        <p className="text-sm text-text-secondary">Isso pode levar alguns segundos.</p>
    </div>
);

const PricePicker: React.FC<{ candidates: PriceCandidate[], onSelect: (cents: number) => void }> = ({ candidates, onSelect }) => (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center p-4">
        <h2 className="text-xl font-bold mb-2 text-text-primary">Qual é o preço correto?</h2>
        <p className="text-text-secondary mb-4">A IA encontrou alguns valores. Toque no preço correto para continuar.</p>
        <div className="space-y-3">
            {candidates.map(p => (
                <button
                    key={p.valueCents}
                    onClick={() => onSelect(p.valueCents)}
                    className="w-full bg-surface-dark hover:bg-white/10 transition-colors text-text-primary font-bold py-4 px-4 rounded-2xl flex justify-between items-center"
                >
                    <span className="text-2xl">{formatCentsToBRL(p.valueCents)}</span>
                    <span className="text-sm font-normal text-text-secondary">Confiança: {(p.confidence * 100).toFixed(0)}%</span>
                </button>
            ))}
        </div>
    </motion.div>
);

const ItemList: React.FC<{
    items: ProcessableCartItem[];
    currentIndex: number | null;
    onItemSelect: (index: number) => void;
}> = ({ items, currentIndex, onItemSelect }) => {
    const listRef = useRef<HTMLDivElement>(null);

    // Scroll the current item into view
    useEffect(() => {
        if (currentIndex === null) return;
        const currentItemElement = listRef.current?.querySelector(`[data-index="${currentIndex}"]`);
        if (currentItemElement) {
            currentItemElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    }, [currentIndex]);
    
    return (
        <div ref={listRef} className="shrink-0 overflow-y-auto max-h-[7rem] mb-4 px-4 space-y-2">
            {items.map((item, index) => {
                const isCurrent = index === currentIndex;
                let statusIcon = <i className="fa-solid fa-hourglass-half text-text-secondary"></i>;
                let textClass = "text-text-primary";
                if (item.status === 'added') {
                    statusIcon = <i className="fa-solid fa-check-circle text-accent-end"></i>;
                    textClass = "text-text-secondary";
                } else if (item.status === 'skipped') {
                    statusIcon = <i className="fa-solid fa-times-circle text-red-500"></i>;
                    textClass = "text-text-secondary line-through";
                }

                const displayCount = item.mergedCount && item.mergedCount > 1 ? ` (x${item.mergedCount})` : '';

                return (
                    <motion.button
                        key={item.id}
                        data-index={index}
                        onClick={() => onItemSelect(index)}
                        className={`w-full flex items-center space-x-3 p-2 rounded-lg text-left transition-colors ${isCurrent ? 'bg-surface-dark' : 'bg-transparent hover:bg-surface-dark/50'}`}
                        animate={{ scale: isCurrent ? 1.02 : 1 }}
                    >
                        <div className="w-5 text-center">{statusIcon}</div>
                        <span className={`flex-grow text-sm font-semibold ${textClass}`}>
                            {item.name}{displayCount}
                        </span>
                    </motion.button>
                )
            })}
        </div>
    );
};

const ReceiptSummaryScreen: React.FC<{
  processedItems: ProcessableCartItem[];
  total: number;
  onFinalConfirm: () => void;
}> = ({ processedItems, total, onFinalConfirm }) => {
  const addedItems = processedItems.filter(p => p.status === 'added');
  const skippedCount = processedItems.filter(p => p.status === 'skipped').length;

  return (
    <motion.div
      key="receipt-summary"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="absolute inset-0 bg-primary-dark flex flex-col p-4 text-text-primary"
    >
      <div className="text-center mb-6 shrink-0">
        <i className="fa-solid fa-receipt text-4xl text-accent-start mb-3"></i>
        <h2 className="text-2xl font-bold">Resumo da Compra</h2>
        <p className="text-text-secondary">Itens processados da sua foto.</p>
      </div>

      <div className="flex-grow bg-surface-dark/50 rounded-2xl p-4 overflow-y-auto mb-4 font-mono text-sm min-h-0">
        {/* Header */}
        <div className="grid grid-cols-[auto_1fr_auto_auto_auto] gap-x-2 pb-2 border-b border-white/10 text-text-secondary">
          <div className="text-right">#</div>
          <div>Item</div>
          <div className="text-right">Qtd</div>
          <div className="text-right">UN</div>
          <div className="text-right">Sub</div>
        </div>
        {/* Items */}
        <div className="mt-2 space-y-1">
          {addedItems.map((item, index) => (
            <div key={item.id} className="grid grid-cols-[auto_1fr_auto_auto_auto] gap-x-2">
              <div className="text-right text-text-secondary">{String(index + 1).padStart(2, '0')}</div>
              <div className="truncate">{item.confirmedName}</div>
              <div className="text-right">{item.confirmedQty}</div>
              <div className="text-right">{(item.confirmedUnitPriceCents / 100).toFixed(2)}</div>
              <div className="text-right font-bold">{(item.confirmedSubtotalCents / 100).toFixed(2)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="shrink-0 space-y-4">
        <div className="bg-surface-dark/50 rounded-2xl p-4 space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-text-secondary">Itens adicionados</span>
            <span className="font-bold">{addedItems.length}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-text-secondary">Itens pulados</span>
            <span className="font-bold">{skippedCount}</span>
          </div>
          <div className="border-t border-white/10 my-2"></div>
          <div className="flex justify-between items-center text-xl">
            <span className="font-bold">TOTAL</span>
            <span className="font-bold text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">
              {formatCentsToBRL(total)}
            </span>
          </div>
        </div>

        <div className="text-center text-sm bg-green-900/30 text-green-200 p-4 rounded-2xl">
          <p>🎉 Parabéns! Sua compra foi registrada.</p>
          <p>O valor total do seu carrinho é <span className="font-bold">{formatCentsToBRL(total)}</span>. Prossiga ao caixa para finalizar o pagamento.</p>
        </div>
        
        <PrimaryGradientButton onClick={onFinalConfirm}>
          Voltar para a Home
        </PrimaryGradientButton>
      </div>
    </motion.div>
  );
};


const ConfirmItemScreen: React.FC<ConfirmItemScreenProps> = ({ imageFile, mode, onConfirm, onCancel }) => {
  const [loading, setLoading] = useState(true);
  
  const [processedItems, setProcessedItems] = useState<ProcessableCartItem[]>([]);
  const [currentItemIdx, setCurrentItemIdx] = useState<number | null>(null);
  const [isSummaryVisible, setIsSummaryVisible] = useState(false);
  const [sessionAddedTotal, setSessionAddedTotal] = useState(0);

  // Form state for the current item
  const [name, setName] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [familyDisplayName, setFamilyDisplayName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState('');
  const [priceInCents, setPriceInCents] = useState(-1);
  
  const [needsPriceChoice, setNeedsPriceChoice] = useState(false);
  const [priceCandidates, setPriceCandidates] = useState<PriceCandidate[]>([]);
  const [manualInputReason, setManualInputReason] = useState<string | null>(null);

  const [imageDimensions, setImageDimensions] = useState<{width: number, height: number} | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const [isEstimateMode, setIsEstimateMode] = useState(false);
  const [isWeightMode, setIsWeightMode] = useState(false); // New state for explicit weight mode (not estimate)
  const [avgWeight, setAvgWeight] = useState<number | null>(null);

  const imageUrl = useMemo(() => URL.createObjectURL(imageFile), [imageFile]);

  const goToNextPendingItem = useCallback((startIndex: number, items: ProcessableCartItem[]) => {
      const nextIndex = items.findIndex((item, index) => index >= startIndex && item.status === 'pending');
      if (nextIndex !== -1) {
          setCurrentItemIdx(nextIndex);
      } else {
          // Check for any earlier pending items in case user jumped around
          const firstPending = items.findIndex(item => item.status === 'pending');
          if (firstPending !== -1) {
              setCurrentItemIdx(firstPending);
          } else {
              setCurrentItemIdx(null);
              setIsSummaryVisible(true);
          }
      }
  }, []);

  useEffect(() => {
    const analyze = async () => {
      setLoading(true);
      setManualInputReason(null);
      setIsEstimateMode(false);
      setIsWeightMode(false);
      setAvgWeight(null);
      try {
        const result: GeminiResponse = await geminiService.analyzeImage(imageFile, mode);
        
        if (mode === RecognitionMode.TAG && 'price_candidates' in result) {
          const tagResult = result as TagOcrResult;

          if (!tagResult.items?.length && !tagResult.price_candidates?.length) {
              setManualInputReason("Não foi possível ler a etiqueta. Por favor, insira os dados manualmente.");
              setName('Produto Desconhecido');
              setFamilyId('unknown');
              setFamilyDisplayName('Produto Desconhecido');
              setPrice('');
              setPriceInCents(-1);
              setQuantity(1);
              setNeedsPriceChoice(false);
              setLoading(false); // Stop loading on error
              return;
          }
          
          const mainItem = tagResult.items?.[0];
          const itemName = mainItem?.name || 'Produto desconhecido';
          const priceToUse = mainItem?.unitPriceCents ?? tagResult.price_candidates?.[0]?.valueCents ?? 0;
          
          // Normalize product name from OCR
          const normalized = normalizeProduct(itemName, 'ocr');
          let resolvedFamilyId = 'unknown';
          let resolvedDisplayName = itemName;
          let resolvedCategoryId = 'outros';

          if (normalized.type === 'resolved') {
              resolvedFamilyId = normalized.key;
              resolvedDisplayName = normalized.details.displayName;
              resolvedCategoryId = normalized.details.categoryId;
          }

          const isMeat = resolvedCategoryId === 'acougue';
          const isBakery = resolvedCategoryId === 'padaria';
          const isProduce = resolvedCategoryId === 'hortifruti';
          
          // Check if AI explicitly detected scale label format
          const isScaleLabel = mainItem?.pricingMode === 'per_kg';

          if ((isMeat || isBakery || isScaleLabel || (isProduce && resolvedFamilyId in PRODUCE_AVG_WEIGHTS_KG)) && priceToUse > 0) {
              // If AI gave us a quantity that isn't 1, it's likely the weight
              const detectedQty = mainItem?.qty !== 1 ? mainItem?.qty : 1;
              const subtotal = mainItem?.subtotalCents || (detectedQty * priceToUse);

              // Auto-confirm logic is good, but for meats we want to trust the AI's extraction if available
              if (isScaleLabel || isMeat) {
                  const itemData = {
                      name: itemName,
                      familyId: resolvedFamilyId,
                      familyDisplayName: resolvedDisplayName,
                      qty: detectedQty || 1,
                      unitPriceCents: priceToUse,
                      subtotalCents: subtotal || priceToUse,
                      pricingMode: 'per_kg' as const,
                  };
                  onConfirm(itemData);
                  return;
              }
          }

          // FIX: Always set the name to what was read from the OCR (itemName), not a normalized name.
          // This ensures the user sees the exact text from the tag, as requested.
          setName(itemName);
          setFamilyId(resolvedFamilyId);
          setFamilyDisplayName(resolvedDisplayName);
          
          // Set Quantity and Mode Logic
          if (isScaleLabel) {
              setIsWeightMode(true);
              setIsEstimateMode(false);
              setQuantity(mainItem?.qty || 1); // Use AI detected weight
          } else if (isProduce && resolvedFamilyId in PRODUCE_AVG_WEIGHTS_KG) {
              const weight = PRODUCE_AVG_WEIGHTS_KG[resolvedFamilyId as keyof typeof PRODUCE_AVG_WEIGHTS_KG];
              setIsEstimateMode(true);
              setIsWeightMode(false);
              setAvgWeight(weight || null);
              setQuantity(1); // Default to 1 unit for estimation
          } else {
              setIsEstimateMode(false);
              setIsWeightMode(false);
              setAvgWeight(null);
              setQuantity(mainItem?.qty || 1);
          }
          
          const candidates = (tagResult.price_candidates || []).sort((a, b) => b.confidence - a.confidence);
          setPriceCandidates(candidates);

          const topConfidence = mainItem?.confidence ?? 0;
          const confidenceGap = candidates.length > 1 ? candidates[0].confidence - candidates[1].confidence : 1;

          if (candidates.length > 0 && (topConfidence < 0.75 || (candidates.length > 1 && confidenceGap < 0.10))) {
              setNeedsPriceChoice(true);
          } else {
              const priceToSet = mainItem?.unitPriceCents ?? candidates[0]?.valueCents;
              if (priceToSet !== undefined) {
                  setPrice(formatBRLInput(priceToSet.toString()));
                  setPriceInCents(priceToSet);
              }
          }
        } else if (mode === RecognitionMode.CART && 'items' in result) {
            const cartResult = result as GeminiCartResponse;
            if (cartResult.items.length > 0) {
                // Group identical items
                const groupedMap = new Map<string, GeminiCartItem[]>();
                cartResult.items.forEach(item => {
                    // Use normalized/lowercase name for grouping to catch slightly different casings
                    const key = item.name.trim().toLowerCase();
                    if (!groupedMap.has(key)) {
                        groupedMap.set(key, []);
                    }
                    groupedMap.get(key)!.push(item);
                });

                const initialItems: ProcessableCartItem[] = [];
                groupedMap.forEach((groupItems) => {
                    const baseItem = groupItems[0];
                    initialItems.push({
                        ...baseItem,
                        status: 'pending',
                        mergedCount: groupItems.length,
                        allBboxes: groupItems.map(i => i.bbox)
                    });
                });

                setProcessedItems(initialItems);
                setCurrentItemIdx(0);
            } else {
                setManualInputReason("Nenhum item foi detectado. Tente tirar uma foto mais nítida ou de outro ângulo.");
            }
        }
      } catch (error) {
        console.error("Error analyzing image:", error);
        setManualInputReason("Ocorreu um erro na análise. Por favor, insira os dados manualmente.");
        setName('');
        setFamilyId('unknown');
        setFamilyDisplayName('Produto Desconhecido');
        setPrice('');
        setPriceInCents(-1);
        setQuantity(1);
        setNeedsPriceChoice(false);
      } finally {
        setLoading(false);
      }
    };
    analyze();
  }, [imageFile, mode, onConfirm]);
  
  const currentItem = currentItemIdx !== null ? processedItems[currentItemIdx] : null;
  
  useEffect(() => {
      if (mode === RecognitionMode.CART && currentItem) {
          // FIX: Always use the name from the Vision API response for display.
          // Normalization is now only used for behind-the-scenes data like familyId.
          // This ensures the user sees the exact name identified in the photo.
          setName(currentItem.name);
          const normalized = normalizeProduct(currentItem.name, 'ocr');
          if (normalized.type === 'resolved') {
              setFamilyId(normalized.key);
              setFamilyDisplayName(normalized.details.displayName);
          } else {
              setFamilyId(currentItem.name.toLowerCase().replace(/\s/g, '_'));
              setFamilyDisplayName(currentItem.name);
          }
          // Default quantity to aggregated count
          setQuantity(currentItem.mergedCount || 1);
          setPrice('');
          setPriceInCents(-1);
      }
  }, [currentItem, mode]);

  const handleImageLoad = () => {
    if (imageRef.current) {
        setImageDimensions({
            width: imageRef.current.clientWidth,
            height: imageRef.current.clientHeight,
        });
    }
  };

  const boundingBoxes = useMemo(() => {
    if (!currentItem || !imageDimensions) return [];
    // Use all bboxes from the aggregated group, or fallback to the single bbox
    const bboxes = currentItem.allBboxes || [currentItem.bbox];
    
    return bboxes.map(box => {
        // Gemini returns [ymin, xmin, ymax, xmax] relative to image size (0-1)
        // ymin, xmin: Top-left corner (normalized 0-1)
        // ymax, xmax: Bottom-right corner (normalized 0-1)
        const [ymin, xmin, ymax, xmax] = box;
        
        return {
            top: ymin * imageDimensions.height,
            left: xmin * imageDimensions.width,
            width: (xmax - xmin) * imageDimensions.width,
            height: (ymax - ymin) * imageDimensions.height,
        };
    });
  }, [currentItem, imageDimensions]);

  const handlePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatBRLInput(e.target.value);
    setPrice(formatted);
    const cents = parseBrazilianPriceToCents(formatted);
    setPriceInCents(cents);
  };

  const handlePriceSelect = useCallback((cents: number) => {
    setPrice(formatBRLInput(cents.toString()));
    setPriceInCents(cents);
    setNeedsPriceChoice(false);
  }, []);

  const subtotalCents = useMemo(() => {
    if (priceInCents <= 0) return 0;
    if (isEstimateMode && avgWeight) {
        return Math.round(quantity * avgWeight * priceInCents);
    }
    // Standard calc for per_unit OR per_kg (if quantity is weight)
    return Math.round(quantity * priceInCents);
  }, [quantity, priceInCents, isEstimateMode, avgWeight]);
  
  const isFormValid = name.trim() !== '' && priceInCents >= 0 && familyId.trim() !== '';

  const handleSkipOrDelete = useCallback(() => {
      if (currentItemIdx === null || mode !== RecognitionMode.CART) return;

      const newItems = processedItems.map((item, index) => 
          index === currentItemIdx ? { ...item, status: 'skipped' as 'skipped' } : item
      );
      setProcessedItems(newItems);
      goToNextPendingItem(currentItemIdx + 1, newItems);
  }, [currentItemIdx, mode, processedItems, goToNextPendingItem]);

  const handleSubmit = () => {
    if (!isFormValid) return;
    
    if (mode === RecognitionMode.TAG) {
        if (isEstimateMode && avgWeight) {
            onConfirm({
                name: name.trim(),
                familyId,
                familyDisplayName,
                qty: parseFloat((quantity * avgWeight).toFixed(3)),
                unitPriceCents: priceInCents,
                subtotalCents,
                pricingMode: 'per_kg' as const,
                isEstimate: true,
                estimatedFromUnits: quantity,
            });
        } else {
             onConfirm({
                name: name.trim(),
                familyId,
                familyDisplayName,
                qty: quantity,
                unitPriceCents: priceInCents,
                subtotalCents,
                pricingMode: isWeightMode ? 'per_kg' as const : 'per_unit' as const,
            });
        }
    } else if (mode === RecognitionMode.CART) {
        if (currentItemIdx === null) return;
        setSessionAddedTotal(prev => prev + subtotalCents);
        const newItems = processedItems.map((item, index) => 
            index === currentItemIdx 
            ? { 
                ...item, 
                status: 'added' as 'added',
                confirmedName: name.trim(),
                confirmedQty: quantity,
                confirmedUnitPriceCents: priceInCents,
                confirmedSubtotalCents: subtotalCents
              } 
            : item
        );
        setProcessedItems(newItems);
        goToNextPendingItem(currentItemIdx + 1, newItems);
    }
  };

  const handleFinalConfirm = () => {
      const addedItems = processedItems.filter(p => p.status === 'added');
      for (const item of addedItems) {
          const normalized = normalizeProduct(item.confirmedName || item.name, 'ocr');
          let finalFamilyId = 'unknown';
          let finalFamilyDisplayName = item.confirmedName || item.name;
          if (normalized.type === 'resolved') {
              finalFamilyId = normalized.key;
              finalFamilyDisplayName = normalized.details.displayName;
          }

          if (item.confirmedName && item.confirmedQty && item.confirmedUnitPriceCents !== undefined && item.confirmedSubtotalCents !== undefined) {
              onConfirm({
                  name: item.confirmedName,
                  familyId: finalFamilyId,
                  familyDisplayName: finalFamilyDisplayName,
                  qty: item.confirmedQty,
                  unitPriceCents: item.confirmedUnitPriceCents,
                  subtotalCents: item.confirmedSubtotalCents,
                  pricingMode: 'per_unit' as const,
              });
          }
      }
      onCancel();
  };

  const handleItemSelect = (index: number) => {
    const selectedItem = processedItems[index];
    if (selectedItem.status === 'pending') {
        setCurrentItemIdx(index);
    }
  }

  const renderContent = () => {
      if (loading) return <LoadingSpinner />;
      if (needsPriceChoice) return <PricePicker candidates={priceCandidates} onSelect={handlePriceSelect} />;

      // Configure stepper based on mode
      const stepperProps = isWeightMode 
        ? { min: 0.05, step: 0.05, precision: 3, unit: 'kg' }
        : { min: 1, step: 1, precision: 0, unit: isEstimateMode ? 'un' : undefined };

      const quantityLabel = isWeightMode 
        ? 'Peso (Kg)' 
        : isEstimateMode 
            ? 'Quantidade (unidades)' 
            : 'Quantidade';

      const priceLabel = isWeightMode || isEstimateMode ? 'Preço por kg' : 'Preço Unitário';

      return (
        <motion.div initial={{opacity:0}} animate={{opacity:1}} className="flex-grow flex flex-col p-4">
            <div className="space-y-6 flex-grow">
                <div>
                    <label htmlFor="product-name" className="text-sm text-text-secondary mb-1 block">Nome do Produto</label>
                    <div className="relative">
                      <input id="product-name" type="text" value={name} onChange={e => setName(e.target.value)} className="w-full bg-surface-dark p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none pr-10" />
                      {mode === RecognitionMode.CART && (
                        <button onClick={handleSkipOrDelete} className="absolute right-3 top-1/2 -translate-y-1/2 text-text-secondary hover:text-red-500 transition-colors" aria-label="Remover item">
                            <i className="fa-solid fa-trash-can"></i>
                        </button>
                      )}
                    </div>
                </div>

                <div>
                    <label className="text-sm text-text-secondary mb-1 block">{quantityLabel}</label>
                    <QuantityStepper 
                        value={quantity} 
                        onChange={setQuantity} 
                        {...stepperProps} 
                    />
                    {isEstimateMode && avgWeight && (
                        <p className="text-sm text-text-secondary text-center mt-2">
                            Estimativa: {quantity} un ≈ {(quantity * avgWeight).toFixed(2).replace('.',',')} kg
                        </p>
                    )}
                </div>

                <div>
                    <label htmlFor="unit-price" className="text-sm text-text-secondary mb-1 block">{priceLabel}</label>
                    <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">R$</span>
                        <input
                            id="unit-price"
                            type="text"
                            inputMode="decimal"
                            placeholder="0,00"
                            value={price}
                            onChange={handlePriceChange}
                            className="w-full bg-surface-dark p-3 pl-12 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-right font-mono text-lg"
                        />
                    </div>
                </div>
            </div>
        </motion.div>
      );
  }
  
  const totalItemCount = processedItems.length;
  const pendingCount = processedItems.filter(i => i.status === 'pending').length;
  const isLastPendingItem = pendingCount === 1 && currentItem?.status === 'pending';

  const buttonText = mode === RecognitionMode.TAG 
      ? "Adicionar à Sessão" 
      : isLastPendingItem
      ? "Adicionar e Finalizar"
      : `Adicionar e Próximo`;

  if (isSummaryVisible) {
      return (
          <ReceiptSummaryScreen 
              processedItems={processedItems}
              total={sessionAddedTotal}
              onFinalConfirm={handleFinalConfirm}
          />
      );
  }

  return (
    <div className="h-screen flex flex-col max-w-md mx-auto">
        <header className="flex items-center p-4 shrink-0">
            <button onClick={onCancel} className="p-2 -ml-2 text-text-secondary hover:text-text-primary">
                <i className="fa-solid fa-arrow-left text-2xl"></i>
            </button>
            <h1 className="text-lg font-bold mx-auto text-text-primary text-center">
                {mode === RecognitionMode.CART ? "Confirmar Itens do Carrinho" : "Confirmar Item"}
            </h1>
        </header>
        
        <div className="relative mb-4 px-4 shrink-0">
            <img 
                ref={imageRef}
                src={imageUrl} 
                alt="Captured item" 
                className="w-full aspect-video rounded-3xl object-cover" 
                onLoad={handleImageLoad}
            />
            <AnimatePresence>
            {boundingBoxes.map((box, idx) => (
                <motion.div
                    key={`${currentItem?.id}-${idx}`}
                    className="absolute border-4 border-accent-start rounded-lg shadow-2xl pointer-events-none"
                    initial={{ opacity: 0, scale: 1.2 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                    style={box}
                />
            ))}
            </AnimatePresence>
        </div>
        
        {mode === RecognitionMode.CART && processedItems.length > 0 && (
            <ItemList 
                items={processedItems}
                currentIndex={currentItemIdx}
                onItemSelect={handleItemSelect}
            />
        )}

        <div className="flex-grow overflow-y-auto min-h-0">
            {manualInputReason && !loading && (
                <motion.div
                    className="bg-yellow-900/30 text-yellow-200 p-3 text-sm rounded-xl text-center mb-4 mx-4"
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                >
                    <i className="fa-solid fa-triangle-exclamation mr-2"></i>
                    {manualInputReason}
                </motion.div>
            )}
            {renderContent()}
        </div>

        {!loading && !needsPriceChoice && (
            <footer className="p-4 shrink-0 bg-primary-dark">
                <div className="flex justify-between items-center mb-4">
                    <span className="text-text-secondary">Subtotal do item {isEstimateMode && '(estimado)'}</span>
                    <span className="text-2xl font-bold text-text-primary">{isEstimateMode && `~`}{formatCentsToBRL(subtotalCents)}</span>
                </div>
                 {mode === RecognitionMode.CART && sessionAddedTotal > 0 && (
                    <div className="flex justify-between items-center mb-4 border-t border-surface-dark pt-4 mt-4">
                        <span className="text-text-secondary">Total adicionado</span>
                        <span className="text-2xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">{formatCentsToBRL(sessionAddedTotal)}</span>
                    </div>
                 )}
                <div className="flex space-x-3">
                    {mode === RecognitionMode.CART && (
                        <button onClick={handleSkipOrDelete} className="flex-1 w-full font-bold py-4 rounded-2xl bg-surface-dark text-text-primary hover:bg-white/10 transition-colors">
                            Pular
                        </button>
                    )}
                    <PrimaryGradientButton onClick={handleSubmit} disabled={!isFormValid} className={mode === RecognitionMode.CART ? 'flex-1' : ''}>
                        {buttonText}
                    </PrimaryGradientButton>
                </div>
            </footer>
        )}
    </div>
  );
};

export default ConfirmItemScreen;