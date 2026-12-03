import React from 'react';
import Svg, { Path, Circle, Rect, Line } from 'react-native-svg';

interface IconProps {
  size?: number;
  color?: string;
}

export function ChevronLeftIcon({ size = 22, color = '#2A1A20' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 18L9 12L15 6"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ArrowRightIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 12H19M13 6L19 12L13 18"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function EyeOpenIcon({ size = 22, color = '#5E4850' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12C3.8 7.6 7.5 5 12 5C16.5 5 20.2 7.6 22 12C20.2 16.4 16.5 19 12 19C7.5 19 3.8 16.4 2 12Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function EyeClosedIcon({ size = 22, color = '#5E4850' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 3L21 21"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M10.6 5.2C11.1 5.1 11.5 5 12 5C16.5 5 20.2 7.6 22 12C21.2 13.9 20 15.5 18.4 16.7M6.3 6.9C4.4 8.2 3 9.9 2 12C3.8 16.4 7.5 19 12 19C13.6 19 15.1 18.7 16.5 18"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CameraIcon({ size = 24, color = '#8B263E' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={6}
        width={18}
        height={14}
        rx={3}
        stroke={color}
        strokeWidth={2}
      />
      <Circle cx={12} cy={13} r={3.5} stroke={color} strokeWidth={2} />
      <Path
        d="M8.5 6L10 3.5H14L15.5 6"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CheckIcon({ size = 18, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 13L9.5 17.5L19 7"
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ShieldCheckIcon({ size = 22, color = '#1F633B' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L4 6.5V11.8C4 16.6 7.4 20.8 12 22C16.6 20.8 20 16.6 20 11.8V6.5L12 3Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M8.8 12.2L11 14.4L15.5 9.8"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function SunIcon({ size = 20, color = '#FAF5F6' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={4.2} stroke={color} strokeWidth={2} />
      <Line x1={12} y1={2.5} x2={12} y2={5} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={12} y1={19} x2={12} y2={21.5} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={2.5} y1={12} x2={5} y2={12} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={19} y1={12} x2={21.5} y2={12} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={5.3} y1={5.3} x2={7.1} y2={7.1} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={16.9} y1={16.9} x2={18.7} y2={18.7} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={16.9} y1={7.1} x2={18.7} y2={5.3} stroke={color} strokeWidth={2} strokeLinecap="round" />
      <Line x1={5.3} y1={18.7} x2={7.1} y2={16.9} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function MoonIcon({ size = 20, color = '#2A1A20' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 14.5A8 8 0 019.5 4a8.2 8.2 0 1010.5 10.5z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MailIcon({ size = 20, color = '#8B263E' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={5} width={18} height={14} rx={2.5} stroke={color} strokeWidth={2} />
      <Path
        d="M4 7L12 13L20 7"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function UserPlusIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={9.5} cy={8} r={3.5} stroke={color} strokeWidth={2} />
      <Path
        d="M3 19.5C3.6 16.4 6.2 14.5 9.5 14.5C12.8 14.5 15.4 16.4 16 19.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M19 8V14M16 11H22"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function LogInIcon({ size = 20, color = '#8B263E' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M14 4H18.5C19.6 4 20.5 4.9 20.5 6V18C20.5 19.1 19.6 20 18.5 20H14"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M10 16L14 12L10 8M14 12H3.5"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function RefreshIcon({ size = 20, color = '#8B263E' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 12A8 8 0 1117.6 6.3L20 8.5M20 4V8.5H15.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LockIcon({ size = 20, color = '#8B263E' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={5} y={11} width={14} height={9.5} rx={2.5} stroke={color} strokeWidth={2} />
      <Path
        d="M8.5 11V7.8C8.5 5.7 10.1 4 12 4C13.9 4 15.5 5.7 15.5 7.8V11"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function GoogleIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.49a4.7 4.7 0 01-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.5z"
        fill="#4285F4"
      />
      <Path
        d="M12 22c2.75 0 5.06-.91 6.75-2.47l-3.3-2.56c-.91.61-2.08.98-3.45.98-2.65 0-4.9-1.79-5.7-4.2H2.89v2.64A10 10 0 0012 22z"
        fill="#34A853"
      />
      <Path
        d="M6.3 13.75A6.01 6.01 0 015.98 12c0-.61.11-1.2.32-1.75V7.61H2.89A10 10 0 002 12c0 1.61.39 3.14 1.07 4.39l3.23-2.64z"
        fill="#FBBC05"
      />
      <Path
        d="M12 6.05c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.05 2.99 14.74 2 12 2A10 10 0 002.89 7.61l3.41 2.64c.8-2.41 3.05-4.2 5.7-4.2z"
        fill="#EA4335"
      />
    </Svg>
  );
}

export function FacebookIcon({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={10} fill="#1877F2" />
      <Path
        d="M15.4 12.8l.4-2.6h-2.5V8.5c0-.72.35-1.42 1.48-1.42h1.15V4.86S14.88 4.68 13.88 4.68c-2.08 0-3.44 1.26-3.44 3.55v1.97H8.13v2.6h2.31V19.1a9.2 9.2 0 002.86 0v-6.3h2.1z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}

export function HeartIcon({
  size = 22,
  color = '#A90025',
  filled = false,
}: IconProps & { filled?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 20.5C12 20.5 4 15.2 4 9.5C4 6.6 6.2 4.5 8.8 4.5C10.4 4.5 11.4 5.3 12 6.3C12.6 5.3 13.6 4.5 15.2 4.5C17.8 4.5 20 6.6 20 9.5C20 15.2 12 20.5 12 20.5Z"
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CloseXIcon({ size = 22, color = '#2A1A20' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 6L18 18M18 6L6 18"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MessageCircleIcon({ size = 22, color = '#5E4850' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 11.5C20 15.9 16.4 19.5 12 19.5C10.6 19.5 9.3 19.1 8.1 18.5L4 19.8L5.3 15.8C4.5 14.6 4 13.1 4 11.5C4 7.1 7.6 3.5 12 3.5C16.4 3.5 20 7.1 20 11.5Z"
        stroke={color}
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function UserIcon({ size = 22, color = '#5E4850' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8.5} r={3.8} stroke={color} strokeWidth={2.1} />
      <Path
        d="M5 19.5C5.7 16.2 8.5 14.2 12 14.2C15.5 14.2 18.3 16.2 19 19.5"
        stroke={color}
        strokeWidth={2.1}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function SendIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 3L10 14M21 3L14.5 21L10 14M21 3L3 9.5L10 14"
        stroke={color}
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MapPinIcon({ size = 18, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 21C15.5 17.4 18.5 14.2 18.5 10.2C18.5 6.6 15.6 3.8 12 3.8C8.4 3.8 5.5 6.6 5.5 10.2C5.5 14.2 8.5 17.4 12 21Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={10} r={2.3} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function SparklesIcon({ size = 18, color = '#A90025' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L13.9 8.6L19.5 10.5L13.9 12.4L12 18L10.1 12.4L4.5 10.5L10.1 8.6L12 3Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MicIcon({ size = 22, color = '#A90025' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={9}
        y={3}
        width={6}
        height={11}
        rx={3}
        stroke={color}
        strokeWidth={2}
      />
      <Path
        d="M5.5 10.5C5.5 14.1 8.4 17 12 17C15.6 17 18.5 14.1 18.5 10.5"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
      <Path
        d="M12 17V21M9 21H15"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function PlayIcon({ size = 18, color = '#A90025' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 5.5L19 12L7 18.5V5.5Z"
        fill={color}
        stroke={color}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ShieldAlertIcon({ size = 20, color = '#9E1C2B' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3L4 6.5V11.8C4 16.6 7.4 20.8 12 22C16.6 20.8 20 16.6 20 11.8V6.5L12 3Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line
        x1={12}
        y1={8}
        x2={12}
        y2={12.5}
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Circle cx={12} cy={16} r={1.1} fill={color} />
    </Svg>
  );
}

export function LightbulbIcon({ size = 20, color = '#A90025' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 18H15M10 21H14M12 3C8.69 3 6 5.69 6 9C6 11.22 7.21 13.16 9 14.2V15.5C9 16.05 9.45 16.5 10 16.5H14C14.55 16.5 15 16.05 15 15.5V14.2C16.79 13.16 18 11.22 18 9C18 5.69 15.31 3 12 3Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function MoreHorizontalIcon({ size = 22, color = '#2A1A20' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={5} cy={12} r={1.8} fill={color} />
      <Circle cx={12} cy={12} r={1.8} fill={color} />
      <Circle cx={19} cy={12} r={1.8} fill={color} />
    </Svg>
  );
}
