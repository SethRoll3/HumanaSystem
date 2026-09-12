
import React from 'react';

interface MedicalSpinnerProps {
  message?: string;
  size?: 'sm' | 'md' | 'lg';
}

const sizeMap = {
  sm: { svg: 80, heart: 16, text: 'text-xs' },
  md: { svg: 120, heart: 22, text: 'text-sm' },
  lg: { svg: 160, heart: 28, text: 'text-base' },
};

export const MedicalSpinner: React.FC<MedicalSpinnerProps> = ({
  message = 'Cargando...',
  size = 'md',
}) => {
  const s = sizeMap[size];

  return (
    <div className="flex flex-col items-center justify-center py-16 gap-3">
      <style>{`
        @keyframes ecg-draw {
          0% { stroke-dashoffset: 300; opacity: 0.4; }
          40% { opacity: 1; }
          100% { stroke-dashoffset: 0; opacity: 0.4; }
        }
        @keyframes ecg-heart-pulse {
          0%, 100% { transform: scale(1); opacity: 0.7; }
          15% { transform: scale(1.25); opacity: 1; }
          30% { transform: scale(1); opacity: 0.7; }
          45% { transform: scale(1.15); opacity: 1; }
          60% { transform: scale(1); opacity: 0.7; }
        }
        .ecg-line {
          stroke-dasharray: 300;
          stroke-dashoffset: 300;
          animation: ecg-draw 1.6s ease-in-out infinite;
        }
        .ecg-heart {
          animation: ecg-heart-pulse 1.6s ease-in-out infinite;
          transform-origin: center;
        }
      `}</style>

      <svg
        width={s.svg}
        height={s.svg * 0.35}
        viewBox="0 0 160 56"
        fill="none"
        className="text-brand-500"
      >
        <path
          d="M0,28 L32,28 L38,28 L42,22 L46,28 L50,28 L54,8 L58,48 L62,18 L66,34 L70,28 L76,28 L80,22 L84,28 L90,28 L160,28"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ecg-line"
        />
      </svg>

      <svg
        width={s.heart}
        height={s.heart}
        viewBox="0 0 24 24"
        fill="currentColor"
        className="text-brand-500 ecg-heart"
      >
        <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
      </svg>

      <p className={`${s.text} text-slate-400 font-medium tracking-wide`}>{message}</p>
    </div>
  );
};
