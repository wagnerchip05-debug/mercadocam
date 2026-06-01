import React, { useState, useRef, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import { ChatMessageData, ItemListCardData, UpgradeCardData } from '../types';
import { formatCentsToBRL } from '../utils/currency';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

const ItemListCard: React.FC<{ card: ItemListCardData }> = ({ card }) => {
    return (
        <div className="mt-2 border-t border-white/10 pt-3">
            <h3 className="font-bold text-base mb-2 text-text-primary">{card.title}</h3>
            <div className="space-y-3">
                {card.items.map((item, index) => (
                    <div key={index} className="flex justify-between items-start">
                        <div className="flex-grow pr-2">
                            <p className="font-semibold text-sm text-text-primary leading-tight">{item.name}</p>
                            <p className="text-xs text-text-secondary">{item.summary}</p>
                        </div>
                        <p className="font-bold text-sm text-text-primary text-right tabular-nums flex-shrink-0">
                            {formatCentsToBRL(Math.round(item.subtotalBRL * 100))}
                        </p>
                    </div>
                ))}
            </div>
            <div className="flex justify-between items-center font-bold text-lg mt-4 border-t-2 border-accent-end/30 pt-2">
                <span>Total</span>
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-accent-start to-accent-end">
                    {formatCentsToBRL(Math.round(card.totalBRL * 100))}
                </span>
            </div>
        </div>
    );
};

const UpgradeCard: React.FC<{ card: UpgradeCardData }> = ({ card }) => {
    // Determine which icon to show, defaulting to lock if none provided
    const iconClass = card.icon || 'fa-lock';

    return (
        <div className="mt-4 mb-1 p-0.5 rounded-2xl bg-gradient-to-r from-accent-start/50 to-accent-end/50">
            <div className="bg-surface-dark rounded-[14px] p-3 overflow-hidden relative">
                <div className="absolute top-0 right-0 -mt-2 -mr-2 w-16 h-16 bg-accent-start/20 rounded-full blur-xl pointer-events-none"></div>
                
                <div className="flex items-center gap-3 mb-2 relative z-10">
                    <div className="w-10 h-10 rounded-full bg-primary-dark/80 flex items-center justify-center border border-accent-start/30 shadow-lg shadow-accent-start/10 relative overflow-hidden">
                        <i className={`fa-solid ${iconClass} text-accent-start text-sm`}></i>
                    </div>
                    <div>
                        <h3 className="font-bold text-sm text-white leading-tight">{card.title}</h3>
                        <p className="text-[10px] text-accent-end font-semibold">Recurso Premium</p>
                    </div>
                </div>
                
                <p className="text-xs text-text-secondary mb-3 leading-relaxed relative z-10">
                    {card.description}
                </p>
                
                <a 
                    href={card.url} 
                    target="_blank" 
                    rel="noopener noreferrer" 
                    className="block w-full py-2.5 rounded-xl bg-gradient-to-r from-accent-start to-accent-end text-primary-dark font-bold text-center text-xs hover:shadow-lg hover:shadow-accent-start/20 transition-all active:scale-95 relative z-10"
                >
                    {card.actionLabel} <i className="fa-solid fa-arrow-right ml-1"></i>
                </a>
            </div>
        </div>
    );
};

const ReceiptCard: React.FC<{ text: string }> = ({ text }) => {
    // This component now uses a more robust rendering strategy to prevent the total line from wrapping.
    // It splits the receipt text into item lines and the total line to handle them with different layouts.
    const lines = text.split('\n');
    const totalLineIndex = lines.findIndex(line => line.includes('TOTAL ATÉ AGORA:'));
    const itemLines = totalLineIndex > -1 ? lines.slice(0, totalLineIndex) : lines;
    const totalLine = totalLineIndex > -1 ? lines[totalLineIndex] : null;

    const totalLabel = totalLine ? 'TOTAL ATÉ AGORA:' : '';
    const totalValue = totalLine ? totalLine.substring(totalLabel.length).trim() : '';

    return (
        <div>
            {/* Item lines are rendered in a <pre> tag to preserve the fixed-width formatting. */}
            <pre className="font-mono text-xs whitespace-pre overflow-x-auto max-w-full">
                {itemLines.map((line, index) => {
                    // This map only handles the lines before the total.
                    if (line.includes('TOTAL ATÉ AGORA:')) return null;

                    const isDivider = line.includes('─');
                    if (isDivider) {
                        return <div key={index} className="h-px bg-[#00FF88] my-1 opacity-70"></div>;
                    }
                    return <span key={index} className="block">{line}</span>;
                })}
            </pre>
            {/* The total line is rendered in a flex div to ensure it stays on one line and is responsive. */}
            {totalLine && (
                <div className="mt-2 font-bold text-lg flex justify-between items-baseline text-[#00FF88]">
                    <span>{totalLabel}</span>
                    <span>{totalValue}</span>
                </div>
            )}
        </div>
    );
};

const AudioPlayer: React.FC<{ src: string; isUser: boolean; }> = ({ src, isUser }) => {
    const audioRef = useRef<HTMLAudioElement>(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [duration, setDuration] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    
    // Safety check for infinity/NaN which happens with streamed blobs
    const safeDuration = (duration && isFinite(duration) && !isNaN(duration)) ? duration : 0;
    const progress = safeDuration > 0 ? (currentTime / safeDuration) : 0;
    
    const waveformBars = useMemo(() => Array.from({ length: 30 }, () => Math.random() * 0.8 + 0.2), []);

    useEffect(() => {
        const audio = audioRef.current;
        if (!audio) return;

        const setAudioData = () => {
            const d = audio.duration;
            // Only update if valid and different to avoid loops
            if (d && d !== Infinity && !isNaN(d)) {
                setDuration(d);
            }
        };

        const setAudioTime = () => setCurrentTime(audio.currentTime);
        const handlePlay = () => setIsPlaying(true);
        const handlePause = () => setIsPlaying(false);
        const handleEnded = () => {
            setIsPlaying(false);
            setCurrentTime(0);
        };

        // Listen for metadata loaded AND duration changes (critical for blobs)
        audio.addEventListener('loadedmetadata', setAudioData);
        audio.addEventListener('durationchange', setAudioData);
        audio.addEventListener('timeupdate', setAudioTime);
        audio.addEventListener('play', handlePlay);
        audio.addEventListener('pause', handlePause);
        audio.addEventListener('ended', handleEnded);

        // Force check if metadata is already loaded or if duration is available immediately
        if (audio.readyState >= 1) {
            setAudioData();
        }

        return () => {
            audio.removeEventListener('loadedmetadata', setAudioData);
            audio.removeEventListener('durationchange', setAudioData);
            audio.removeEventListener('timeupdate', setAudioTime);
            audio.removeEventListener('play', handlePlay);
            audio.removeEventListener('pause', handlePause);
            audio.removeEventListener('ended', handleEnded);
        };
    }, [src]); // Re-run if src changes

    const togglePlay = (e: React.MouseEvent) => {
        e.stopPropagation();
        const audio = audioRef.current;
        if (audio) {
            if (audio.paused) {
                audio.play().catch(e => console.error("Error playing audio:", e));
            } else {
                audio.pause();
            }
        }
    };

    const formatTime = (time: number) => {
        if (isNaN(time) || time < 0 || !isFinite(time)) return '0:00';
        const minutes = Math.floor(time / 60);
        const seconds = Math.floor(time % 60);
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    };

    const iconColor = isUser ? 'text-primary-dark' : 'text-accent-start';
    const textColor = isUser ? 'text-primary-dark/80' : 'text-text-secondary';
    const waveBgColor = isUser ? 'bg-primary-dark/30' : 'bg-white/30';
    const waveFgColor = isUser ? 'bg-primary-dark' : 'bg-accent-start';

    return (
        <div 
            className="flex items-center space-x-2 cursor-pointer" 
            style={{ width: '240px' }}
            onClick={togglePlay}
            role="button"
            aria-label="Tocar áudio"
        >
            <audio 
                ref={audioRef} 
                src={src} 
                preload="metadata"
            />
            <div className={`w-10 h-10 flex-shrink-0 flex items-center justify-center text-xl ${iconColor}`}>
                <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}`}></i>
            </div>
            <div className="flex-grow flex flex-col justify-center h-10">
                 <div className="relative flex items-center h-6 w-full">
                    {waveformBars.map((height, i) => (
                        <span key={i} className={`relative inline-block w-1 mr-0.5 rounded-full ${waveBgColor}`} style={{ height: `${height * 100}%` }}>
                            <span 
                                className={`absolute bottom-0 left-0 w-full rounded-full ${waveFgColor}`}
                                style={{ height: (i < progress * waveformBars.length) ? '100%' : '0%' }}
                            ></span>
                        </span>
                    ))}
                </div>
                <div className="flex justify-between items-center mt-1">
                    <span className={`text-xs font-mono tabular-nums ${textColor}`}>{formatTime(currentTime)}</span>
                    <span className={`text-xs font-mono tabular-nums ${textColor}`}>{formatTime(safeDuration)}</span>
                </div>
            </div>
        </div>
    );
};

interface ChatMessageProps {
    message: ChatMessageData;
}

const ChatMessage: React.FC<ChatMessageProps> = ({ message }) => {
    const isUser = message.sender === 'user';

    return (
        <div className={`flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl p-3 ${isUser ? 'bg-gradient-to-br from-accent-start to-accent-end text-primary-dark rounded-br-none' : 'bg-surface-dark text-text-primary rounded-bl-none'}`}>
                 <div className="flex flex-col">
                    {message.image && (
                        <img src={message.image} alt="User upload" className="rounded-lg mb-2 max-h-48" />
                    )}
                    
                    {message.audioUrl && <AudioPlayer src={message.audioUrl} isUser={isUser} />}
                    
                    {message.receiptText ? (
                        <ReceiptCard text={message.receiptText} />
                    ) : message.text && (
                         <p className="whitespace-pre-wrap">
                            {message.text === '...' ? <span className="animate-pulse">Analisando...</span> : message.text}
                        </p>
                    )}

                    {message.text && message.receiptText && (
                         <p className="whitespace-pre-wrap mt-2">{message.text}</p>
                    )}

                    {message.itemListCard && <ItemListCard card={message.itemListCard} />}
                    
                    {message.upgradeCard && <UpgradeCard card={message.upgradeCard} />}

                    <div className="flex justify-end mt-1">
                        <span className={`text-xs ${isUser ? 'text-primary-dark/70' : 'text-text-secondary/70'}`}>{message.timestamp}</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ChatMessage;