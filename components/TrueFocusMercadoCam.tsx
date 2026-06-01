import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";

export default function TrueFocusMercadoCam() {
  const [focusedWord, setFocusedWord] = useState<0 | 1>(0); // 0 = Mercado, 1 = Cam
  
  // Animation settings
  const blurAmount = 5; 
  const animationDuration = 0.5;
  const pauseBetween = 2.5;

  // Auto-cycle between the two words
  useEffect(() => {
    const interval = setInterval(() => {
      setFocusedWord((prev) => (prev === 0 ? 1 : 0));
    }, pauseBetween * 1000);

    return () => clearInterval(interval);
  }, [pauseBetween]);

  return (
    <div className="relative inline-flex items-center justify-center gap-0">
      {/* Word "Mercado" */}
      <span
        className="relative text-5xl sm:text-6xl font-extrabold bg-gradient-to-r from-accent-start to-accent-end bg-clip-text text-transparent px-2 py-4"
        style={{
          filter: focusedWord === 0 ? "blur(0px)" : `blur(${blurAmount}px)`,
          opacity: focusedWord === 0 ? 1 : 0.4,
          transition: `all ${animationDuration}s ease-in-out`,
          transform: 'translate3d(0,0,0)', // Force hardware acceleration to prevent clipping
        }}
      >
        Mercado
        
        {/* Animated Frame for "Mercado" */}
        {focusedWord === 0 && (
          <motion.div
            className="absolute inset-0 pointer-events-none"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: animationDuration }}
          >
            {/* Top Left Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                top: "8px", // Adjusted for padding
                left: "4px", // Adjusted for padding
                borderTopWidth: "2px",
                borderLeftWidth: "2px",
                borderStyle: "solid",
              }}
            />

            {/* Top Right Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                top: "8px", // Adjusted for padding
                right: "4px", // Adjusted for padding
                borderTopWidth: "2px",
                borderRightWidth: "2px",
                borderStyle: "solid",
              }}
            />

            {/* Bottom Left Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                bottom: "8px", // Adjusted for padding
                left: "4px", // Adjusted for padding
                borderBottomWidth: "2px",
                borderLeftWidth: "2px",
                borderStyle: "solid",
              }}
            />

            {/* Bottom Right Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                bottom: "8px", // Adjusted for padding
                right: "4px", // Adjusted for padding
                borderBottomWidth: "2px",
                borderRightWidth: "2px",
                borderStyle: "solid",
              }}
            />
          </motion.div>
        )}
      </span>

      {/* Word "Cam" */}
      <span
        className="relative text-5xl sm:text-6xl font-extrabold bg-gradient-to-r from-accent-start to-accent-end bg-clip-text text-transparent px-2 py-4 -ml-2"
        style={{
          filter: focusedWord === 1 ? "blur(0px)" : `blur(${blurAmount}px)`,
          opacity: focusedWord === 1 ? 1 : 0.4,
          transition: `all ${animationDuration}s ease-in-out`,
          transform: 'translate3d(0,0,0)', // Force hardware acceleration to prevent clipping
        }}
      >
        Cam
        
        {/* Animated Frame for "Cam" */}
        {focusedWord === 1 && (
          <motion.div
            className="absolute inset-0 pointer-events-none"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: animationDuration }}
          >
            {/* Top Left Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                top: "8px", // Adjusted for padding
                left: "4px", // Adjusted for padding
                borderTopWidth: "2px",
                borderLeftWidth: "2px",
                borderStyle: "solid",
              }}
            />

            {/* Top Right Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                top: "8px", // Adjusted for padding
                right: "4px", // Adjusted for padding
                borderTopWidth: "2px",
                borderRightWidth: "2px",
                borderStyle: "solid",
              }}
            />

            {/* Bottom Left Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                bottom: "8px", // Adjusted for padding
                left: "4px", // Adjusted for padding
                borderBottomWidth: "2px",
                borderLeftWidth: "2px",
                borderStyle: "solid",
              }}
            />

            {/* Bottom Right Corner */}
            <span
              className="absolute w-5 h-5 border-accent-start"
              style={{
                bottom: "8px", // Adjusted for padding
                right: "4px", // Adjusted for padding
                borderBottomWidth: "2px",
                borderRightWidth: "2px",
                borderStyle: "solid",
              }}
            />
          </motion.div>
        )}
      </span>
    </div>
  );
}