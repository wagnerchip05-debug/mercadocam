import React, { useState, useEffect } from 'react';

interface QuantityStepperProps {
  value: number;
  onChange: (newValue: number) => void;
  min?: number;
  step?: number;
  precision?: number;
  unit?: string;
}

export const QuantityStepper: React.FC<QuantityStepperProps> = ({ 
  value, 
  onChange, 
  min = 1, 
  step = 1,
  precision = 0,
  unit
}) => {
  const formatValue = (num: number) => num.toFixed(precision).replace('.', ',');
  
  const [displayValue, setDisplayValue] = useState(formatValue(value));

  useEffect(() => {
    const displayAsNumber = parseFloat(displayValue.replace(',', '.') || '0');
    // Sincroniza com o valor do pai, mas evita interromper a digitação do usuário.
    if (Math.abs(displayAsNumber - value) > 1e-9) { 
      setDisplayValue(formatValue(value));
    }
  }, [value, precision]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value;
    const sanitizedValue = rawValue.replace(/[^0-9,]/g, '').replace(/,(?=.*,)/g, '');
    setDisplayValue(sanitizedValue);
    
    const numericValue = parseFloat(sanitizedValue.replace(',', '.') || '0');
    if (!isNaN(numericValue)) {
      onChange(numericValue);
    }
  };

  const handleBlur = () => {
    const numericValue = parseFloat(displayValue.replace(',', '.') || '0');
    let finalValue = numericValue;

    if (isNaN(numericValue) || numericValue < min) {
      finalValue = min;
      onChange(min);
    }
    
    setDisplayValue(formatValue(finalValue));
  };

  const handleChangeWithButton = (delta: number) => {
    const rawValue = value + delta;
    const newValue = Math.max(min, rawValue);
    const roundedValue = parseFloat(newValue.toFixed(precision));
    onChange(roundedValue);
  };

  return (
    <div className="flex items-center justify-center bg-surface-dark p-1 rounded-2xl border border-white/10">
      <button onClick={() => handleChangeWithButton(-step)} className="w-12 h-12 text-2xl text-accent-start rounded-full hover:bg-white/10 transition-colors flex-shrink-0" aria-label="Diminuir quantidade">
        <i className="fa-solid fa-minus"></i>
      </button>

      <div className="text-2xl font-bold w-28 text-center text-text-primary tabular-nums relative">
        <input
            type="text"
            inputMode="decimal"
            value={displayValue}
            onChange={handleInputChange}
            onBlur={handleBlur}
            className="w-full h-full bg-transparent text-center focus:outline-none pr-8"
        />
        {unit && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-lg text-text-secondary pointer-events-none">
                {unit}
            </span>
        )}
      </div>

      <button onClick={() => handleChangeWithButton(step)} className="w-12 h-12 text-2xl text-accent-start rounded-full hover:bg-white/10 transition-colors flex-shrink-0" aria-label="Aumentar quantidade">
        <i className="fa-solid fa-plus"></i>
      </button>
    </div>
  );
};