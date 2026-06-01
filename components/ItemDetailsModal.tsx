import React, { useState, useMemo, useEffect } from 'react';
import { motion } from 'framer-motion';
import { PrimaryGradientButton } from './PrimaryGradientButton';
import { QuantityStepper } from './QuantityStepper';
import { formatCentsToBRL, formatBRLInput, parseBrazilianPriceToCents } from '../utils/currency';
import { PendingItem } from '../types';
import { PRODUCE_AVG_WEIGHTS_KG } from '../data/produceData';
// FIX: The 'ProductKey' type is not exported from the category service and was causing an error.
// It is now imported directly from its source file where it is defined and exported.
import { getProductDetails } from '../services/categoryService';
import type { ProductKey } from '../data/productFamilyRules';

export const MEAT_KEYWORDS = [ 
    "carne", "frango", "peixe", "linguica", "linguiça", "bisteca", "patinho", "alcatra", 
    "picanha", "pernil", "presunto", "mortadela", "salsicha", "bacon", "costela", "acém", 
    "maminha", "coxão", "filé", "fraldinha", "carre", "carré", "lombo", "suino", "suina", "copa"
];
export const BAKERY_KEYWORDS = ["pao", "pão", "bolo", "salgado", "biscoito", "broa", "rosca", "torta", "croissant"];

const RadioButton: React.FC<{ label: string; value: string; checked: boolean; onChange: (value: any) => void; name: string; }> = ({ label, value, checked, onChange, name }) => (
    <label className="flex-1 flex items-center p-3 bg-primary-dark/50 rounded-lg cursor-pointer border-2 border-transparent has-[:checked]:border-accent-start has-[:checked]:bg-accent-start/10 transition-all">
        <input
            type="radio"
            name={name}
            value={value}
            checked={checked}
            onChange={() => onChange(value)}
            className="sr-only"
        />
        <div className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center mr-3 transition-colors ${checked ? 'border-accent-start' : 'border-text-secondary'}`}>
            <motion.div 
                className="w-2.5 h-2.5 rounded-full bg-accent-start"
                animate={{ scale: checked ? 1 : 0 }}
                initial={false}
                transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            />
        </div>
        <span className="text-sm font-semibold text-text-primary">{label}</span>
    </label>
);


interface ItemDetailsModalProps {
  item: PendingItem;
  initialQuantity?: number;
  onConfirm: (data: { 
    name: string; 
    qty: number; 
    unitPriceCents: number; 
    subtotalCents: number; 
    pricingMode: PendingItem['pricingMode'];
    packWeightKg: number | null;
    isEstimate?: boolean;
    estimatedFromUnits?: number;
    familyId: string;
    familyDisplayName: string;
  }) => void;
  onCancel: () => void;
}

export const ItemDetailsModal: React.FC<ItemDetailsModalProps> = ({ item, initialQuantity, onConfirm, onCancel }) => {
  // FIX: Initialize the name state with `item.name` (the exact name from the AI/OCR)
  // instead of `item.familyDisplayName` (the normalized name).
  const [name, setName] = useState(item.name);
  const [priceStr, setPriceStr] = useState(formatBRLInput(String(Math.round(item.unitPriceBRL * 100))));
  const [priceInCents, setPriceInCents] = useState(Math.round(item.unitPriceBRL * 100));
  const [quantity, setQuantity] = useState(1);
  const [isEstimateMode, setIsEstimateMode] = useState(false);
  const [avgWeight, setAvgWeight] = useState<number | null>(null);
  
  const [priceType, setPriceType] = useState<'per_kg' | 'per_unit'>('per_kg');

  const productDetails = useMemo(() => getProductDetails(item.familyId as ProductKey), [item.familyId]);

  const categoryId = productDetails?.categoryId || 'outros';
  
  // Refined logic: check category OR keyword match to treat as meat
  const isMeatProduct = categoryId === 'acougue' || MEAT_KEYWORDS.some(k => item.name.toLowerCase().includes(k));
  
  const isBakeryProduct = categoryId === 'padaria';
  
  // Lista de categorias que SUPORTAM venda por peso.
  const supportsWeightPricing = ['hortifruti', 'acougue', 'laticinios', 'padaria'].includes(categoryId) || isMeatProduct;

  useEffect(() => {
    if (isBakeryProduct) {
        setPriceType('per_unit');
    } else { // default for meat and others
        setPriceType('per_kg');
    }
  }, [isBakeryProduct, item.familyId]);


  const effectivePricingMode = useMemo(() => {
    if (isMeatProduct || isBakeryProduct) {
        return priceType;
    }
    // TRAVA DE SEGURANÇA:
    if (!supportsWeightPricing) {
        return 'per_unit';
    }
    return item.pricingMode;
  }, [isMeatProduct, isBakeryProduct, priceType, item.pricingMode, supportsWeightPricing]);

  useEffect(() => {
    setName(item.name);
    
    // Check estimate mode only if pricing is strictly per_kg AND logic allows it
    const weight = PRODUCE_AVG_WEIGHTS_KG[item.familyId as ProductKey];
    if (effectivePricingMode === 'per_kg' && weight && supportsWeightPricing) {
        setIsEstimateMode(true);
        setAvgWeight(weight);
    } else {
        setIsEstimateMode(false);
        setAvgWeight(null);
    }
}, [item.familyId, item.name, effectivePricingMode, supportsWeightPricing]);

  const { stepperConfig } = useMemo(() => {
    let config = { min: 1, step: 1, precision: 0, unit: 'un', initial: 1 };
    
    if (isEstimateMode) {
        config = { min: 1, step: 1, precision: 0, unit: 'un', initial: 1 };
    } else {
        switch(effectivePricingMode) {
            case 'per_kg':
                config = { min: 0.05, step: 0.05, precision: 3, unit: 'kg', initial: 0.5 };
                break;
            case 'per_g':
            case 'per_100g':
                config = { min: 50, step: 50, precision: 0, unit: 'g', initial: 100 };
                break;
            case 'per_unit':
            default:
                 config = { min: 1, step: 1, precision: 0, unit: 'un', initial: 1 };
                 break;
        }
    }
    return { stepperConfig: config };
  }, [isEstimateMode, effectivePricingMode]);

  useEffect(() => {
    // Reset quantity to the correct initial value when mode changes (e.g. 5kg -> 1 unit)
    setQuantity(initialQuantity || stepperConfig.initial);
  }, [stepperConfig.initial, initialQuantity]);

  const handlePriceChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatBRLInput(e.target.value);
    setPriceStr(formatted);
    const cents = parseBrazilianPriceToCents(formatted);
    setPriceInCents(cents);
  };

  const subtotalCents = useMemo(() => {
    if (!quantity || !priceInCents || priceInCents < 0) return 0;
    
    if (isEstimateMode && avgWeight) {
        return Math.round(quantity * avgWeight * priceInCents);
    }

    switch(effectivePricingMode) {
      case 'per_kg':
        return Math.round(quantity * priceInCents);
      case 'per_g':
        return Math.round(quantity * (priceInCents));
      case 'per_100g':
        return Math.round((quantity / 100) * priceInCents);
      case 'per_unit':
      default:
        return Math.round(quantity * priceInCents);
    }
  }, [quantity, priceInCents, isEstimateMode, avgWeight, effectivePricingMode]);

  const handleConfirm = () => {
    const commonData = {
        name: name.trim(),
        familyId: item.familyId,
        familyDisplayName: item.familyDisplayName,
        unitPriceCents: priceInCents,
        subtotalCents,
        packWeightKg: item.packWeightKg || null,
    };

    if (isEstimateMode && avgWeight) {
        onConfirm({
            ...commonData,
            qty: parseFloat((quantity * avgWeight).toFixed(3)),
            pricingMode: 'per_kg',
            isEstimate: true,
            estimatedFromUnits: quantity,
        });
    } else {
        onConfirm({
          ...commonData,
          qty: quantity,
          pricingMode: effectivePricingMode,
        });
    }
  };
  
  const isFormValid = name.trim() !== '' && priceInCents >= 0 && quantity >= stepperConfig.min;

  const priceLabelText = useMemo(() => {
    if (isEstimateMode) return 'por Kg';
    switch(effectivePricingMode) {
        case 'per_kg': return 'por Kg';
        case 'per_g': return 'por grama';
        case 'per_100g': return 'a cada 100g';
        case 'per_unit': 
            if (isMeatProduct) return 'total da bandeja';
            if (isBakeryProduct) return 'por unidade';
            return 'por unidade';
        default: return 'por unidade';
    }
  }, [effectivePricingMode, isMeatProduct, isBakeryProduct, isEstimateMode]);

  const priceTypeSelector = useMemo(() => {
    if (!isMeatProduct && !isBakeryProduct) return null;

    const helperText = isMeatProduct
        ? "Este valor é o preço por Kg ou o preço total da bandeja?"
        : "Este valor é o preço por unidade ou por Kg?";
        
    const options = isMeatProduct
        ? [{ label: "Preço por Kg", value: "per_kg" }, { label: "Preço total da bandeja", value: "per_unit" }]
        : [{ label: "Preço por Unidade", value: "per_unit" }, { label: "Preço por Kg", value: "per_kg" }];

    return (
        <motion.div 
            key="price-type-selector"
            initial={{ opacity: 0, height: 0, marginTop: 0 }}
            animate={{ opacity: 1, height: 'auto', marginTop: '1rem' }}
            exit={{ opacity: 0, height: 0, marginTop: 0 }}
            className="text-left"
        >
            <p className="text-sm text-text-secondary mb-2">{helperText}</p>
            <div className="flex space-x-2">
                {options.map(opt => (
                    <RadioButton 
                        key={opt.value}
                        label={opt.label} 
                        value={opt.value} 
                        name="priceType"
                        checked={priceType === opt.value}
                        onChange={setPriceType}
                    />
                ))}
            </div>
        </motion.div>
    );
  }, [isMeatProduct, isBakeryProduct, priceType]);


  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 bg-primary-dark/80 backdrop-blur-sm z-40 flex items-center justify-center p-4"
      onClick={onCancel}
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.9, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        onClick={(e) => e.stopPropagation()}
        className="bg-surface-dark rounded-3xl p-6 w-full max-w-sm shadow-2xl border border-white/10"
      >
        <h2 className="text-xl font-bold text-text-primary mb-6 text-center">Adicionar Item</h2>
        
        <div className="space-y-4 mb-6">
            <div>
                <label htmlFor="modal-product-name" className="text-sm text-text-secondary mb-1 block text-left">Nome do Produto</label>
                <input id="modal-product-name" type="text" value={name} onChange={e => setName(e.target.value)} className="w-full bg-primary-dark/50 p-3 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none" />
            </div>
            <div>
                <label htmlFor="modal-unit-price" className="text-sm text-text-secondary mb-1 block text-left">
                  Preço ({priceLabelText})
                </label>
                <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 text-text-secondary">R$</span>
                    <input
                        id="modal-unit-price"
                        type="text"
                        inputMode="decimal"
                        placeholder="0,00"
                        value={priceStr}
                        onChange={handlePriceChange}
                        className="w-full bg-primary-dark/50 p-3 pl-12 rounded-xl border border-white/10 focus:ring-2 focus:ring-accent-start focus:outline-none text-right font-mono text-lg"
                    />
                </div>
            </div>
            
            {priceTypeSelector}
        </div>

        <div className="mb-6">
            <label className="text-sm text-text-secondary mb-2 block">Quantidade</label>
            <QuantityStepper 
                value={quantity} 
                onChange={setQuantity}
                min={stepperConfig.min}
                step={stepperConfig.step}
                precision={stepperConfig.precision}
                unit={stepperConfig.unit}
            />
            {effectivePricingMode === 'per_kg' && (
                <p className="text-xs text-text-secondary text-center mt-2">
                    Você pode editar o peso exato (ex: 0,500 para 0,523g) no campo acima.
                </p>
            )}
        </div>
        
        <div className="flex justify-between items-center mb-6 border-t border-surface-dark pt-4 mt-4">
            <span className="text-text-secondary">
              Subtotal
              {isEstimateMode && ` (estimado)`}
            </span>
            <span className="text-2xl font-bold text-text-primary">
              {isEstimateMode && `~`}
              {formatCentsToBRL(subtotalCents)}
            </span>
        </div>
        
        {isEstimateMode && avgWeight && (() => {
            const estimatedWeightKg = quantity * avgWeight;
            const kgFormatted = estimatedWeightKg.toFixed(2).replace('.', ',');
            const grams = Math.round((estimatedWeightKg * 1000) / 5) * 5;
            const gramsFormatted = new Intl.NumberFormat('pt-BR').format(grams);
            return (
                <p className="text-sm text-text-secondary -mt-8 mb-6 text-center">
                    ({quantity} un ≈ {kgFormatted} kg (~{gramsFormatted} g))
                </p>
            );
        })()}

        <div className="flex space-x-3">
           <button onClick={onCancel} className="flex-1 w-full font-bold py-3 rounded-2xl bg-white/10 text-text-primary hover:bg-white/20 transition-colors">
              Cancelar
          </button>
          <PrimaryGradientButton onClick={handleConfirm} disabled={!isFormValid} className="flex-1">
              Adicionar
          </PrimaryGradientButton>
        </div>

      </motion.div>
    </motion.div>
  );
};
