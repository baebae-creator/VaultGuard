import React from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { C } from '../theme';

export type IconName =
  | 'home'
  | 'wallet'
  | 'phone'
  | 'shield'
  | 'shieldCheck'
  | 'shieldAlert'
  | 'scan'
  | 'search'
  | 'settings'
  | 'bell'
  | 'chevronRight'
  | 'chevronDown'
  | 'arrowLeft'
  | 'arrowUpRight'
  | 'external'
  | 'alert'
  | 'check'
  | 'close'
  | 'refresh'
  | 'lock'
  | 'unlock'
  | 'clock'
  | 'trash'
  | 'plus'
  | 'link'
  | 'mail'
  | 'eye'
  | 'key'
  | 'info'
  | 'crown'
  | 'activity'
  | 'copy'
  | 'globe'
  | 'send';

const PATHS: Record<IconName, React.ReactNode> = {
  home: <Path d="M3.5 10.4 12 3.6l8.5 6.8V20a1 1 0 0 1-1 1h-4.6v-6.4H9.1V21H4.5a1 1 0 0 1-1-1z" />,
  wallet: (
    <>
      <Path d="M3.5 8.2A2.2 2.2 0 0 1 5.7 6h12.1a2.7 2.7 0 0 1 2.7 2.7v8.6a1.7 1.7 0 0 1-1.7 1.7H5.7a2.2 2.2 0 0 1-2.2-2.2z" />
      <Path d="M3.5 8.6V7a2 2 0 0 1 2-2h10.2" />
      <Circle cx={16.2} cy={12.6} r={1.15} />
    </>
  ),
  phone: (
    <>
      <Rect x={6.5} y={2.8} width={11} height={18.4} rx={2.4} />
      <Path d="M10.4 5.4h3.2" />
      <Path d="M10.8 18.4h2.4" />
    </>
  ),
  shield: <Path d="M12 3.1 19.4 6v5.6c0 4.4-3 7.7-7.4 9.3-4.4-1.6-7.4-4.9-7.4-9.3V6z" />,
  shieldCheck: (
    <>
      <Path d="M12 3.1 19.4 6v5.6c0 4.4-3 7.7-7.4 9.3-4.4-1.6-7.4-4.9-7.4-9.3V6z" />
      <Path d="m8.8 11.9 2.2 2.2 4.3-4.4" />
    </>
  ),
  shieldAlert: (
    <>
      <Path d="M12 3.1 19.4 6v5.6c0 4.4-3 7.7-7.4 9.3-4.4-1.6-7.4-4.9-7.4-9.3V6z" />
      <Path d="M12 8.2v4.1" />
      <Circle cx={12} cy={15.2} r={0.55} fill="currentColor" />
    </>
  ),
  scan: (
    <>
      <Path d="M3.6 8.2V6a2.4 2.4 0 0 1 2.4-2.4h2.2M15.8 3.6H18A2.4 2.4 0 0 1 20.4 6v2.2M20.4 15.8V18a2.4 2.4 0 0 1-2.4 2.4h-2.2M8.2 20.4H6A2.4 2.4 0 0 1 3.6 18v-2.2" />
      <Path d="M7.2 12h9.6" />
    </>
  ),
  search: (
    <>
      <Circle cx={11} cy={11} r={7.2} />
      <Path d="m16.5 16.5 4.5 4.5" />
    </>
  ),
  settings: (
    <>
      <Path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
      <Circle cx={15} cy={7} r={2} />
      <Circle cx={9} cy={17} r={2} />
    </>
  ),
  bell: (
    <>
      <Path d="M18 8.4a6 6 0 1 0-12 0c0 6.6-2.6 8.4-2.6 8.4h17.2S18 15 18 8.4" />
      <Path d="M13.7 20.4a2 2 0 0 1-3.4 0" />
    </>
  ),
  chevronRight: <Path d="M9.5 5.5 16 12l-6.5 6.5" />,
  chevronDown: <Path d="M5.5 9.5 12 16l6.5-6.5" />,
  arrowLeft: (
    <>
      <Path d="M19 12H5" />
      <Path d="m11 6-6 6 6 6" />
    </>
  ),
  arrowUpRight: (
    <>
      <Path d="M7 17 17 7" />
      <Path d="M8.5 7H17v8.5" />
    </>
  ),
  external: (
    <>
      <Path d="M13.5 4.5H20v6.5" />
      <Path d="M20 4.5 11 13.5" />
      <Path d="M18 14.4V19a1.5 1.5 0 0 1-1.5 1.5H5.5A1.5 1.5 0 0 1 4 19V8a1.5 1.5 0 0 1 1.5-1.5h4.4" />
    </>
  ),
  alert: (
    <>
      <Path d="M12 3.8 21 20H3z" />
      <Path d="M12 9.2v4.4" />
      <Circle cx={12} cy={16.6} r={0.55} fill="currentColor" />
    </>
  ),
  check: <Path d="m20 6.5-11 11-5-5" />,
  close: <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  refresh: (
    <>
      <Path d="M20.2 12a8.2 8.2 0 1 1-2.4-5.8" />
      <Path d="M20.4 4.2v4.4H16" />
    </>
  ),
  lock: (
    <>
      <Rect x={4.5} y={10.5} width={15} height={10} rx={2.4} />
      <Path d="M8 10.5V7.4a4 4 0 0 1 8 0v3.1" />
    </>
  ),
  unlock: (
    <>
      <Rect x={4.5} y={10.5} width={15} height={10} rx={2.4} />
      <Path d="M8 10.5V7.4a4 4 0 0 1 7.6-1.8" />
    </>
  ),
  clock: (
    <>
      <Circle cx={12} cy={12} r={8.4} />
      <Path d="M12 7.4V12l3.1 2" />
    </>
  ),
  trash: (
    <>
      <Path d="M4.5 6.8h15" />
      <Path d="M9.4 6.8V5.2a1.2 1.2 0 0 1 1.2-1.2h2.8a1.2 1.2 0 0 1 1.2 1.2v1.6" />
      <Path d="M6.6 6.8 7.4 19a1.4 1.4 0 0 0 1.4 1.3h6.4a1.4 1.4 0 0 0 1.4-1.3l.8-12.2" />
    </>
  ),
  plus: <Path d="M12 5.5v13M5.5 12h13" />,
  link: (
    <>
      <Path d="M9.6 14.4 14.4 9.6" />
      <Path d="M11.2 7.2 12.9 5.5a3.8 3.8 0 0 1 5.4 5.4l-1.7 1.7" />
      <Path d="M12.8 16.8 11.1 18.5a3.8 3.8 0 0 1-5.4-5.4l1.7-1.7" />
    </>
  ),
  mail: (
    <>
      <Rect x={3.4} y={5.4} width={17.2} height={13.4} rx={2.2} />
      <Path d="m4.4 7 7.6 6 7.6-6" />
    </>
  ),
  eye: (
    <>
      <Path d="M2.6 12S6 5.9 12 5.9 21.4 12 21.4 12 18 18.1 12 18.1 2.6 12 2.6 12z" />
      <Circle cx={12} cy={12} r={2.9} />
    </>
  ),
  key: (
    <>
      <Circle cx={8} cy={8} r={4.2} />
      <Path d="m11 11 8.4 8.4M16.4 16.4l2-2M18.8 18.8l2-2" />
    </>
  ),
  info: (
    <>
      <Circle cx={12} cy={12} r={8.4} />
      <Path d="M12 11.2v5" />
      <Circle cx={12} cy={8.2} r={0.6} fill="currentColor" />
    </>
  ),
  crown: (
    <>
      <Path d="M3.4 7.6 7 11l5-6.4L17 11l3.6-3.4-1.4 11.2a1.4 1.4 0 0 1-1.4 1.2H6.2a1.4 1.4 0 0 1-1.4-1.2z" />
      <Path d="M8 18.6h8" />
    </>
  ),
  activity: <Path d="M2.8 12.4h4.1l2.6-6.6 4.4 12.4 2.4-5.8h4.9" />,
  copy: (
    <>
      <Rect x={8.4} y={3.6} width={11.4} height={13.4} rx={2} />
      <Path d="M15.6 20.4H6.2a2.2 2.2 0 0 1-2.2-2.2V8.6" />
    </>
  ),
  globe: (
    <>
      <Circle cx={12} cy={12} r={8.4} />
      <Path d="M3.8 9.6h16.4M3.8 14.4h16.4" />
      <Path d="M12 3.6c2.4 2.4 3.6 5.2 3.6 8.4s-1.2 6-3.6 8.4c-2.4-2.4-3.6-5.2-3.6-8.4S9.6 6 12 3.6z" />
    </>
  ),
  send: (
    <>
      <Path d="M20.4 3.6 9.6 14.4" />
      <Path d="M20.4 3.6 14 20.4l-4.4-6-6-4.4z" />
    </>
  ),
};

export function Icon({
  name,
  size = 22,
  color = C.textSub,
  strokeWidth = 1.8,
  fill = 'none',
}: {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  fill?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill={fill}>
        {PATHS[name]}
      </G>
    </Svg>
  );
}

/** 앱 마크 — 방패 안의 체크. 워드마크 옆·아이콘·스플래시가 같은 모양을 쓴다. */
export function ShieldMark({ size = 26, color = C.greenBright }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <G stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" fill="none">
        <Path d="M12 2.6 20 5.7v6.1c0 4.8-3.2 8.4-8 10.1-4.8-1.7-8-5.3-8-10.1V5.7z" />
        <Path d="m8.4 11.8 2.5 2.5 4.7-4.9" />
      </G>
    </Svg>
  );
}
