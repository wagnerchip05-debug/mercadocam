import React from 'react';
import { motion } from 'framer-motion';

interface SegmentedControlProps<T extends string> {
  options: T[];
  selected: T;
  onSelect: (option: T) => void;
}

export function SegmentedControl<T extends string>({ options, selected, onSelect }: SegmentedControlProps<T>) {
  return (
    <div className="flex w-full space-x-2 bg-surface-dark p-1.5 rounded-2xl">
      {options.map(option => (
        <button
          key={option}
          onClick={() => onSelect(option)}
          className={`relative flex-1 py-3 text-center text-sm font-bold rounded-xl transition-colors
            ${selected === option ? 'text-primary-dark' : 'text-text-secondary hover:text-text-primary'}`
          }
          aria-pressed={selected === option}
        >
          {selected === option && (
            <motion.div
              layoutId="segmented-control-thumb"
              className="absolute inset-0 bg-gradient-to-r from-accent-start to-accent-end rounded-xl z-0"
              transition={{ type: 'spring', stiffness: 300, damping: 30 }}
            />
          )}
          <span className="relative z-10 capitalize">{option.toLowerCase()}</span>
        </button>
      ))}
    </div>
  );
}
