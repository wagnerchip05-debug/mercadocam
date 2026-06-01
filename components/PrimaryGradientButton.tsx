import React from 'react';
import { motion } from 'framer-motion';

type Props = React.ComponentProps<typeof motion.button>;

export const PrimaryGradientButton: React.FC<Props> = ({ children, className, ...props }) => {
    return (
        <motion.button
            whileTap={{ scale: 0.97 }}
            className={`w-full font-bold py-4 rounded-2xl text-gray-900 
                        bg-gradient-to-r from-accent-start to-accent-end 
                        disabled:opacity-50 disabled:cursor-not-allowed
                        transition-all transform hover:scale-[1.03]
                        ${className}`}
            {...props}
        >
            {children}
        </motion.button>
    );
};